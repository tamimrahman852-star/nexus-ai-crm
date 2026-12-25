alter table public.social_pages drop constraint if exists social_pages_platform_check;
alter table public.social_pages add constraint social_pages_platform_check check (platform in ('facebook','instagram','whatsapp','youtube'));
-- Comments older than the connection are left alone.
alter table public.social_pages add column if not exists since timestamptz not null default now();
