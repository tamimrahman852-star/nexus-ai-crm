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
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  needs_action boolean not null default false,
  message text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_ws_idx on public.notifications (workspace_id, created_at desc);
alter table public.review_replies enable row level security;
alter table public.notifications enable row level security;
create policy review_replies_select on public.review_replies for select to authenticated using (public.is_ws_member(workspace_id));
create policy notifications_select on public.notifications for select to authenticated using (public.is_ws_admin(workspace_id));
create policy notifications_update on public.notifications for update to authenticated using (public.is_ws_admin(workspace_id)) with check (public.is_ws_admin(workspace_id));
revoke insert, update, delete on public.review_replies, public.notifications from anon, authenticated;
grant select on public.review_replies, public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, update, delete on public.review_replies, public.notifications to service_role;
