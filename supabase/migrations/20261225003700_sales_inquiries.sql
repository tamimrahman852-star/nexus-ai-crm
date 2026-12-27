-- Custom plan inquiries from the public form. Only the server can read or write them.
create table if not exists public.sales_inquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null, business text not null, email text not null,
  details jsonb not null default '{}',
  status text not null default 'new' check (status in ('new','under_review','contacted','negotiating','quotation_sent','accepted','active','rejected','expired','cancelled')),
  note text not null default ''
);
create index if not exists sales_inquiries_date_idx on public.sales_inquiries (created_at desc);
alter table public.sales_inquiries enable row level security;
revoke all on public.sales_inquiries from anon, authenticated;
grant select, insert, update on public.sales_inquiries to service_role;
