-- ═══════════════════════════════════════════════════════════════
-- Team workspaces, roles, invites, audit log, and realtime.
--
-- Before this file every row belonged to one user. From now on every row belongs to a
-- workspace, and access is decided by the user's role in that workspace:
--   owner / admin : everything, including rules, members, invites, and the audit log
--   sales         : create and edit leads, tasks, and notes; run automations
--   viewer        : read only
-- Existing data is moved into a personal workspace owned by its previous owner.
-- ═══════════════════════════════════════════════════════════════

do $$ begin
  create type public.workspace_role as enum ('owner', 'admin', 'sales', 'viewer');
exception when duplicate_object then null; end $$;

-- ─── Core tables ────────────────────────────────────────────────
create table if not exists public.profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  full_name  text not null default '',
  email      text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.workspaces (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 80),
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         public.workspace_role not null,
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index if not exists workspace_members_user_idx on public.workspace_members (user_id);

create table if not exists public.workspace_invites (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email        text not null check (position('@' in email) > 1 and char_length(email) <= 320),
  role         public.workspace_role not null check (role in ('admin', 'sales', 'viewer')),
  token        uuid not null unique default gen_random_uuid(),
  invited_by   uuid references auth.users (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  accepted_at  timestamptz
);
create unique index if not exists workspace_invites_open_idx
  on public.workspace_invites (workspace_id, lower(email)) where accepted_at is null;

create table if not exists public.audit_log (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  actor_id     uuid references auth.users (id) on delete set null,
  actor_name   text not null default 'System',
  action       text not null,
  entity_type  text not null,
  entity_id    uuid,
  summary      text not null,
  created_at   timestamptz not null default now()
);
create index if not exists audit_log_ws_idx on public.audit_log (workspace_id, created_at desc);

-- ─── Profiles and a personal workspace for every user ───────────
insert into public.profiles (user_id, full_name, email)
select u.id,
       coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), nullif(split_part(coalesce(u.email, ''), '@', 1), ''), 'My'),
       coalesce(u.email, '')
  from auth.users u
on conflict (user_id) do nothing;

do $$
declare
  u record;
  v_ws uuid;
