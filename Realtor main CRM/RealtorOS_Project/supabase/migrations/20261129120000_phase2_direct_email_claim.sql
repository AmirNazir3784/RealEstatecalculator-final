-- Phase 2: Atomic direct (manual) contact email claim RPC.
-- Enables immediate 1-to-1 email sending to a workspace contact from the
-- CRM (via the authenticated send-direct-email Edge Function), using the
-- member's connected mailbox (or Resend fallback).
--
-- Security & reliability guarantees:
--   * service_role-only (all grants revoked from public, anon, authenticated).
--   * Workspace-scoped via automation_internal.workspace_of(p_user_id).
--   * Enforces per-user advisory lock + idempotency key + 30s lease retry.
--   * Refuses suppressed addresses, revoked consent, or unsubscribed contacts.
--   * Enforces short-window and daily manual-send rate limits.

create or replace function public.realtoros_claim_manual_send(
  p_user_id uuid,
  p_contact_id text,
  p_idempotency_key uuid,
  p_template_id uuid,
  p_recipient text,
  p_subject text,
  p_body_snapshot text,
  p_sender_display_name text,
  p_sender_address text,
  p_reply_to_email text,
  p_short_window_seconds integer,
  p_short_window_max integer,
  p_daily_window_seconds integer,
  p_daily_window_max integer,
  p_lease_seconds integer
)
returns jsonb
language plpgsql
set search_path to ''
as $function$
declare
  v_workspace uuid;
  v_contact public.contacts%rowtype;
  v_existing public.outbound_messages%rowtype;
  v_new public.outbound_messages%rowtype;
  v_normalized_email text;
  v_short_count bigint;
  v_daily_count bigint;
  v_oldest_short timestamptz;
  v_oldest_daily timestamptz;
  v_lease_expired boolean;
begin
  if p_short_window_seconds is null or p_short_window_seconds <= 0
    or p_daily_window_seconds is null or p_daily_window_seconds <= 0
    or p_lease_seconds is null or p_lease_seconds <= 0
    or p_short_window_max is null or p_short_window_max <= 0
    or p_daily_window_max is null or p_daily_window_max <= 0
    or p_contact_id is null or btrim(p_contact_id) = ''
  then
    raise exception 'invalid manual-send claim parameters';
  end if;

  v_workspace := automation_internal.workspace_of(p_user_id);
  if v_workspace is null then
    return jsonb_build_object('outcome', 'not_in_workspace');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 4243));

  select * into v_existing
    from public.outbound_messages
    where workspace_id = v_workspace and idempotency_key = p_idempotency_key;

  if found then
    if v_existing.status = 'queued' then
      v_lease_expired := v_existing.send_attempt_started_at is null
        or v_existing.send_attempt_started_at < (now() - make_interval(secs => p_lease_seconds));
      if v_lease_expired then
        update public.outbound_messages
          set send_attempt_token = gen_random_uuid(),
              send_attempt_started_at = now(),
              send_attempt_count = send_attempt_count + 1
          where id = v_existing.id
          returning * into v_new;
        return jsonb_build_object(
          'outcome', 'retry_claimed',
          'message_id', v_new.id,
          'send_attempt_token', v_new.send_attempt_token,
          'send_attempt_count', v_new.send_attempt_count
        );
      else
        return jsonb_build_object(
          'outcome', 'in_progress',
          'retry_after_seconds',
          greatest(1, p_lease_seconds - floor(extract(epoch from (now() - v_existing.send_attempt_started_at)))::integer)
        );
      end if;
    else
      return jsonb_build_object('outcome', 'existing', 'message_id', v_existing.id);
    end if;
  end if;

  select * into v_contact
    from public.contacts
    where workspace_id = v_workspace and id = p_contact_id;
  if not found then
    return jsonb_build_object('outcome', 'contact_not_found');
  end if;

  if v_contact.unsubscribe_detected_at is not null then
    return jsonb_build_object('outcome', 'suppressed_recipient', 'reason', 'contact_unsubscribed');
  end if;

  v_normalized_email := lower(btrim(coalesce(p_recipient, '')));
  if v_normalized_email <> '' and exists (
    select 1 from public.email_suppressions
    where workspace_id = v_workspace and normalized_email = v_normalized_email and is_active
  ) then
    return jsonb_build_object('outcome', 'suppressed_recipient', 'reason', 'suppressed');
  end if;

  if exists (
    select 1 from public.communication_consents
    where workspace_id = v_workspace and contact_id = p_contact_id
      and channel = 'email' and status = 'opted_out'
  ) then
    return jsonb_build_object('outcome', 'suppressed_recipient', 'reason', 'consent_revoked');
  end if;

  select count(*), min(created_at) into v_short_count, v_oldest_short
    from public.outbound_messages
    where workspace_id = v_workspace and message_kind = 'manual'
      and created_at >= now() - make_interval(secs => p_short_window_seconds);
  if v_short_count >= p_short_window_max then
    return jsonb_build_object(
      'outcome', 'rate_limited',
      'retry_after_seconds',
      greatest(1, ceil(extract(epoch from (v_oldest_short + make_interval(secs => p_short_window_seconds) - now())))::integer)
    );
  end if;

  select count(*), min(created_at) into v_daily_count, v_oldest_daily
    from public.outbound_messages
    where workspace_id = v_workspace and message_kind = 'manual'
      and created_at >= now() - make_interval(secs => p_daily_window_seconds);
  if v_daily_count >= p_daily_window_max then
    return jsonb_build_object(
      'outcome', 'rate_limited',
      'retry_after_seconds',
      greatest(1, ceil(extract(epoch from (v_oldest_daily + make_interval(secs => p_daily_window_seconds) - now())))::integer)
    );
  end if;

  insert into public.outbound_messages (
    workspace_id, user_id, contact_id, template_id, message_kind, idempotency_key,
    channel, provider, recipient, subject, body_snapshot,
    sender_display_name, sender_address, reply_to_email,
    status, queued_at, send_attempt_token, send_attempt_started_at, send_attempt_count
  ) values (
    v_workspace, p_user_id, p_contact_id, p_template_id, 'manual', p_idempotency_key,
    'email', 'resend', p_recipient, p_subject, p_body_snapshot,
    p_sender_display_name, p_sender_address, p_reply_to_email,
    'queued', now(), gen_random_uuid(), now(), 1
  )
  returning * into v_new;

  return jsonb_build_object(
    'outcome', 'created',
    'message_id', v_new.id,
    'send_attempt_token', v_new.send_attempt_token,
    'send_attempt_count', v_new.send_attempt_count
  );
exception
  when unique_violation then
    select * into v_existing from public.outbound_messages
      where workspace_id = v_workspace and idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object('outcome', 'existing', 'message_id', v_existing.id);
    end if;
    raise;
end;
$function$;

revoke all on function public.realtoros_claim_manual_send(
  uuid, text, uuid, uuid, text, text, text, text, text, text,
  integer, integer, integer, integer, integer
) from public, anon, authenticated;

grant execute on function public.realtoros_claim_manual_send(
  uuid, text, uuid, uuid, text, text, text, text, text, text,
  integer, integer, integer, integer, integer
) to service_role;

comment on function public.realtoros_claim_manual_send(
  uuid, text, uuid, uuid, text, text, text, text, text, text,
  integer, integer, integer, integer, integer
) is
  'service_role-only. Atomically claims a direct 1-to-1 manual contact email with idempotency, consent/suppression checks, and rate limiting. Never callable by anon or authenticated.';
