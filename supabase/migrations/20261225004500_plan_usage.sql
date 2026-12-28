-- How much of each plan allowance is used. Read only; nothing is blocked here. Security invoker: row level security applies.
create or replace function public.plan_usage(p_ws uuid)
returns table (kind text, used bigint, cap bigint)
language sql stable security invoker set search_path = public as $$
  with plan as (
    select p.limits from credit_status(p_ws) s join billing_plans p on p.key = s.plan
  ), u (kind, used) as (
    select 'integrations', (select count(*) from stores where workspace_id = p_ws and status <> 'disconnected' and platform <> 'csv')
    union all select 'members', (select count(*) from workspace_members where workspace_id = p_ws)
    union all select 'customers', (select count(*) from store_customers where workspace_id = p_ws)
    union all select 'orders', (select count(*) from orders where workspace_id = p_ws and ordered_at >= date_trunc('month', now(), 'UTC'))
    union all select 'comments', (select count(*) from reviews where workspace_id = p_ws and reviewed_at >= date_trunc('month', now(), 'UTC'))
      + (select count(*) from social_comments where workspace_id = p_ws and created_at >= date_trunc('month', now(), 'UTC'))
  )
  select u.kind, u.used, (plan.limits->>u.kind)::bigint
    + coalesce((select sum(a.quantity) from addon_purchases a where a.workspace_id = p_ws and a.kind = u.kind and a.until > now()), 0)
  from u cross join plan;
$$;
grant execute on function public.plan_usage(uuid) to authenticated;
