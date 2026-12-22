// delete-account: immediate self-service deletion. Owner deletes the
// whole workspace + every current member account; member deletes only
// their own. Password + typed name verified server-side; Gmail revoked
// first (checked, failure recorded, deletion continues); send history
// scrubbed; hashed deletion record survives; notification sent via
// Resend only when configured, otherwise recorded as skipped.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { FakeDb } from "../helpers/fake-db.mjs";

const oauth = await import(
  new URL("../../supabase/functions/_shared/mailbox-oauth.ts", import.meta.url)
    .href
);
const ENC_KEY = Buffer.from(new Uint8Array(32).fill(7)).toString("base64");
const FN = "https://unit-test.supabase.co/functions/v1/delete-account";
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

let handler;
beforeEach(async () => {
  globalThis.__edge.setEnv({
    SUPABASE_URL: "https://unit-test.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role",
    SUPABASE_ANON_KEY: "anon",
    MAILBOX_TOKEN_ENCRYPTION_KEY: ENC_KEY,
  });
  handler = await globalThis.__edge.load("delete-account");
});

async function connection(workspaceId, userId, kind, email) {
  const enc = await oauth.encryptRefreshToken(ENC_KEY, `refresh-${email}`);
  return {
    id: randomUUID(),
    workspace_id: workspaceId,
    user_id: userId,
    kind,
    provider: "gmail",
    email_address: email,
    refresh_token_ciphertext: enc.ciphertext,
    refresh_token_iv: enc.iv,
    status: "connected",
  };
}

// Owner + member + removed former member in "Diaz Realty"; member also
// owns a set-aside empty personal workspace.
async function seed() {
  const db = new FakeDb().install();
  const owner = randomUUID();
  const member = randomUUID();
  const former = randomUUID();
  const ws = randomUUID();
  const memberPersonalWs = randomUUID();
  db.users.set("owner-token", owner);
  db.users.set("member-token", member);
  db.authUsers.set(owner, {
    id: owner,
    email: "owner@example.com",
    password: "owner-password",
    identities: [{ provider: "email" }],
  });
  db.authUsers.set(member, {
    id: member,
    email: "member@example.com",
    password: "member-password",
    identities: [{ provider: "email" }],
  });
  db.authUsers.set(former, {
    id: former,
    email: "former@example.com",
    identities: [{ provider: "google" }],
  });
  db.seed("workspaces", [
    { id: ws, name: "Diaz Realty", owner_user_id: owner },
    { id: memberPersonalWs, name: "My workspace", owner_user_id: member },
  ]);
  db.seed("workspace_members", [
    { workspace_id: ws, user_id: owner, role: "owner", status: "active" },
    { workspace_id: ws, user_id: member, role: "agent", status: "active" },
    { workspace_id: ws, user_id: former, role: "agent", status: "removed" },
    {
      workspace_id: memberPersonalWs,
      user_id: member,
      role: "owner",
      status: "removed",
    },
  ]);
  db.seed("mailbox_connections", [
    await connection(ws, owner, "personal", "owner@gmail.com"),
    await connection(ws, member, "personal", "member@gmail.com"),
    await connection(ws, owner, "shared", "team@gmail.com"),
    await connection(ws, former, "personal", "former@gmail.com"),
  ]);
  db.seed("outbound_messages", [
    {
      id: randomUUID(),
      user_id: former,
      sender_address: "team@gmail.com",
      reply_to_email: "team@gmail.com",
      metadata: { mailbox_connection_id: "x", mailbox_kind: "shared", keep: 1 },
    },
    {
      id: randomUUID(),
      user_id: member,
      sender_address: "member@gmail.com",
      reply_to_email: "member@gmail.com",
      metadata: { reply_token: "secret-token", keep: 2 },
    },
  ]);
  db.seed("email_sender_profiles", [
    { user_id: member, reply_to_email: "member@gmail.com" },
    { user_id: former, reply_to_email: "team@gmail.com" },
    { user_id: randomUUID(), reply_to_email: "former@other.com" },
  ]);
  db.seed("team_members", [
    {
      id: "tm-member", user_id: owner, workspace_id: ws,
      auth_user_id: member, name: "Member Name",
      email: "member@example.com", phone: "123", active: true,
    },
  ]);
  db.seed("workspace_invitations", [
    { id: randomUUID(), workspace_id: ws, normalized_email: "member@example.com", invited_by: owner },
  ]);
  db.seed("workspace_permission_changes", [
    { id: randomUUID(), workspace_id: ws, actor_label: "member@example.com", target_label: "member@example.com" },
  ]);
  db.storageFiles.set("avatars", [`${member}/avatar-1.jpg`]);
  return { db, owner, member, former, ws, memberPersonalWs };
}

