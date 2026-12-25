-- Suppliers, per-product restock rules, and what needs reordering. Security invoker: row level security applies.
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  contact text not null default '',
  created_at timestamptz not null default now(),
  unique (workspace_id, id)
);
create table if not exists public.product_supply (
  product_id uuid primary key,
  workspace_id uuid not null,
  supplier_id uuid,
  reorder_level int not null default 5 check (reorder_level >= 0),
  foreign key (workspace_id, product_id) references public.products (workspace_id, id) on delete cascade,
  foreign key (workspace_id, supplier_id) references public.suppliers (workspace_id, id) on delete set null (supplier_id)
);
do $$
declare t text;
begin
  foreach t in array array['suppliers','product_supply'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_ws_member(workspace_id))', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_write_ws(workspace_id)) with check (public.can_write_ws(workspace_id))', t || '_write', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;

-- Lowest stock first. sold_30d counts paid orders only.
create or replace function public.inventory_list(p_ws uuid, p_search text default '')
returns table (id uuid, name text, stock int, reorder_level int, supplier_id uuid, sold_30d bigint, platform text)
language sql stable security invoker set search_path = public as $$
  select p.id, p.name, p.stock_quantity, coalesce(r.reorder_level, 5), r.supplier_id,
    coalesce((select sum(i.quantity) from order_items i join orders o on o.id = i.order_id
      where i.product_id = p.id and o.status in ('processing','completed') and o.ordered_at >= now() - interval '30 days'), 0)::bigint,
    s.platform
  from products p join stores s on s.id = p.store_id left join product_supply r on r.product_id = p.id
  where p.workspace_id = p_ws and p.status is distinct from 'deleted' and (p_search = '' or strpos(lower(p.name), lower(p_search)) > 0)
  order by (p.stock_quantity - coalesce(r.reorder_level, 5)) asc nulls last, p.id
  limit 100;
$$;
grant execute on function public.inventory_list(uuid, text) to authenticated;
