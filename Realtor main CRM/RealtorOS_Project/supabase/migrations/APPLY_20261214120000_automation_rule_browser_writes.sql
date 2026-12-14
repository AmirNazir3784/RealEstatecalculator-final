-- RealtorOS - SQL Editor wrapper: automation rule browser writes.
-- Source: supabase/migrations/20261214120000_automation_rule_browser_writes.sql
-- Records itself in supabase_migrations.schema_migrations on success.
--
-- Fixes the starter-pack silent failure: grants authenticated insert/update
-- on automation_rules.trigger_config + visibility (Phase 4D column grants
-- were never extended for those later columns) and makes the two validator
-- trigger functions SECURITY DEFINER (they called automation_internal
-- validators the browser role cannot reach).
--
-- SAFE TO RUN TWICE: grants are no-ops when already granted, the functions
-- are create-or-replace, the verify block raises (rolling everything back)
-- if the fix did not land, and the bookkeeping INSERT is guarded.

BEGIN;

-- Automation rule browser writes: column grants + validator triggers.
--
-- THE DEFECT. Phase 4D (20260904021204) hardened automation_rules with
-- COLUMN-level grants: it revoked table-level insert/update from
-- authenticated and granted back an explicit column list, deliberately
-- excluding status so a browser can never name it. Two later phases then
-- added columns the browser legitimately writes, without extending that
-- list:
--
--   * trigger_config (Phase 2A, 20261015120000) — sent on every rule
--     create and every rule update by data-service.js.
--   * visibility (Phase T2b-1, 20261005140817) — sent on create so an
--     agent-role member's row is 'personal' (the only visibility their
--     automation_create_personal permission allows under the T2b-2
--     insert policy); the column default 'shared' is refused for them.
--
-- Naming a column with no grant is a permission-denied error (42501)
-- before RLS is even evaluated, so EVERY browser rule create failed —
-- starter packs and the manual Create Draft Sequence alike — while
-- templates (table-level grants) were created fine, which made the
-- failure look like the sequences had silently not been added.
--
-- THE SECOND DEFECT, behind the first. The two BEFORE INSERT/UPDATE
-- validator triggers (validate_rule_trigger_config from 2A,
-- validate_rule_audience_filter from 2E) are SECURITY INVOKER and call
-- automation_internal.validate_* — a schema T2b-2 deliberately made
-- service_role-only, with EXECUTE on the validators granted to
-- service_role only. So even with the column grants fixed, a browser
-- insert dies inside the trigger with "permission denied for schema
-- automation_internal". The triggers only normalize NEW.* through pure
-- validator functions and read no table, so SECURITY DEFINER is safe
-- here and is the same pattern the T2a compat trigger already uses;
-- the alternative (granting authenticated USAGE on automation_internal
-- plus EXECUTE on the validators) would undo T2b-2's schema lockdown
-- for no benefit.
--
-- THE FIX. (1) Grant exactly the two missing columns, for insert and
-- update. status, workspace_id, activated_at and the runtime_* columns
-- stay ungrantable: status comes from the column default ('draft') plus
-- the insert policy's WITH CHECK, workspace_id from the T2a compat
-- trigger. (2) Recreate the two validator trigger functions as
-- SECURITY DEFINER, bodies otherwise byte-identical. RLS is unchanged
-- and remains the authority on whose rows these are.
--
-- Idempotent: granting an already-granted column is a no-op and the
-- functions are create-or-replace, so applying this file twice is safe.
-- The verify block at the end fails the whole transaction if the fix
-- did not land, rather than recording a migration that did nothing.

grant insert (trigger_config, visibility)
  on public.automation_rules to authenticated;
grant update (trigger_config, visibility)
  on public.automation_rules to authenticated;

comment on column public.automation_rules.trigger_config is
  'Phase 2A. Per-trigger settings, validated by automation_internal.validate_trigger_config and snapshotted into runtime_snapshot at activation. {} for the trigger types that need no settings. Not a contact filter - that is audience_filter. Browser-writable since 20261214120000 (column grant); before that every browser rule write naming it was permission-denied.';
