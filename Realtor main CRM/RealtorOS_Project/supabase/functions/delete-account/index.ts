// delete-account — self-service IMMEDIATE deletion (owner decision
// 2026-12-22). No grace period, no support ticket.
//
//   action "preview": what would happen — role, workspace name, member
//     count, whether a password must be confirmed, and any blockers.
//   action "delete":  typed workspace name + password (verified
//     server-side via signInWithPassword; never logged or stored),
//     then, in order:
//       1. collect affected member emails (before anything is deleted)
//       2. write the account_deletions record (hashes + counts only;
//          no FK, so it survives) — if this fails, nothing is deleted
//       3. revoke every in-scope Gmail connection at Google (result
//          checked; deletion continues even if a revoke fails, and
//          the failure is recorded) and delete the connection rows
//       4. scrub outbound_messages sender_address/metadata and delete
//          email_sender_profiles holding a connected address
//       5. delete the workspace (owner) — cascade removes workspace
//          data — plus any set-aside workspaces the affected accounts
//          own alone (their empty personal workspace from before they
//          joined; owner_user_id is ON DELETE RESTRICT, so auth users
//          cannot be deleted while those exist)
//       6. delete the auth users (all current members for an owner
//          deletion; only the caller for a member deletion) — cascade
//          removes their remaining per-user rows
//       7. notify every affected member by email via Resend when
//          configured; when it is not, the record and the response
//          say notification was skipped — never faked
//       8. finalize the deletion record with the real counts
//
// A member deleting their own account leaves the workspace standing
// for everyone else. An owner deletion deletes the WHOLE workspace
// and every current member's account immediately. Former (removed)
// members' accounts are NOT deleted, but their leftover personal
// mailbox rows in the workspace are revoked and deleted with the rest.
//
// Blockers (checked before anything destructive): an affected account
// that is still an active/suspended member of another workspace, or
// owns another workspace that still has other members. Deleting those
// accounts would silently destroy other people's workspaces, so the
// deletion refuses until that is resolved.
//
// Google sign-in accounts have no password to verify: preview reports
// passwordRequired=false for them and the typed workspace name plus
// the authenticated session is the confirmation. Password accounts
// must always pass the password check.
//
// Required secrets: the usual Supabase keys; MAILBOX_TOKEN_ENCRYPTION_KEY
// for revokes; RESEND_API_KEY + RESEND_SENDING_DOMAIN optional
// (notification only).
import {
  corsHeaders,
  createAdminClient,
  createAnonClient,
  createUserClient,
  jsonResponse,
  readJsonBody,
  sha256Hex,
} from "../_shared/runtime.ts";
import { revokeAndDeleteConnections } from "../_shared/mailbox-revoke.ts";

type AdminClient = ReturnType<typeof createAdminClient>;

interface MemberRow {
  workspace_id: string;
  user_id: string;
  role: string;
  status: string;
}

