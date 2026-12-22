// Migration 20261222123000: revoked mailbox rows may clear address +
// token (only together, only when revoked), account_deletions survives
// workspace deletion with hashes only and service-role-only access,
// invited_by no longer blocks account deletion, and the old
// name-only workspace-delete RPC is closed to authenticated callers.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { migratedDb, SKIP_MESSAGE } from "../helpers/pg.mjs";

let db;
let owner, agent, workspace;

before(async () => {
  db = await migratedDb();
  if (!db) return;
  owner = randomUUID();
  agent = randomUUID();
  await db.query("insert into auth.users (id) values ($1), ($2)", [
    owner,
    agent,
  ]);
  const ws = await db.query(
    "select workspace_id from public.workspace_members where user_id = $1",
    [owner],
  );
  workspace = ws.rows[0].workspace_id;
  await db.query(
    "update public.workspace_members set status = 'removed' where user_id = $1",
    [agent],
  );
  await db.query(
    "insert into public.workspace_members (workspace_id, user_id, role, status) values ($1, $2, 'agent', 'active')",
    [workspace, agent],
  );
});

async function asRole(role, fn) {
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
  }
}

test("revoked connection may clear address + token; connected may not", async (t) => {
  if (!db) return t.skip(SKIP_MESSAGE);
  await asRole("service_role", async () => {
    const { rows } = await db.query(
      `insert into public.mailbox_connections
         (workspace_id, user_id, kind, provider, email_address,
          refresh_token_ciphertext, refresh_token_iv, status)
       values ($1, $2, 'personal', 'gmail', 'agent@gmail.com', 'Y2lwaGVy', 'aXY=', 'connected')
       returning id`,
      [workspace, agent],
    );
    const id = rows[0].id;
    await db.query(
      `update public.mailbox_connections
          set status = 'revoked', email_address = null,
              refresh_token_ciphertext = null, refresh_token_iv = null,
              last_error_code = 'token_revoked'
        where id = $1`,
      [id],
    );
    // Partial clearing is refused.
    await assert.rejects(
      db.query(
        `update public.mailbox_connections
            set status = 'connected', email_address = 'agent@gmail.com'
          where id = $1`,
        [id],
      ),
      /mailbox_connections_cleared_only_when_revoked/,
    );
    // A fresh connected row without an address is refused too.
    await assert.rejects(
      db.query(
        `insert into public.mailbox_connections
           (workspace_id, user_id, kind, provider, email_address,
            refresh_token_ciphertext, refresh_token_iv, status)
         values ($1, $2, 'shared', 'gmail', null, null, null, 'connected')`,
        [workspace, owner],
      ),
      /mailbox_connections_cleared_only_when_revoked/,
    );
  });
});

test("account_deletions: service-role only, survives workspace deletion", async (t) => {
  if (!db) return t.skip(SKIP_MESSAGE);
  const hash = "a".repeat(64);
  await asRole("service_role", async () => {
    await db.query(
      `insert into public.account_deletions
         (kind, outcome, workspace_id_hash, actor_user_id_hash, member_count)
       values ('owner_workspace', 'completed', $1, $1, 2)`,
      [hash],
    );
  });
  await asRole("authenticated", async () => {
    await assert.rejects(
      db.query("select * from public.account_deletions"),
      /permission denied/,
    );
  });
  // Deleting the workspace (cascade) must not take the record with it.
  await db.query("delete from public.workspaces where id = $1", [workspace]);
  const { rows } = await db.query(
    "select count(*)::int as n from public.account_deletions",
  );
  assert.equal(rows[0].n, 1);
});

test("invited_by is SET NULL and old delete RPC is closed to authenticated", async (t) => {
  if (!db) return t.skip(SKIP_MESSAGE);
  const { rows } = await db.query(
    `select confdeltype from pg_constraint
      where conname = 'workspace_invitations_invited_by_fkey'`,
  );
  assert.equal(rows[0].confdeltype, "n", "ON DELETE SET NULL");
  const priv = await db.query(
    `select has_function_privilege('authenticated',
       'public.realtoros_delete_workspace(text)', 'execute') as auth_exec,
     has_function_privilege('service_role',
       'public.realtoros_delete_workspace(text)', 'execute') as svc_exec`,
  );
  assert.equal(priv.rows[0].auth_exec, false);
  assert.equal(priv.rows[0].svc_exec, true);
});
