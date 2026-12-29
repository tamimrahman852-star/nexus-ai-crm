-- Workflows with several steps and delays.
alter table public.commerce_rules add column if not exists steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 5);
create table if not exists public.rule_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  rule_id uuid not null references public.commerce_rules (id) on delete cascade,
  action text not null, detail text, source text not null, due_at timestamptz not null
);
create index if not exists rule_jobs_due_idx on public.rule_jobs (due_at);
alter table public.rule_jobs enable row level security;
revoke all on public.rule_jobs from anon, authenticated;

create or replace function public.do_rule_action(p_ws uuid, p_rule uuid, p_name text, p_action text, p_detail text, p_source text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_action = 'notify' then
    insert into notifications (workspace_id, owner_id, title, body)
    select p_ws, m.user_id, 'Workflow: ' || p_name, p_detail from workspace_members m where m.workspace_id = p_ws and m.role in ('owner','admin');
  elsif p_action = 'webhook' then
    insert into webhook_deliveries (webhook_id, workspace_id, event, payload)
    select w.id, p_ws, 'workflow.triggered', jsonb_build_object('workflow', p_name, 'detail', p_detail) from webhooks w where w.workspace_id = p_ws and w.active;
  elsif p_action in ('ticket','urgent_ticket') then
    insert into support_tickets (workspace_id, source, category, priority, message)
    values (p_ws, 'rule:' || p_rule || ':' || p_source, 'workflow', case when p_action = 'urgent_ticket' then 'high' else 'normal' end, p_name || ': ' || p_detail)
    on conflict (workspace_id, source) do nothing;
  end if;
end $$;

-- Runs due steps. A job is removed as it is taken, and steps of switched-off workflows are dropped.
create or replace function public.run_rule_jobs()
returns int language plpgsql security definer set search_path = public as $$
declare job rule_jobs; r commerce_rules; done int := 0;
begin
  for job in delete from rule_jobs where id in (select id from rule_jobs where due_at <= now() order by due_at limit 100 for update skip locked) returning * loop
    select * into r from commerce_rules where id = job.rule_id and active;
    continue when not found;
    begin
      perform do_rule_action(job.workspace_id, r.id, r.name, job.action, job.detail, job.source);
      done := done + 1;
    exception when others then
      raise warning 'workflow step failed: %', sqlerrm;
    end;
  end loop;
  return done;
end $$;
revoke all on function public.do_rule_action(uuid, uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.run_rule_jobs() from public, anon, authenticated;
grant execute on function public.run_rule_jobs() to service_role;

create or replace function public.run_commerce_rules() returns trigger language plpgsql security definer set search_path = public as $$
declare
  n jsonb := to_jsonb(new);
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  event text := tg_argv[0];
  rule commerce_rules;
  detail text;
  matched boolean;
  source text; step jsonb; waited int; position int;
begin
  for rule in select * from commerce_rules where workspace_id = new.workspace_id and trigger = event and active loop
    -- A failing rule must never stop the sync or webhook that fired it.
    begin
      matched := false;
      if event = 'order_created' then
        -- Old orders imported by a first sync are ignored.
        matched := (n->>'ordered_at')::timestamptz > rule.created_at and (n->>'total')::numeric >= coalesce(rule.number_value, 0);
        detail := format('Order #%s: %s %s', n->>'source_id', n->>'currency', n->>'total');
      elsif event = 'review_created' then
        matched := (n->>'reviewed_at')::timestamptz > rule.created_at and (n->>'rating')::int <= coalesce(rule.number_value, 5)
          and strpos(lower(n->>'content'), lower(rule.text_value)) > 0;
        -- strpos of an empty string is 1, so no keyword matches everything.
        detail := format('Review %s star: %s', n->>'rating', left(n->>'content', 200));
      elsif event = 'stock_low' then
        -- Only when the stock crosses the level, not on every later update.
        matched := (n->>'stock_quantity')::int <= coalesce(rule.number_value, 5) and (o->>'stock_quantity')::int > coalesce(rule.number_value, 5);
        detail := format('%s has %s left', n->>'name', n->>'stock_quantity');
      else
        matched := strpos(lower(n->>'message'), lower(rule.text_value)) > 0;
        detail := format('Message: %s', left(n->>'message', 200));
      end if;
      if matched then
        source := coalesce(n->>'id', n->>'comment_id');
        perform do_rule_action(new.workspace_id, rule.id, rule.name, rule.action, detail, source);
        -- Later steps wait in a queue; their delays add up.
        waited := 0; position := 0;
        for step in select * from jsonb_array_elements(rule.steps) loop
          position := position + 1;
          waited := waited + coalesce((step->>'delay_hours')::int, 0);
          insert into rule_jobs (workspace_id, rule_id, action, detail, source, due_at)
          values (new.workspace_id, rule.id, step->>'action', detail, source || ':' || position, now() + make_interval(hours => waited));
        end loop;
        update commerce_rules set runs = runs + 1, last_run_at = now() where id = rule.id;
      end if;
    exception when others then
      raise warning 'commerce rule % failed: %', rule.id, sqlerrm;
    end;
  end loop;
  return new;
end $$;
