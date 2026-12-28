-- Remembers which end date a reminder was already sent for.
alter table public.billing_subscriptions add column if not exists reminded_for timestamptz;
