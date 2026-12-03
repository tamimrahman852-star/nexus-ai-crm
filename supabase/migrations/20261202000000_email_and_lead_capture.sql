-- ═══════════════════════════════════════════════════════════════
-- Sent email (with open/click tracking and delivery status), a suppression list,
-- and public lead-capture forms.
--
-- Anything that must run for anonymous visitors or provider webhooks (tracking pixels, delivery
-- events, form submissions) is a SECURITY DEFINER function that only the server-side service role
-- may call. The app's server routes validate the request first; the database never trusts the browser.
-- ═══════════════════════════════════════════════════════════════

-- ─── emails ─────────────────────────────────────────────────────
create table if not exists public.emails (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  lead_id         uuid references public.leads (id) on delete set null,
  sent_by         uuid references auth.users (id) on delete set null default auth.uid(),
  to_email        text not null check (char_length(to_email) between 3 and 320),
  subject         text not null check (char_length(subject) between 1 and 200),
  body            text not null check (char_length(body) between 1 and 10000),
  status          text not null default 'queued' check (status in ('queued', 'sent', 'delivered', 'bounced', 'complained', 'failed')),
  provider_id     text,
  error           text,
  track_token     uuid not null unique default gen_random_uuid(),
  tracking        boolean not null default false,
  opened_count    integer not null default 0,
  first_opened_at timestamptz,
  last_opened_at  timestamptz,
  click_count     integer not null default 0,
  first_clicked_at timestamptz,
  sent_at         timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists emails_ws_idx       on public.emails (workspace_id, created_at desc);
create index if not exists emails_lead_idx     on public.emails (lead_id, created_at desc);
create index if not exists emails_provider_idx on public.emails (provider_id) where provider_id is not null;

create table if not exists public.email_events (
  id           uuid primary key default gen_random_uuid(),
  email_id     uuid not null references public.emails (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  type         text not null check (type in ('open', 'click', 'delivered', 'bounced', 'complained', 'failed')),
  url          text,
  user_agent   text,
  created_at   timestamptz not null default now()
);
create index if not exists email_events_email_idx on public.email_events (email_id, created_at desc);

-- Addresses that bounced or complained. The app refuses to send to them again.
create table if not exists public.email_suppressions (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email        text not null,
  reason       text not null,
  created_at   timestamptz not null default now(),
  primary key (workspace_id, email)
);

-- ─── capture_forms ──────────────────────────────────────────────
create table if not exists public.capture_forms (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 80),
  public_key       text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  is_active        boolean not null default true,
  success_message  text not null default 'Thanks! We will be in touch shortly.' check (char_length(success_message) <= 300),
  source           lead_source not null default 'Website',
  default_priority lead_priority not null default 'Medium',
  assign_to        uuid references auth.users (id) on delete set null,
  submissions      integer not null default 0,
  window_started_at timestamptz,
  window_count     integer not null default 0,
  created_by       uuid references auth.users (id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now()
);
create index if not exists capture_forms_ws_idx on public.capture_forms (workspace_id);

do $$
declare t text;
begin
  foreach t in array array['emails', 'capture_forms'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_keep_workspace', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.prevent_workspace_change()', t || '_keep_workspace', t);
  end loop;
end $$;

-- ─── Row Level Security ─────────────────────────────────────────
alter table public.emails             enable row level security;
alter table public.email_events       enable row level security;
alter table public.email_suppressions enable row level security;
alter table public.capture_forms      enable row level security;

do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname from pg_policies
     where schemaname = 'public' and tablename in ('emails', 'email_events', 'email_suppressions', 'capture_forms')
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

create policy emails_select on public.emails for select to authenticated using (public.is_ws_member(workspace_id));
create policy emails_insert on public.emails for insert to authenticated with check (
  public.can_write_ws(workspace_id) and sent_by = auth.uid()
  and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id and l.workspace_id = emails.workspace_id))
);
create policy emails_update on public.emails for update to authenticated
  using (public.can_write_ws(workspace_id) and sent_by = auth.uid())
  with check (public.can_write_ws(workspace_id) and sent_by = auth.uid());
create policy emails_delete on public.emails for delete to authenticated using (public.is_ws_admin(workspace_id));

create policy email_events_select on public.email_events for select to authenticated using (public.is_ws_member(workspace_id));

create policy suppressions_select on public.email_suppressions for select to authenticated using (public.can_write_ws(workspace_id));
create policy suppressions_delete on public.email_suppressions for delete to authenticated using (public.is_ws_admin(workspace_id));

create policy forms_select on public.capture_forms for select to authenticated using (public.is_ws_admin(workspace_id));
create policy forms_insert on public.capture_forms for insert to authenticated
  with check (public.is_ws_admin(workspace_id) and created_by = auth.uid()
              and (assign_to is null or public.is_member_of(workspace_id, assign_to)));
