-- Product variations and attributes from the store.
alter table public.products add column if not exists type text, add column if not exists attributes text;
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  store_id uuid not null,
  product_id uuid not null,
  source_id text not null,
  name text not null default '',
  attributes text,
  sku text,
  price numeric(14,2),
  stock_quantity integer,
  unique (store_id, source_id),
  foreign key (workspace_id, product_id) references public.products (workspace_id, id) on delete cascade,
  foreign key (workspace_id, store_id) references public.stores (workspace_id, id) on delete cascade
);
alter table public.product_variants enable row level security;
create policy product_variants_select on public.product_variants for select to authenticated using (public.is_ws_member(workspace_id));
revoke insert, update, delete on public.product_variants from anon, authenticated;
grant select on public.product_variants to authenticated;
grant select, insert, update, delete on public.product_variants to service_role;
