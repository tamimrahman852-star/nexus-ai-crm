-- AI provider and model chosen by the platform owner. Empty means use the environment variables. Keys are never stored here.
alter table public.platform_settings
  add column if not exists ai_provider text not null default '' check (ai_provider in ('','gemini','openai')),
  add column if not exists ai_model text not null default '' check (ai_model ~ '^[A-Za-z0-9._-]{0,80}$'),
  add column if not exists ai_small_model text not null default '' check (ai_small_model ~ '^[A-Za-z0-9._-]{0,80}$');
