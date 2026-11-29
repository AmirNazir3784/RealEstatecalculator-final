// Edge Function tests for send-direct-email (Phase 2):
// - Connected personal Gmail sends 1-to-1 email directly (even with no Resend)
// - Mailbox ambiguity stays queued and leased retry refuses to resend
// - Auth, ownership (RLS), missing email, unsubscribed contact, and Resend fallback
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { FakeDb } from "../helpers/fake-db.mjs";

const oauth = await import(
  new URL("../../supabase/functions/_shared/mailbox-oauth.ts", import.meta.url).href
);
const ENC_KEY = Buffer.from(new Uint8Array(32).fill(11)).toString("base64");
const USER = "44444444-4444-4444-8444-444444444444";
const WORKSPACE = "22222222-2222-4222-8222-222222222222";
const CONTACT = "ct_buyer_1";
const BASE_ENV = {
  SUPABASE_URL: "https://unit-test.supabase.co",
  SUPABASE_ANON_KEY: "anon-test-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key",
  GOOGLE_CLIENT_ID: "test-client-id",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  MAILBOX_TOKEN_ENCRYPTION_KEY: ENC_KEY,
};

let handler;
let realFetch;
beforeEach(async () => {
  realFetch = globalThis.fetch;
  globalThis.__edge.setEnv(BASE_ENV);
  handler = await globalThis.__edge.load("send-direct-email");
});
afterEach(() => { globalThis.fetch = realFetch; });

function scenario({ contacts = null, senderProfile = null, mailbox = false } = {}) {
  const db = new FakeDb();
  db.users.set("test-token", USER);
  db.seed("contacts", contacts ?? [{
    id: CONTACT, workspace_id: WORKSPACE, user_id: USER,
    full_name: "Taylor Buyer", email: "buyer@example.com", unsubscribe_detected_at: null,
  }]);
  if (senderProfile) db.seed("email_sender_profiles", [senderProfile]);
  if (mailbox) {
    db.seed("workspace_members", [{
      id: randomUUID(), workspace_id: WORKSPACE, user_id: USER,
      role: "owner", status: "active", created_at: "2026-09-01T00:00:00Z",
    }]);
  }
  db.rpc("realtoros_claim_manual_send", async (args, dbRef) => {
    const existing = dbRef.table("outbound_messages").find((r) => r.idempotency_key === args.p_idempotency_key);
    if (!existing) {
      const id = randomUUID();
      dbRef.seed("outbound_messages", [{
        id, workspace_id: WORKSPACE, user_id: args.p_user_id,
        contact_id: args.p_contact_id, template_id: args.p_template_id,
        message_kind: "manual", idempotency_key: args.p_idempotency_key,
        channel: "email", provider: "resend", recipient: args.p_recipient,
        subject: args.p_subject, body_snapshot: args.p_body_snapshot,
        sender_display_name: args.p_sender_display_name,
        sender_address: args.p_sender_address, reply_to_email: args.p_reply_to_email,
        status: "queued", queued_at: new Date().toISOString(),
        provider_message_id: null, sent_at: null, delivered_at: null,
        failed_at: null, error_code: null, error_message: null,
      }]);
      return { outcome: "created", message_id: id };
    }
    if (existing.status === "queued") return { outcome: "retry_claimed", message_id: existing.id };
    return { outcome: "existing", message_id: existing.id };
  });
  db.install();
  return db;
}

async function seedGmail(db) {
  const enc = await oauth.encryptRefreshToken(ENC_KEY, "refresh-token-1");
  db.seed("mailbox_connections", [{
    id: randomUUID(), workspace_id: WORKSPACE, user_id: USER,
    kind: "personal", provider: "gmail", email_address: "agent@gmail.com",
    refresh_token_ciphertext: enc.ciphertext, refresh_token_iv: enc.iv,
    status: "connected", last_error_code: null,
  }]);
}

