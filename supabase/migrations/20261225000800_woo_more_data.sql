-- Order money breakdown, product categories, coupons, stock history and sync log.
alter table public.orders
  add column if not exists shipping_total numeric(14,2) not null default 0, add column if not exists tax_total numeric(14,2) not null default 0,
  add column if not exists discount_total numeric(14,2) not null default 0, add column if not exists refunded_total numeric(14,2) not null default 0,
  add column if not exists payment_method text;
alter table public.products add column if not exists categories text;

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  store_id uuid not null,
  source_id text not null,
  source_updated_at timestamptz,
  created_at timestamptz not null default now(),
  code text not null default '',
  discount_type text,
  amount numeric(14,2),
  usage_count integer not null default 0,
  expires_at timestamptz,
  unique (store_id, source_id),
  foreign key (workspace_id, store_id) references public.stores (workspace_id, id) on delete cascade
);
create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  product_id uuid not null,
  previous_quantity integer,
  quantity integer,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, product_id) references public.products (workspace_id, id) on delete cascade
);
create table if not exists public.sync_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  store_id uuid not null,
  ok boolean not null,
  message text not null,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, store_id) references public.stores (workspace_id, id) on delete cascade
);
create index if not exists sync_logs_store_idx on public.sync_logs (store_id, created_at desc);

create or replace function public.log_stock_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stock_quantity is distinct from old.stock_quantity then
    insert into inventory_movements (workspace_id, product_id, previous_quantity, quantity) values (new.workspace_id, new.id, old.stock_quantity, new.stock_quantity);
  end if;
  return new;
end $$;
drop trigger if exists products_stock_history on public.products;
create trigger products_stock_history after update of stock_quantity on public.products for each row execute function public.log_stock_change();

do $$
declare t text;
begin
  foreach t in array array['coupons','inventory_movements','sync_logs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_ws_member(workspace_id))', t || '_select', t);
    execute format('revoke insert, update, delete on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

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
      select currency, sum(total - refunded_total) as total, count(*) as orders, round(avg(total - refunded_total), 2) as average from paid group by currency order by sum(total - refunded_total) desc) r), '[]'),
    'daily', coalesce((select jsonb_agg(d order by d.day) from (
      select (ordered_at at time zone 'UTC')::date as day, currency, sum(total - refunded_total) as total from paid where ordered_at is not null group by 1, 2) d), '[]'),
    'top_products', coalesce((select jsonb_agg(t) from (
      select i.name, paid.currency, sum(i.quantity) as units, sum(i.total) as total
      from order_items i join paid on paid.id = i.order_id group by i.name, paid.currency order by sum(i.quantity) desc limit 10) t), '[]')
  );
$$;
grant execute on function public.commerce_summary(uuid, timestamptz) to authenticated;
