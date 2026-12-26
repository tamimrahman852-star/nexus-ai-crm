-- Platform-wide AI switch and spending ceilings. Null means no ceiling.
alter table public.platform_settings
  add column if not exists ai_disabled boolean not null default false,
  add column if not exists daily_usd numeric(12,2), add column if not exists monthly_usd numeric(12,2),
  add column if not exists free_monthly_usd numeric(12,2), add column if not exists daily_requests int;
create index if not exists ai_requests_date_idx on public.ai_requests (created_at);

-- Returns why an AI request must not be sent, or null when it may. Prices are USD per million tokens. UTC.
create or replace function public.ai_gate(p_ws uuid, p_in numeric, p_out numeric)
returns text language plpgsql stable security definer set search_path = public as $$
declare s platform_settings; today timestamptz := date_trunc('day', now(), 'UTC'); month timestamptz := date_trunc('month', now(), 'UTC');
begin
  select * into s from platform_settings;
  if s.ai_disabled then return 'AI is switched off for now.'; end if;
  if s.daily_requests is not null and (select count(*) from ai_requests where created_at >= today) >= s.daily_requests then
    return 'The daily AI request limit is reached.';
  end if;
  if s.daily_usd is not null and (select coalesce(sum(input_tokens * p_in + output_tokens * p_out), 0) / 1000000 from ai_requests where created_at >= today) >= s.daily_usd then
    return 'The daily AI budget is used up.';
  end if;
  if s.monthly_usd is not null and (select coalesce(sum(input_tokens * p_in + output_tokens * p_out), 0) / 1000000 from ai_requests where created_at >= month) >= s.monthly_usd then
    return 'The monthly AI budget is used up.';
  end if;
  -- Free users are paused first.
  if s.free_monthly_usd is not null and p_ws is not null
    and not exists (select 1 from billing_subscriptions b where b.workspace_id = p_ws and b.paid_until > now() and b.plan_key is distinct from 'free')
    and (select coalesce(sum(r.input_tokens * p_in + r.output_tokens * p_out), 0) / 1000000 from ai_requests r
         where r.created_at >= month and not exists (select 1 from billing_subscriptions b where b.workspace_id = r.workspace_id and b.paid_until > now())) >= s.free_monthly_usd
  then return 'Free AI use is paused for this month.'; end if;
  return null;
end $$;
revoke all on function public.ai_gate(uuid, numeric, numeric) from public, anon, authenticated;
grant execute on function public.ai_gate(uuid, numeric, numeric) to service_role;
