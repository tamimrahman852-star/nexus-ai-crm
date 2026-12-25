-- "When this happens, do that" rules for store data. Actions never write back to the trigger tables, so rules cannot loop.
create table if not exists public.commerce_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  trigger text not null check (trigger in ('order_created','review_created','stock_low','message_received')),
  number_value numeric,
  text_value text not null default '',
  action text not null check (action in ('notify','ticket')),
  active boolean not null default true,
  runs int not null default 0,
  last_run_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.commerce_rules enable row level security;
create policy commerce_rules_select on public.commerce_rules for select to authenticated using (public.is_ws_member(workspace_id));
create policy commerce_rules_write on public.commerce_rules for all to authenticated using (public.is_ws_admin(workspace_id)) with check (public.is_ws_admin(workspace_id));
grant select, insert, update, delete on public.commerce_rules to authenticated, service_role;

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
        else
          insert into support_tickets (workspace_id, source, category, priority, message)
          values (new.workspace_id, 'rule:' || rule.id || ':' || coalesce(n->>'id', n->>'comment_id'), 'workflow', 'normal', rule.name || ': ' || detail)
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
drop trigger if exists orders_rules on public.orders;
create trigger orders_rules after insert on public.orders for each row execute function public.run_commerce_rules('order_created');
drop trigger if exists reviews_rules on public.reviews;
create trigger reviews_rules after insert on public.reviews for each row execute function public.run_commerce_rules('review_created');
drop trigger if exists products_rules on public.products;
create trigger products_rules after update of stock_quantity on public.products for each row execute function public.run_commerce_rules('stock_low');
drop trigger if exists messages_rules on public.social_comments;
create trigger messages_rules after insert on public.social_comments for each row execute function public.run_commerce_rules('message_received');
