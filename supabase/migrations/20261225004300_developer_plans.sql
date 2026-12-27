-- Separate subscriptions for the data API. One request costs one API credit, counted per calendar month (UTC).
create table if not exists public.developer_plans (
  key text primary key, name text not null, position int not null,
  monthly_usd numeric(10,2) not null, yearly_usd numeric(10,2) not null, monthly_requests int not null check (monthly_requests >= 0),
  enabled boolean not null default true
);
insert into public.developer_plans (key, name, position, monthly_usd, yearly_usd, monthly_requests) values
  ('dev_free','Developer Free',1,0,0,100), ('dev_starter','Developer Starter',2,19,182,4000), ('dev_pro','Developer Pro',3,59,566,15000),
  ('dev_business','Developer Business',4,149,1430,45000), ('dev_enterprise','Developer Enterprise',5,499,4790,150000)
on conflict do nothing;
create table if not exists public.developer_subscriptions (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  plan_key text not null references public.developer_plans (key), paid_until timestamptz not null
);
create table if not exists public.api_usage (
  workspace_id uuid not null references public.workspaces (id) on delete cascade, month date not null, requests int not null default 0,
  primary key (workspace_id, month)
);
alter table public.developer_plans enable row level security;
alter table public.developer_subscriptions enable row level security;
alter table public.api_usage enable row level security;
create policy developer_plans_read on public.developer_plans for select to authenticated using (enabled);
create policy developer_subscriptions_select on public.developer_subscriptions for select to authenticated using (public.is_ws_member(workspace_id));
create policy api_usage_select on public.api_usage for select to authenticated using (public.is_ws_member(workspace_id));
revoke insert, update, delete on public.developer_plans, public.developer_subscriptions, public.api_usage from anon, authenticated;
grant select on public.developer_plans, public.developer_subscriptions, public.api_usage to authenticated;
grant select on public.developer_plans, public.developer_subscriptions, public.api_usage to service_role;

alter table public.billing_payments add column if not exists dev_plan text references public.developer_plans (key), add column if not exists dev_cycle text;
alter table public.billing_payments drop constraint if exists billing_payments_plan_check;
alter table public.billing_payments add constraint billing_payments_plan_check check (plan in ('monthly','yearly','credits','addon','developer'));

-- Counts one API request. Refuses past the quota only while plan limits are switched on.
create or replace function public.api_hit(p_ws uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare cap int; used int; m date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  select p.monthly_requests into cap from developer_plans p where p.key = coalesce(
    (select s.plan_key from developer_subscriptions s where s.workspace_id = p_ws and s.paid_until > now()), 'dev_free');
  insert into api_usage (workspace_id, month) values (p_ws, m) on conflict do nothing;
  select requests into used from api_usage where workspace_id = p_ws and month = m for update;
  if (select enforce_limits from platform_settings) and used >= cap then return false; end if;
  update api_usage set requests = requests + 1 where workspace_id = p_ws and month = m;
  return true;
end $$;
revoke all on function public.api_hit(uuid) from public, anon, authenticated;
grant execute on function public.api_hit(uuid) to service_role;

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
  if p.plan = 'developer' then
    span := case when p.dev_cycle = 'yearly' then interval '1 year' else interval '1 month' end;
    insert into developer_subscriptions (workspace_id, plan_key, paid_until) values (p.workspace_id, p.dev_plan, now() + span)
    on conflict (workspace_id) do update set plan_key = excluded.plan_key,
      paid_until = case when developer_subscriptions.plan_key = excluded.plan_key then greatest(developer_subscriptions.paid_until, now()) + span else excluded.paid_until end;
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


create or replace function public.refund_payment(p_tran text)
returns boolean language plpgsql security definer set search_path = public as $$
declare p billing_payments;
begin
  update billing_payments set status = 'refunded' where tran_id = p_tran and status in ('paid','review') and paid_at is not null returning * into p;
  if not found then
    -- A payment held for review never gave anything, so it is only marked.
    update billing_payments set status = 'refunded' where tran_id = p_tran and status = 'review';
    return found;
  end if;
  perform pg_advisory_xact_lock(hashtext(p.workspace_id::text));
  if p.plan = 'developer' then
    update developer_subscriptions set paid_until = greatest(paid_until - case when p.dev_cycle = 'yearly' then interval '1 year' else interval '1 month' end, now())
    where workspace_id = p.workspace_id and plan_key = p.dev_plan;
  elsif p.plan = 'credits' then
    update credit_wallets set balance = greatest(balance - p.credits, 0) where workspace_id = p.workspace_id;
  elsif p.plan = 'addon' then
    delete from addon_purchases where id = (select id from addon_purchases where workspace_id = p.workspace_id and kind = p.addon and quantity = p.quantity order by until desc limit 1);
  else
    -- Removes the bought period, only while the same plan is still active.
    update billing_subscriptions set paid_until = greatest(paid_until - case when p.plan = 'yearly' then interval '1 year' else interval '1 month' end, now())
    where workspace_id = p.workspace_id and plan_key = p.plan_key;
  end if;
  return true;
end $$;