begin
  for u in
    select p.user_id, p.full_name from public.profiles p
     where not exists (select 1 from public.workspace_members m where m.user_id = p.user_id)
  loop
    insert into public.workspaces (name, created_by) values (u.full_name || '''s workspace', u.user_id) returning id into v_ws;
    insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, u.user_id, 'owner');
  end loop;
end $$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_ws uuid;
begin
  v_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'My');
  insert into public.profiles (user_id, full_name, email) values (new.id, v_name, coalesce(new.email, '')) on conflict (user_id) do nothing;
  insert into public.workspaces (name, created_by) values (v_name || '''s workspace', new.id) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, new.id, 'owner');
  return new;
end;
$$;

do $$
begin
  drop trigger if exists on_auth_user_created on auth.users;
  create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
exception when others then
  -- The app also calls ensure_personal_workspace() on sign-in, so a missing trigger is not fatal.
  raise notice 'Could not create the auth.users trigger: %', sqlerrm;
end $$;

-- ─── Move every data table into workspaces ──────────────────────
alter table public.leads            add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;
alter table public.activities       add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;
alter table public.automation_rules add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;
alter table public.tasks            add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;
alter table public.notifications    add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;
alter table public.automation_runs  add column if not exists workspace_id uuid references public.workspaces (id) on delete cascade;
alter table public.leads            add column if not exists assigned_to uuid references auth.users (id) on delete set null;

update public.leads l set workspace_id = (select m.workspace_id from public.workspace_members m where m.user_id = l.owner_id and m.role = 'owner' order by m.created_at limit 1) where l.workspace_id is null;
update public.activities a set workspace_id = (select workspace_id from public.leads where id = a.lead_id) where a.workspace_id is null;
update public.automation_rules r set workspace_id = (select m.workspace_id from public.workspace_members m where m.user_id = r.owner_id and m.role = 'owner' order by m.created_at limit 1) where r.workspace_id is null;
update public.tasks t set workspace_id = coalesce((select workspace_id from public.leads where id = t.lead_id), (select m.workspace_id from public.workspace_members m where m.user_id = t.owner_id and m.role = 'owner' order by m.created_at limit 1)) where t.workspace_id is null;
update public.notifications n set workspace_id = coalesce((select workspace_id from public.leads where id = n.lead_id), (select m.workspace_id from public.workspace_members m where m.user_id = n.owner_id and m.role = 'owner' order by m.created_at limit 1)) where n.workspace_id is null;
update public.automation_runs x set workspace_id = (select workspace_id from public.leads where id = x.lead_id) where x.workspace_id is null;

alter table public.leads            alter column workspace_id set not null;
alter table public.activities       alter column workspace_id set not null;
alter table public.automation_rules alter column workspace_id set not null;
alter table public.tasks            alter column workspace_id set not null;
alter table public.notifications    alter column workspace_id set not null;
alter table public.automation_runs  alter column workspace_id set not null;

-- Deleting a user must not delete shared team data, so creators become nullable and are cleared instead.
alter table public.leads            alter column owner_id drop not null;
alter table public.activities       alter column owner_id drop not null;
alter table public.automation_rules alter column owner_id drop not null;
alter table public.tasks            alter column owner_id drop not null;
alter table public.automation_runs  alter column owner_id drop not null;
alter table public.leads            drop constraint if exists leads_owner_id_fkey;
alter table public.activities       drop constraint if exists activities_owner_id_fkey;
alter table public.automation_rules drop constraint if exists automation_rules_owner_id_fkey;
alter table public.tasks            drop constraint if exists tasks_owner_id_fkey;
alter table public.automation_runs  drop constraint if exists automation_runs_owner_id_fkey;
alter table public.leads            add constraint leads_owner_id_fkey            foreign key (owner_id) references auth.users (id) on delete set null;
alter table public.activities       add constraint activities_owner_id_fkey       foreign key (owner_id) references auth.users (id) on delete set null;
alter table public.automation_rules add constraint automation_rules_owner_id_fkey foreign key (owner_id) references auth.users (id) on delete set null;
alter table public.tasks            add constraint tasks_owner_id_fkey            foreign key (owner_id) references auth.users (id) on delete set null;
alter table public.automation_runs  add constraint automation_runs_owner_id_fkey  foreign key (owner_id) references auth.users (id) on delete set null;

create index if not exists leads_ws_idx            on public.leads (workspace_id, stage);
create index if not exists leads_assigned_idx      on public.leads (workspace_id, assigned_to);
create index if not exists activities_ws_idx       on public.activities (workspace_id, created_at desc);
create index if not exists rules_ws_idx            on public.automation_rules (workspace_id, is_active);
create index if not exists tasks_ws_idx            on public.tasks (workspace_id, is_done, due_at);
create index if not exists notifications_ws_idx    on public.notifications (workspace_id, owner_id, is_read);
create index if not exists automation_runs_ws_idx  on public.automation_runs (workspace_id, created_at desc);

-- A row can never be moved to another workspace.
create or replace function public.prevent_workspace_change()
returns trigger
language plpgsql
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'workspace_id cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['leads', 'activities', 'automation_rules', 'tasks', 'notifications'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_keep_workspace', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.prevent_workspace_change()', t || '_keep_workspace', t);
  end loop;
end $$;

-- ─── Permission helpers (security definer so policies never recurse) ──
create or replace function public.workspace_role_of(p_ws uuid)
returns public.workspace_role language sql stable security definer set search_path = public as $$
  select role from public.workspace_members where workspace_id = p_ws and user_id = auth.uid()
$$;

create or replace function public.is_ws_member(p_ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspace_members where workspace_id = p_ws and user_id = auth.uid())
$$;

create or replace function public.can_write_ws(p_ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner', 'admin', 'sales') from public.workspace_members where workspace_id = p_ws and user_id = auth.uid()), false)
$$;

create or replace function public.is_ws_admin(p_ws uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('owner', 'admin') from public.workspace_members where workspace_id = p_ws and user_id = auth.uid()), false)
$$;

create or replace function public.is_member_of(p_ws uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workspace_members where workspace_id = p_ws and user_id = p_user)
$$;

revoke all on function public.workspace_role_of(uuid), public.is_ws_member(uuid), public.can_write_ws(uuid),
                       public.is_ws_admin(uuid), public.is_member_of(uuid, uuid) from public, anon;
grant execute on function public.workspace_role_of(uuid), public.is_ws_member(uuid), public.can_write_ws(uuid),
                          public.is_ws_admin(uuid), public.is_member_of(uuid, uuid) to authenticated;

-- ─── Row Level Security: replace the single-owner policies ──────
alter table public.profiles          enable row level security;
alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;
alter table public.audit_log         enable row level security;

do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname from pg_policies
     where schemaname = 'public'
       and tablename in ('leads', 'activities', 'automation_rules', 'tasks', 'notifications', 'automation_runs',
                         'profiles', 'workspaces', 'workspace_members', 'workspace_invites', 'audit_log')
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

-- leads
create policy leads_ws_select on public.leads for select to authenticated using (public.is_ws_member(workspace_id));
create policy leads_ws_insert on public.leads for insert to authenticated with check (
  public.can_write_ws(workspace_id) and owner_id = auth.uid()
  and (assigned_to is null or public.is_member_of(workspace_id, assigned_to))
);
create policy leads_ws_update on public.leads for update to authenticated
  using (public.can_write_ws(workspace_id))
  with check (public.can_write_ws(workspace_id) and (assigned_to is null or public.is_member_of(workspace_id, assigned_to)));
create policy leads_ws_delete on public.leads for delete to authenticated
  using (public.is_ws_admin(workspace_id) or (public.can_write_ws(workspace_id) and owner_id = auth.uid()));

-- activities
create policy activities_ws_select on public.activities for select to authenticated using (public.is_ws_member(workspace_id));
create policy activities_ws_insert on public.activities for insert to authenticated with check (
  public.can_write_ws(workspace_id) and owner_id = auth.uid()
  and exists (select 1 from public.leads l where l.id = lead_id and l.workspace_id = activities.workspace_id)
);
create policy activities_ws_update on public.activities for update to authenticated
  using (public.is_ws_admin(workspace_id) or (public.can_write_ws(workspace_id) and owner_id = auth.uid()))
  with check (public.is_ws_admin(workspace_id) or (public.can_write_ws(workspace_id) and owner_id = auth.uid()));
create policy activities_ws_delete on public.activities for delete to authenticated
  using (public.is_ws_admin(workspace_id) or (public.can_write_ws(workspace_id) and owner_id = auth.uid()));

-- tasks
create policy tasks_ws_select on public.tasks for select to authenticated using (public.is_ws_member(workspace_id));
create policy tasks_ws_insert on public.tasks for insert to authenticated with check (
  public.can_write_ws(workspace_id) and owner_id = auth.uid()
  and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id and l.workspace_id = tasks.workspace_id))
);
create policy tasks_ws_update on public.tasks for update to authenticated
  using (public.can_write_ws(workspace_id)) with check (public.can_write_ws(workspace_id));
