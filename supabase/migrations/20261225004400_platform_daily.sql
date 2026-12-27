-- Day by day money and AI use, and how many workspaces hold each paid plan. Server only.
create or replace function public.platform_daily(p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'days', (select coalesce(jsonb_agg(d order by d.day), '[]') from (
      select day, sum(revenue) as revenue, sum(input) as input, sum(output) as output, sum(expense) as expense from (
        select paid_at::date as day, price_usd as revenue, 0 as input, 0 as output, 0 as expense from billing_payments where status = 'paid' and paid_at::date between p_from and p_to
        union all select created_at::date, 0, input_tokens, output_tokens, 0 from ai_requests where created_at::date between p_from and p_to
        union all select spent_on, 0, 0, 0, amount_usd from platform_expenses where spent_on between p_from and p_to
      ) x group by day) d),
    'plans', (select coalesce(jsonb_agg(p), '[]') from (
      select plan_key as plan, count(*) as workspaces from billing_subscriptions where paid_until > now() and plan_key is not null group by plan_key order by 2 desc) p));
$$;
revoke all on function public.platform_daily(date, date) from public, anon, authenticated;
grant execute on function public.platform_daily(date, date) to service_role;
