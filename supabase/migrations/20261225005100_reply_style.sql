-- Preferred reply language and ready-made wording the AI should follow.
alter table public.moderation_settings
  add column if not exists reply_language text not null default 'auto' check (reply_language in ('auto','bn','en')),
  add column if not exists reply_templates text not null default '' check (char_length(reply_templates) <= 4000);
