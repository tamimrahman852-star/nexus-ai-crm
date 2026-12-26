alter table public.moderation_settings add column if not exists weekly_report boolean not null default false, add column if not exists last_report_on date;
grant execute on function public.sales_between(uuid, date, date) to service_role;
