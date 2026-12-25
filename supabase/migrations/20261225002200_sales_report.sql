-- Filtered sales report. Security invoker: row level security applies. Money stays per currency; dates are UTC.
create or replace function public.sales_report(p_ws uuid, p_from date, p_to date, p_store uuid default null, p_country text default null)
returns table (dimension text, label text, currency text, orders bigint, units bigint, revenue numeric)
language sql stable security invoker set search_path = public as $$
  with o as (
    select o.id, o.currency, o.total - o.refunded_total as net, (o.ordered_at at time zone 'UTC')::date as day, s.name as store, coalesce(c.country, 'unknown') as country
    from orders o join stores s on s.id = o.store_id left join store_customers c on c.id = o.customer_id
    where o.workspace_id = p_ws and o.status in ('processing','completed') and (o.ordered_at at time zone 'UTC')::date between p_from and p_to
      and (p_store is null or o.store_id = p_store) and (p_country is null or c.country = p_country)
  ), l as (
    select o.id, o.currency, i.name, coalesce(p.categories, 'uncategorised') as category, i.quantity, i.total
    from o join order_items i on i.order_id = o.id left join products p on p.id = i.product_id
  )
  select 'day', day::text, currency, count(*), null::bigint, sum(net) from o group by 2, 3
  union all select 'store', store, currency, count(*), null, sum(net) from o group by 2, 3
  union all select 'country', country, currency, count(*), null, sum(net) from o group by 2, 3
  -- Product and category figures are line totals, so refunds are not taken off them.
  union all select 'product', name, currency, count(distinct id), sum(quantity), sum(total) from l group by 2, 3
  union all select 'category', category, currency, count(distinct id), sum(quantity), sum(total) from l group by 2, 3;
$$;
grant execute on function public.sales_report(uuid, date, date, uuid, text) to authenticated;