create policy tasks_ws_delete on public.tasks for delete to authenticated using (public.can_write_ws(workspace_id));

-- automation rules: everyone reads, only admins change
create policy rules_ws_select on public.automation_rules for select to authenticated using (public.is_ws_member(workspace_id));
create policy rules_ws_insert on public.automation_rules for insert to authenticated
  with check (public.is_ws_admin(workspace_id) and owner_id = auth.uid());
create policy rules_ws_update on public.automation_rules for update to authenticated
  using (public.is_ws_admin(workspace_id)) with check (public.is_ws_admin(workspace_id));
create policy rules_ws_delete on public.automation_rules for delete to authenticated using (public.is_ws_admin(workspace_id));

-- automation history: read-only
create policy runs_ws_select on public.automation_runs for select to authenticated using (public.is_ws_member(workspace_id));

-- notifications belong to the person they were sent to
create policy notifications_ws_select on public.notifications for select to authenticated
  using (owner_id = auth.uid() and public.is_ws_member(workspace_id));
create policy notifications_ws_update on public.notifications for update to authenticated
  using (owner_id = auth.uid() and public.is_ws_member(workspace_id))
  with check (owner_id = auth.uid() and public.is_ws_member(workspace_id));
create policy notifications_ws_delete on public.notifications for delete to authenticated
  using (owner_id = auth.uid() and public.is_ws_member(workspace_id));

-- workspaces and membership (changes go through the functions below)
create policy workspaces_select on public.workspaces for select to authenticated using (public.is_ws_member(id));
create policy workspaces_update on public.workspaces for update to authenticated
  using (public.is_ws_admin(id)) with check (public.is_ws_admin(id));
