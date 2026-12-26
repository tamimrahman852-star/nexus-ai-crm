-- Editable subscription plans (prices in USD) and AI credit limits. Null means custom.
create table if not exists public.billing_plans (
  key text primary key,
  name text not null,
  position int not null default 100,
  monthly_usd numeric(10,2) check (monthly_usd >= 0),
  yearly_usd numeric(10,2) check (yearly_usd >= 0),
  daily_credits int check (daily_credits >= 0),
  monthly_credits int check (monthly_credits >= 0),
  limits jsonb not null default '{}',
  enabled boolean not null default true
);
insert into public.billing_plans (key, name, position, monthly_usd, yearly_usd, daily_credits, monthly_credits, limits) values
  ('free','Free',0,0,0,10,100,jsonb_build_object('websites',1,'integrations',1,'members',1,'customers',100,'orders',50,'comments',100,'storage_mb',100)),
  ('starter','Starter',1,9,86,150,2000,jsonb_build_object('websites',1,'integrations',2,'members',2,'customers',1000,'orders',500,'comments',2000,'storage_mb',1024)),
  ('professional','Professional',2,29,278,500,7000,jsonb_build_object('websites',3,'integrations',5,'members',5,'customers',5000,'orders',2500,'comments',10000,'storage_mb',5120)),
  ('business','Business',3,79,758,1500,20000,jsonb_build_object('websites',10,'integrations',15,'members',15,'customers',25000,'orders',10000,'comments',50000,'storage_mb',20480)),
  ('advanced','Advanced',4,149,1430,3000,40000,jsonb_build_object('websites',25,'integrations',30,'members',30,'customers',50000,'orders',25000,'comments',100000,'storage_mb',51200)),
  ('enterprise','Enterprise',5,299,2870,6000,80000,jsonb_build_object('websites',50,'integrations',50,'members',75,'customers',100000,'orders',50000,'comments',250000,'storage_mb',102400)),
  ('enterprise_plus','Enterprise Plus',6,699,6710,15000,200000,jsonb_build_object('websites',100,'integrations',100,'members',150,'customers',500000,'orders',100000,'comments',500000,'storage_mb',256000)),
  ('custom','Custom Enterprise',7,null,null,null,null,jsonb_build_object('websites',null,'integrations',null,'members',null,'customers',null,'orders',null,'comments',null,'storage_mb',null))
on conflict (key) do nothing;

alter table public.billing_subscriptions add column if not exists plan_key text references public.billing_plans (key), add column if not exists started_at timestamptz not null default now();

create table if not exists public.credit_usage (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  day date not null,
  used int not null default 0 check (used >= 0),
  primary key (workspace_id, day)
);
alter table public.billing_plans enable row level security;
alter table public.credit_usage enable row level security;
create policy billing_plans_read on public.billing_plans for select to anon, authenticated using (enabled);
create policy credit_usage_select on public.credit_usage for select to authenticated using (public.is_ws_member(workspace_id));
revoke insert, update, delete on public.billing_plans, public.credit_usage from anon, authenticated;
grant select on public.billing_plans to anon, authenticated;
grant select on public.credit_usage to authenticated;
grant select, insert, update, delete on public.billing_plans, public.credit_usage to service_role;

-- Current plan, limits and use. The month runs from the subscription's anniversary; Free uses the calendar month. UTC.
create or replace function public.credit_status(p_ws uuid)
returns table (plan text, daily_limit int, monthly_limit int, daily_used bigint, monthly_used bigint)
language sql stable security invoker set search_path = public as $$
  with sub as (select coalesce(plan_key, 'free') as key, started_at from billing_subscriptions where workspace_id = p_ws and paid_until > now() and plan_key is not null),
  cur as (select key, started_at from sub union all select 'free', date_trunc('month', now()) where not exists (select 1 from sub)),
  span as (select key, (started_at + make_interval(months => (extract(year from age(now(), started_at)) * 12 + extract(month from age(now(), started_at)))::int))::date as since from cur)
  select p.key, p.daily_credits, p.monthly_credits,
    coalesce((select sum(used) from credit_usage u where u.workspace_id = p_ws and u.day = (now() at time zone 'UTC')::date), 0),
    coalesce((select sum(used) from credit_usage u where u.workspace_id = p_ws and u.day >= s.since), 0)
  from span s join billing_plans p on p.key = s.key;
$$;

-- Takes credits in one step so parallel requests cannot pass the limit together. A negative number gives credits back.
create or replace function public.consume_credits(p_ws uuid, p_credits int, p_enforce boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare s record;
begin
  perform pg_advisory_xact_lock(hashtext(p_ws::text));
  if p_enforce and p_credits > 0 then
    select * into s from credit_status(p_ws);
    if found and (s.daily_used + p_credits > s.daily_limit or s.monthly_used + p_credits > s.monthly_limit) then return false; end if;
  end if;
  insert into credit_usage (workspace_id, day, used) values (p_ws, (now() at time zone 'UTC')::date, greatest(p_credits, 0))
  on conflict (workspace_id, day) do update set used = greatest(credit_usage.used + p_credits, 0);
  return true;
end $$;
revoke all on function public.consume_credits(uuid, int, boolean) from public, anon, authenticated;
grant execute on function public.consume_credits(uuid, int, boolean) to service_role;
grant execute on function public.credit_status(uuid) to authenticated, service_role;