create policy forms_update on public.capture_forms for update to authenticated
  using (public.is_ws_admin(workspace_id))
  with check (public.is_ws_admin(workspace_id) and (assign_to is null or public.is_member_of(workspace_id, assign_to)));
create policy forms_delete on public.capture_forms for delete to authenticated using (public.is_ws_admin(workspace_id));

-- ─── Audit: forms ───────────────────────────────────────────────
create or replace function public.audit_form_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.write_audit(new.workspace_id, 'form.created', 'form', new.id, 'Created the lead form "' || new.name || '"');
  else
    perform public.write_audit(old.workspace_id, 'form.deleted', 'form', old.id, 'Deleted the lead form "' || old.name || '"');
  end if;
  return null;
end;
$$;
drop trigger if exists forms_audit on public.capture_forms;
create trigger forms_audit after insert or delete on public.capture_forms for each row execute function public.audit_form_changes();

-- ═══════════════════════════════════════════════════════════════
-- Server-only functions (service role). Never callable by browsers.
-- ═══════════════════════════════════════════════════════════════

-- A public form (or inbound webhook) creates a lead.
create or replace function public.capture_lead(p_key text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  f public.capture_forms;
  v_name text;
  v_email text;
  v_phone text;
  v_company text;
  v_message text;
  v_contact text;
  v_lead uuid;
  v_existing uuid;
  v_assignee uuid;
  v_assignee_name text;
  v_score integer;
  v_window integer;
begin
  select * into f from public.capture_forms where public_key = p_key and is_active;
  if not found then
    raise exception 'This form is not available.' using errcode = 'P0002';
  end if;

  -- A simple fixed window per form, so one leaked key cannot flood a workspace.
  update public.capture_forms
     set window_count = case when window_started_at > now() - interval '1 minute' then window_count + 1 else 1 end,
         window_started_at = case when window_started_at > now() - interval '1 minute' then window_started_at else now() end
   where id = f.id
  returning window_count into v_window;
  if v_window > 60 then
    raise exception 'Too many submissions. Please try again in a minute.' using errcode = 'P0001';
  end if;

  v_name    := left(trim(regexp_replace(coalesce(p_payload ->> 'name', ''),    '[\x01-\x08\x0B\x0C\x0E-\x1F]', '', 'g')), 200);
  v_email   := left(lower(trim(coalesce(p_payload ->> 'email', ''))), 320);
  v_phone   := left(trim(regexp_replace(coalesce(p_payload ->> 'phone', ''),   '[\x01-\x08\x0B\x0C\x0E-\x1F]', '', 'g')), 60);
  v_company := left(trim(regexp_replace(coalesce(p_payload ->> 'company', ''), '[\x01-\x08\x0B\x0C\x0E-\x1F]', '', 'g')), 200);
  v_message := left(trim(regexp_replace(coalesce(p_payload ->> 'message', ''), '[\x01-\x08\x0B\x0C\x0E-\x1F]', '', 'g')), 2000);

  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Please enter a valid email address.' using errcode = 'P0001';
  end if;
  if v_name = '' and v_email = '' then
    raise exception 'Please enter your name or email address.' using errcode = 'P0001';
  end if;

  -- The same person submitting twice in a day updates the existing lead instead of duplicating it.
  if v_email <> '' then
    select id into v_existing from public.leads
     where workspace_id = f.workspace_id and lower(email) = v_email and created_at > now() - interval '24 hours'
     order by created_at desc limit 1;
    if v_existing is not null then
      insert into public.activities (workspace_id, owner_id, lead_id, type, title, description)
      values (f.workspace_id, null, v_existing, 'note', 'Submitted the form again',
              'Form "' || f.name || '"' || case when v_message <> '' then E':\n' || v_message else '' end);
      update public.leads set last_activity_at = now() where id = v_existing;
      return jsonb_build_object('lead_id', v_existing, 'duplicate', true, 'message', f.success_message);
    end if;
  end if;

  v_contact := coalesce(nullif(v_name, ''), nullif(split_part(v_email, '@', 1), ''), 'Unknown');
  v_company := coalesce(nullif(v_company, ''), v_contact);
  v_score := least(95, 40 + case when v_email <> '' then 8 else 0 end + case when v_phone <> '' then 5 else 0 end
                      + case when coalesce(p_payload ->> 'company', '') <> '' then 5 else 0 end
                      + case when v_message <> '' then 4 else 0 end);

  select m.user_id, p.full_name into v_assignee, v_assignee_name
    from public.workspace_members m join public.profiles p on p.user_id = m.user_id
   where m.workspace_id = f.workspace_id and m.user_id = f.assign_to and m.role <> 'viewer';

  insert into public.leads (workspace_id, owner_id, company, contact_name, contact_role, email, phone, website, industry, employees,
                            deal_value, stage, priority, source, ai_score, intent_signals, owner_name, assigned_to, notes)
  values (f.workspace_id, null, v_company, v_contact, '', v_email, v_phone, '', '', 0,
          0, 'New', f.default_priority, f.source, v_score, array['Submitted the "' || f.name || '" form'],
          coalesce(v_assignee_name, ''), v_assignee, v_message)
  returning id into v_lead;

  insert into public.activities (workspace_id, owner_id, lead_id, type, title, description)
  values (f.workspace_id, null, v_lead, 'note', 'Lead captured',
          'Submitted the "' || f.name || '" form.' || case when v_message <> '' then E'\n\n' || v_message else '' end);

  insert into public.notifications (workspace_id, owner_id, lead_id, title, body)
  select f.workspace_id, m.user_id, v_lead, 'New lead from ' || f.name, v_company || ' (' || v_contact || ')'
    from public.workspace_members m
   where m.workspace_id = f.workspace_id and m.role in ('owner', 'admin')
   limit 10;

  update public.capture_forms set submissions = submissions + 1 where id = f.id;
  return jsonb_build_object('lead_id', v_lead, 'duplicate', false, 'message', f.success_message);
end;
$$;

-- A tracking pixel load or a tracked link click.
create or replace function public.record_email_event(p_token uuid, p_type text, p_url text, p_user_agent text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare e public.emails;
begin
  if p_type not in ('open', 'click') then
    raise exception 'Unsupported event type.' using errcode = '22023';
  end if;
  select * into e from public.emails where track_token = p_token;
  if not found then return jsonb_build_object('recorded', false); end if;

  if p_type = 'open' then
    update public.emails set opened_count = opened_count + 1, first_opened_at = coalesce(first_opened_at, now()), last_opened_at = now() where id = e.id;
  else
    update public.emails set click_count = click_count + 1, first_clicked_at = coalesce(first_clicked_at, now()) where id = e.id;
  end if;
  insert into public.email_events (email_id, workspace_id, type, url, user_agent)
  values (e.id, e.workspace_id, p_type, left(p_url, 2000), left(p_user_agent, 300));
  return jsonb_build_object('recorded', true);
end;
$$;

-- A delivery event reported by the email provider.
create or replace function public.apply_email_delivery(p_provider_id text, p_event text, p_detail text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  e public.emails;
  v_status text;
begin
  v_status := case p_event
    when 'delivered'  then 'delivered'
    when 'bounced'    then 'bounced'
    when 'complained' then 'complained'
    when 'failed'     then 'failed'
    else null
  end;
  if v_status is null then
    raise exception 'Unsupported delivery event.' using errcode = '22023';
  end if;

  select * into e from public.emails where provider_id = p_provider_id;
  if not found then return jsonb_build_object('updated', false); end if;

  -- Never move a message backwards, for example from bounced back to delivered.
  if e.status in ('bounced', 'complained') and v_status = 'delivered' then
    return jsonb_build_object('updated', false);
  end if;

  update public.emails set status = v_status, error = case when v_status in ('bounced', 'complained', 'failed') then left(p_detail, 500) else error end where id = e.id;
  insert into public.email_events (email_id, workspace_id, type) values (e.id, e.workspace_id, v_status);

  if v_status in ('bounced', 'complained') then
    insert into public.email_suppressions (workspace_id, email, reason)
    values (e.workspace_id, lower(e.to_email), v_status) on conflict (workspace_id, email) do nothing;
    if e.lead_id is not null then
      insert into public.activities (workspace_id, owner_id, lead_id, type, title, description)
      values (e.workspace_id, null, e.lead_id, 'automation',
              case v_status when 'bounced' then 'Email bounced' else 'Marked as spam' end,
              'The email "' || e.subject || '" to ' || e.to_email || case v_status when 'bounced' then ' could not be delivered.' else ' was reported as spam. Do not email this address again.' end);
    end if;
  end if;
  return jsonb_build_object('updated', true, 'status', v_status);
end;
$$;

revoke all on function public.capture_lead(text, jsonb), public.record_email_event(uuid, text, text, text),
                       public.apply_email_delivery(text, text, text) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.capture_lead(text, jsonb), public.record_email_event(uuid, text, text, text),
                              public.apply_email_delivery(text, text, text) to service_role;
  end if;
end $$;

-- ─── Realtime ───────────────────────────────────────────────────
alter table public.emails replica identity full;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.emails;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
