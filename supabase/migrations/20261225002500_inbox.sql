-- Team handling of conversations: assignment and private notes. Only these two columns are editable by members.
alter table public.social_comments
  add column if not exists assignee_id uuid references auth.users (id) on delete set null,
  add column if not exists note text not null default '';
create index if not exists social_comments_ws_date_idx on public.social_comments (workspace_id, created_at desc);
drop policy if exists social_comments_update on public.social_comments;
create policy social_comments_update on public.social_comments for update to authenticated using (public.can_write_ws(workspace_id)) with check (public.can_write_ws(workspace_id));
grant update (assignee_id, note) on public.social_comments to authenticated;
