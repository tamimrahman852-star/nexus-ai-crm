-- What needs doing now, worked out from the workspace's own data. Security invoker: row level security applies.
alter table public.moderation_settings add column if not exists last_digest_on date;
create or replace function public.action_items(p_ws uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'late_orders', (select count(*) from orders where workspace_id = p_ws and status in ('processing','on-hold','pending') and ordered_at < now() - interval '3 days'),
    'new_orders', (select count(*) from orders where workspace_id = p_ws and status = 'processing'),
    'low_stock', (select count(*) from products where workspace_id = p_ws and stock_quantity between 1 and 5),
    'out_of_stock', (select count(*) from products where workspace_id = p_ws and stock_quantity <= 0),
    'replies', (select count(*) from review_replies where workspace_id = p_ws and status in ('pending','failed')),
    'messages', (select count(*) from social_comments where workspace_id = p_ws and status in ('pending','failed')),
    'tickets', (select count(*) from support_tickets where workspace_id = p_ws and status <> 'resolved'),
    'unpaid_invoices', (select count(*) from invoices where workspace_id = p_ws and kind = 'invoice' and status = 'sent'),
    'broken_stores', (select count(*) from stores where workspace_id = p_ws and status = 'error')
  );
$$;
grant execute on function public.action_items(uuid) to authenticated, service_role;