function request(body = {}, token = "Bearer test-token") {
  return new Request("https://unit-test.supabase.co/functions/v1/send-direct-email", {
    method: "POST",
    headers: { ...(token ? { Authorization: token } : {}), "Content-Type": "application/json" },
    body: JSON.stringify({
      contact_id: CONTACT,
      subject: "Follow-up on 123 Oak St",
      body_text: "Hi Taylor, let me know when you would like to tour.",
      idempotency_key: randomUUID(),
      ...body,
    }),
  });
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

test("sends directly via connected Gmail mailbox even without Resend or Sender Profile", async () => {
  const db = scenario({ mailbox: true });
  await seedGmail(db);
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes("oauth2.googleapis.com/token")) return json({ access_token: "ya29.test" });
    if (String(url).includes("gmail.googleapis.com")) return json({ id: "gmail_direct_1" });
    return json({ id: "re_unexpected" });
  };
  const res = await handler(request());
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.message.status, "sent");
  assert.equal(data.message.provider, "gmail");
  assert.equal(data.message.recipient, "buyer@example.com");
  assert.equal(data.message.sender_address, "agent@gmail.com");
  assert.equal(calls.filter((u) => u.includes("resend")).length, 0);
  assert.equal(db.table("outbound_messages")[0].message_kind, "manual");
});

test("mailbox ambiguity leaves queued row and same-key retry marks unconfirmed without resending", async () => {
  const db = scenario({ mailbox: true });
  await seedGmail(db);
  let gmailCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes("oauth2.googleapis.com/token")) return json({ access_token: "ya29.test" });
    if (String(url).includes("gmail.googleapis.com")) { gmailCalls++; throw new Error("network dropped"); }
    return json({ id: "re_unexpected" });
  };
  const key = randomUUID();
  const r1 = await (await handler(request({ idempotency_key: key }))).json();
  assert.equal(r1.ok, false);
  assert.equal(r1.error, "provider_ambiguous");
  assert.equal(db.table("outbound_messages")[0].status, "queued");

  const r2 = await (await handler(request({ idempotency_key: key }))).json();
  assert.equal(r2.ok, true);
  assert.equal(r2.message.status, "failed");
  assert.equal(r2.message.error_code, "mailbox_outcome_unconfirmed");
  assert.equal(gmailCalls, 1);
});

test("enforces auth, contact presence, valid email, unsubscribed refusal, and disabled switch", async () => {
  const unauth = await handler(request({}, ""));
  assert.equal(unauth.status, 401);

  scenario({ contacts: [] });
  assert.equal((await handler(request())).status, 404);

  scenario({
    contacts: [{ id: CONTACT, user_id: USER, full_name: "No Mail", email: "", unsubscribe_detected_at: null }],
  });
  const noMailRes = await handler(request());
  assert.equal(noMailRes.status, 422);
  assert.equal((await noMailRes.json()).error, "contact_missing_email");

  scenario({
    contacts: [{ id: CONTACT, user_id: USER, full_name: "Unsub", email: "u@example.com", unsubscribe_detected_at: "2026-11-01T00:00:00Z" }],
  });
  const unsubRes = await handler(request());
  assert.equal(unsubRes.status, 422);
  assert.equal((await unsubRes.json()).error, "suppressed_recipient");

  const disabledDb = scenario({
    mailbox: true,
    senderProfile: { user_id: USER, display_name: "Agent", reply_to_email: "agent@example.com", is_enabled: false, provider: "resend" },
  });
  await seedGmail(disabledDb);
  const disRes = await handler(request());
  assert.equal(disRes.status, 422);
  assert.equal((await disRes.json()).error, "sender_profile_disabled");
});

test("falls back to Resend when no mailbox is connected and sender profile is enabled", async () => {
  globalThis.__edge.setEnv({
    ...BASE_ENV,
    RESEND_API_KEY: "re_test_key",
    RESEND_SENDING_DOMAIN: "mail.example.com",
  });
  const db = scenario({
    senderProfile: { user_id: USER, display_name: "Agent Smith", reply_to_email: "agent@example.org", is_enabled: true, provider: "resend" },
  });
  globalThis.fetch = async () => json({ id: "re_direct_99" });
  const res = await handler(request());
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.message.provider, "resend");
  assert.equal(body.message.status, "sent");
  assert.equal(db.table("outbound_messages")[0].recipient, "buyer@example.com");
});
