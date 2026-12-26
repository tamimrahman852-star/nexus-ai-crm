-- Orders to suppliers. One product per order; receiving adds to a warehouse and can record the cost as an expense.
create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  supplier_id uuid,
  product_id uuid not null,
  warehouse_id uuid,
  quantity int not null check (quantity > 0),
  unit_cost numeric(14,2) not null default 0 check (unit_cost >= 0),
  currency text not null default 'BDT' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'ordered' check (status in ('ordered','received','cancelled')),
  ordered_on date not null default current_date,
  received_on date,
  foreign key (workspace_id, supplier_id) references public.suppliers (workspace_id, id) on delete set null (supplier_id),
  foreign key (workspace_id, product_id) references public.products (workspace_id, id) on delete cascade,
  foreign key (workspace_id, warehouse_id) references public.warehouses (workspace_id, id) on delete set null (warehouse_id)
);
alter table public.purchase_orders enable row level security;
create policy purchase_orders_select on public.purchase_orders for select to authenticated using (public.is_ws_member(workspace_id));
create policy purchase_orders_write on public.purchase_orders for all to authenticated using (public.can_write_ws(workspace_id)) with check (public.can_write_ws(workspace_id));
grant select, insert, update, delete on public.purchase_orders to authenticated, service_role;

-- All or nothing, and only once per order.
create or replace function public.receive_purchase(p_id uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare po purchase_orders;
begin
  update purchase_orders set status = 'received', received_on = current_date where id = p_id and status = 'ordered' returning * into po;
  if not found then raise exception 'This order was already handled.'; end if;
  if po.warehouse_id is not null then
    insert into warehouse_stock (workspace_id, warehouse_id, product_id, quantity) values (po.workspace_id, po.warehouse_id, po.product_id, po.quantity)
      on conflict (warehouse_id, product_id) do update set quantity = warehouse_stock.quantity + excluded.quantity;
  end if;
  if po.unit_cost > 0 then
    insert into expenses (workspace_id, category, note, amount, currency)
    values (po.workspace_id, 'product cost', 'Purchase order, ' || po.quantity || ' units', po.unit_cost * po.quantity, po.currency);
  end if;
end $$;
grant execute on function public.receive_purchase(uuid) to authenticated;
