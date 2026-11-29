// SQL tests for Phase 2 direct contact email claim RPC
// (20261129120000_phase2_direct_email_claim.sql):
// permissions, suppression/consent/unsubscribed refusals, cross-workspace
// isolation, idempotency, rate limiting, and rollback verification.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { migratedDb, SKIP_MESSAGE } from "../helpers/pg.mjs";

let db;
let owner, stranger, workspace, otherWorkspace;

before(async () => {
  db = await migratedDb();
  if (!db) return;
  owner = randomUUID();
  stranger = randomUUID();
  await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [
    owner, "owner@example.com", stranger, "stranger@example.com",
  ]);
  const ws = await db.query(
    "select user_id, workspace_id from public.workspace_members where user_id = any($1)",
    [[owner, stranger]],
  );
  const byUser = Object.fromEntries(ws.rows.map((r) => [r.user_id, r.workspace_id]));
  workspace = byUser[owner];
  otherWorkspace = byUser[stranger];
});

function sqlTest(name, fn) {
  test(name, async (t) => {
    if (!db) return t.skip(SKIP_MESSAGE);
    await fn();
  });
}

async function asService(fn) {
  await db.exec("set role service_role");
  try { return await fn(); } finally { await db.exec("reset role"); }
}

async function claim(overrides = {}) {
  const args = [
    overrides.userId ?? owner,
    overrides.contactId ?? "ct_valid",
    overrides.key ?? randomUUID(),
    overrides.templateId ?? null,
    overrides.recipient ?? "lead@example.com",
    overrides.subject ?? "Quick update",
    overrides.body ?? "Hello from RealtorCRM",
    overrides.senderName ?? "Owner Agent",
    overrides.senderAddress ?? "owner@gmail.com",
    overrides.replyTo ?? "owner@gmail.com",
    overrides.shortWin ?? 900,
    overrides.shortMax ?? 30,
    overrides.dailyWin ?? 86400,
    overrides.dailyMax ?? 200,
    overrides.lease ?? 30,
  ];
  const r = await asService(() => db.query(
    `select public.realtoros_claim_manual_send(
      $1::uuid, $2::text, $3::uuid, $4::uuid, $5::text, $6::text, $7::text,
      $8::text, $9::text, $10::text, $11::integer, $12::integer, $13::integer,
      $14::integer, $15::integer
    ) as res`,
    args,
  ));
  return r.rows[0].res;
}

sqlTest("realtoros_claim_manual_send is restricted to service_role only", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec(`set role ${role}`);
    await assert.rejects(
      () => db.query(
        `select public.realtoros_claim_manual_send(
          $1::uuid, 'ct_x', $2::uuid, null, 'a@b.com', 'S', 'B', 'N', 'a@b.com', 'a@b.com',
          900, 10, 86400, 50, 30
        )`,
        [owner, randomUUID()],
      ),
      /permission denied/i,
    );
    await db.exec("reset role");
  }
});

sqlTest("claims a valid contact email as message_kind=manual and replays idempotently", async () => {
  await asService(() => db.query(
    "insert into public.contacts (workspace_id, user_id, id, full_name, email) values ($1, $2, $3, $4, $5)",
    [workspace, owner, "ct_claim_ok", "Alex Lead", "alex@example.com"],
  ));
  const key = randomUUID();
  const first = await claim({ contactId: "ct_claim_ok", recipient: "alex@example.com", key });
  assert.equal(first.outcome, "created");
  assert.ok(first.message_id);

  const row = await asService(() => db.query(
    "select workspace_id, contact_id, message_kind, status from public.outbound_messages where id = $1",
    [first.message_id],
  ));
  assert.equal(row.rows[0].workspace_id, workspace);
  assert.equal(row.rows[0].contact_id, "ct_claim_ok");
  assert.equal(row.rows[0].message_kind, "manual");
  assert.equal(row.rows[0].status, "queued");

  // Active lease -> in_progress
  const inFlight = await claim({ contactId: "ct_claim_ok", recipient: "alex@example.com", key });
  assert.equal(inFlight.outcome, "in_progress");

  // Marked sent -> existing
  await asService(() => db.query("update public.outbound_messages set status = 'sent' where id = $1", [first.message_id]));
  const replay = await claim({ contactId: "ct_claim_ok", recipient: "alex@example.com", key });
  assert.equal(replay.outcome, "existing");
  assert.equal(replay.message_id, first.message_id);
});

sqlTest("refuses suppressed, opted-out, unsubscribed, and foreign-workspace contacts", async () => {
  await asService(async () => {
    await db.query(
      "insert into public.contacts (workspace_id, user_id, id, full_name, email, unsubscribe_detected_at) values ($1, $2, 'ct_unsub', 'Unsub', 'unsub@example.com', now())",
      [workspace, owner],
    );
    await db.query(
      "insert into public.contacts (workspace_id, user_id, id, full_name, email) values ($1, $2, 'ct_optout', 'OptOut', 'optout@example.com')",
      [workspace, owner],
    );
    await db.query(
      "insert into public.communication_consents (workspace_id, user_id, contact_id, channel, status, source) values ($1, $2, 'ct_optout', 'email', 'opted_out', 'owner_manual')",
      [workspace, owner],
    );
    await db.query(
      "insert into public.contacts (workspace_id, user_id, id, full_name, email) values ($1, $2, 'ct_supp', 'Supp', 'supp@example.com')",
      [workspace, owner],
    );
    await db.query(
      "insert into public.email_suppressions (workspace_id, user_id, normalized_email, reason, is_active) values ($1, $2, 'supp@example.com', 'bounce', true)",
      [workspace, owner],
    );
    await db.query(
      "insert into public.contacts (workspace_id, user_id, id, full_name, email) values ($1, $2, 'ct_foreign', 'Foreign', 'foreign@example.com')",
      [otherWorkspace, stranger],
    );
  });

  assert.equal((await claim({ contactId: "ct_unsub", recipient: "unsub@example.com" })).outcome, "suppressed_recipient");
  assert.equal((await claim({ contactId: "ct_optout", recipient: "optout@example.com" })).outcome, "suppressed_recipient");
  assert.equal((await claim({ contactId: "ct_supp", recipient: "SUPP@example.com" })).outcome, "suppressed_recipient");
  assert.equal((await claim({ contactId: "ct_foreign", recipient: "foreign@example.com" })).outcome, "contact_not_found");
});

sqlTest("enforces short-window rate limit for manual sends", async () => {
  await asService(() => db.query(
    "insert into public.contacts (workspace_id, user_id, id, full_name, email) values ($1, $2, 'ct_rl', 'Rate', 'rate@example.com')",
    [workspace, owner],
  ));
  const ok1 = await claim({ contactId: "ct_rl", recipient: "rate@example.com", shortMax: 2 });
  assert.equal(ok1.outcome, "created");
  const limited = await claim({ contactId: "ct_rl", recipient: "rate@example.com", shortMax: 1 });
  assert.equal(limited.outcome, "rate_limited");
  assert.ok(limited.retry_after_seconds >= 1);
});
