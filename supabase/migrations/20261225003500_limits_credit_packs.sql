-- Extra credit packs, and optional plan limits on connections and team size (off until switched on).
create table if not exists public.platform_settings (id boolean primary key default true check (id), enforce_limits boolean not null default false);
insert into public.platform_settings (id) values (true) on conflict do nothing;
create table if not exists public.credit_packs (credits int primary key check (credits > 0), price_usd numeric(10,2) not null check (price_usd > 0), enabled boolean not null default true);
insert into public.credit_packs (credits, price_usd) values (1000,5),(5000,19),(10000,35),(25000,79),(50000,149),(100000,299),(500000,1499) on conflict do nothing;
create table if not exists public.credit_wallets (workspace_id uuid primary key references public.workspaces (id) on delete cascade, balance int not null default 0 check (balance >= 0));
alter table public.platform_settings enable row level security;
alter table public.credit_packs enable row level security;
alter table public.credit_wallets enable row level security;
create policy credit_packs_read on public.credit_packs for select to authenticated using (enabled);
create policy credit_wallets_select on public.credit_wallets for select to authenticated using (public.is_ws_member(workspace_id));
revoke all on public.platform_settings from anon, authenticated;
revoke insert, update, delete on public.credit_packs, public.credit_wallets from anon, authenticated;
grant select on public.credit_packs, public.credit_wallets to authenticated;
grant select, update on public.platform_settings to service_role;
grant select, insert, update on public.credit_packs, public.credit_wallets to service_role;

alter table public.billing_payments add column if not exists credits int check (credits > 0);
alter table public.billing_payments drop constraint if exists billing_payments_plan_check;
alter table public.billing_payments add constraint billing_payments_plan_check check (plan in ('monthly','yearly','credits'));

create or replace function public.apply_payment(p_tran text, p_method text)
returns void language plpgsql security definer set search_path = public as $$
declare p billing_payments; s billing_subscriptions; span interval; rate numeric; carried interval := interval '0';
begin
  update billing_payments set status = 'paid', paid_at = now(), method = p_method where tran_id = p_tran and status = 'pending' returning * into p;
  if not found then return; end if;
  perform pg_advisory_xact_lock(hashtext(p.workspace_id::text));
  if p.plan = 'credits' then
    insert into credit_wallets (workspace_id, balance) values (p.workspace_id, p.credits)
    on conflict (workspace_id) do update set balance = credit_wallets.balance + excluded.balance;
    return;
  end if;
  span := case when p.plan = 'yearly' then interval '1 year' else interval '1 month' end;
  rate := p.price_usd / (case when p.plan = 'yearly' then 365 else 30 end);
  select * into s from billing_subscriptions where workspace_id = p.workspace_id;
  if found and s.paid_until > now() then
    -- Remaining time keeps its money value: cheaper days become fewer expensive days, and the other way round.
    carried := (s.paid_until - now()) * (case when s.plan_key is distinct from p.plan_key and s.usd_per_day > 0 and rate > 0 then (s.usd_per_day / rate)::float8 else 1 end);
  end if;
  insert into billing_subscriptions (workspace_id, plan, plan_key, usd_per_day, paid_until, started_at)
  values (p.workspace_id, p.plan, p.plan_key, rate, now() + span + carried, now())
  on conflict (workspace_id) do update set plan = excluded.plan, plan_key = excluded.plan_key, usd_per_day = excluded.usd_per_day, paid_until = excluded.paid_until,
    -- The monthly credit date only moves when the plan changes.
    started_at = case when billing_subscriptions.plan_key is distinct from excluded.plan_key or billing_subscriptions.paid_until <= now() then now() else billing_subscriptions.started_at end;
end $$;

create or replace function public.consume_credits(p_ws uuid, p_credits int, p_enforce boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare s record;
begin
  perform pg_advisory_xact_lock(hashtext(p_ws::text));
  if p_enforce and p_credits > 0 then
    select * into s from credit_status(p_ws);
    if found and (s.daily_used + p_credits > s.daily_limit or s.monthly_used + p_credits > s.monthly_limit) then
      -- Past the plan's allowance, purchased credits are used; they never expire at a reset.
      update credit_wallets set balance = balance - p_credits where workspace_id = p_ws and balance >= p_credits;
      return found;
    end if;
  end if;
  insert into credit_usage (workspace_id, day, used) values (p_ws, (now() at time zone 'UTC')::date, greatest(p_credits, 0))
  on conflict (workspace_id, day) do update set used = greatest(credit_usage.used + p_credits, 0);
  return true;
end $$;

create or replace function public.check_plan_limit() returns trigger language plpgsql security definer set search_path = public as $$
declare cap int; used int; kind text := tg_argv[0];
begin
  if not (select enforce_limits from platform_settings) then return new; end if;
  perform pg_advisory_xact_lock(hashtext(new.workspace_id::text));
  select (p.limits->>kind)::int into cap from credit_status(new.workspace_id) s join billing_plans p on p.key = s.plan;
  if cap is null then return new; end if;
  if kind = 'members' then
    select count(*) into used from workspace_members where workspace_id = new.workspace_id;
  else
    select (select count(*) from stores where workspace_id = new.workspace_id and status <> 'disconnected' and platform <> 'csv')
      + (select count(*) from social_pages where workspace_id = new.workspace_id) into used;
  end if;
  if used >= cap then raise exception 'Your plan allows % %. Upgrade to add more.', cap, kind; end if;
  return new;
end $$;
drop trigger if exists stores_limit on public.stores;
create trigger stores_limit before insert on public.stores for each row when (new.platform <> 'csv') execute function public.check_plan_limit('integrations');
drop trigger if exists members_limit on public.workspace_members;
create trigger members_limit before insert on public.workspace_members for each row execute function public.check_plan_limit('members');
