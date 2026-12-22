// Mailbox hardening (2026-12-22): disconnect checks Google's revoke
// answer and the local delete; member removal/leave cleanup revokes
// the departed member's PERSONAL mailbox only; a definitive
// token_revoked clears address + token in place.
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { FakeDb } from "../helpers/fake-db.mjs";

const oauth = await import(
  new URL("../../supabase/functions/_shared/mailbox-oauth.ts", import.meta.url)
    .href
);
const send = await import(
  new URL("../../supabase/functions/_shared/mailbox-send.ts", import.meta.url)
    .href
);
const ENC_KEY = Buffer.from(new Uint8Array(32).fill(7)).toString("base64");
const FN = "https://unit-test.supabase.co/functions/v1/mailbox-connect";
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
    MAILBOX_APP_URL: "https://crm.example.com",
    MAILBOX_OAUTH_STATE_SECRET: "test-state-secret-that-is-long-enough-32+",
    MAILBOX_TOKEN_ENCRYPTION_KEY: ENC_KEY,
  });
  handler = await globalThis.__edge.load("mailbox-connect");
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

async function seed() {
  const db = new FakeDb().install();
  const owner = randomUUID();
  const member = randomUUID();
  const ws = randomUUID();
  db.users.set("owner-token", owner);
  db.users.set("member-token", member);
  db.seed("workspace_members", [
    { workspace_id: ws, user_id: owner, role: "owner", status: "active" },
    { workspace_id: ws, user_id: member, role: "agent", status: "active" },
  ]);
  db.seed("mailbox_connections", [
    await connection(ws, owner, "personal", "owner@gmail.com"),
    await connection(ws, member, "personal", "member@gmail.com"),
    await connection(ws, owner, "shared", "team@gmail.com"),
  ]);
  return { db, owner, member, ws };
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

function stubRevoke(ok) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return new Response(ok ? "" : "no", { status: ok ? 200 : 500 });
  };
  return calls;
}

