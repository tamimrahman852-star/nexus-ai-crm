-- One row per AI request. Written by the server only; members can read their workspace's rows.
create table if not exists public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  provider text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  duration_ms integer not null default 0,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_requests_ws_date_idx on public.ai_requests (workspace_id, created_at desc);
alter table public.ai_requests enable row level security;
create policy ai_requests_select on public.ai_requests for select to authenticated using (public.is_ws_member(workspace_id));
revoke insert, update, delete on public.ai_requests from anon, authenticated;
grant select on public.ai_requests to authenticated;
grant select, insert on public.ai_requests to service_role;

create or replace function public.ai_usage_summary(p_ws uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('requests', count(*), 'failed', count(*) filter (where not ok),
    'input_tokens', coalesce(sum(input_tokens), 0), 'output_tokens', coalesce(sum(output_tokens), 0),
    'average_ms', coalesce(round(avg(duration_ms)), 0))
  from ai_requests where workspace_id = p_ws and created_at >= now() - interval '30 days';
$$;
grant execute on function public.ai_usage_summary(uuid) to authenticated;