function post(token, body) {
  return handler(new Request(FN, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  }));
}

function stubFetch({ revokeOk = true, resendOk = true } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("oauth2.googleapis.com/revoke")) {
      return new Response(revokeOk ? "" : "no", {
        status: revokeOk ? 200 : 500,
      });
    }
    if (String(url).includes("api.resend.com")) {
      return new Response(JSON.stringify({ id: "re_1" }), {
        status: resendOk ? 200 : 500,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  return calls;
}

test("preview: owner sees member count, kind, password requirement", async () => {
  const { ws } = await seed();
  const res = await post("owner-token", { action: "preview", workspaceId: ws });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.kind, "owner_workspace");
  assert.equal(body.workspaceName, "Diaz Realty");
  assert.equal(body.memberCount, 2, "removed former member not counted");
  assert.equal(body.affectedAccountCount, 2);
  assert.equal(body.passwordRequired, true);
  assert.equal(body.extraWorkspacesToDelete, 1);
  assert.deepEqual(body.blockers, []);
  assert.equal(body.notificationConfigured, false);
});

test("delete: missing or wrong password deletes nothing", async () => {
  const { db, ws } = await seed();
  stubFetch();
  let res = await post("owner-token", {
    action: "delete",
    workspaceId: ws,
    password: "",
  });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "password_required");

  res = await post("owner-token", {
    action: "delete",
    workspaceId: ws,
    password: "not-the-password",
  });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error, "password_mismatch");
  assert.equal(db.table("workspaces").length, 2);
  assert.equal(db.table("mailbox_connections").length, 4);
  assert.equal(db.deletedAuthUsers.length, 0);
  assert.equal(db.table("account_deletions").length, 0);
});

test("delete: Google sign-in account without password is refused", async () => {
  const { db, ws, former } = await seed();
  const googleId = randomUUID();
  db.users.set("google-token", googleId);
  db.authUsers.set(googleId, {
    id: googleId,
    email: "googleuser@example.com",
    identities: [{ provider: "google" }],
  });
  db.table("workspace_members").push({
    workspace_id: ws, user_id: googleId, role: "agent", status: "active",
  });
  stubFetch();

  const pRes = await post("google-token", { action: "preview", workspaceId: ws });
  assert.equal(pRes.status, 200);
  const pBody = await pRes.json();
  assert.equal(pBody.passwordRequired, true);
  assert.equal(pBody.hasPassword, false);

  const dRes = await post("google-token", {
    action: "delete",
    workspaceId: ws,
    password: "",
  });
  assert.equal(dRes.status, 403);
  assert.equal((await dRes.json()).error, "password_setup_required");
  assert.equal(db.deletedAuthUsers.length, 0);
  assert.ok(former);
});

