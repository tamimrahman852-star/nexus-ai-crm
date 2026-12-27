-- Which budget alerts were already sent, so each one goes out once per day or month.
alter table public.platform_settings add column if not exists alerted jsonb not null default '{}';
