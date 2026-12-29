-- Private ticket attachments. The first folder of every file path is the workspace id.
do $$
begin
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('attachments', 'attachments', false, 5242880, array['image/png','image/jpeg','image/webp','application/pdf','text/plain','text/csv'])
  on conflict (id) do nothing;
end $$;

create or replace function public.attachment_workspace(p_name text) returns uuid language sql immutable set search_path = public as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(p_name, '/', 1)::uuid end;
$$;

drop policy if exists attachments_read on storage.objects;
drop policy if exists attachments_add on storage.objects;
drop policy if exists attachments_remove on storage.objects;
create policy attachments_read on storage.objects for select to authenticated using (bucket_id = 'attachments' and public.is_ws_member(public.attachment_workspace(name)));
create policy attachments_add on storage.objects for insert to authenticated with check (bucket_id = 'attachments' and public.can_write_ws(public.attachment_workspace(name)));
create policy attachments_remove on storage.objects for delete to authenticated using (bucket_id = 'attachments' and public.can_write_ws(public.attachment_workspace(name)));

-- Bytes used by one workspace.
create or replace function public.storage_used(p_ws uuid) returns bigint language sql stable security definer set search_path = public as $$
  select case when public.is_ws_member(p_ws) then
    (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects where bucket_id = 'attachments' and public.attachment_workspace(name) = p_ws)
  end;
$$;
revoke all on function public.storage_used(uuid) from public, anon;
grant execute on function public.storage_used(uuid) to authenticated;