create policy workspaces_delete on public.workspaces for delete to authenticated using (public.workspace_role_of(id) = 'owner');

create policy members_select on public.workspace_members for select to authenticated using (public.is_ws_member(workspace_id));

create policy profiles_select on public.profiles for select to authenticated using (
  user_id = auth.uid()
  or exists (
    select 1 from public.workspace_members mine
      join public.workspace_members theirs on theirs.workspace_id = mine.workspace_id
     where mine.user_id = auth.uid() and theirs.user_id = profiles.user_id
  )
);
create policy profiles_update on public.profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy invites_select on public.workspace_invites for select to authenticated using (public.is_ws_admin(workspace_id));
create policy invites_insert on public.workspace_invites for insert to authenticated
  with check (public.is_ws_admin(workspace_id) and invited_by = auth.uid());
create policy invites_delete on public.workspace_invites for delete to authenticated using (public.is_ws_admin(workspace_id));

create policy audit_select on public.audit_log for select to authenticated using (public.is_ws_admin(workspace_id));

-- ─── Audit log ──────────────────────────────────────────────────
create or replace function public.write_audit(p_ws uuid, p_action text, p_type text, p_entity uuid, p_summary text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- During a cascading workspace delete the workspace row is already gone, so skip.
  if not exists (select 1 from public.workspaces where id = p_ws) then
    return;
  end if;
  insert into public.audit_log (workspace_id, actor_id, actor_name, action, entity_type, entity_id, summary)
  values (p_ws, auth.uid(), coalesce((select full_name from public.profiles where user_id = auth.uid()), 'System'), p_action, p_type, p_entity, p_summary);
end;
$$;
revoke all on function public.write_audit(uuid, text, text, uuid, text) from public, anon, authenticated;

create or replace function public.audit_lead_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.write_audit(new.workspace_id, 'lead.created', 'lead', new.id, 'Created lead ' || new.company);
  elsif tg_op = 'DELETE' then
    perform public.write_audit(old.workspace_id, 'lead.deleted', 'lead', old.id, 'Deleted lead ' || old.company);
  else
    if new.stage is distinct from old.stage then
      perform public.write_audit(new.workspace_id, 'lead.stage_changed', 'lead', new.id,
        'Moved ' || new.company || ' from ' || old.stage || ' to ' || new.stage);
    end if;
    if new.assigned_to is distinct from old.assigned_to then
      perform public.write_audit(new.workspace_id, 'lead.assigned', 'lead', new.id,
        'Assigned ' || new.company || ' to ' || coalesce((select full_name from public.profiles where user_id = new.assigned_to), 'nobody'));
    end if;
  end if;
  return null;
end;
$$;
drop trigger if exists leads_audit on public.leads;
create trigger leads_audit after insert or update or delete on public.leads for each row execute function public.audit_lead_changes();

create or replace function public.audit_rule_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.write_audit(new.workspace_id, 'rule.created', 'rule', new.id, 'Created rule "' || new.name || '"');
  elsif tg_op = 'DELETE' then
    perform public.write_audit(old.workspace_id, 'rule.deleted', 'rule', old.id, 'Deleted rule "' || old.name || '"');
  elsif new.is_active is distinct from old.is_active then
    perform public.write_audit(new.workspace_id, 'rule.toggled', 'rule', new.id,
      'Turned rule "' || new.name || '" ' || case when new.is_active then 'on' else 'off' end);
  end if;
  return null;
end;
$$;
drop trigger if exists rules_audit on public.automation_rules;
create trigger rules_audit after insert or update or delete on public.automation_rules for each row execute function public.audit_rule_changes();

create or replace function public.audit_invite_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.write_audit(new.workspace_id, 'invite.created', 'invite', new.id, 'Invited ' || new.email || ' as ' || new.role);
  elsif old.accepted_at is null then
    perform public.write_audit(old.workspace_id, 'invite.revoked', 'invite', old.id, 'Revoked the invite for ' || old.email);
  end if;
  return null;
end;
$$;
drop trigger if exists invites_audit on public.workspace_invites;
create trigger invites_audit after insert or delete on public.workspace_invites for each row execute function public.audit_invite_changes();

-- ─── Workspace functions ────────────────────────────────────────
create or replace function public.create_workspace(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_ws uuid;
begin
  if auth.uid() is null then raise exception 'You must be signed in.' using errcode = '28000'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 80 then
    raise exception 'Give the workspace a name of 1 to 80 characters.' using errcode = '22023';
  end if;
  insert into public.workspaces (name, created_by) values (trim(p_name), auth.uid()) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, auth.uid(), 'owner');
  return v_ws;
end;
$$;

-- Safety net for accounts created before the trigger existed or when it could not be installed.
create or replace function public.ensure_personal_workspace()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ws uuid;
  v_name text;
begin
  if auth.uid() is null then raise exception 'You must be signed in.' using errcode = '28000'; end if;
  select workspace_id into v_ws from public.workspace_members where user_id = auth.uid() order by created_at limit 1;
  if v_ws is not null then return v_ws; end if;

  v_name := coalesce(nullif(trim(auth.jwt() -> 'user_metadata' ->> 'full_name'), ''), nullif(split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1), ''), 'My');
  insert into public.profiles (user_id, full_name, email)
  values (auth.uid(), v_name, coalesce(auth.jwt() ->> 'email', '')) on conflict (user_id) do nothing;
  insert into public.workspaces (name, created_by) values (v_name || '''s workspace', auth.uid()) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, auth.uid(), 'owner');
  return v_ws;
end;
$$;

create or replace function public.accept_workspace_invite(p_token uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  inv public.workspace_invites;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then raise exception 'Sign in to accept this invite.' using errcode = '28000'; end if;

  select * into inv from public.workspace_invites where token = p_token;
  if not found then raise exception 'This invite link is not valid.' using errcode = 'P0002'; end if;
  if inv.accepted_at is not null then raise exception 'This invite has already been used.' using errcode = 'P0001'; end if;
  if inv.expires_at < now() then raise exception 'This invite has expired. Ask for a new one.' using errcode = 'P0001'; end if;
  if lower(inv.email) <> v_email then
    raise exception 'This invite was sent to a different email address (%). Sign in with that address.', inv.email using errcode = '42501';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role) values (inv.workspace_id, auth.uid(), inv.role)
  on conflict (workspace_id, user_id) do nothing;
  update public.workspace_invites set accepted_at = now() where id = inv.id;
  perform public.write_audit(inv.workspace_id, 'member.joined', 'member', auth.uid(), 'Joined the workspace as ' || inv.role);
  return inv.workspace_id;
end;
$$;

create or replace function public.set_member_role(p_ws uuid, p_user uuid, p_role public.workspace_role)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller public.workspace_role := public.workspace_role_of(p_ws);
  v_target public.workspace_role;
begin
  if v_caller is null or v_caller not in ('owner', 'admin') then
    raise exception 'Only an owner or admin can change roles.' using errcode = '42501';
  end if;
  select role into v_target from public.workspace_members where workspace_id = p_ws and user_id = p_user;
  if v_target is null then raise exception 'That person is not in this workspace.' using errcode = 'P0002'; end if;
  if v_target = 'owner' or p_role = 'owner' then
    raise exception 'The owner role cannot be changed or given away here.' using errcode = '42501';
  end if;
  if v_caller = 'admin' and (v_target = 'admin' or p_role = 'admin') then
    raise exception 'Only the owner can change admins.' using errcode = '42501';
  end if;

  update public.workspace_members set role = p_role where workspace_id = p_ws and user_id = p_user;
  perform public.write_audit(p_ws, 'member.role_changed', 'member', p_user,
    'Changed ' || coalesce((select full_name from public.profiles where user_id = p_user), 'a member') || ' from ' || v_target || ' to ' || p_role);
end;
$$;

create or replace function public.remove_member(p_ws uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller public.workspace_role := public.workspace_role_of(p_ws);
  v_target public.workspace_role;
  v_name text;
begin
  if v_caller is null then raise exception 'You are not in this workspace.' using errcode = '42501'; end if;
  select role into v_target from public.workspace_members where workspace_id = p_ws and user_id = p_user;
  if v_target is null then raise exception 'That person is not in this workspace.' using errcode = 'P0002'; end if;
  if v_target = 'owner' then raise exception 'The owner cannot be removed. Delete the workspace instead.' using errcode = '42501'; end if;

  if p_user <> auth.uid() then
    if v_caller not in ('owner', 'admin') then raise exception 'Only an owner or admin can remove members.' using errcode = '42501'; end if;
    if v_caller = 'admin' and v_target = 'admin' then raise exception 'Only the owner can remove admins.' using errcode = '42501'; end if;
  end if;

  v_name := coalesce((select full_name from public.profiles where user_id = p_user), 'a member');
  delete from public.workspace_members where workspace_id = p_ws and user_id = p_user;
  update public.leads set assigned_to = null, owner_name = '' where workspace_id = p_ws and assigned_to = p_user;
  delete from public.notifications where workspace_id = p_ws and owner_id = p_user;
  perform public.write_audit(p_ws, case when p_user = auth.uid() then 'member.left' else 'member.removed' end, 'member', p_user,
    case when p_user = auth.uid() then v_name || ' left the workspace' else 'Removed ' || v_name || ' from the workspace' end);
end;
$$;

revoke all on function public.create_workspace(text), public.ensure_personal_workspace(), public.accept_workspace_invite(uuid),
                       public.set_member_role(uuid, uuid, public.workspace_role), public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.create_workspace(text), public.ensure_personal_workspace(), public.accept_workspace_invite(uuid),
                          public.set_member_role(uuid, uuid, public.workspace_role), public.remove_member(uuid, uuid) to authenticated;

-- ═══════════════════════════════════════════════════════════════
-- Automation engine, now per workspace, with a real "assign to the next rep"
-- ═══════════════════════════════════════════════════════════════
drop function if exists public.run_my_automations();
drop function if exists public.automation_run_owner(uuid);

create or replace function public.automation_run_workspace(p_ws uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  l record;
  v_key text;
  v_first text;
  v_why text;
  v_desc text;
  v_task_title text;
  v_recipient uuid;
  v_rep uuid;
  v_rep_name text;
  rule_fired integer;
  total_fired integer := 0;
begin
  for r in
    select * from public.automation_rules where workspace_id = p_ws and is_active order by created_at
  loop
    rule_fired := 0;

    if r.action_type::text not in ('draft_followup', 'flag_high_priority', 'notify_owner', 'create_task', 'assign_owner') then
      continue;
    end if;

    v_why := case r.trigger_type::text
      when 'idle_days'       then 'no contact for more than ' || coalesce(r.trigger_value, 3)::int || ' days'
      when 'deal_value_over' then 'deal value is over $' || coalesce(r.trigger_value, 0)::bigint
      when 'score_over'      then 'AI score is above ' || coalesce(r.trigger_value, 0)::int
      when 'new_lead'        then 'a new lead was created'
      when 'stage_entered'   then 'the lead entered Proposal Sent'
      else 'the rule matched'
    end;

    for l in
      select le.*
        from public.leads le
       where le.workspace_id = p_ws
         and le.stage::text not in ('Won', 'Lost')
         and (r.action_type::text <> 'assign_owner' or le.assigned_to is null)
         and case r.trigger_type::text
               when 'idle_days'       then le.last_activity_at < now() - make_interval(days => coalesce(r.trigger_value, 3)::int)
               when 'deal_value_over' then le.deal_value > coalesce(r.trigger_value, 0)
               when 'score_over'      then le.ai_score > coalesce(r.trigger_value, 0)
               when 'new_lead'        then le.stage::text = 'New' and le.created_at >= r.created_at
               when 'stage_entered'   then le.stage::text = 'Proposal Sent'
               else false
             end
    loop
      v_key := case r.trigger_type::text when 'idle_days' then l.last_activity_at::text else 'once' end;

      insert into public.automation_runs (workspace_id, owner_id, rule_id, lead_id, run_key, action_type)
      values (p_ws, r.owner_id, r.id, l.id, v_key, r.action_type)
      on conflict (rule_id, lead_id, run_key) do nothing;

      if not found then
        continue;
      end if;

      v_first := split_part(regexp_replace(l.contact_name, '^Dr\.\s*', ''), ' ', 1);

      if r.action_type::text = 'draft_followup' then
        v_desc := 'Hi ' || v_first || E',\n\nI wanted to follow up on ' || l.company ||
                  E'. Do you have 15 minutes this week to talk through next steps?\n\nBest regards,\n' ||
                  coalesce(nullif(l.owner_name, ''), 'The team');

      elsif r.action_type::text = 'flag_high_priority' then
        update public.leads set priority = 'High' where id = l.id and priority <> 'High';
        v_desc := 'Priority set to High because ' || v_why || '.';

      elsif r.action_type::text = 'notify_owner' then
        v_recipient := coalesce(
          case when l.assigned_to is not null and public.is_member_of(p_ws, l.assigned_to) then l.assigned_to end,
          case when l.owner_id is not null and public.is_member_of(p_ws, l.owner_id) then l.owner_id end,
          (select m.user_id from public.workspace_members m where m.workspace_id = p_ws and m.role = 'owner' order by m.created_at limit 1)
        );
        if v_recipient is not null then
          insert into public.notifications (workspace_id, owner_id, lead_id, rule_id, title, body)
          values (p_ws, v_recipient, l.id, r.id, r.name, l.company || ': ' || v_why || '.');
        end if;
        v_desc := 'Owner notified because ' || v_why || '.';

      elsif r.action_type::text = 'create_task' then
        v_task_title := 'Follow up with ' || l.contact_name || ' at ' || l.company;
        insert into public.tasks (workspace_id, owner_id, lead_id, title, notes, due_at, priority, created_by_rule)
        values (p_ws, null, l.id, v_task_title, 'Created by rule "' || r.name || '" because ' || v_why || '.',
                now() + interval '1 day', l.priority, r.id);
        v_desc := 'Task created: ' || v_task_title;

      else -- assign_owner: the rep with the fewest open leads gets the next one
        select m.user_id, p.full_name into v_rep, v_rep_name
          from public.workspace_members m
          join public.profiles p on p.user_id = m.user_id
         where m.workspace_id = p_ws and m.role in ('owner', 'admin', 'sales')
         order by (select count(*) from public.leads x
                    where x.workspace_id = p_ws and x.assigned_to = m.user_id and x.stage::text not in ('Won', 'Lost')),
                  m.user_id
         limit 1;
        if v_rep is null then
          v_desc := 'No available rep to assign.';
        else
          update public.leads set assigned_to = v_rep, owner_name = v_rep_name where id = l.id;
          insert into public.notifications (workspace_id, owner_id, lead_id, rule_id, title, body)
          values (p_ws, v_rep, l.id, r.id, 'New lead assigned to you', l.company || ' was assigned to you because ' || v_why || '.');
          v_desc := 'Assigned to ' || v_rep_name || ' because ' || v_why || '.';
        end if;
      end if;

      insert into public.activities (workspace_id, owner_id, lead_id, type, title, description)
      values (p_ws, null, l.id, 'automation', 'Automation: ' || r.name, v_desc);

      rule_fired := rule_fired + 1;
    end loop;

    if rule_fired > 0 then
      update public.automation_rules set runs_count = runs_count + rule_fired, last_run_at = now() where id = r.id;
      total_fired := total_fired + rule_fired;
    end if;
  end loop;

  return total_fired;
end;
$$;

create or replace function public.run_all_automations()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  w uuid;
  total integer := 0;
begin
  for w in select distinct workspace_id from public.automation_rules where is_active loop
    total := total + public.automation_run_workspace(w);
  end loop;
  return total;
end;
$$;

create or replace function public.run_my_automations(p_workspace uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to run automations.' using errcode = '28000';
  end if;
  if not public.can_write_ws(p_workspace) then
    raise exception 'You do not have permission to run automations in this workspace.' using errcode = '42501';
  end if;
  return public.automation_run_workspace(p_workspace);
end;
$$;

revoke all on function public.automation_run_workspace(uuid) from public, anon, authenticated;
revoke all on function public.run_all_automations()          from public, anon, authenticated;
revoke all on function public.run_my_automations(uuid)       from public, anon, authenticated;
grant execute on function public.run_my_automations(uuid) to authenticated;

-- ─── Realtime ───────────────────────────────────────────────────
-- Full replica identity lets delete events carry the workspace_id used by the client's filter.
alter table public.leads             replica identity full;
alter table public.activities        replica identity full;
alter table public.tasks             replica identity full;
alter table public.notifications     replica identity full;
alter table public.automation_rules  replica identity full;
alter table public.workspace_members replica identity full;

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['leads', 'activities', 'tasks', 'notifications', 'automation_rules', 'workspace_members'] loop
      begin
        execute format('alter publication supabase_realtime add table public.%I', t);
      exception when duplicate_object then null;
      end;
    end loop;
  else
    raise notice 'supabase_realtime publication not found. Realtime updates are skipped; the app still refreshes on a timer.';
  end if;
end $$;
