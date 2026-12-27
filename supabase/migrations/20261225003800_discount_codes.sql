-- Discount codes for subscriptions and credit packs. Uses are counted from paid payments.
create table if not exists public.discount_codes (
  code text primary key check (code ~ '^[A-Z0-9_-]{3,30}$'),
  percent int not null check (percent between 1 and 90),
  max_uses int check (max_uses > 0),
  expires_on date,
  active boolean not null default true
);
alter table public.discount_codes enable row level security;
revoke all on public.discount_codes from anon, authenticated;
grant select, insert, update on public.discount_codes to service_role;
alter table public.billing_payments add column if not exists discount_code text, add column if not exists list_usd numeric(10,2);

-- Carried-over time is valued at what was paid, converted at the new plan's full price, so a discount cannot be multiplied.
create or replace function public.apply_payment(p_tran text, p_method text)
returns void language plpgsql security definer set search_path = public as $$
declare p billing_payments; s billing_subscriptions; span interval; rate numeric; list_rate numeric; carried interval := interval '0';
begin
  update billing_payments set status = 'paid', paid_at = now(), method = p_method where tran_id = p_tran and status = 'pending' returning * into p;
  if not found then return; end if;
  perform pg_advisory_xact_lock(hashtext(p.workspace_id::text));
  if p.plan = 'credits' then
    insert into credit_wallets (workspace_id, balance) values (p.workspace_id, p.credits)
    on conflict (workspace_id) do update set balance = credit_wallets.balance + excluded.balance;
    return;
  end if;
  span := case when p.plan = 'yearly' then interval '1 year' else interval '1 month' end;
  rate := p.price_usd / (case when p.plan = 'yearly' then 365 else 30 end);
  list_rate := coalesce(p.list_usd, p.price_usd) / (case when p.plan = 'yearly' then 365 else 30 end);
  select * into s from billing_subscriptions where workspace_id = p.workspace_id;
  if found and s.paid_until > now() then
    -- Remaining time keeps its money value: cheaper days become fewer expensive days, and the other way round.
    carried := (s.paid_until - now()) * (case when s.plan_key is distinct from p.plan_key and s.usd_per_day > 0 and list_rate > 0 then (s.usd_per_day / list_rate)::float8 else 1 end);
  end if;
  insert into billing_subscriptions (workspace_id, plan, plan_key, usd_per_day, paid_until, started_at)
  values (p.workspace_id, p.plan, p.plan_key, rate, now() + span + carried, now())
  on conflict (workspace_id) do update set plan = excluded.plan, plan_key = excluded.plan_key, usd_per_day = excluded.usd_per_day, paid_until = excluded.paid_until,
    -- The monthly credit date only moves when the plan changes.
    started_at = case when billing_subscriptions.plan_key is distinct from excluded.plan_key or billing_subscriptions.paid_until <= now() then now() else billing_subscriptions.started_at end;
end $$;

