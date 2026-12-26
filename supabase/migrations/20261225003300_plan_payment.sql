-- Payments are now for a chosen plan. Unused value from another plan is carried over as time on the new one.
alter table public.billing_payments add column if not exists plan_key text references public.billing_plans (key), add column if not exists price_usd numeric(10,2);
alter table public.billing_subscriptions add column if not exists usd_per_day numeric(14,6);

create or replace function public.apply_payment(p_tran text, p_method text)
returns void language plpgsql security definer set search_path = public as $$
declare p billing_payments; s billing_subscriptions; span interval; rate numeric; carried interval := interval '0';
begin
  update billing_payments set status = 'paid', paid_at = now(), method = p_method where tran_id = p_tran and status = 'pending' returning * into p;
  if not found then return; end if;
  perform pg_advisory_xact_lock(hashtext(p.workspace_id::text));
  span := case when p.plan = 'yearly' then interval '1 year' else interval '1 month' end;
  rate := p.price_usd / (case when p.plan = 'yearly' then 365 else 30 end);
  select * into s from billing_subscriptions where workspace_id = p.workspace_id;
  if found and s.paid_until > now() then
    -- Remaining time keeps its money value: cheaper days become fewer expensive days, and the other way round.
    carried := (s.paid_until - now()) * (case when s.plan_key is distinct from p.plan_key and s.usd_per_day > 0 and rate > 0 then (s.usd_per_day / rate)::float8 else 1 end);
  end if;
  insert into billing_subscriptions (workspace_id, plan, plan_key, usd_per_day, paid_until, started_at)
  values (p.workspace_id, p.plan, p.plan_key, rate, now() + span + carried, now())
  on conflict (workspace_id) do update set plan = excluded.plan, plan_key = excluded.plan_key, usd_per_day = excluded.usd_per_day, paid_until = excluded.paid_until,
    -- The monthly credit date only moves when the plan changes.
    started_at = case when billing_subscriptions.plan_key is distinct from excluded.plan_key or billing_subscriptions.paid_until <= now() then now() else billing_subscriptions.started_at end;
end $$;
