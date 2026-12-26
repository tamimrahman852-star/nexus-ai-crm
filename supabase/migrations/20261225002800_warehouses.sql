-- Where stock physically sits. The store's total stock stays as it is; this records the split between warehouses.
create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  address text not null default '',
  unique (workspace_id, id)
);
create table if not exists public.warehouse_stock (
  workspace_id uuid not null,
  warehouse_id uuid not null,
  product_id uuid not null,
  quantity int not null default 0 check (quantity >= 0),
  primary key (warehouse_id, product_id),
  foreign key (workspace_id, warehouse_id) references public.warehouses (workspace_id, id) on delete cascade,
  foreign key (workspace_id, product_id) references public.products (workspace_id, id) on delete cascade
);
do $$
declare t text;
begin
  foreach t in array array['warehouses','warehouse_stock'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_ws_member(workspace_id))', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_write_ws(workspace_id)) with check (public.can_write_ws(workspace_id))', t || '_write', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;

-- Moves stock in one step: either both sides change or neither does.
create or replace function public.transfer_stock(p_ws uuid, p_product uuid, p_from uuid, p_to uuid, p_quantity int)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if p_quantity <= 0 or p_from = p_to then raise exception 'Choose two different warehouses and a quantity above 0.'; end if;
  update warehouse_stock set quantity = quantity - p_quantity
    where workspace_id = p_ws and warehouse_id = p_from and product_id = p_product and quantity >= p_quantity;
  if not found then raise exception 'Not enough stock in that warehouse.'; end if;
  insert into warehouse_stock (workspace_id, warehouse_id, product_id, quantity) values (p_ws, p_to, p_product, p_quantity)
    on conflict (warehouse_id, product_id) do update set quantity = warehouse_stock.quantity + excluded.quantity;
end $$;
grant execute on function public.transfer_stock(uuid, uuid, uuid, uuid, int) to authenticated;
