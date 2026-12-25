-- A public id per workspace for the website chat box. It is not an API key and only allows chatting.
create table if not exists public.chat_widgets (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  public_id uuid not null unique default gen_random_uuid(),
  enabled boolean not null default true
);
alter table public.chat_widgets enable row level security;
create policy chat_widgets_select on public.chat_widgets for select to authenticated using (public.is_ws_member(workspace_id));
create policy chat_widgets_write on public.chat_widgets for all to authenticated using (public.is_ws_admin(workspace_id)) with check (public.is_ws_admin(workspace_id));
grant select, insert, update on public.chat_widgets to authenticated;
grant select on public.chat_widgets to service_role;
