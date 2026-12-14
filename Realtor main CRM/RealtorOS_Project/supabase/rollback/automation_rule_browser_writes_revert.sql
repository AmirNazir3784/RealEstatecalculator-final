-- Revert of 20261214120000_automation_rule_browser_writes.sql.
--
-- Restores the two validator trigger functions to SECURITY INVOKER (the
-- 2A/2E originals) and revokes the trigger_config/visibility column
-- grants, returning automation_rules to the Phase 4D column list
-- exactly. Note what that means: browser rule creates/updates fail with
-- permission denied again, so this revert is only safe alongside a
-- frontend that stops writing rules from the browser.
--
-- Idempotent: create-or-replace plus revoking a grant that is not there
-- is a no-op.

create or replace function automation_internal.validate_rule_trigger_config()
returns trigger
language plpgsql
security invoker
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
security invoker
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

revoke insert (trigger_config, visibility)
  on public.automation_rules from authenticated;
revoke update (trigger_config, visibility)
  on public.automation_rules from authenticated;