interface Context {
  workspaceId: string;
  workspaceName: string;
  role: string;
  kind: "owner_workspace" | "member_account";
  members: MemberRow[]; // every membership row of the workspace
  currentMembers: MemberRow[]; // active + suspended
  affectedUserIds: string[];
  extraWorkspaceIds: string[]; // set-aside workspaces deleted with accounts
  blockers: string[];
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

async function loadContext(
  admin: AdminClient,
  userId: string,
  workspaceId: string,
): Promise<Context | { error: string; status: number }> {
  const { data: workspaces, error: wsError } = await admin
    .from("workspaces")
    .select("id, name, owner_user_id")
    .eq("id", workspaceId)
    .limit(1);
  if (wsError) return { error: "internal", status: 500 };
  if (!workspaces || workspaces.length === 0) {
    return { error: "no_workspace", status: 404 };
  }
  const workspace = workspaces[0] as Record<string, unknown>;

  const { data: memberData, error: memberError } = await admin
    .from("workspace_members")
    .select("workspace_id, user_id, role, status")
    .eq("workspace_id", workspaceId);
  if (memberError) return { error: "internal", status: 500 };
  const members = (memberData ?? []) as MemberRow[];
  const me = members.find((m) => m.user_id === userId && m.status === "active");
  if (!me) return { error: "no_workspace", status: 403 };

  const currentMembers = members.filter(
    (m) => m.status === "active" || m.status === "suspended",
  );
  const isOwner = me.role === "owner";
  const kind = isOwner ? "owner_workspace" : "member_account";
  const affectedUserIds = isOwner
    ? [...new Set(currentMembers.map((m) => m.user_id))]
    : [userId];

  // Blockers + set-aside workspaces, per affected account.
  const blockers = new Set<string>();
  const extraWorkspaceIds = new Set<string>();
  for (const affectedId of affectedUserIds) {
    const { data: memberships, error } = await admin
      .from("workspace_members")
      .select("workspace_id, user_id, role, status")
      .eq("user_id", affectedId);
    if (error) return { error: "internal", status: 500 };
    for (const m of (memberships ?? []) as MemberRow[]) {
      if (m.workspace_id === workspaceId) continue;
      if (m.status === "active" || m.status === "suspended") {
        blockers.add("member_of_other_workspace");
      }
    }
    const { data: owned, error: ownedError } = await admin
      .from("workspaces")
      .select("id")
      .eq("owner_user_id", affectedId);
    if (ownedError) return { error: "internal", status: 500 };
    for (const w of (owned ?? []) as Array<Record<string, unknown>>) {
      const ownedId = String(w.id);
      if (ownedId === workspaceId) continue;
      const { data: others, error: othersError } = await admin
        .from("workspace_members")
        .select("user_id, status")
        .eq("workspace_id", ownedId);
      if (othersError) return { error: "internal", status: 500 };
      const hasOthers = ((others ?? []) as MemberRow[]).some(
        (m) =>
          m.user_id !== affectedId &&
          (m.status === "active" || m.status === "suspended"),
      );
      if (hasOthers) blockers.add("owns_shared_workspace");
      else extraWorkspaceIds.add(ownedId);
    }
  }

  return {
    workspaceId,
    workspaceName: String(workspace.name ?? ""),
    role: me.role,
    kind,
    members,
    currentMembers,
    affectedUserIds,
    extraWorkspaceIds: [...extraWorkspaceIds],
    blockers: [...blockers],
  };
}

function passwordRequiredFor(user: Record<string, unknown>): boolean {
  const identities = user.identities;
  if (Array.isArray(identities) && identities.length > 0) {
    return identities.some(
      (i) =>
        i && typeof i === "object" &&
        (i as Record<string, unknown>).provider === "email",
    );
  }
  // No identity list on the token: assume a password exists and check
  // it, rather than skipping the confirmation.
  return true;
}

function resendConfigured(): { apiKey: string; domain: string } | null {
  const apiKey = (Deno.env.get("RESEND_API_KEY") ?? "").trim();
  const domain = (Deno.env.get("RESEND_SENDING_DOMAIN") ?? "").trim()
    .toLowerCase();
  if (!apiKey || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return null;
  return { apiKey, domain };
}

function previewBody(ctx: Context, user: Record<string, unknown>) {
  return {
    workspaceId: ctx.workspaceId,
    workspaceName: ctx.workspaceName,
    role: ctx.role,
    kind: ctx.kind,
    memberCount: ctx.currentMembers.length,
    affectedAccountCount: ctx.affectedUserIds.length,
    extraWorkspacesToDelete: ctx.extraWorkspaceIds.length,
    passwordRequired: passwordRequiredFor(user),
    blockers: ctx.blockers,
    notificationConfigured: resendConfigured() !== null,
  };
}

async function notifyByEmail(
  recipients: Array<{ email: string; isActor: boolean }>,
  ctx: Context,
): Promise<{ status: string; sent: number; failed: number }> {
  const resend = resendConfigured();
  if (!resend) {
    return { status: "skipped_not_configured", sent: 0, failed: 0 };
  }
  let sent = 0;
  let failed = 0;
  for (const recipient of recipients) {
    const subject = recipient.isActor
      ? "Your RealtorCRM account has been deleted"
      : "Your RealtorCRM workspace has been deleted";
    const text = recipient.isActor
      ? ctx.kind === "owner_workspace"
        ? `You deleted the RealtorCRM workspace "${ctx.workspaceName}" and every current member account in it, including yours. This was immediate and cannot be undone. Connected Gmail access was revoked where Google accepted the revocation; you can also check your Google Account's third-party access page.`
        : `You deleted your RealtorCRM account. You have left the workspace "${ctx.workspaceName}", which remains for its other members. This was immediate and cannot be undone. Connected Gmail access was revoked where Google accepted the revocation; you can also check your Google Account's third-party access page.`
      : `The owner deleted the RealtorCRM workspace "${ctx.workspaceName}" and every current member account in it, including yours. This was immediate and cannot be undone. Connected Gmail access was revoked where Google accepted the revocation; you can also check your Google Account's third-party access page.`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resend.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `RealtorCRM <notifications@${resend.domain}>`,
          to: [recipient.email],
          subject,
          text,
        }),
        signal: controller.signal,
      });
      await res.text().catch(() => "");
      if (res.ok) sent++;
      else failed++;
    } catch {
      failed++;
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    status: failed === 0 ? "sent" : sent > 0 ? "partial" : "failed",
    sent,
    failed,
  };
}

