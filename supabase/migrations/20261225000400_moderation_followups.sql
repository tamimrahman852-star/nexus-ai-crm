-- Opt-in write-back of admin decisions to the store, and the store's status from before we first changed it.
alter table public.moderation_settings add column if not exists sync_to_store boolean not null default false;
alter table public.reviews add column if not exists original_status text;
