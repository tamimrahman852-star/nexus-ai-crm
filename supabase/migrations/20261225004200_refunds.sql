-- Records a refund made in the SSLCommerz panel and takes back what that payment gave. No money moves here.
alter table public.billing_payments drop constraint if exists billing_payments_status_check;
alter table public.billing_payments add constraint billing_payments_status_check check (status in ('pending','paid','review','refunded'));
grant delete on public.addon_purchases to service_role;

create or replace function public.refund_payment(p_tran text)
returns boolean language plpgsql security definer set search_path = public as $$
declare p billing_payments;
begin
  update billing_payments set status = 'refunded' where tran_id = p_tran and status in ('paid','review') and paid_at is not null returning * into p;
  if not found then
    -- A payment held for review never gave anything, so it is only marked.
    update billing_payments set status = 'refunded' where tran_id = p_tran and status = 'review';
    return found;
  end if;
  perform pg_advisory_xact_lock(hashtext(p.workspace_id::text));
  if p.plan = 'credits' then
    update credit_wallets set balance = greatest(balance - p.credits, 0) where workspace_id = p.workspace_id;
  elsif p.plan = 'addon' then
    delete from addon_purchases where id = (select id from addon_purchases where workspace_id = p.workspace_id and kind = p.addon and quantity = p.quantity order by until desc limit 1);
  else
    -- Removes the bought period, only while the same plan is still active.
    update billing_subscriptions set paid_until = greatest(paid_until - case when p.plan = 'yearly' then interval '1 year' else interval '1 month' end, now())
    where workspace_id = p.workspace_id and plan_key = p.plan_key;
  end if;
  return true;
end $$;
revoke all on function public.refund_payment(text) from public, anon, authenticated;
grant execute on function public.refund_payment(text) to service_role;
