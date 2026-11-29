-- ═══════════════════════════════════════════════════════════════
-- Tasks, notifications, and a real automation engine that runs inside PostgreSQL.
-- ═══════════════════════════════════════════════════════════════

-- ─── tasks ──────────────────────────────────────────────────────
create table if not exists public.tasks (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references auth.users (id) on delete cascade default auth.uid(),
  lead_id         uuid references public.leads (id) on delete cascade,
  title           text not null check (char_length(title) between 1 and 300),
  notes           text,
  due_at          timestamptz,
  priority        lead_priority not null default 'Medium',
  is_done         boolean not null default false,
  done_at         timestamptz,
  created_by_rule uuid references public.automation_rules (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists tasks_owner_open_idx on public.tasks (owner_id, is_done, due_at);
create index if not exists tasks_lead_idx       on public.tasks (lead_id);

drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- ─── notifications ──────────────────────────────────────────────
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references auth.users (id) on delete cascade default auth.uid(),
  lead_id    uuid references public.leads (id) on delete cascade,
  rule_id    uuid references public.automation_rules (id) on delete set null,
  title      text not null,
  body       text,
  is_read    boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_owner_idx on public.notifications (owner_id, is_read, created_at desc);

-- ─── automation_runs (history, and the guard that stops a rule firing twice) ──
create table if not exists public.automation_runs (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  rule_id     uuid not null references public.automation_rules (id) on delete cascade,
  lead_id     uuid not null references public.leads (id) on delete cascade,
  run_key     text not null,
  action_type automation_action not null,
  created_at  timestamptz not null default now(),
  unique (rule_id, lead_id, run_key)
);

create index if not exists automation_runs_owner_idx on public.automation_runs (owner_id, created_at desc);

-- ─── Row Level Security ─────────────────────────────────────────
alter table public.tasks           enable row level security;
alter table public.notifications   enable row level security;
alter table public.automation_runs enable row level security;

drop policy if exists "tasks_select_own" on public.tasks;
create policy "tasks_select_own" on public.tasks
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists "tasks_insert_own" on public.tasks;
create policy "tasks_insert_own" on public.tasks
  for insert to authenticated with check (
    owner_id = auth.uid()
    and (lead_id is null or exists (select 1 from public.leads l where l.id = lead_id and l.owner_id = auth.uid()))
  );

drop policy if exists "tasks_update_own" on public.tasks;
create policy "tasks_update_own" on public.tasks
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "tasks_delete_own" on public.tasks;
create policy "tasks_delete_own" on public.tasks
  for delete to authenticated using (owner_id = auth.uid());

-- Notifications are created by the automation engine; users can read, mark as read, and delete them.
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "notifications_delete_own" on public.notifications;
create policy "notifications_delete_own" on public.notifications
  for delete to authenticated using (owner_id = auth.uid());

-- Run history is read-only for users.
drop policy if exists "automation_runs_select_own" on public.automation_runs;
create policy "automation_runs_select_own" on public.automation_runs
  for select to authenticated using (owner_id = auth.uid());

-- ─── Automation-made activity must not count as real contact ────
-- Otherwise an "idle lead" rule would reset the idle clock every time it fires.
create or replace function public.touch_lead_last_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.type in ('automation', 'ai_insight') then
    return new;
  end if;
  update public.leads
     set last_activity_at = greatest(last_activity_at, new.created_at)
   where id = new.lead_id;
  return new;
end;
$$;

-- ═══════════════════════════════════════════════════════════════
-- The engine
-- For each ACTIVE rule of one owner, find the open leads that match, and for each lead that
-- has not been handled yet, perform the rule's action. automation_runs makes this idempotent:
-- the unique (rule_id, lead_id, run_key) means a rule never fires twice for the same situation.
-- ═══════════════════════════════════════════════════════════════
create or replace function public.automation_run_owner(p_owner uuid)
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
  rule_fired integer;
  total_fired integer := 0;
begin
  for r in
    select * from public.automation_rules
     where owner_id = p_owner and is_active
     order by created_at
  loop
    rule_fired := 0;

    -- Only actions the engine can really perform. Others are left alone instead of faking a run.
    if r.action_type::text not in ('draft_followup', 'flag_high_priority', 'notify_owner', 'create_task') then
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
       where le.owner_id = p_owner
         and le.stage::text not in ('Won', 'Lost')
         and case r.trigger_type::text
               when 'idle_days'       then le.last_activity_at < now() - make_interval(days => coalesce(r.trigger_value, 3)::int)
               when 'deal_value_over' then le.deal_value > coalesce(r.trigger_value, 0)
               when 'score_over'      then le.ai_score > coalesce(r.trigger_value, 0)
               when 'new_lead'        then le.stage::text = 'New' and le.created_at >= r.created_at
               when 'stage_entered'   then le.stage::text = 'Proposal Sent'
               else false
             end
    loop
      -- An idle lead can be nudged again after a real new contact and a new quiet spell; other triggers fire once per lead.
      v_key := case r.trigger_type::text when 'idle_days' then l.last_activity_at::text else 'once' end;

      insert into public.automation_runs (owner_id, rule_id, lead_id, run_key, action_type)
      values (p_owner, r.id, l.id, v_key, r.action_type)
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
        insert into public.notifications (owner_id, lead_id, rule_id, title, body)
        values (p_owner, l.id, r.id, r.name, l.company || ': ' || v_why || '.');
        v_desc := 'Owner notified because ' || v_why || '.';

      else -- create_task
        v_task_title := 'Follow up with ' || l.contact_name || ' at ' || l.company;
        insert into public.tasks (owner_id, lead_id, title, notes, due_at, priority, created_by_rule)
        values (p_owner, l.id, v_task_title, 'Created by rule "' || r.name || '" because ' || v_why || '.',
                now() + interval '1 day', l.priority, r.id);
        v_desc := 'Task created: ' || v_task_title;
      end if;

      insert into public.activities (owner_id, lead_id, type, title, description)
      values (p_owner, l.id, 'automation', 'Automation: ' || r.name, v_desc);

      rule_fired := rule_fired + 1;
    end loop;

    if rule_fired > 0 then
      update public.automation_rules
         set runs_count = runs_count + rule_fired, last_run_at = now()
       where id = r.id;
      total_fired := total_fired + rule_fired;
    end if;
  end loop;

  return total_fired;
end;
$$;

-- Everyone's rules, for the scheduler.
create or replace function public.run_all_automations()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  o uuid;
  total integer := 0;
begin
  for o in select distinct owner_id from public.automation_rules where is_active loop
    total := total + public.automation_run_owner(o);
  end loop;
  return total;
end;
$$;

-- The "Run rules now" button: only ever runs for the signed-in user.
create or replace function public.run_my_automations()
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to run automations.' using errcode = '28000';
  end if;
  return public.automation_run_owner(auth.uid());
end;
$$;

revoke all on function public.automation_run_owner(uuid) from public, anon, authenticated;
revoke all on function public.run_all_automations()      from public, anon, authenticated;
revoke all on function public.run_my_automations()       from public, anon, authenticated;
grant execute on function public.run_my_automations() to authenticated;

-- ─── Schedule: every 15 minutes via pg_cron when the extension is available ──
-- On Supabase, pg_cron can be enabled in Database → Extensions. If it is unavailable the rules
-- still run whenever someone selects "Run rules now".
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    begin
      perform cron.unschedule('nexus-run-automations');
    exception when others then
      null;
    end;
    perform cron.schedule('nexus-run-automations', '*/15 * * * *', 'select public.run_all_automations()');
  else
    raise notice 'pg_cron is not available. Automations will run on demand only.';
  end if;
exception when others then
  raise notice 'Could not schedule automations with pg_cron: %', sqlerrm;
end;
$$;
