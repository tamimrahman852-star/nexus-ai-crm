-- Shopify scheduled sync resume point, and ticket assignment.
alter table public.stores add column if not exists shopify_cursor jsonb;
alter table public.support_tickets add column if not exists assignee_id uuid references auth.users (id) on delete set null;
grant update (assignee_id) on public.support_tickets to authenticated;
