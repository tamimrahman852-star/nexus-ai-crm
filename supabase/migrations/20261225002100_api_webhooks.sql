-- Read-only API keys (only a hash is kept) and signed outbound webhooks with a retry queue.
create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  prefix text not null,
  hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create table if not exists public.webhooks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  url text not null,
  encrypted_secret text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  webhook_id uuid not null references public.webhooks (id) on delete cascade,
  workspace_id uuid not null,
  event text not null,
  payload jsonb not null,
  attempts smallint not null default 0,
  delivered_at timestamptz,
  next_try_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now()
);
create index if not exists webhook_deliveries_due_idx on public.webhook_deliveries (next_try_at) where delivered_at is null;
-- All three are reached only through the server, which checks the workspace and role.
alter table public.api_keys enable row level security;
alter table public.webhooks enable row level security;
alter table public.webhook_deliveries enable row level security;
revoke all on public.api_keys, public.webhooks, public.webhook_deliveries from anon, authenticated;
grant select, insert, update, delete on public.api_keys, public.webhooks, public.webhook_deliveries to service_role;
grant select on public.orders, public.reviews, public.support_tickets, public.products, public.store_customers to service_role;

create or replace function public.queue_webhooks() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into webhook_deliveries (webhook_id, workspace_id, event, payload)
  select w.id, new.workspace_id, tg_argv[0], jsonb_build_object('id', new.id) from webhooks w where w.workspace_id = new.workspace_id and w.active;
  return new;
end $$;
drop trigger if exists orders_webhook on public.orders;
create trigger orders_webhook after insert on public.orders for each row execute function public.queue_webhooks('order.created');
drop trigger if exists reviews_webhook on public.reviews;
create trigger reviews_webhook after insert on public.reviews for each row execute function public.queue_webhooks('review.created');
drop trigger if exists tickets_webhook on public.support_tickets;
create trigger tickets_webhook after insert on public.support_tickets for each row execute function public.queue_webhooks('ticket.created');
