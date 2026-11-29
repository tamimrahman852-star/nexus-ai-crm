-- Adds the "Lost" pipeline stage and the "create_task" automation action.
-- Kept in its own file because a new enum value cannot be used in the same transaction that adds it.

alter type public.lead_stage add value if not exists 'Lost';
alter type public.automation_action add value if not exists 'create_task';
