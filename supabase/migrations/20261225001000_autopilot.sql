-- Autopilot: opt-in settings, review replies, order confirmations and admin notifications.
alter table public.moderation_settings
  add column if not exists autopilot boolean not null default false, add column if not exists autopilot_since timestamptz,
  add column if not exists auto_reply boolean not null default false, add column if not exists auto_confirm boolean not null default false,
  add column if not exists confirm_limit numeric(14,2) not null default 5000,
  add column if not exists reply_tone text not null default 'friendly and polite';
alter table public.reviews add column if not exists reviewed_at timestamptz;
alter table public.orders add column if not exists confirmed_at timestamptz;
alter table public.store_secrets add column if not exists wp_encrypted text;
create table if not exists public.review_replies (
  review_id uuid primary key,
  workspace_id uuid not null,
  body text not null,
  status text not null check (status in ('pending','publishing','published','rejected','failed')),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, review_id) references public.reviews (workspace_id, id) on delete cascade
);
alter table public.review_replies enable row level security;
create policy review_replies_select on public.review_replies for select to authenticated using (public.is_ws_member(workspace_id));
revoke insert, update, delete on public.review_replies from anon, authenticated;
grant select on public.review_replies to authenticated;
grant select, insert, update, delete on public.review_replies to service_role;
-- Autopilot reports through the CRM's existing notifications.
grant select, insert on public.notifications to service_role;
grant select on public.workspace_members to service_role;
