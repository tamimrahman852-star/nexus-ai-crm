-- Customer 360 and product figures. Security invoker: row level security applies. Money is kept per currency.
create or replace function public.customer_insights(p_ws uuid, p_search text default '', p_limit int default 50)
returns table (id uuid, full_name text, email text, orders bigint, spent jsonb, last_order timestamptz, segment text)
language sql stable security invoker set search_path = public as $$
  with paid as (select * from orders where workspace_id = p_ws and status in ('processing','completed') and customer_id is not null),
  per as (select customer_id, currency, sum(total - refunded_total) as total, count(*) as n, max(ordered_at) as last from paid group by 1, 2),
  agg as (select customer_id, sum(n) as n, max(last) as last, jsonb_object_agg(currency, total) as spent from per group by 1)
  select c.id, c.full_name, c.email, coalesce(a.n, 0)::bigint, coalesce(a.spent, '{}'), a.last,
    case when a.n is null then 'no orders' when a.last < now() - interval '60 days' then 'at risk' when a.n > 1 then 'repeat' else 'new' end
  from store_customers c left join agg a on a.customer_id = c.id
  where c.workspace_id = p_ws and (p_search = '' or strpos(lower(c.full_name || ' ' || coalesce(c.email, '')), lower(p_search)) > 0)
  order by a.n desc nulls last, c.id limit least(p_limit, 200);
$$;
create or replace function public.product_insights(p_ws uuid, p_search text default '', p_limit int default 50)
returns table (id uuid, name text, stock int, units bigint, revenue jsonb, units_30d bigint, reviews bigint, rating numeric, negative bigint, complaints bigint)
language sql stable security invoker set search_path = public as $$
  with sold as (
    select i.product_id, o.currency, sum(i.quantity) as units, sum(i.total) as total,
      coalesce(sum(i.quantity) filter (where o.ordered_at >= now() - interval '30 days'), 0) as recent
    from order_items i join orders o on o.id = i.order_id
    where o.workspace_id = p_ws and o.status in ('processing','completed') and i.product_id is not null group by 1, 2),
  s as (select product_id, sum(units) as units, sum(recent) as recent, jsonb_object_agg(currency, total) as revenue from sold group by 1),
  r as (select product_id, count(*) as n, round(avg(rating), 1) as rating, count(*) filter (where rating <= 2) as negative,
      count(*) filter (where ai_label like '%complaint' or ai_label in ('refund_request','return_request')) as complaints
    from reviews where workspace_id = p_ws and product_id is not null group by 1)
  select p.id, p.name, p.stock_quantity, coalesce(s.units, 0)::bigint, coalesce(s.revenue, '{}'), coalesce(s.recent, 0)::bigint,
    coalesce(r.n, 0), r.rating, coalesce(r.negative, 0), coalesce(r.complaints, 0)
  from products p left join s on s.product_id = p.id left join r on r.product_id = p.id
  where p.workspace_id = p_ws and p.status is distinct from 'deleted' and (p_search = '' or strpos(lower(p.name), lower(p_search)) > 0)
  order by s.units desc nulls last, p.id limit least(p_limit, 200);
$$;
grant execute on function public.customer_insights(uuid, text, int), public.product_insights(uuid, text, int) to authenticated;
