// Mailbox revocation shared by mailbox-connect (disconnect, member
// removal/leave cleanup) and delete-account (whole-workspace teardown).
//
// Google revoke is attempted FIRST, while the encrypted refresh token
// still exists, and its HTTP result is CHECKED: callers learn whether
// Google actually accepted the revoke (googleRevoked) instead of
// assuming. The local row delete is checked too. Microsoft offers no
// revoke endpoint for delegated refresh tokens, so googleRevoked is
// null there — deleting our copy ends our access and the member can
// remove the grant in their Microsoft account settings.
//
// Nothing here logs or returns an address or token.
import { decryptRefreshToken } from "./mailbox-oauth.ts";
import type { createAdminClient } from "./runtime.ts";

type AdminClient = ReturnType<typeof createAdminClient>;

export interface RevocableConnection {
  id: string;
  provider: string;
  email_address: string | null;
  refresh_token_ciphertext: string | null;
  refresh_token_iv: string | null;
}

export interface RevokeOutcome {
  // true: Google accepted. false: Google refused / unreachable / token
  // undecryptable. null: no revoke endpoint exists (Microsoft) or the
  // row held no token any more (already revoked and cleared).
  googleRevoked: boolean | null;
  code: string;
}

const REVOKE_TIMEOUT_MS = 10_000;

export async function revokeAtProvider(
  row: RevocableConnection,
): Promise<RevokeOutcome> {
  if (row.provider !== "gmail") {
    return { googleRevoked: null, code: "no_revoke_endpoint" };
  }
  if (!row.refresh_token_ciphertext || !row.refresh_token_iv) {
    return { googleRevoked: null, code: "no_token_stored" };
  }
  let token: string;
  try {
    token = await decryptRefreshToken(
      Deno.env.get("MAILBOX_TOKEN_ENCRYPTION_KEY") ?? "",
      row.refresh_token_ciphertext,
      row.refresh_token_iv,
    );
  } catch {
    return { googleRevoked: false, code: "token_undecryptable" };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REVOKE_TIMEOUT_MS);
  try {
    const res = await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
      signal: controller.signal,
    });
    // Drain the body so the connection can close cleanly; its content
    // is never surfaced (it can echo provider internals).
    await res.text().catch(() => "");
    return res.ok
      ? { googleRevoked: true, code: "revoked" }
      : { googleRevoked: false, code: `google_revoke_${res.status}` };
  } catch {
    return { googleRevoked: false, code: "google_revoke_unreachable" };
  } finally {
    clearTimeout(timer);
  }
}

async function hasOtherConnectedGmail(
  admin: AdminClient,
  row: RevocableConnection,
  batchIds: Set<string>,
): Promise<boolean> {
  if (row.provider !== "gmail" || !row.email_address) return false;
  const { data, error } = await admin
    .from("mailbox_connections")
    .select("id")
    .eq("provider", "gmail")
    .eq("status", "connected")
    .eq("email_address", row.email_address);
  if (error || !data) return false;
  return (data as Array<{ id?: unknown }>).some(
    (other) => typeof other.id === "string" && !batchIds.has(other.id),
  );
}

// Revoke at the provider, then delete the local row. The delete result
// is returned, never assumed: deleted=false means the row (and its
// encrypted token) is still stored and the caller must say so.
// When another active connected Gmail row (outside batchIds) uses the
// same email_address (e.g. personal + shared on one Google account),
// skip Google /revoke so the other connection stays valid.
export async function revokeAndDeleteConnection(
  admin: AdminClient,
  row: RevocableConnection,
  batchIds: Set<string> = new Set([row.id]),
): Promise<RevokeOutcome & { deleted: boolean }> {
  const keepOther = await hasOtherConnectedGmail(admin, row, batchIds);
  const outcome: RevokeOutcome = keepOther
    ? { googleRevoked: null, code: "kept_for_other_connection" }
    : await revokeAtProvider(row);
  const { error } = await admin
    .from("mailbox_connections")
    .delete()
    .eq("id", row.id);
  return { ...outcome, deleted: !error };
}

export interface RevokeSummary {
  connections: number;
  googleRevoked: number;
  googleRevokeFailed: number;
  noRevokeEndpoint: number;
  deleteFailed: number;
  codes: string[];
}

// Sequential on purpose: a workspace holds a handful of connections,
// and sequential revokes keep provider rate limits and ordering sane.
export async function revokeAndDeleteConnections(
  admin: AdminClient,
  rows: RevocableConnection[],
): Promise<RevokeSummary> {
  const summary: RevokeSummary = {
    connections: rows.length,
    googleRevoked: 0,
    googleRevokeFailed: 0,
    noRevokeEndpoint: 0,
    deleteFailed: 0,
    codes: [],
  };
  const batchIds = new Set(rows.map((r) => r.id));
  for (const row of rows) {
    const outcome = await revokeAndDeleteConnection(admin, row, batchIds);
    if (outcome.googleRevoked === true) summary.googleRevoked++;
    else if (outcome.googleRevoked === false) summary.googleRevokeFailed++;
    else summary.noRevokeEndpoint++;
    if (!outcome.deleted) summary.deleteFailed++;
    if (!summary.codes.includes(outcome.code)) summary.codes.push(outcome.code);
  }
  return summary;
}
