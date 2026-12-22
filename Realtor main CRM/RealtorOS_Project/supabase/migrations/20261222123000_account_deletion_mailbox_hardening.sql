-- Self-service immediate account/workspace deletion + mailbox hardening
-- (owner decision 2026-12-22).
--
-- 1. mailbox_connections: a connection whose grant died at the provider
--    (invalid_grant) is cleared in place — status='revoked' with the
--    address and encrypted token NULLed — instead of keeping a dead
--    credential until manual disconnect. So those three columns become
--    nullable, but ONLY together and ONLY when revoked; a connected or
--    error row must still carry all three, with the same hygiene checks
--    as 20261116120000.
-- 2. account_deletions: the deletion record. It deliberately has NO
--    foreign key to workspaces or auth.users, so it survives the
--    deletion it records. Service-role only. It stores SHA-256 hashes
--    of the deleted user ids / account emails (never plaintext Gmail
--    addresses, never tokens), counts, revoke/notification outcomes.
-- 3. workspace_invitations.invited_by: RESTRICT -> SET NULL, so an
--    account that once invited somebody can actually be deleted. The
--    invitation row (and its invited address) stays for the workspace.
-- 4. realtoros_delete_workspace(text): the old owner-alone RPC deletes
--    a workspace with no password check, no provider revoke, no scrub
--    and no deletion record. Authenticated execute is revoked; the
--    delete-account Edge Function is the only deletion path now.

-- ---------------------------------------------------------- 1. mailbox
do $$
declare
  c record;
begin
  for c in
    select con.conname
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace nsp on nsp.oid = rel.relnamespace
     where nsp.nspname = 'public'
       and rel.relname = 'mailbox_connections'
       and con.contype = 'c'
       and (pg_get_constraintdef(con.oid) like '%email_address%'
         or pg_get_constraintdef(con.oid) like '%refresh_token%')
  loop
    execute format(
      'alter table public.mailbox_connections drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.mailbox_connections
  alter column email_address drop not null,
  alter column refresh_token_ciphertext drop not null,
  alter column refresh_token_iv drop not null;

alter table public.mailbox_connections
  add constraint mailbox_connections_cleared_only_when_revoked check (
    (status = 'revoked'
      and email_address is null
      and refresh_token_ciphertext is null
      and refresh_token_iv is null)
    or
    (email_address is not null
      and refresh_token_ciphertext is not null
      and refresh_token_iv is not null)
  ),
  add constraint mailbox_connections_email_hygiene check (
    email_address is null or (
      char_length(email_address) between 1 and 254
      and email_address !~ '[\x00-\x1F\x7F]'
      and email_address = btrim(email_address)
      and email_address ~
        '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
    )
  ),
  add constraint mailbox_connections_token_hygiene check (
    (refresh_token_ciphertext is null
      or char_length(refresh_token_ciphertext) between 1 and 4096)
    and (refresh_token_iv is null
      or char_length(refresh_token_iv) between 1 and 128)
  );

comment on column public.mailbox_connections.email_address is
  'Connected mailbox address. NULL once the connection is revoked and cleared (status=''revoked''); never stored after the provider grant is known dead.';

-- ------------------------------------------------- 2. deletion record
create table public.account_deletions (
  id uuid primary key default gen_random_uuid(),
  -- 'owner_workspace': owner deleted the whole workspace + every current
  -- member account. 'member_account': a member deleted only their own
  -- account. 'partial' rows record a deletion that stopped midway so
  -- the failure is auditable instead of silent.
  kind text not null
    check (kind in ('owner_workspace', 'member_account')),
  outcome text not null default 'completed'
    check (outcome in ('completed', 'partial')),
  -- Hashes only: sha256 hex of the workspace id, of each deleted auth
  -- user id and of each deleted account email (lowercased). Enough to
  -- answer "was this account deleted, and when" without keeping the
  -- personal data the deletion was meant to remove.
  workspace_id_hash text not null check (workspace_id_hash ~ '^[0-9a-f]{64}$'),
  actor_user_id_hash text not null check (actor_user_id_hash ~ '^[0-9a-f]{64}$'),
  deleted_user_id_hashes text[] not null default '{}',
  deleted_email_hashes text[] not null default '{}',
  member_count integer not null default 0 check (member_count >= 0),
  auth_users_deleted integer not null default 0 check (auth_users_deleted >= 0),
  auth_users_failed integer not null default 0 check (auth_users_failed >= 0),
  mailbox_connections integer not null default 0 check (mailbox_connections >= 0),
  google_revoked integer not null default 0 check (google_revoked >= 0),
  google_revoke_failed integer not null default 0 check (google_revoke_failed >= 0),
  mailbox_delete_failed integer not null default 0 check (mailbox_delete_failed >= 0),
  outbound_scrubbed integer not null default 0 check (outbound_scrubbed >= 0),
  -- 'sent' | 'partial' | 'skipped_not_configured' | 'failed'
  notification_status text not null default 'skipped_not_configured'
    check (notification_status in ('sent', 'partial', 'skipped_not_configured', 'failed')),
  notifications_sent integer not null default 0 check (notifications_sent >= 0),
  notifications_failed integer not null default 0 check (notifications_failed >= 0),
  -- Sanitized outcome codes only (revoke codes, failure stage). Never
  -- an address, token, password or provider response body.
  detail_codes text[] not null default '{}',
  created_at timestamptz not null default now()
);

alter table public.account_deletions enable row level security;
revoke all on table public.account_deletions from public, anon, authenticated;
grant all on table public.account_deletions to service_role;

comment on table public.account_deletions is
  'Immediate self-service deletion record (2026-12-22). No FK to workspaces/auth.users so it survives deletion. Hashes and counts only; service-role only.';

-- ------------------------------------------- 3. invitations invited_by
do $$
declare
  c record;
begin
  for c in
    select con.conname
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace nsp on nsp.oid = rel.relnamespace
      join pg_attribute att
        on att.attrelid = rel.oid and att.attnum = any (con.conkey)
     where nsp.nspname = 'public'
       and rel.relname = 'workspace_invitations'
       and con.contype = 'f'
       and att.attname = 'invited_by'
  loop
    execute format(
      'alter table public.workspace_invitations drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.workspace_invitations
  alter column invited_by drop not null,
  add constraint workspace_invitations_invited_by_fkey
    foreign key (invited_by) references auth.users(id) on delete set null;

-- -------------------------------------- 4. close the old delete RPC
revoke execute on function public.realtoros_delete_workspace(text)
  from authenticated;
