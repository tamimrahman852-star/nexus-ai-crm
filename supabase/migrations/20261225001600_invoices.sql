-- Invoices and quotations created inside NexusAI (separate from payments imported from stores).
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('invoice','quotation')),
  number text not null,
  customer_name text not null check (char_length(customer_name) between 1 and 200),
  customer_email text,
  items jsonb not null default '[]',
  tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  total numeric(14,2) not null default 0 check (total >= 0),
  currency text not null default 'BDT' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'draft' check (status in ('draft','sent','paid','void')),
  created_at timestamptz not null default now(),
  unique (workspace_id, number)
);
alter table public.invoices enable row level security;
create policy invoices_select on public.invoices for select to authenticated using (public.is_ws_member(workspace_id));
create policy invoices_insert on public.invoices for insert to authenticated with check (public.can_write_ws(workspace_id));
create policy invoices_update on public.invoices for update to authenticated using (public.can_write_ws(workspace_id)) with check (public.can_write_ws(workspace_id));
-- No deleting: a wrong document is marked void.
revoke delete on public.invoices from anon, authenticated;
grant select, insert, update on public.invoices to authenticated, service_role;
