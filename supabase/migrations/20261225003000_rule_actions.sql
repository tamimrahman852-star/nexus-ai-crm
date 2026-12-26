-- Two more workflow actions: an urgent ticket, and a call to the workspace's webhooks.
alter table public.commerce_rules drop constraint if exists commerce_rules_action_check;
alter table public.commerce_rules add constraint commerce_rules_action_check check (action in ('notify','ticket','urgent_ticket','webhook'));
create or replace function public.run_commerce_rules() returns trigger language plpgsql security definer set search_path = public as $$
declare
  n jsonb := to_jsonb(new);
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  event text := tg_argv[0];
  rule commerce_rules;
  detail text;
  matched boolean;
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
        if rule.action = 'notify' then
          insert into notifications (workspace_id, owner_id, title, body)
          select new.workspace_id, m.user_id, 'Workflow: ' || rule.name, detail from workspace_members m
          where m.workspace_id = new.workspace_id and m.role in ('owner','admin');
        elsif rule.action = 'webhook' then
          -- Delivered, signed and retried by the existing webhook queue.
          insert into webhook_deliveries (webhook_id, workspace_id, event, payload)
          select w.id, new.workspace_id, 'workflow.triggered', jsonb_build_object('workflow', rule.name, 'detail', detail)
          from webhooks w where w.workspace_id = new.workspace_id and w.active;
        else
          insert into support_tickets (workspace_id, source, category, priority, message)
          values (new.workspace_id, 'rule:' || rule.id || ':' || coalesce(n->>'id', n->>'comment_id'), 'workflow',
            case when rule.action = 'urgent_ticket' then 'high' else 'normal' end, rule.name || ': ' || detail)
          on conflict (workspace_id, source) do nothing;
        end if;
        update commerce_rules set runs = runs + 1, last_run_at = now() where id = rule.id;
      end if;
    exception when others then
      raise warning 'commerce rule % failed: %', rule.id, sqlerrm;
    end;
  end loop;
  return new;
end $$;
