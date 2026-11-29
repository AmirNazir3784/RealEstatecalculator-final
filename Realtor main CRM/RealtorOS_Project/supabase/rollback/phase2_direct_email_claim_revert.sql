-- Rollback for 20261129120000_phase2_direct_email_claim.sql
drop function if exists public.realtoros_claim_manual_send(
  uuid, text, uuid, uuid, text, text, text, text, text, text,
  integer, integer, integer, integer, integer
);
