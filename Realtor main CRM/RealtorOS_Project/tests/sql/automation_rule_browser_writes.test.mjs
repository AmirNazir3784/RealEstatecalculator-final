// The starter-pack silent failure, pinned at the database level.
//
// Phase 4D gave automation_rules COLUMN-level grants for authenticated,
// excluding status on purpose. Phase 2A then added trigger_config and
// T2b-1 added visibility, and neither extended the grant list — while
// data-service.js names trigger_config on every rule create/update. So
// every browser rule insert was permission-denied (42501) before RLS,
// templates were created, sequences were not, and the only sign was a
// 2.8-second toast. The SQL suites never caught it because they insert
// rules as service_role; the frontend suites mock the store.
//
// These tests insert as the authenticated role, with exactly the column
// list data-service.js sends, so the grant list and the frontend cannot
// drift apart again without a red test.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { migratedDb, one, SKIP_MESSAGE } from "../helpers/pg.mjs";

let db;
before(async () => { db = await migratedDb(); });
after(async () => { if (db) { try { await db.close(); } catch (e) { /* closed */ } } });

function sqlTest(name, fn) {
  test(name, async (t) => {
    if (!db) return t.skip(SKIP_MESSAGE);
    await fn();
  });
}

async function asUser(uid, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid]);
  await db.exec("set role authenticated");
  try { return await fn(); } finally {
    await db.exec("reset role");
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

/** An owner with a workspace (the provisioning trigger makes it). */
async function owner() {
  await db.exec("reset role");
  const id = randomUUID();
  await db.query(`insert into auth.users (id, email) values ($1, $2)`,
    [id, `o.${id.slice(0, 8)}@example.com`]);
  const ws = (await one(db,
    `select workspace_id from public.workspace_members
      where user_id = $1 and status = 'active'`, [id])).workspace_id;
  return { id, ws };
}

// The exact insert data-service.js createAutomationRule performs for the
// "Cold lead revival" starter pack: no status (column grant revoked on
// purpose), no workspace_id (compat trigger fills it), trigger_config
// and visibility named.
async function insertRuleAsBrowser(uid, name, visibility) {
  return asUser(uid, () => db.query(
    `insert into public.automation_rules
       (user_id, name, trigger_type, timezone, audience_filter,
        trigger_config, stop_on_reply, stop_on_unsubscribe,
        daily_enrollment_limit, metadata, visibility)
     values ($1, $2, 'no_contact', 'UTC', $3::jsonb, $4::jsonb,
             true, true, 100, $5::jsonb, $6)
     returning id, status, workspace_id, visibility, trigger_config`,
    [uid, name,
     JSON.stringify({ temperature_in: ["Cold"] }),
     JSON.stringify({ days: 60, fire_hour: 9 }),
     JSON.stringify({ starter_pack: "revival" }),
     visibility]));
}

sqlTest("the browser can create a draft rule naming trigger_config and visibility", async () => {
  const w = await owner();
  const r = await insertRuleAsBrowser(w.id, "Cold lead revival", "shared");
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].status, "draft", "status comes from the default, never the browser");
  assert.equal(r.rows[0].workspace_id, w.ws, "workspace_id comes from the compat trigger");
  assert.equal(r.rows[0].visibility, "shared");
  assert.equal(r.rows[0].trigger_config.days, 60);
});

sqlTest("the browser can update trigger_config and visibility on a draft", async () => {
  const w = await owner();
  const created = await insertRuleAsBrowser(w.id, "Cold lead revival", "shared");
  const id = created.rows[0].id;
  // updateAutomationRule always re-sends the effective audience_filter
  // and trigger_config pair, so both must be updatable.
  const r = await asUser(w.id, () => db.query(
    `update public.automation_rules
        set audience_filter = $2::jsonb, trigger_config = $3::jsonb,
            visibility = 'personal'
      where id = $1
      returning visibility, trigger_config`,
    [id, JSON.stringify({ temperature_in: ["Cold"] }),
     JSON.stringify({ days: 45, fire_hour: 9 })]));
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].visibility, "personal");
  assert.equal(r.rows[0].trigger_config.days, 45);
});

sqlTest("the browser still cannot name status (Phase 4D hardening intact)", async () => {
  const w = await owner();
  await assert.rejects(
    asUser(w.id, () => db.query(
      `insert into public.automation_rules
         (user_id, name, trigger_type, timezone, status)
       values ($1, 'Forged active', 'manual', 'UTC', 'active')`, [w.id])),
    /permission denied/i,
    "naming status must stay a grant error, not a policy decision");
});

sqlTest("a whole starter sequence lands as the browser: template, rule, steps", async () => {
  const w = await owner();
  await asUser(w.id, async () => {
    const tpl = await db.query(
      `insert into public.message_templates
         (user_id, name, channel, subject, body_text, is_active, metadata, visibility)
       values ($1, 'Cold lead revival', 'email', 'Still looking?', 'Hi there.',
               true, '{}'::jsonb, 'shared')
       returning id`, [w.id]);
    const rule = await db.query(
      `insert into public.automation_rules
         (user_id, name, trigger_type, timezone, audience_filter,
          trigger_config, stop_on_reply, stop_on_unsubscribe,
          daily_enrollment_limit, metadata, visibility)
       values ($1, 'Cold lead revival', 'no_contact', 'UTC', $2::jsonb,
               $3::jsonb, true, true, 100, $4::jsonb, 'shared')
       returning id, status`,
      [w.id, JSON.stringify({ temperature_in: ["Cold"] }),
       JSON.stringify({ days: 60, fire_hour: 9 }),
       JSON.stringify({ starter_pack: "revival" })]);
    assert.equal(rule.rows[0].status, "draft");
    await db.query(
      `insert into public.automation_steps
         (user_id, rule_id, template_id, step_order, action_type,
          delay_minutes, subject_override, config, is_active)
       values ($1, $2, $3, 1, 'send_email', 0, null, '{}'::jsonb, true),
              ($1, $2, null, 2, 'wait', 2880, null, '{}'::jsonb, true),
              ($1, $2, null, 3, 'create_task', 0, null, $4::jsonb, true)`,
      [w.id, rule.rows[0].id, tpl.rows[0].id,
       JSON.stringify({ title: "Decide whether to keep following up", priority: "Low" })]);
    const steps = await db.query(
      `select count(*)::int as n from public.automation_steps where rule_id = $1`,
      [rule.rows[0].id]);
    assert.equal(steps.rows[0].n, 3);
  });
});
