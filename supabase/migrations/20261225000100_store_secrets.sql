-- Encrypted store API keys. RLS is on with no policies, so only the server (service role) can read them.
create table if not exists public.store_secrets (
  store_id uuid primary key,
  workspace_id uuid not null,
  encrypted text not null,
  foreign key (workspace_id, store_id) references public.stores (workspace_id, id) on delete cascade
);
alter table public.store_secrets enable row level security;
revoke all on public.store_secrets from anon, authenticated;
grant select, insert, update, delete on public.store_secrets to service_role;