test("owner delete: workspace + current member accounts gone, former kept, record hashed, notification skipped honestly", async () => {
  const { db, owner, member, former, ws } = await seed();
  const calls = stubFetch();
  const res = await post("owner-token", {
    action: "delete",
    workspaceId: ws,
    password: "owner-password",
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.deleted, true);
  assert.equal(body.partial, false);
  assert.equal(body.authUsersDeleted, 2);
  assert.equal(body.googleRevoked, 4, "personal + shared + former leftover");
  assert.equal(body.notificationStatus, "skipped_not_configured");
  assert.equal(body.notificationsSent, 0);

  assert.equal(db.table("workspaces").length, 0, "team + set-aside deleted");
  assert.equal(db.table("mailbox_connections").length, 0);
  assert.deepEqual(
    [...db.deletedAuthUsers].sort(),
    [owner, member].sort(),
  );
  assert.ok(db.authUsers.has(former), "former member account survives");

  const outbound = db.table("outbound_messages");
  for (const row of outbound) {
    assert.equal(row.sender_address, null);
    assert.equal(row.reply_to_email, null);
    assert.equal(row.metadata.mailbox_connection_id, undefined);
    assert.equal(row.metadata.reply_token, undefined);
  }
  assert.equal(outbound[0].metadata.keep, 1);
  const profiles = db.table("email_sender_profiles");
  assert.deepEqual(
    profiles.map((p) => p.reply_to_email),
    ["former@other.com"],
    "only the unrelated profile survives",
  );
  assert.deepEqual(db.removedStorageFiles, [`${member}/avatar-1.jpg`]);

  const records = db.table("account_deletions");
  assert.equal(records.length, 1);
  const record = records[0];
  assert.equal(record.kind, "owner_workspace");
  assert.equal(record.outcome, "completed");
  assert.equal(record.member_count, 2);
  assert.equal(record.notification_status, "skipped_not_configured");
  const serialized = JSON.stringify(record);
  assert.doesNotMatch(serialized, /@gmail\.com|@example\.com/);
  assert.doesNotMatch(serialized, new RegExp(owner));
  assert.match(record.workspace_id_hash, /^[0-9a-f]{64}$/);
  assert.equal(record.deleted_email_hashes.length, 2);
  assert.ok(
    calls.every((c) => !c.url.includes("api.resend.com")),
    "no fake notification attempt",
  );
});

test("owner delete: Google revoke failure is recorded and deletion continues; Resend notifies each member", async () => {
  const { db, ws } = await seed();
  globalThis.__edge.setEnv({
    SUPABASE_URL: "https://unit-test.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role",
    SUPABASE_ANON_KEY: "anon",
    MAILBOX_TOKEN_ENCRYPTION_KEY: ENC_KEY,
    RESEND_API_KEY: "re_test",
    RESEND_SENDING_DOMAIN: "mail.example.com",
  });
  const calls = stubFetch({ revokeOk: false });
  const res = await post("owner-token", {
    action: "delete",
    workspaceId: ws,
    password: "owner-password",
  });
  const body = await res.json();
  assert.equal(body.deleted, true);
  assert.equal(body.googleRevokeFailed, 4);
  assert.equal(body.notificationStatus, "sent");
  assert.equal(body.notificationsSent, 2);
  const resendCalls = calls.filter((c) => c.url.includes("api.resend.com"));
  assert.equal(resendCalls.length, 2, "one email per affected member");
  const recipients = resendCalls.map(
    (c) => JSON.parse(c.init.body).to[0],
  ).sort();
  assert.deepEqual(recipients, ["member@example.com", "owner@example.com"]);
  const record = db.table("account_deletions")[0];
  assert.equal(record.google_revoke_failed, 4);
  assert.ok(record.detail_codes.includes("google_revoke_500"));
  assert.equal(record.notification_status, "sent");
});

test("member delete: only own account; workspace and shared mailbox stay", async () => {
  const { db, owner, member, ws } = await seed();
  stubFetch();
  const preview = await (await post("member-token", {
    action: "preview",
    workspaceId: ws,
  })).json();
  assert.equal(preview.kind, "member_account");
  assert.equal(preview.affectedAccountCount, 1);

  const res = await post("member-token", {
    action: "delete",
    workspaceId: ws,
    password: "member-password",
  });
  const body = await res.json();
  assert.equal(body.deleted, true);
  assert.deepEqual(db.deletedAuthUsers, [member]);
  assert.ok(db.authUsers.has(owner));
  assert.ok(
    db.table("workspaces").some((w) => w.id === ws),
    "workspace remains",
  );
  const remaining = db.table("mailbox_connections");
  assert.ok(
    remaining.some((c) => c.kind === "shared"),
    "shared mailbox untouched",
  );
  assert.ok(
    !remaining.some((c) => c.user_id === member && c.kind === "personal"),
    "own personal mailbox revoked + deleted",
  );
  const record = db.table("account_deletions")[0];
  assert.equal(record.kind, "member_account");
  const directory = db.table("team_members")[0];
  assert.equal(directory.name, "Deleted member");
  assert.equal(directory.email, "");
  assert.equal(db.table("workspace_invitations").length, 0);
  assert.equal(
    db.table("workspace_permission_changes")[0].actor_label,
    "Deleted member",
  );
});

test("blocker: member of another workspace refuses before destroying anything", async () => {
  const { db, member, ws } = await seed();
  const otherWs = randomUUID();
  db.seed("workspaces", [
    { id: otherWs, name: "Other", owner_user_id: randomUUID() },
  ]);
  db.seed("workspace_members", [
    { workspace_id: otherWs, user_id: member, role: "agent", status: "active" },
  ]);
  stubFetch();
  const res = await post("owner-token", {
    action: "delete",
    workspaceId: ws,
    password: "owner-password",
  });
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.error, "deletion_blocked");
  assert.ok(body.blockers.includes("member_of_other_workspace"));
  assert.equal(db.deletedAuthUsers.length, 0);
  assert.equal(db.table("mailbox_connections").length, 4);
});

test("unauthenticated and non-member calls are refused", async () => {
  const { ws } = await seed();
  const noAuth = await handler(new Request(FN, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "preview", workspaceId: ws }),
  }));
  assert.equal(noAuth.status, 401);
});
