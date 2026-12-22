-- Rollback for 20261222123000_account_deletion_mailbox_hardening.sql.
-- WARNING: restoring NOT NULL on mailbox_connections fails while any
-- revoked-and-cleared row exists; those rows are deleted first here,
-- which is the pre-hardening state (no row = not connected). Dropping
-- account_deletions destroys the deletion audit record — export it
-- first if it must be kept. invited_by returns to RESTRICT only if no
-- invitation has a NULL inviter; such rows would block the revert and
-- must be decided on manually, so they are NOT silently deleted here.

grant execute on function public.realtoros_delete_workspace(text)
  to authenticated;

alter table public.workspace_invitations
  drop constraint if exists workspace_invitations_invited_by_fkey,
  add constraint workspace_invitations_invited_by_fkey
    foreign key (invited_by) references auth.users(id) on delete restrict;
alter table public.workspace_invitations
  alter column invited_by set not null;

drop table if exists public.account_deletions;

delete from public.mailbox_connections where status = 'revoked'
  and email_address is null;

alter table public.mailbox_connections
  drop constraint if exists mailbox_connections_cleared_only_when_revoked,
  drop constraint if exists mailbox_connections_email_hygiene,
  drop constraint if exists mailbox_connections_token_hygiene,
  alter column email_address set not null,
  alter column refresh_token_ciphertext set not null,
  alter column refresh_token_iv set not null,
  add constraint mailbox_connections_email_length
    check (char_length(email_address) between 1 and 254),
  add constraint mailbox_connections_email_no_control
    check (email_address !~ '[\x00-\x1F\x7F]'),
  add constraint mailbox_connections_email_trimmed
    check (email_address = btrim(email_address)),
  add constraint mailbox_connections_email_shape check (
    email_address ~
    '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
  ),
  add constraint mailbox_connections_ciphertext_length
    check (char_length(refresh_token_ciphertext) between 1 and 4096),
  add constraint mailbox_connections_iv_length
    check (char_length(refresh_token_iv) between 1 and 128);