test("disconnect: googleRevoked=true only when Google accepts", async () => {
  const { db } = await seed();
  stubRevoke(true);
  const res = await post("owner-token", {
    action: "disconnect",
    kind: "personal",
    provider: "gmail",
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.disconnected, true);
  assert.equal(body.googleRevoked, true);
  assert.equal(db.table("mailbox_connections").length, 2);
});

test("disconnect: Google refusal still deletes locally but reports googleRevoked=false", async () => {
  const { db, owner } = await seed();
  stubRevoke(false);
  const res = await post("owner-token", {
    action: "disconnect",
    kind: "personal",
    provider: "gmail",
  });
  const body = await res.json();
  assert.equal(body.disconnected, true);
  assert.equal(body.googleRevoked, false);
  assert.ok(
    !db.table("mailbox_connections").some(
      (c) => c.user_id === owner && c.kind === "personal",
    ),
  );
});

test("disconnect: a failed local delete is an error, never a false success", async () => {
  const { db } = await seed();
  stubRevoke(true);
  db.failWhen(
    (entry) => entry.kind === "table" && entry.table === "mailbox_connections" &&
      entry.op === "delete",
    { code: "XX000", message: "injected" },
  );
  const res = await post("owner-token", {
    action: "disconnect",
    kind: "personal",
    provider: "gmail",
  });
  assert.equal(res.status, 500);
  const body = await res.json();
  assert.equal(body.error, "disconnect_failed");
  assert.equal(body.googleRevoked, true);
  assert.equal(db.table("mailbox_connections").length, 3);
});

test("disconnect_member: removed member's personal revoked+deleted, shared untouched", async () => {
  const { db, member, ws } = await seed();
  // Still active: refused.
  stubRevoke(true);
  let res = await post("owner-token", {
    action: "disconnect_member",
    workspaceId: ws,
    targetUserId: member,
  });
  assert.equal(res.status, 409);
  assert.equal(db.table("mailbox_connections").length, 3);

  db.table("workspace_members").find((m) => m.user_id === member).status =
    "removed";
  res = await post("owner-token", {
    action: "disconnect_member",
    workspaceId: ws,
    targetUserId: member,
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.disconnected, true);
  assert.equal(body.googleRevoked, true);
  const remaining = db.table("mailbox_connections");
  assert.equal(remaining.length, 2);
  assert.ok(remaining.some((c) => c.kind === "shared"));
  assert.ok(!remaining.some((c) => c.user_id === member));
});

test("disconnect_member: a non-manager cannot clean up somebody else", async () => {
  const { db, owner, member, ws } = await seed();
  db.table("workspace_members").find((m) => m.user_id === owner).status =
    "removed";
  stubRevoke(true);
  const res = await post("member-token", {
    action: "disconnect_member",
    workspaceId: ws,
    targetUserId: owner,
  });
  assert.equal(res.status, 403);
  assert.equal(db.table("mailbox_connections").length, 3);
  assert.ok(member);
});

test("disconnect_departed_self: leaver cleans own personal mailbox only", async () => {
  const { db, member, ws } = await seed();
  db.table("workspace_members").find((m) => m.user_id === member).status =
    "removed";
  stubRevoke(true);
  const res = await post("member-token", {
    action: "disconnect_departed_self",
    workspaceId: ws,
  });
  assert.equal(res.status, 200);
  const remaining = db.table("mailbox_connections");
  assert.ok(remaining.some((c) => c.kind === "shared"));
  assert.ok(!remaining.some((c) => c.user_id === member));
});

test("markConnectionRevoked clears address + token and sets status revoked", async () => {
  const { db, member } = await seed();
  const row = db.table("mailbox_connections").find(
    (c) => c.user_id === member,
  );
  const admin = db.client({ authorization: null });
  assert.equal(await send.markConnectionRevoked(admin, row.id), true);
  const after = db.table("mailbox_connections").find((c) => c.id === row.id);
  assert.equal(after.status, "revoked");
  assert.equal(after.email_address, null);
  assert.equal(after.refresh_token_ciphertext, null);
  assert.equal(after.refresh_token_iv, null);
  assert.equal(after.last_error_code, "token_revoked");
  // And route planning never selects a cleared row.
  const steps = send.planRoute("members_own", [after], []);
  assert.deepEqual(steps, [{ via: "resend" }]);
});

test("disconnect: skips Google revoke when another active connection shares the same Gmail", async () => {
  const db = new FakeDb().install();
  const owner = randomUUID();
  const ws = randomUUID();
  db.users.set("owner-token", owner);
  db.seed("workspace_members", [
    { workspace_id: ws, user_id: owner, role: "owner", status: "active" },
  ]);
  db.seed("mailbox_connections", [
    await connection(ws, owner, "personal", "same@gmail.com"),
    await connection(ws, owner, "shared", "same@gmail.com"),
  ]);
  const calls = stubRevoke(true);

  // Disconnecting personal keeps shared intact and skips Google /revoke.
  const res1 = await post("owner-token", {
    action: "disconnect",
    kind: "personal",
    provider: "gmail",
  });
  assert.equal(res1.status, 200);
  const b1 = await res1.json();
  assert.equal(b1.disconnected, true);
  assert.equal(b1.sharedAccountKept, true);
  assert.equal(b1.googleRevoked, null);
  assert.equal(calls.length, 0);
  assert.equal(db.table("mailbox_connections").length, 1);

  // Disconnecting the remaining shared row revokes at Google.
  const res2 = await post("owner-token", {
    action: "disconnect",
    kind: "shared",
    provider: "gmail",
  });
  assert.equal(res2.status, 200);
  const b2 = await res2.json();
  assert.equal(b2.disconnected, true);
  assert.equal(b2.googleRevoked, true);
  assert.equal(calls.length, 1);
  assert.equal(db.table("mailbox_connections").length, 0);
});
