create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source text not null,
  category text not null,
  message text not null,
  priority text not null default 'normal' check (priority in ('normal','high')),
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (workspace_id, source)
);
alter table public.support_tickets enable row level security;
create policy support_tickets_select on public.support_tickets for select to authenticated using (public.is_ws_member(workspace_id));
create policy support_tickets_update on public.support_tickets for update to authenticated using (public.can_write_ws(workspace_id)) with check (public.can_write_ws(workspace_id));
revoke insert, update, delete on public.support_tickets from anon, authenticated;
grant select on public.support_tickets to authenticated;
grant update (status, notes, priority, resolved_at) on public.support_tickets to authenticated;
grant select, insert, update on public.support_tickets to service_role;
alter table public.moderation_settings add column if not exists email_alerts boolean not null default false, add column if not exists last_alert_at timestamptz;
