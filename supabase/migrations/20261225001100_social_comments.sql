-- Connected Facebook Pages (token encrypted, server only) and the comments received from them.
create table if not exists public.social_pages (
  page_id text primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  encrypted text not null
);
create table if not exists public.social_comments (
  comment_id text primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  page_id text not null,
  message text not null,
  reply text,
  status text not null default 'new' check (status in ('new','pending','sending','replied','hidden','rejected','failed')),
  created_at timestamptz not null default now()
);
alter table public.social_pages enable row level security;
alter table public.social_comments enable row level security;
create policy social_comments_select on public.social_comments for select to authenticated using (public.is_ws_member(workspace_id));
revoke all on public.social_pages from anon, authenticated;
revoke insert, update, delete on public.social_comments from anon, authenticated;
grant select on public.social_comments to authenticated;
grant select, insert, update, delete on public.social_pages, public.social_comments to service_role;