comment on column public.automation_rules.visibility is
  'Phase T2b-1. shared = visible to the workspace, personal = only its creator. Browser-writable since 20261214120000 (column grant) so an agent-role member can create the personal rows their automation_create_personal permission allows; RLS still decides which values each member may use.';

-- The validator triggers as SECURITY DEFINER (see header). Bodies are
-- the 2A/2E originals unchanged; only the security mode moves, so the
-- pure validators they call are reached with the owner's rights instead
-- of the browser role's. A trigger function needs no EXECUTE grant from
-- the triggering role, and these stay revoked from everyone.
create or replace function automation_internal.validate_rule_trigger_config()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
begin
  NEW.trigger_config :=
    automation_internal.validate_trigger_config(NEW.trigger_type, NEW.trigger_config);
  return NEW;
end;
$fn$;

revoke all on function automation_internal.validate_rule_trigger_config()
  from public, anon, authenticated;

create or replace function automation_internal.validate_rule_audience_filter()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  NEW.audience_filter :=
    automation_internal.validate_audience_filter(NEW.trigger_type, NEW.audience_filter);
  return NEW;
end;
$fn$;

revoke all on function automation_internal.validate_rule_audience_filter()
  from public, anon, authenticated;

-- ============================================================
-- VERIFY. has_column_privilege is the same check the planner makes, so
-- this proves the browser role can now name both columns — and still
-- cannot name status, which is the Phase 4D hardening staying intact.
-- ============================================================
do $$
declare
  v_bad text := '';
begin
  if not has_column_privilege('authenticated', 'public.automation_rules', 'trigger_config', 'insert') then
    v_bad := v_bad || E'\n  authenticated cannot insert automation_rules.trigger_config';
  end if;
  if not has_column_privilege('authenticated', 'public.automation_rules', 'trigger_config', 'update') then
    v_bad := v_bad || E'\n  authenticated cannot update automation_rules.trigger_config';
  end if;
  if not has_column_privilege('authenticated', 'public.automation_rules', 'visibility', 'insert') then
    v_bad := v_bad || E'\n  authenticated cannot insert automation_rules.visibility';
  end if;
  if not has_column_privilege('authenticated', 'public.automation_rules', 'visibility', 'update') then
    v_bad := v_bad || E'\n  authenticated cannot update automation_rules.visibility';
  end if;
  if has_column_privilege('authenticated', 'public.automation_rules', 'status', 'insert') then
    v_bad := v_bad || E'\n  authenticated can insert automation_rules.status (Phase 4D hardening lost)';
  end if;
  if has_column_privilege('authenticated', 'public.automation_rules', 'status', 'update') then
    v_bad := v_bad || E'\n  authenticated can update automation_rules.status (Phase 4D hardening lost)';
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'automation_internal'
       and p.proname = 'validate_rule_trigger_config' and p.prosecdef
  ) then
    v_bad := v_bad || E'\n  validate_rule_trigger_config is not SECURITY DEFINER';
  end if;
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'automation_internal'
       and p.proname = 'validate_rule_audience_filter' and p.prosecdef
  ) then
    v_bad := v_bad || E'\n  validate_rule_audience_filter is not SECURITY DEFINER';
  end if;
  if v_bad <> '' then
    raise exception 'automation_rule_browser_writes verify failed:%', v_bad;
  end if;
  raise notice 'automation_rule_browser_writes: trigger_config + visibility granted, validator triggers definer, status still locked.';
end $$;

-- Bookkeeping. The NOT EXISTS is what makes a second run a no-op rather than a
-- primary-key violation.
INSERT INTO supabase_migrations.schema_migrations (version, name)
SELECT '20261214120000', 'automation_rule_browser_writes'
 WHERE NOT EXISTS (
   SELECT 1 FROM supabase_migrations.schema_migrations
    WHERE version = '20261214120000');

COMMIT;
