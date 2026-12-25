-- AI Business Manager: a to-do list worked out from the workspace's real data.
alter table public.moderation_settings add column if not exists briefing text, add column if not exists briefing_at timestamptz;
create table if not exists public.action_items (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  key text not null,
  priority smallint not null,
  title text not null,
  advice text not null,
  link text not null,
  dismissed boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (workspace_id, key)
);
alter table public.action_items enable row level security;
create policy action_items_select on public.action_items for select to authenticated using (public.is_ws_member(workspace_id));
create policy action_items_update on public.action_items for update to authenticated using (public.can_write_ws(workspace_id)) with check (public.can_write_ws(workspace_id));
revoke insert, update, delete on public.action_items from anon, authenticated;
grant select on public.action_items to authenticated;
grant update (dismissed) on public.action_items to authenticated;
grant select, insert, update, delete on public.action_items to service_role;

-- Recomputes the list and returns the titles of newly found urgent items.
create or replace function public.refresh_actions(p_ws uuid) returns setof text
language plpgsql security definer set search_path = public as $$
declare found jsonb;
begin
  with checks(key, priority, n, title, advice, link) as (
    select 'out_of_stock', 1, count(*), ' products are out of stock', 'Restock them or mark them unavailable.', '/dashboard/business' from products where workspace_id = p_ws and stock_quantity <= 0 and status is distinct from 'deleted'
    union all select 'low_stock', 2, count(*), ' products have 5 or fewer left', 'Plan a restock.', '/dashboard/business' from products where workspace_id = p_ws and stock_quantity between 1 and 5 and status is distinct from 'deleted'
    union all select 'stuck_orders', 1, count(*), ' orders are still processing after 3 days', 'Ship them or tell the customers why they are late.', '/dashboard/business' from orders where workspace_id = p_ws and status = 'processing' and ordered_at < now() - interval '3 days'
    union all select 'tickets', 1, count(*), ' high priority complaints are open', 'Answer these first.', '/dashboard/tickets' from support_tickets where workspace_id = p_ws and status <> 'resolved' and priority = 'high'
    union all select 'approvals', 1, (select count(*) from review_replies where workspace_id = p_ws and status in ('pending','failed')) + (select count(*) from social_comments where workspace_id = p_ws and status in ('pending','failed')), ' replies or messages are waiting for you', 'Approve, edit or reject them.', '/dashboard/autopilot'
    union all select 'store_errors', 1, count(*), ' stores have a sync error', 'Check the keys and sync again.', '/dashboard/integrations' from stores where workspace_id = p_ws and status = 'error'
    union all select 'unpaid_invoices', 2, count(*), ' invoices are unpaid after 7 days', 'Send a polite payment reminder.', '/dashboard/invoices' from invoices where workspace_id = p_ws and kind = 'invoice' and status = 'sent' and created_at < now() - interval '7 days'
    union all select 'quiet_customers', 3, count(*), ' customers have not ordered for 60 days', 'Consider a follow-up offer to those who agreed to marketing.', '/dashboard/business' from (select customer_id from orders where workspace_id = p_ws and customer_id is not null group by customer_id having max(ordered_at) < now() - interval '60 days') q
    union all select 'sales_drop', 1, count(*), ' currency shows sales down over 30% this week', 'Check stock, ads and complaints for the cause.', '/dashboard/business' from (
      select currency from orders where workspace_id = p_ws and status in ('processing','completed') and ordered_at >= now() - interval '14 days' group by currency
      having coalesce(sum(total) filter (where ordered_at >= now() - interval '7 days'), 0) < 0.7 * sum(total) filter (where ordered_at < now() - interval '7 days')) d
  )
  select coalesce(jsonb_agg(jsonb_build_object('key', key, 'priority', priority, 'title', n || title, 'advice', advice, 'link', link)), '[]') into found from checks where n > 0;

  -- Solved problems leave the list, so they are reported again if they come back.
  delete from action_items a where a.workspace_id = p_ws and not exists (select 1 from jsonb_array_elements(found) f where f->>'key' = a.key);
  return query
    with saved as (
      insert into action_items (workspace_id, key, priority, title, advice, link)
      select p_ws, f->>'key', (f->>'priority')::smallint, f->>'title', f->>'advice', f->>'link' from jsonb_array_elements(found) f
      on conflict (workspace_id, key) do update set title = excluded.title
      returning priority, title, (xmax = 0) as is_new
    ) select title from saved where is_new and priority = 1;
end $$;
revoke execute on function public.refresh_actions(uuid) from public, anon, authenticated;
grant execute on function public.refresh_actions(uuid) to service_role;
