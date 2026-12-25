-- Sales per currency for any date range (UTC), used for custom ranges and comparison with the period before.
create or replace function public.sales_between(p_ws uuid, p_from date, p_to date)
returns table (currency text, revenue numeric, orders bigint)
language sql stable security invoker set search_path = public as $$
  select o.currency, sum(o.total - o.refunded_total), count(*) from orders o
  where o.workspace_id = p_ws and o.status in ('processing','completed') and (o.ordered_at at time zone 'UTC')::date between p_from and p_to
  group by o.currency;
$$;
grant execute on function public.sales_between(uuid, date, date) to authenticated;
