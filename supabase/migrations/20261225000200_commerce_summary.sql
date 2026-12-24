-- Real-data totals for the Business page. Security invoker: row level security still applies.
-- Revenue counts 'processing' and 'completed' orders, kept separate per currency.
create or replace function public.commerce_summary(p_ws uuid, p_from timestamptz default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  with o as (
    select * from orders where workspace_id = p_ws and (p_from is null or ordered_at >= p_from)
  ), paid as (
    select * from o where status in ('processing','completed')
  )
  select jsonb_build_object(
    'orders', (select count(*) from o),
    'products', (select count(*) from products where workspace_id = p_ws),
    'customers', (select count(*) from store_customers where workspace_id = p_ws),
    'revenue', coalesce((select jsonb_agg(r) from (
      select currency, sum(total) as total, count(*) as orders, round(avg(total), 2) as average from paid group by currency order by sum(total) desc) r), '[]'),
    'daily', coalesce((select jsonb_agg(d order by d.day) from (
      select (ordered_at at time zone 'UTC')::date as day, currency, sum(total) as total from paid where ordered_at is not null group by 1, 2) d), '[]'),
    'top_products', coalesce((select jsonb_agg(t) from (
      select i.name, paid.currency, sum(i.quantity) as units, sum(i.total) as total
      from order_items i join paid on paid.id = i.order_id group by i.name, paid.currency order by sum(i.quantity) desc limit 10) t), '[]')
  );
$$;
grant execute on function public.commerce_summary(uuid, timestamptz) to authenticated;
