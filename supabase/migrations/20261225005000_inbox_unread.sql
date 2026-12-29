-- When a team member marked a conversation as read.
alter table public.social_comments add column if not exists read_at timestamptz;
grant update (read_at) on public.social_comments to authenticated;
