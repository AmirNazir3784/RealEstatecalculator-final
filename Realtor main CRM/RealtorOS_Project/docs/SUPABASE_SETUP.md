# Supabase Setup — RealtorOS

RealtorCRM (RealtorOS) has **no server of its own** — Supabase is the
entire backend (Auth, Postgres, Realtime, Storage, and Edge Functions).
The frontend is a Vite 6 + Preact 11 / vanilla-shell hybrid (see the root
`README.md`); the build output is static files, but there *is* a build
step. This document covers where the configuration lives and what the
live project needs to have configured for the app to work. Updated
2026-12-14 against the code.

## 1. Where the configuration lives

`app/assets/js/config.js` is the single place the frontend gets its Supabase
connection details:

```js
App.config = {
  url: "https://<project-ref>.supabase.co",
  publishableKey: "sb_publishable_...",
  vapidPublicKey: "..."   // Web Push public key (may be empty pre-go-live)
};
```

Both values are **public** — the project URL and the publishable
("anon") key are meant to ship inside browser code and are safe there
because every table is protected by Row Level Security (see below).

`app/assets/js/data/supabase-client.js` (the extracted `App.cloud` module)
reads `App.config.url` / `App.config.publishableKey` to construct the
client and is the *only* file that calls `createClient()`.

**Never put a service-role / secret key anywhere in this project.** A
service-role key bypasses RLS entirely; it must never exist in code that
ships to a browser. `app/.env.example` documents the two public values
only, as reference — no `.env` file is read at runtime or substituted at
build time; `config.js` is shipped as written. Server-side secrets
(Resend, automation worker, mailbox OAuth, VAPID private key, …) live
only as Supabase Edge Function secrets — the name-only inventory is
`deployment/environment-variables.md`.

## 2. Database schema and migrations

All schema changes are recorded, in order, in `supabase/migrations/` —
**42 migrations** as of 2026-12-14, plus 8 `APPLY_*` copies kept for the
owner's SQL-Editor apply workflow, with matching rollbacks in
`supabase/rollback/`. The folder itself is the authoritative list; early
foundations include the original `workspace_state` JSONB table
(superseded), the private `avatars` bucket, the relational CRM tables,
and the deal/follow-up RPCs. Later migrations added (among others)
workspace/team RLS and permissions, the automation/email foundation,
time-based triggers, response tracking, past-client programmes, push
notifications, scoped search, notification events, and mailbox
connections. Do not rely on any hand-maintained per-migration table in
older docs — read the migration files.


To apply these to a **different** Supabase project (e.g. setting up a new
environment), run the non-`APPLY_*` migrations in filename order —
through the Supabase SQL editor or the Supabase CLI (`supabase db
push`). Do not skip or reorder them; later migrations depend on
tables/functions created earlier. Against the **live** project: never
edit an applied migration, add new changes as a new migration + rollback
file, and the owner applies them manually (see `../AGENTS.md`). Which
migrations are actually applied live is a dashboard question — dated
playbooks in `deployment/` are historical and their counts are stale.

## 3. Authentication

- Email/password sign-up and sign-in, Google OAuth, Facebook OAuth, and
  password-reset are all handled by Supabase Auth — no custom auth server.
- **Redirect URL requirement:** OAuth and password-reset both redirect
  back to `window.location.origin + window.location.pathname` (computed
  at runtime — wherever the app happens to be hosted). In the Supabase
  dashboard, under **Authentication → URL Configuration → Redirect URLs**,
  add every URL you actually serve this app from, for example:
  - the Vite dev origin, e.g. `http://localhost:5173/` (local development)
  - `https://your-production-domain.example/index.html` (production)
  Without a matching entry, Supabase will reject the OAuth/reset redirect.
- Session persistence is handled by the Supabase JS client itself
  (`persistSession: true`, `autoRefreshToken: true`,
  `detectSessionInUrl: true` — see `supabase-client.js`). The app never
  manages tokens or sessions manually.

## 4. Storage

- Bucket: `avatars` (private, not public). Files are addressed under a
  per-user folder prefix (`${auth.uid()}/...`); RLS on `storage.objects`
  restricts every operation to that prefix, so users can only ever see or
  modify their own avatar image.
- Avatars are read back through short-lived signed URLs generated
  client-side (`App.cloud.getAvatarSignedUrl`), not public URLs.

## 5. Business data storage

- **No business data is ever stored in `localStorage`, `sessionStorage`,
  or IndexedDB.** Every entity (contacts, properties, deals, tasks, etc.)
  is read and written directly against its own Postgres table through
  Supabase's REST/Realtime client.
- The only app-level browser-storage keys are cosmetic/device
  preferences (e.g. the first-run onboarding flag) — they hold no
  business data.
- Supabase Auth may itself persist session tokens internally (in
  `localStorage`, under its own key) as part of `persistSession: true`.
  That is the Supabase SDK's own session-management mechanism, not
  application business-data storage, and is unrelated to and unaffected
  by the onboarding flag above.

## 6. Edge Functions and secrets

Ten Edge Functions live in `supabase/functions/` (list and auth model in
the root `README.md`); `supabase/config.toml` records each one's
`verify_jwt` setting. Five are public at the platform level and
authenticate themselves (connector token, webhook signature, worker
secret, signed unsubscribe token, mailbox OAuth state) — keep the
deployed setting in sync with `config.toml`. All server-side secrets are
set as Edge Function secrets (names only in
`deployment/environment-variables.md`, including the mailbox OAuth vars
`GOOGLE_CLIENT_ID/SECRET`, `MICROSOFT_CLIENT_ID/SECRET`,
`MAILBOX_OAUTH_STATE_SECRET`, `MAILBOX_TOKEN_ENCRYPTION_KEY`,
`MAILBOX_OAUTH_REDIRECT_URL`, `MAILBOX_APP_URL`, the `VAPID_*` trio, and
`INBOUND_REPLY_DOMAIN`). Mailbox OAuth clients are separate from the
Supabase Auth sign-in clients — never reuse one for the other.

Automation additionally needs the `process-automation-worker` `pg_cron`
job scheduled (see `deployment/setup-cron.sql`) and an enabled sender
profile before any sequence can send; end-to-end live sequence sending
is not yet proven — see root `README.md` §Automation.

## 7. Deployment

1. `npm run build` — output goes to `../../deployment/dist-crm`
   (outside this project folder); serve that as static files over
   HTTPS. The PWA service worker and Web Push require HTTPS (or
   localhost).
2. Add the deployed origin to Supabase's Redirect URLs allow-list (see
   Authentication above) — otherwise OAuth/password-reset sign-in will
   fail on that domain.
3. Deploy Edge Functions and apply migrations as separate, owner-run
   steps (migration first, then compatible functions/frontend).
4. Publishing workflow: work lands on `sync/local-state-2026-12-04`; the
   owner pulls, checks, merges/pushes to the repository owner's `main`,
   and publishes. Agents do not push to `main` or deploy.
