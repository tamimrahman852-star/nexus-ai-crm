-- Webhook delivery log (also blocks repeats) and the resume point for scheduled sync.
alter table public.stores
  add column if not exists cursor_resource smallint not null default 0,
  add column if not exists cursor_page integer not null default 1,
  add column if not exists cycle_started_at timestamptz;
create table if not exists public.webhook_events (
  store_id uuid not null,
  workspace_id uuid not null,
  delivery_id text not null,
  topic text not null,
  ok boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (store_id, delivery_id),
  foreign key (workspace_id, store_id) references public.stores (workspace_id, id) on delete cascade
);
alter table public.webhook_events enable row level security;
create policy webhook_events_select on public.webhook_events for select to authenticated using (public.is_ws_admin(workspace_id));
revoke insert, update, delete on public.webhook_events from anon, authenticated;
grant select on public.webhook_events to authenticated;
grant select, insert, update, delete on public.webhook_events to service_role;
alter table public.stores add column if not exists last_attempt_at timestamptz;
