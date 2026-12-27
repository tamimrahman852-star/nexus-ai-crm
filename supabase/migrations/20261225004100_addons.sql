-- Monthly add-ons on top of a plan. Each purchase lasts one month.
create table if not exists public.addons (kind text primary key check (kind in ('integrations','members')), price_usd numeric(10,2) not null check (price_usd > 0), enabled boolean not null default true);
insert into public.addons (kind, price_usd) values ('integrations', 3), ('members', 3) on conflict do nothing;
create table if not exists public.addon_purchases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null references public.addons (kind),
  quantity int not null check (quantity between 1 and 100),
  until timestamptz not null
);
alter table public.addons enable row level security;
alter table public.addon_purchases enable row level security;
create policy addons_read on public.addons for select to authenticated using (enabled);
create policy addon_purchases_select on public.addon_purchases for select to authenticated using (public.is_ws_member(workspace_id));
revoke insert, update, delete on public.addons, public.addon_purchases from anon, authenticated;
grant select on public.addons, public.addon_purchases to authenticated;
grant select on public.addons to service_role;
grant select, insert on public.addon_purchases to service_role;
alter table public.billing_payments add column if not exists addon text, add column if not exists quantity int;
alter table public.billing_payments drop constraint if exists billing_payments_plan_check;
alter table public.billing_payments add constraint billing_payments_plan_check check (plan in ('monthly','yearly','credits','addon'));

create or replace function public.apply_payment(p_tran text, p_method text)
returns void language plpgsql security definer set search_path = public as $$
declare p billing_payments; s billing_subscriptions; span interval; rate numeric; list_rate numeric; carried interval := interval '0';
begin
  update billing_payments set status = 'paid', paid_at = now(), method = p_method where tran_id = p_tran and status = 'pending' returning * into p;
  if not found then return; end if;
  perform pg_advisory_xact_lock(hashtext(p.workspace_id::text));
  if p.plan = 'addon' then
    insert into addon_purchases (workspace_id, kind, quantity, until) values (p.workspace_id, p.addon, p.quantity, now() + interval '1 month');
    return;
  end if;
  if p.plan = 'credits' then
    insert into credit_wallets (workspace_id, balance) values (p.workspace_id, p.credits)
    on conflict (workspace_id) do update set balance = credit_wallets.balance + excluded.balance;
    return;
  end if;
  span := case when p.plan = 'yearly' then interval '1 year' else interval '1 month' end;
  rate := p.price_usd / (case when p.plan = 'yearly' then 365 else 30 end);
  list_rate := coalesce(p.list_usd, p.price_usd) / (case when p.plan = 'yearly' then 365 else 30 end);
  select * into s from billing_subscriptions where workspace_id = p.workspace_id;
  if found and s.paid_until > now() then
    -- Remaining time keeps its money value: cheaper days become fewer expensive days, and the other way round.
    carried := (s.paid_until - now()) * (case when s.plan_key is distinct from p.plan_key and s.usd_per_day > 0 and list_rate > 0 then (s.usd_per_day / list_rate)::float8 else 1 end);
  end if;
  insert into billing_subscriptions (workspace_id, plan, plan_key, usd_per_day, paid_until, started_at)
  values (p.workspace_id, p.plan, p.plan_key, rate, now() + span + carried, now())
  on conflict (workspace_id) do update set plan = excluded.plan, plan_key = excluded.plan_key, usd_per_day = excluded.usd_per_day, paid_until = excluded.paid_until,
    -- The monthly credit date only moves when the plan changes.
    started_at = case when billing_subscriptions.plan_key is distinct from excluded.plan_key or billing_subscriptions.paid_until <= now() then now() else billing_subscriptions.started_at end;
end $$;


create or replace function public.check_plan_limit() returns trigger language plpgsql security definer set search_path = public as $$
declare cap int; used int; kind text := tg_argv[0];
begin
  if not (select enforce_limits from platform_settings) then return new; end if;
  perform pg_advisory_xact_lock(hashtext(new.workspace_id::text));
  select (p.limits->>kind)::int into cap from credit_status(new.workspace_id) s join billing_plans p on p.key = s.plan;
  if cap is null then return new; end if;
  cap := cap + (select coalesce(sum(quantity), 0) from addon_purchases a where a.workspace_id = new.workspace_id and a.kind = tg_argv[0] and a.until > now());
  if kind = 'members' then
    select count(*) into used from workspace_members where workspace_id = new.workspace_id;
  else
    select (select count(*) from stores where workspace_id = new.workspace_id and status <> 'disconnected' and platform <> 'csv')
      + (select count(*) from social_pages where workspace_id = new.workspace_id) into used;
  end if;
  if used >= cap then raise exception 'Your plan allows % %. Upgrade to add more.', cap, kind; end if;
  return new;
end $$;
