-- Expenses and a simple profit and loss summary.
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  spent_on date not null default current_date,
  category text not null check (char_length(category) between 1 and 80),
  note text not null default '',
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'BDT' check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now()
);
create index if not exists expenses_ws_date_idx on public.expenses (workspace_id, spent_on desc);
alter table public.expenses enable row level security;
create policy expenses_all on public.expenses for all to authenticated using (public.can_write_ws(workspace_id)) with check (public.can_write_ws(workspace_id));
grant select, insert, update, delete on public.expenses to authenticated, service_role;

alter table public.invoices add column if not exists paid_on date;
create or replace function public.set_invoice_paid_on() returns trigger language plpgsql as $$
begin
  new.paid_on := case when new.status = 'paid' then coalesce(new.paid_on, current_date) end;
  return new;
end $$;
drop trigger if exists invoices_paid_on on public.invoices;
create trigger invoices_paid_on before insert or update on public.invoices for each row execute function public.set_invoice_paid_on();

-- Per currency, never converted or mixed. Store sales and paid invoices are kept apart.
create or replace function public.profit_summary(p_ws uuid, p_from date, p_to date)
returns table (currency text, store_revenue numeric, invoice_revenue numeric, expenses numeric)
language sql stable security invoker set search_path = public as $$
  select x.currency, sum(x.s), sum(x.i), sum(x.e) from (
    select o.currency, o.total - o.refunded_total as s, 0::numeric as i, 0::numeric as e from orders o
      where o.workspace_id = p_ws and o.status in ('processing','completed') and (o.ordered_at at time zone 'UTC')::date between p_from and p_to
    union all
    select v.currency, 0, v.total, 0 from invoices v where v.workspace_id = p_ws and v.kind = 'invoice' and v.status = 'paid' and v.paid_on between p_from and p_to
    union all
    select c.currency, 0, 0, c.amount from expenses c where c.workspace_id = p_ws and c.spent_on between p_from and p_to
  ) x group by x.currency;
$$;
grant execute on function public.profit_summary(uuid, date, date) to authenticated;
