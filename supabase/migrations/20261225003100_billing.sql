-- Subscription payments through SSLCommerz. Members can read; only the server can write.
create table if not exists public.billing_payments (
  tran_id text primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  plan text not null check (plan in ('monthly','yearly')),
  amount numeric(14,2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending','paid','review')),
  method text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create table if not exists public.billing_subscriptions (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  plan text not null,
  paid_until timestamptz not null
);
alter table public.billing_payments enable row level security;
alter table public.billing_subscriptions enable row level security;
create policy billing_payments_select on public.billing_payments for select to authenticated using (public.is_ws_admin(workspace_id));
create policy billing_subscriptions_select on public.billing_subscriptions for select to authenticated using (public.is_ws_member(workspace_id));
revoke insert, update, delete on public.billing_payments, public.billing_subscriptions from anon, authenticated;
grant select on public.billing_payments, public.billing_subscriptions to authenticated;
grant select, insert, update on public.billing_payments, public.billing_subscriptions to service_role;

-- Marks a verified payment once and extends the subscription from whichever is later: now or the current end.
create or replace function public.apply_payment(p_tran text, p_method text)
returns void language plpgsql security definer set search_path = public as $$
declare p billing_payments; span interval;
begin
  update billing_payments set status = 'paid', paid_at = now(), method = p_method where tran_id = p_tran and status = 'pending' returning * into p;
  if not found then return; end if;
  span := case when p.plan = 'yearly' then interval '1 year' else interval '1 month' end;
  insert into billing_subscriptions (workspace_id, plan, paid_until) values (p.workspace_id, p.plan, now() + span)
  on conflict (workspace_id) do update set plan = excluded.plan, paid_until = greatest(billing_subscriptions.paid_until, now()) + span;
end $$;
revoke all on function public.apply_payment(text, text) from public, anon, authenticated;
grant execute on function public.apply_payment(text, text) to service_role;
