-- One private receiving address per workspace; support mail forwarded there appears in the inbox.
create table if not exists public.email_inboxes (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  local text not null unique default ('in-' || replace(gen_random_uuid()::text, '-', ''))
);
alter table public.email_inboxes enable row level security;
create policy email_inboxes_select on public.email_inboxes for select to authenticated using (public.is_ws_admin(workspace_id));
create policy email_inboxes_insert on public.email_inboxes for insert to authenticated with check (public.is_ws_admin(workspace_id));
revoke all on public.email_inboxes from anon, authenticated;
grant select on public.email_inboxes to authenticated, service_role;
-- Only the workspace id may be supplied, so nobody can choose or take an address.
grant insert (workspace_id) on public.email_inboxes to authenticated;
