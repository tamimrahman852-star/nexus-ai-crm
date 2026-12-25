-- Messenger, Instagram, WhatsApp and custom apps share the comment inbox.
alter table public.social_pages add column if not exists platform text not null default 'facebook' check (platform in ('facebook','instagram','whatsapp'));
alter table public.social_comments add column if not exists kind text not null default 'fb_comment', add column if not exists target text;
alter table public.moderation_settings add column if not exists business_info text not null default '' check (char_length(business_info) <= 4000);
