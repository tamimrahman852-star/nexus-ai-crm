-- The quotation prepared for a sales inquiry.
alter table public.sales_inquiries add column if not exists quote jsonb;