async function handleDelete(
  admin: AdminClient,
  user: Record<string, unknown>,
  body: Record<string, unknown>,
): Promise<Response> {
  const userId = String(user.id);
  const workspaceId = body.workspaceId;
  if (!isUuid(workspaceId)) {
    return jsonResponse({ error: "workspace_required" }, 400);
  }
  const ctx = await loadContext(admin, userId, workspaceId);
  if ("error" in ctx) return jsonResponse({ error: ctx.error }, ctx.status);

  // Typed-name confirmation, exact after trimming (same rule as the
  // old workspace-delete RPC).
  const typedName = typeof body.confirmName === "string"
    ? body.confirmName.trim()
    : "";
  if (!typedName || typedName !== ctx.workspaceName.trim()) {
    return jsonResponse({ error: "name_mismatch" }, 400);
  }

  // Password confirmation for password accounts, verified server-side.
  // The password is used for this one check and never logged/stored.
  if (passwordRequiredFor(user)) {
    const password = typeof body.password === "string" ? body.password : "";
    const email = typeof user.email === "string" ? user.email : "";
    if (!password || !email) {
      return jsonResponse({ error: "password_required" }, 400);
    }
    const anon = createAnonClient();
    const { data, error } = await anon.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data?.user || data.user.id !== userId) {
      return jsonResponse({ error: "password_mismatch" }, 403);
    }
    // Discard the verification session immediately (local scope only:
    // the caller's real browser session is a different session).
    try {
      if (data.session) {
        await anon.auth.setSession(data.session);
        await anon.auth.signOut({ scope: "local" });
      }
    } catch { /* the session was never stored or returned */ }
  }

  if (ctx.blockers.length > 0) {
    return jsonResponse(
      { error: "deletion_blocked", blockers: ctx.blockers },
      409,
    );
  }

  // 1. Collect affected emails BEFORE deletion (notification + hashes).
  const recipients: Array<{ userId: string; email: string; isActor: boolean }> =
    [];
  for (const affectedId of ctx.affectedUserIds) {
    if (affectedId === userId && typeof user.email === "string" && user.email) {
      recipients.push({ userId: affectedId, email: user.email, isActor: true });
      continue;
    }
    const { data, error } = await admin.auth.admin.getUserById(affectedId);
    const email = data?.user?.email;
    if (error || typeof email !== "string" || !email) {
      return jsonResponse({ error: "member_lookup_failed" }, 500);
    }
    recipients.push({
      userId: affectedId,
      email,
      isActor: affectedId === userId,
    });
  }

  // 2. Deletion record first (partial until finalized). If it cannot
  //    be written, nothing destructive happens.
  const [workspaceHash, actorHash] = await Promise.all([
    sha256Hex(ctx.workspaceId),
    sha256Hex(userId),
  ]);
  const userIdHashes = await Promise.all(
    ctx.affectedUserIds.map((id) => sha256Hex(id)),
  );
  const emailHashes = await Promise.all(
    recipients.map((r) => sha256Hex(r.email.trim().toLowerCase())),
  );
  const { data: recordRows, error: recordError } = await admin
    .from("account_deletions")
    .insert({
      kind: ctx.kind,
      outcome: "partial",
      workspace_id_hash: workspaceHash,
      actor_user_id_hash: actorHash,
      deleted_user_id_hashes: userIdHashes,
      deleted_email_hashes: emailHashes,
      member_count: ctx.currentMembers.length,
      detail_codes: ["started"],
    })
    .select("id");
  if (recordError || !recordRows || recordRows.length === 0) {
    return jsonResponse({ error: "deletion_record_failed" }, 503);
  }
  const recordId = String((recordRows[0] as Record<string, unknown>).id);
  const detailCodes = new Set<string>();
  const finalize = async (patch: Record<string, unknown>) => {
    const { error } = await admin
      .from("account_deletions")
      .update({ ...patch, detail_codes: [...detailCodes] })
      .eq("id", recordId);
    return !error;
  };

  // 3. Revoke + delete every in-scope mailbox connection: all rows in
  //    the workspace(s) being deleted (personal + shared, including
  //    former members' leftovers) and every affected account's
  //    personal rows anywhere. Member case: the shared mailbox of the
  //    workspace they are leaving is NOT touched.
  const workspaceScope = ctx.kind === "owner_workspace"
    ? [ctx.workspaceId, ...ctx.extraWorkspaceIds]
    : [...ctx.extraWorkspaceIds];
  const connectionById = new Map<string, Record<string, unknown>>();
  const collectConnections = async (
    query: PromiseLike<{ data: unknown; error: unknown }>,
  ) => {
    const { data, error } = await query;
    if (error) return false;
    for (const row of (data ?? []) as Array<Record<string, unknown>>) {
      connectionById.set(String(row.id), row);
    }
    return true;
  };
  const connSelect =
    "id, workspace_id, user_id, kind, provider, email_address, refresh_token_ciphertext, refresh_token_iv";
  if (workspaceScope.length > 0) {
    const ok = await collectConnections(
      admin.from("mailbox_connections").select(connSelect)
        .in("workspace_id", workspaceScope),
    );
    if (!ok) {
      detailCodes.add("mailbox_lookup_failed");
      await finalize({ outcome: "partial" });
      return jsonResponse({ error: "deletion_failed", stage: "mailbox" }, 500);
    }
  }
  {
    const ok = await collectConnections(
      admin.from("mailbox_connections").select(connSelect)
        .eq("kind", "personal")
        .in("user_id", ctx.affectedUserIds),
    );
    if (!ok) {
      detailCodes.add("mailbox_lookup_failed");
      await finalize({ outcome: "partial" });
      return jsonResponse({ error: "deletion_failed", stage: "mailbox" }, 500);
    }
  }
  const connections = [...connectionById.values()];
  const mailboxAddresses = [
    ...new Set(
      connections
        .map((c) => c.email_address)
        .filter((a): a is string => typeof a === "string" && a.length > 0),
    ),
  ];
  const revokeSummary = await revokeAndDeleteConnections(
    admin,
    connections.map((row) => ({
      id: String(row.id),
      provider: String(row.provider),
      email_address: typeof row.email_address === "string"
        ? row.email_address
        : null,
      refresh_token_ciphertext:
        typeof row.refresh_token_ciphertext === "string"
          ? row.refresh_token_ciphertext
          : null,
      refresh_token_iv: typeof row.refresh_token_iv === "string"
        ? row.refresh_token_iv
        : null,
    })),
  );
  for (const code of revokeSummary.codes) detailCodes.add(code);

  // 4. Scrub send history + sender profiles. Auth-user cascade would
  //    remove affected users' own rows anyway; this also covers rows
  //    belonging to people whose accounts survive (former members who
  //    sent from the shared address) and any partial-failure residue.
  let outboundScrubbed = 0;
  {
    const rowById = new Map<string, Record<string, unknown>>();
    const collectOutbound = async (
      column: string,
      values: string[],
    ) => {
      // Paginated with a stable order: PostgREST caps a response at
      // 1000 rows by default, and scrubbing updates rows in place.
      for (let from = 0;; from += 1000) {
        const { data, error } = await admin
          .from("outbound_messages")
          .select("id, user_id, sender_address, reply_to_email, metadata")
          .in(column, values)
          .order("id", { ascending: true })
          .range(from, from + 999);
        if (error || !data || data.length === 0) break;
        for (const row of data as Array<Record<string, unknown>>) {
          rowById.set(String(row.id), row);
        }
        if (data.length < 1000) break;
      }
    };
    await collectOutbound("user_id", ctx.affectedUserIds);
    if (mailboxAddresses.length > 0) {
      await collectOutbound("sender_address", mailboxAddresses);
    }
    for (const row of rowById.values()) {
      const metadata = (row.metadata && typeof row.metadata === "object")
        ? { ...(row.metadata as Record<string, unknown>) }
        : {};
      const hadMailboxMeta = "mailbox_connection_id" in metadata ||
        "mailbox_kind" in metadata || "reply_token" in metadata;
      delete metadata.mailbox_connection_id;
      delete metadata.mailbox_kind;
      delete metadata.reply_token;
      const senderIsMailbox = typeof row.sender_address === "string" &&
        mailboxAddresses.includes(row.sender_address);
      const replyIsMailbox = typeof row.reply_to_email === "string" &&
        mailboxAddresses.includes(row.reply_to_email);
      if (!hadMailboxMeta && !senderIsMailbox && !replyIsMailbox) continue;
      const { error } = await admin
        .from("outbound_messages")
        .update({
          sender_address: senderIsMailbox ? null : row.sender_address,
          reply_to_email: replyIsMailbox ? null : row.reply_to_email,
          metadata,
        })
        .eq("id", row.id);
      if (!error) outboundScrubbed++;
      else detailCodes.add("outbound_scrub_failed");
    }
    // Sender profiles: reply_to_email is NOT NULL, so scrubbing a
    // profile that holds a connected address means deleting the
    // profile row (the member can recreate it). Affected accounts'
    // profiles go regardless.
    const { error: profileError } = await admin
      .from("email_sender_profiles")
      .delete()
      .in("user_id", ctx.affectedUserIds);
    if (profileError) detailCodes.add("sender_profile_delete_failed");
    if (mailboxAddresses.length > 0) {
      // Scoped to this workspace's people (current + former) so an
      // unrelated account elsewhere that happens to use the same
      // Reply-To keeps its profile.
      const peopleIds = [
        ...new Set([
          ...ctx.affectedUserIds,
          ...ctx.members.map((m) => m.user_id),
        ]),
      ];
      const { data: profiles } = await admin
        .from("email_sender_profiles")
        .select("user_id, reply_to_email")
        .in("user_id", peopleIds);
      const scrubIds = ((profiles ?? []) as Array<Record<string, unknown>>)
        .filter((profile) =>
          typeof profile.reply_to_email === "string" &&
          mailboxAddresses.includes(profile.reply_to_email)
        )
        .map((profile) => String(profile.user_id));
      if (scrubIds.length > 0) {
        const { error } = await admin
          .from("email_sender_profiles")
          .delete()
          .in("user_id", scrubIds);
        if (error) detailCodes.add("sender_profile_delete_failed");
      }
    }
    // Directory + audit labels + invitations: a deleted account's
    // name/email must not linger in a workspace that survives (member
    // case). Owner case cascades with the workspace anyway.
    const affectedEmails = recipients.map((r) => r.email.trim().toLowerCase());
    {
      const { error } = await admin
        .from("team_members")
        .update({
          name: "Deleted member",
          email: "",
          phone: "",
          avatar_url: null,
          notes: "",
          active: false,
        })
        .in("auth_user_id", ctx.affectedUserIds);
      if (error) detailCodes.add("directory_scrub_failed");
    }
    for (const labelColumn of ["actor_label", "target_label"]) {
      const { error } = await admin
        .from("workspace_permission_changes")
        .update({ [labelColumn]: "Deleted member" })
        .in(labelColumn, affectedEmails);
      if (error) detailCodes.add("audit_label_scrub_failed");
    }
    {
      const { error } = await admin
        .from("workspace_invitations")
        .delete()
        .in("normalized_email", affectedEmails);
      if (error) detailCodes.add("invitation_delete_failed");
    }
  }

  // Avatar files (best effort; auth deletion does not remove Storage).
  for (const affectedId of ctx.affectedUserIds) {
    try {
      const { data: files } = await admin.storage
        .from("avatars")
        .list(affectedId);
      const paths = (files ?? [])
        .map((f: Record<string, unknown>) => `${affectedId}/${String(f.name)}`)
        .filter((path: string) => !path.endsWith("/"));
      if (paths.length > 0) {
        const { error } = await admin.storage.from("avatars").remove(paths);
        if (error) detailCodes.add("avatar_delete_failed");
      }
    } catch {
      detailCodes.add("avatar_delete_failed");
    }
  }

  // 5. Delete workspace(s). Owner: the workspace itself + set-aside
  //    workspaces. Member: only their set-aside workspaces; the
  //    workspace they leave keeps standing.
  const workspacesToDelete = ctx.kind === "owner_workspace"
    ? [ctx.workspaceId, ...ctx.extraWorkspaceIds]
    : [...ctx.extraWorkspaceIds];
  for (const id of workspacesToDelete) {
    const { error } = await admin.from("workspaces").delete().eq("id", id);
    if (error) {
      detailCodes.add("workspace_delete_failed");
      await finalize({
        outcome: "partial",
        mailbox_connections: revokeSummary.connections,
        google_revoked: revokeSummary.googleRevoked,
        google_revoke_failed: revokeSummary.googleRevokeFailed,
        mailbox_delete_failed: revokeSummary.deleteFailed,
        outbound_scrubbed: outboundScrubbed,
      });
      return jsonResponse(
        { error: "deletion_failed", stage: "workspace" },
        500,
      );
    }
  }

  // 6. Delete auth users (cascade removes remaining per-user rows,
  //    memberships included). Continue past individual failures and
  //    record them honestly.
  let authDeleted = 0;
  let authFailed = 0;
  for (const affectedId of ctx.affectedUserIds) {
    const { error } = await admin.auth.admin.deleteUser(affectedId);
    if (error) {
      authFailed++;
      detailCodes.add("auth_delete_failed");
    } else {
      authDeleted++;
    }
  }

  // 7. Notify (emails were collected before deletion).
  const notification = await notifyByEmail(recipients, ctx);
  if (notification.status === "skipped_not_configured") {
    detailCodes.add("notification_skipped_not_configured");
  } else if (notification.failed > 0) {
    detailCodes.add("notification_failed");
  }

  // 8. Finalize the record with the real outcome.
  const partial = authFailed > 0 || revokeSummary.deleteFailed > 0;
  const recordFinalized = await finalize({
    outcome: partial ? "partial" : "completed",
    auth_users_deleted: authDeleted,
    auth_users_failed: authFailed,
    mailbox_connections: revokeSummary.connections,
    google_revoked: revokeSummary.googleRevoked,
    google_revoke_failed: revokeSummary.googleRevokeFailed,
    mailbox_delete_failed: revokeSummary.deleteFailed,
    outbound_scrubbed: outboundScrubbed,
    notification_status: notification.status,
    notifications_sent: notification.sent,
    notifications_failed: notification.failed,
  });

  return jsonResponse({
    deleted: true,
    partial,
    kind: ctx.kind,
    memberCount: ctx.currentMembers.length,
    affectedAccountCount: ctx.affectedUserIds.length,
    authUsersDeleted: authDeleted,
    authUsersFailed: authFailed,
    mailboxConnections: revokeSummary.connections,
    googleRevoked: revokeSummary.googleRevoked,
    googleRevokeFailed: revokeSummary.googleRevokeFailed,
    notificationStatus: notification.status,
    notificationsSent: notification.sent,
    notificationsFailed: notification.failed,
    recordFinalized,
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  try {
    if (request.method !== "POST") {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }
    const authorization = request.headers.get("authorization") ?? "";
    if (!authorization) return jsonResponse({ error: "unauthorized" }, 401);
    const userClient = createUserClient(authorization);
    const { data: { user }, error } = await userClient.auth.getUser();
    if (error || !user) return jsonResponse({ error: "unauthorized" }, 401);
    const body = (await readJsonBody(request, 8192)) as Record<
      string,
      unknown
    >;
    const admin = createAdminClient();
    if (body.action === "preview") {
      if (!isUuid(body.workspaceId)) {
        return jsonResponse({ error: "workspace_required" }, 400);
      }
      const ctx = await loadContext(admin, user.id, body.workspaceId);
      if ("error" in ctx) return jsonResponse({ error: ctx.error }, ctx.status);
      return jsonResponse(
        previewBody(ctx, user as unknown as Record<string, unknown>),
      );
    }
    if (body.action === "delete") {
      return await handleDelete(
        admin,
        user as unknown as Record<string, unknown>,
        body,
      );
    }
    return jsonResponse({ error: "unknown_action" }, 400);
  } catch {
    return jsonResponse({ error: "internal" }, 500);
  }
});
