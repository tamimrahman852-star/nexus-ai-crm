-- Figures and actions for the platform owner. Only the server (service role) can use any of this.
create table if not exists public.platform_expenses (
  id uuid primary key default gen_random_uuid(),
  spent_on date not null default current_date,
  category text not null check (char_length(category) between 1 and 60),
  amount_usd numeric(12,2) not null check (amount_usd > 0)
);
alter table public.platform_expenses enable row level security;
revoke all on public.platform_expenses from anon, authenticated;
grant select, insert, delete on public.platform_expenses to service_role;

create or replace function public.platform_summary(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'revenue_usd', (select coalesce(sum(price_usd), 0) from billing_payments where status = 'paid' and paid_at::date between p_from and p_to),
    'payments', (select count(*) from billing_payments where status = 'paid' and paid_at::date between p_from and p_to),
    'mrr_usd', (select coalesce(round(sum(usd_per_day) * 30, 2), 0) from billing_subscriptions where paid_until > now()),
    'paid_workspaces', (select count(*) from billing_subscriptions where paid_until > now() and plan_key is not null),
    'workspaces', (select count(*) from workspaces),
    'input_tokens', (select coalesce(sum(input_tokens), 0) from ai_requests where created_at::date between p_from and p_to),
    'output_tokens', (select coalesce(sum(output_tokens), 0) from ai_requests where created_at::date between p_from and p_to),
    'expenses_usd', (select coalesce(sum(amount_usd), 0) from platform_expenses where spent_on between p_from and p_to));
$$;

-- Gives the workspace owned by this email a plan for some days, for custom deals and manual payments.
create or replace function public.grant_plan(p_email text, p_plan text, p_days int)
returns boolean language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  select m.workspace_id into ws from auth.users u join workspace_members m on m.user_id = u.id and m.role = 'owner'
    where lower(u.email) = lower(p_email) order by m.workspace_id limit 1;
  if ws is null then return false; end if;
  insert into billing_subscriptions (workspace_id, plan, plan_key, usd_per_day, paid_until, started_at)
  values (ws, 'granted', p_plan, 0, now() + make_interval(days => p_days), now())
  on conflict (workspace_id) do update set plan = 'granted', plan_key = excluded.plan_key, usd_per_day = 0, paid_until = excluded.paid_until, started_at = now();
  return true;
end $$;
revoke all on function public.platform_summary(date, date) from public, anon, authenticated;
revoke all on function public.grant_plan(text, text, int) from public, anon, authenticated;
grant execute on function public.platform_summary(date, date), public.grant_plan(text, text, int) to service_role;
grant select on public.ai_requests, public.workspaces to service_role;
