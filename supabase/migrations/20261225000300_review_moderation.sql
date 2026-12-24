-- AI review moderation. moderation_status stays the store's own status; "decision" is ours, so a re-sync cannot undo it.
alter table public.reviews
  add column if not exists ai_label text, add column if not exists ai_confidence numeric(4,3),
  add column if not exists ai_risk text check (ai_risk in ('low','medium','high')),
  add column if not exists ai_explanation text, add column if not exists ai_evidence text,
  add column if not exists analyzed_at timestamptz, add column if not exists needs_review boolean not null default false,
  add column if not exists decision text check (decision in ('approved','hidden','quarantined'));

create table if not exists public.moderation_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  auto_quarantine boolean not null default false,
  threshold numeric(3,2) not null default 0.90 check (threshold between 0.5 and 1)
);
create table if not exists public.moderation_log (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  review_id uuid not null,
  actor_id uuid references auth.users (id) on delete set null default auth.uid(),
  actor text not null check (actor in ('ai','admin')),
  action text not null,
  detail text,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, review_id) references public.reviews (workspace_id, id) on delete cascade
);
alter table public.moderation_settings enable row level security;
alter table public.moderation_log enable row level security;
create policy moderation_settings_select on public.moderation_settings for select to authenticated using (public.is_ws_member(workspace_id));
create policy moderation_settings_write on public.moderation_settings for all to authenticated using (public.is_ws_admin(workspace_id)) with check (public.is_ws_admin(workspace_id));
-- The log can be added to and read, never edited or deleted by users.
create policy moderation_log_select on public.moderation_log for select to authenticated using (public.is_ws_member(workspace_id));
create policy moderation_log_insert on public.moderation_log for insert to authenticated with check (public.can_write_ws(workspace_id) and actor_id = auth.uid());
grant select, insert, update on public.moderation_settings to authenticated, service_role;
revoke update, delete on public.moderation_log from authenticated, anon;
grant select, insert on public.moderation_log to authenticated, service_role;
