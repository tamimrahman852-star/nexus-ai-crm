-- Clears a store customer's personal details here, and keeps them cleared when the store syncs again.
alter table public.store_customers add column if not exists erased_at timestamptz;

create or replace function public.keep_erased() returns trigger language plpgsql set search_path = public as $$
begin
  if old.erased_at is not null then
    new.full_name := ''; new.email := null; new.phone := null; new.country := null; new.erased_at := old.erased_at;
  end if;
  return new;
end $$;
drop trigger if exists store_customers_keep_erased on public.store_customers;
create trigger store_customers_keep_erased before update on public.store_customers for each row execute function public.keep_erased();

create or replace function public.erase_customer(p_ws uuid, p_customer uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_ws_admin(p_ws) then return false; end if;
  update store_customers set full_name = '', email = null, phone = null, country = null, erased_at = now() where id = p_customer and workspace_id = p_ws;
  return found;
end $$;
revoke all on function public.erase_customer(uuid, uuid) from public, anon;
grant execute on function public.erase_customer(uuid, uuid) to authenticated;
