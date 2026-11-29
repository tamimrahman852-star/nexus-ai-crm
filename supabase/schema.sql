-- ═══════════════════════════════════════════════════════════════
-- NexusAI CRM — PostgreSQL schema for Supabase
-- Run in Supabase Dashboard → SQL Editor (safe to run more than once)
--
-- Existing projects created from an earlier version of this file: run the
-- "Upgrade" block at the bottom once to add the new columns.
-- ═══════════════════════════════════════════════════════════════

create extension if not exists "pgcrypto";

-- ─── Enums ──────────────────────────────────────────────────────
do $$ begin
  create type lead_stage as enum ('New', 'Contacted', 'Qualified', 'Proposal Sent', 'Won');
exception when duplicate_object then null; end $$;

do $$ begin
  create type lead_priority as enum ('Low', 'Medium', 'High');
exception when duplicate_object then null; end $$;

do $$ begin
  create type lead_source as enum ('Website', 'Referral', 'LinkedIn', 'Cold Outreach', 'Webinar', 'Partner');
exception when duplicate_object then null; end $$;

do $$ begin
  create type activity_type as enum ('email', 'call', 'meeting', 'note', 'stage_change', 'ai_insight', 'automation');
exception when duplicate_object then null; end $$;

do $$ begin
  create type automation_trigger as enum ('idle_days', 'deal_value_over', 'stage_entered', 'score_over', 'new_lead');
exception when duplicate_object then null; end $$;

do $$ begin
  create type automation_action as enum ('draft_followup', 'flag_high_priority', 'notify_owner', 'assign_owner', 'move_stage');
exception when duplicate_object then null; end $$;

-- ─── Helper: updated_at trigger ─────────────────────────────────
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ─── leads ──────────────────────────────────────────────────────
create table if not exists public.leads (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references auth.users (id) on delete cascade default auth.uid(),
  company          text not null check (char_length(company) between 1 and 200),
  contact_name     text not null check (char_length(contact_name) between 1 and 200),
  contact_role     text,
  email            text not null default '',
  phone            text,
  website          text,
  industry         text,
  employees        integer check (employees is null or employees >= 0),
  deal_value       numeric(14, 2) not null default 0 check (deal_value >= 0),
  stage            lead_stage not null default 'New',
  priority         lead_priority not null default 'Medium',
  source           lead_source not null default 'Website',
  ai_score         smallint not null default 0 check (ai_score between 0 and 100),
  intent_signals   text[] not null default '{}',
  notes            text,
  owner_name       text not null default '',
  last_activity_at timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists leads_owner_idx          on public.leads (owner_id);
create index if not exists leads_stage_idx          on public.leads (owner_id, stage);
create index if not exists leads_priority_idx       on public.leads (owner_id, priority);
create index if not exists leads_source_idx         on public.leads (owner_id, source);
create index if not exists leads_ai_score_idx       on public.leads (owner_id, ai_score desc);
create index if not exists leads_last_activity_idx  on public.leads (owner_id, last_activity_at desc);
create index if not exists leads_search_idx         on public.leads using gin (to_tsvector('simple', company || ' ' || contact_name));

drop trigger if exists leads_set_updated_at on public.leads;
create trigger leads_set_updated_at
  before update on public.leads
  for each row execute function public.set_updated_at();

-- ─── activities ─────────────────────────────────────────────────
create table if not exists public.activities (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade default auth.uid(),
  lead_id     uuid not null references public.leads (id) on delete cascade,
  type        activity_type not null,
  title       text not null,
  description text,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists activities_owner_idx   on public.activities (owner_id);
create index if not exists activities_lead_idx    on public.activities (lead_id, created_at desc);
create index if not exists activities_recent_idx  on public.activities (owner_id, created_at desc);
create index if not exists activities_type_idx    on public.activities (owner_id, type);

-- ─── automation_rules ───────────────────────────────────────────
create table if not exists public.automation_rules (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references auth.users (id) on delete cascade default auth.uid(),
  name            text not null,
  description     text,
  trigger_type    automation_trigger not null,
  trigger_value   numeric,
  action_type     automation_action not null,
  action_config   jsonb not null default '{}'::jsonb,
  is_active       boolean not null default true,
  runs_count      integer not null default 0,
  last_run_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists automation_rules_owner_idx  on public.automation_rules (owner_id);
create index if not exists automation_rules_active_idx on public.automation_rules (owner_id, is_active);

drop trigger if exists automation_rules_set_updated_at on public.automation_rules;
create trigger automation_rules_set_updated_at
  before update on public.automation_rules
  for each row execute function public.set_updated_at();

-- ═══════════════════════════════════════════════════════════════
-- Row Level Security — every row is private to its owner
-- ═══════════════════════════════════════════════════════════════
alter table public.leads            enable row level security;
alter table public.activities       enable row level security;
alter table public.automation_rules enable row level security;

-- leads
drop policy if exists "leads_select_own" on public.leads;
create policy "leads_select_own" on public.leads
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists "leads_insert_own" on public.leads;
create policy "leads_insert_own" on public.leads
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "leads_update_own" on public.leads;
create policy "leads_update_own" on public.leads
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "leads_delete_own" on public.leads;
create policy "leads_delete_own" on public.leads
  for delete to authenticated using (owner_id = auth.uid());

-- activities (insert also verifies the parent lead belongs to the user)
drop policy if exists "activities_select_own" on public.activities;
create policy "activities_select_own" on public.activities
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists "activities_insert_own" on public.activities;
create policy "activities_insert_own" on public.activities
  for insert to authenticated with check (
    owner_id = auth.uid()
    and exists (select 1 from public.leads l where l.id = lead_id and l.owner_id = auth.uid())
  );

drop policy if exists "activities_update_own" on public.activities;
create policy "activities_update_own" on public.activities
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "activities_delete_own" on public.activities;
create policy "activities_delete_own" on public.activities
  for delete to authenticated using (owner_id = auth.uid());

-- automation_rules
drop policy if exists "automation_rules_select_own" on public.automation_rules;
create policy "automation_rules_select_own" on public.automation_rules
  for select to authenticated using (owner_id = auth.uid());

drop policy if exists "automation_rules_insert_own" on public.automation_rules;
create policy "automation_rules_insert_own" on public.automation_rules
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "automation_rules_update_own" on public.automation_rules;
create policy "automation_rules_update_own" on public.automation_rules
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "automation_rules_delete_own" on public.automation_rules;
create policy "automation_rules_delete_own" on public.automation_rules
  for delete to authenticated using (owner_id = auth.uid());

-- ─── Touch leads.last_activity_at when an activity is logged ────
create or replace function public.touch_lead_last_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.leads set last_activity_at = greatest(last_activity_at, new.created_at) where id = new.lead_id;
  return new;
end;
$$;

drop trigger if exists activities_touch_lead on public.activities;
create trigger activities_touch_lead
  after insert on public.activities
  for each row execute function public.touch_lead_last_activity();

-- ─── Upgrade (only needed if you ran an earlier version of this file) ──
alter table public.leads add column if not exists owner_name text not null default '';
alter table public.leads alter column email set default '';
