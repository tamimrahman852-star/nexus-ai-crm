-- Commerce foundation: connected stores and the data synced from them. Additive only.
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  platform text not null check (platform in ('woocommerce','shopify','custom','csv')),
  name text not null check (char_length(name) between 1 and 200),
  url text,
  status text not null default 'pending' check (status in ('pending','connected','error','disconnected')),
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique (workspace_id, id)
);

do $$
declare t text;
begin
  foreach t in array array['products','store_customers','orders','reviews'] loop
    execute format($f$
      create table if not exists public.%I (
        id uuid primary key default gen_random_uuid(),
        workspace_id uuid not null,
        store_id uuid not null,
        source_id text not null,
        source_updated_at timestamptz,
        created_at timestamptz not null default now(),
        unique (store_id, source_id),
        unique (workspace_id, id),
        foreign key (workspace_id, store_id) references public.stores (workspace_id, id) on delete cascade
      )$f$, t);
  end loop;
end $$;

alter table public.products
  add column name text not null default '', add column sku text,
  add column price numeric(14,2), add column sale_price numeric(14,2),
  add column stock_quantity integer, add column status text;
alter table public.store_customers
  add column full_name text not null default '', add column email text, add column phone text, add column country text;
alter table public.orders
  add column customer_id uuid, add column status text not null default 'pending', add column payment_status text,
  add column total numeric(14,2) not null default 0, add column currency text not null default 'USD',
  add column ordered_at timestamptz,
  add foreign key (workspace_id, customer_id) references public.store_customers (workspace_id, id);
alter table public.reviews
  add column product_id uuid, add column customer_id uuid,
  add column rating smallint check (rating between 0 and 5), add column content text not null default '',
  add column verified_purchase boolean,
  add column moderation_status text not null default 'pending' check (moderation_status in ('pending','approved','hidden','quarantined')),
  add foreign key (workspace_id, product_id) references public.products (workspace_id, id),
  add foreign key (workspace_id, customer_id) references public.store_customers (workspace_id, id);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  order_id uuid not null,
  product_id uuid,
  source_id text not null,
  name text not null default '',
  quantity integer not null default 1,
  total numeric(14,2) not null default 0,
  unique (order_id, source_id),
  foreign key (workspace_id, order_id) references public.orders (workspace_id, id) on delete cascade,
  foreign key (workspace_id, product_id) references public.products (workspace_id, id)
);

create index if not exists orders_ws_date_idx on public.orders (workspace_id, ordered_at desc);

do $$
declare t text;
begin
  foreach t in array array['stores','products','store_customers','orders','order_items','reviews'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_ws_member(workspace_id))', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.%I(workspace_id)) with check (public.%I(workspace_id))',
      t || '_write', t, case when t = 'stores' then 'is_ws_admin' else 'can_write_ws' end, case when t = 'stores' then 'is_ws_admin' else 'can_write_ws' end);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;
