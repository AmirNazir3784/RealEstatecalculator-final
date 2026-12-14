# RealtorCRM (RealtorOS) — Pipeline & Commission OS

A cloud-backed CRM and commission tracker for independent real estate
agents — contacts, properties, buyer/seller pipelines, deals, milestones,
tasks, activities, calendar, scheduler, referrals, goals, finances,
reports, team, email templates, automation sequences, and settings — all
synced live through [Supabase](https://supabase.com) (Postgres, Auth,
Realtime, Storage).

> **Current architecture (verified against the code, 2026-12-14).** The
> frontend is a **hybrid**: a Vite 6 build bundles Preact 11 JSX pages
> (`src/`) together with the older vanilla JS shell and core/data modules
> (`app/assets/js/`). It is no longer a no-build static app, and the old
> `RealtorOS/` folder layout described in earlier revisions of this file
> no longer exists. Supabase Edge Functions (TypeScript/Deno) provide the
> server-side email, automation, mailbox, and lead-ingestion backend.

## Table of Contents

1. [Key Features](#key-features)
2. [Tech Stack](#tech-stack)
3. [Project Structure](#project-structure)
4. [Prerequisites](#prerequisites)
5. [Installation & Running](#installation--running)
6. [Configuration](#configuration)
7. [Automation: flow and gates](#automation-flow-and-gates)
8. [Edge Functions](#edge-functions)
9. [Testing](#testing)
10. [Deployment notes](#deployment-notes)
11. [Contributing](#contributing)
12. [License](#license)

---

## Key Features

- **Core CRM modules** — Preact pages under `src/pages/` (29 files):
  Contacts, Properties, Buyer/Seller pipelines, Deals, Commission,
  Activities, Tasks, Calendar, Scheduler, Referrals, Goals, Finances,
  Reports, Team (dashboard/management/permissions/join), Automation,
  Email Templates, Notifications, Onboarding, and Settings sub-pages
  (custom fields, email sending, Google Sheets, lead-file import, push,
  release notes). Secondary routes lazy-load via `src/page-loaders.js`;
  the vanilla shell (`app/assets/js/app.js`) owns routing, modals,
  toasts, and the sidebar, and pages mount into it via `src/ui/mount.js`.
- **Live sync via Supabase**: creates/reads/updates/deletes go against
  Postgres tables or RPCs through the Supabase client; business data is
  not kept in browser storage (Supabase Auth persists its own session;
  the app itself keeps only cosmetic/device preference flags).
- **Workspace-scoped Row-Level Security**: data is scoped to a workspace
  with role/permission checks (owner/admin/agent scopes), not simply to
  `auth.uid() = user_id`. Atomic multi-row writes go through Postgres
  RPCs rather than multiple client round-trips.
- **Authentication**: email/password, Google OAuth, Facebook OAuth, and
  password reset, all handled by Supabase Auth. (This is sign-in only;
  sending mail from a user's own Gmail/Outlook mailbox is the separate
  mailbox connection below, with its own OAuth clients.)
- **Private avatar storage**: a per-user `avatars` Storage bucket,
  RLS-scoped, served via short-lived signed URLs.
- **Backup import/export** (`app/assets/js/data/backup.js`): full
  workspace JSON snapshot export/restore.
- **Lead ingestion**, three ways in:
  - Google Sheets connector (`integrations/google-sheets/`): an Apps
    Script package installed in the agent's own sheet; batched
    (≤500 rows/request), retry-with-backoff, idempotent replay via a
    per-batch `source_event_id`.
  - Lead-file import: the browser parses a CSV/XLSX file and sends only
    mapped rows to `import-lead-file` (the raw file never reaches the
    server).
  - Manual entry / Quick Add in the UI.
- **Email**: templates with merge tags; one-to-one direct email to a
  contact (`send-direct-email`); a controlled test send to the caller's
  own Reply-To (`send-test-email`); per-person and shared **mailbox
  connections** (Gmail first, Outlook/Microsoft also implemented) so
  mail can go out from the agent's own mailbox, with Resend as fallback.
  Refresh tokens are stored AES-256-GCM encrypted and never returned to
  a client.
- **Automation sequences**: rules with steps, starter packs (5:
  new buyer lead, new seller lead, cold lead revival, open-house
  visitor, past clients & sphere), enrollments, jobs, stop-on-reply /
  stop-on-unsubscribe handling, and time-based triggers. See
  [Automation: flow and gates](#automation-flow-and-gates) for what must
  be configured before any of it can send — and for the honest live
  status.
- **Notifications**: in-app notification centre plus optional Web Push
  (VAPID) to subscribed devices, delivered by the automation worker.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend build | [Vite 6](https://vite.dev) (`vite.config.mjs`, root `src/`, `@preact/preset-vite`) |
| Frontend UI | [Preact 11](https://preactjs.com) JSX pages/components (`src/pages/`, `src/components/`) inside a vanilla JS shell (`app/assets/js/`: `app.js`, `boot.js`, `core/`, `data/`) |
| Frontend/Supabase glue | `@supabase/supabase-js` v2 loaded from the jsDelivr CDN in `src/index.html`; `app/assets/js/data/supabase-client.js` is the only `createClient()` caller |
| Backend / Database | [Supabase](https://supabase.com) — Postgres, Auth, Realtime, Storage |
| Backend functions | 10 Supabase Edge Functions, TypeScript on the [Deno](https://deno.com) runtime (`supabase/functions/`, shared helpers in `_shared/`) |
| Email providers | Resend (fallback/shared sending, webhooks, inbound replies) and connected Gmail / Outlook mailboxes |
| Database migrations | Plain SQL under `supabase/migrations/` (42 migrations, plus 8 `APPLY_*` copies kept for the owner's SQL-Editor workflow), rollbacks in `supabase/rollback/` |
| Sheets connector | Google Apps Script (`integrations/google-sheets/Code.gs`) |
| Tests | Node's built-in test runner, offline (`tests/`, 99 test files) |

## Project Structure

```
RealtorOS_Project/
├── package.json / vite.config.mjs   — Vite 6 + Preact 11 build (dev/build/preview/test scripts)
├── src/                             — Vite root
│   ├── index.html                   — entry page (loads config.js, supabase-js CDN, main.js)
│   ├── main.js                      — imports vanilla core/data modules + eager Preact pages
│   ├── page-loaders.js              — lazy route loading for secondary pages/settings
│   ├── pages/                       — 29 Preact page components (*Page.jsx)
│   ├── components/                  — shared Preact components
│   ├── hooks/                       — useStore / usePermissions / useI18n
│   └── ui/mount.js                  — mounts Preact pages into the vanilla shell
├── app/                             — vanilla shell + static assets bundled/served with the build
│   ├── assets/js/config.js          — Supabase URL + publishable key (+ vapidPublicKey); public, non-secret
│   ├── assets/js/app.js, boot.js    — shell: router, modals, toasts, sidebar; boot entry
│   ├── assets/js/core/              — utils, commission, follow-up, starter packs, push, PWA, i18n, …
│   ├── assets/js/data/              — supabase-client, store, data-service, workspace, backup
│   ├── assets/css/realtoros.css     — all application styles, one file
│   ├── assets/{fonts,icons,images,i18n}/  — self-hosted fonts, PWA icons, images, locale JSON
│   ├── manifest.webmanifest, sw.js  — PWA manifest + service worker
│   ├── unsubscribe.html             — static unsubscribe-confirmation page
│   └── .env.example                 — documents the two public config values (never read at runtime)
├── supabase/
│   ├── config.toml                  — per-function `verify_jwt` settings
│   ├── functions/                   — 10 Edge Functions + _shared/ helpers
│   ├── migrations/                  — SQL migrations in filename order (+ APPLY_* copies)
│   ├── rollback/                    — rollback SQL per migration
│   ├── pending/                     — parked generation inputs (not applied)
│   └── tests/                       — SQL verification scripts
├── integrations/google-sheets/      — Apps Script lead connector (Code.gs, appsscript.json, README.md)
├── docs/                            — setup/env docs; dated playbooks are banner-marked historical
├── tests/                           — offline Node suite: edge/ sql/ frontend/ security/ helpers/
├── tools/                           — make-vapid-keys.mjs, make-pwa-icons.mjs
└── AGENTS.md                        — standing working rules for agents (testing, safety)
```

The Vite build writes to `../../deployment/dist-crm` (relative to this
folder, i.e. a `deployment/` folder two levels up, outside the project);
`npm run preview` serves that same output directory. In dev, a Vite
plugin serves `app/` static files as a fallback so the shell assets
resolve alongside the bundled entry.

## Prerequisites

- **Node.js** (the test suite requires ≥ 23.6; developed on Node 24) and
  npm — required now for the Vite build and the tests.
- A [Supabase](https://supabase.com) project to point the app at (the
  checked-in `app/assets/js/config.js` already contains the live
  project's public URL/publishable key).
- The [Supabase CLI](https://supabase.com/docs/guides/cli) — only for
  applying migrations / deploying Edge Functions / setting secrets.
- A Google account — only for the Sheets connector and/or connecting a
  Gmail mailbox. A Microsoft account — only for an Outlook mailbox.
- A Resend account with a verified sending domain — only for
  Resend-path sending, webhooks, and inbound reply detection.

## Installation & Running

```bash
cd RealtorOS_Project
npm install        # Vite + Preact (root package.json)
npm run dev        # Vite dev server (src/ root, app/ static fallback)
npm run build      # production build -> ../../deployment/dist-crm
npm run preview    # preview the built output
```

Open the dev URL Vite prints. The app must be served over
`http://`/`https://` (not `file://`) — Supabase Auth redirects need a
real origin, and every origin you serve from must be in the Supabase
dashboard's **Authentication → URL Configuration → Redirect URLs**
allow-list (see `docs/SUPABASE_SETUP.md`).

**Backend — migrations:** apply `supabase/migrations/` in filename
order to a *new* project (SQL Editor or `supabase db push`). Against the
live project, follow the owner's established workflow instead: never
edit an applied migration; new schema = new migration file + a rollback
file in `supabase/rollback/`; the owner applies migrations manually
(see `AGENTS.md`).

**Backend — Edge Functions:** deploy individually, e.g.
`supabase functions deploy process-automation`. `supabase/config.toml`
records each function's `verify_jwt` setting — keep the deployed
setting in sync with it, especially for the public-at-platform-level
functions that authenticate themselves (`mailbox-connect`,
`resend-webhook`, `process-automation`, `email-unsubscribe`,
`ingest-sheet-leads`).

**Google Sheets connector:** see `integrations/google-sheets/README.md`.

## Configuration

| Where | What | Secret? |
|---|---|---|
| `app/assets/js/config.js` | Supabase project URL, publishable ("anon") key, and `vapidPublicKey` (Web Push public key) | No — public by design; RLS protects the data |
| `app/.env.example` | Documents the two public Supabase values | No — never read at runtime; documentation only |
| `supabase/config.toml` | Per-function `verify_jwt` | No |
| Supabase Edge Function secrets (dashboard/CLI, never in this repo) | See `docs/deployment/environment-variables.md` for the full name-only inventory: the five automation/Resend secrets, mailbox OAuth vars (`GOOGLE_CLIENT_ID/SECRET`, `MICROSOFT_CLIENT_ID/SECRET`, `MAILBOX_OAUTH_STATE_SECRET`, `MAILBOX_TOKEN_ENCRYPTION_KEY`, `MAILBOX_OAUTH_REDIRECT_URL`, `MAILBOX_APP_URL`), `VAPID_*`, `INBOUND_REPLY_DOMAIN`, `UNSUBSCRIBE_PAGE_URL`, plus the `SUPABASE_*` vars the platform injects | **Yes** (except the platform-injected publishable pair) |
| Apps Script document properties (in the agent's sheet) | Connector token + ingest URL + tab names | **Yes** (the token) |

**Never** put a Supabase service-role/secret key, a mailbox OAuth client
secret, or a connector token in `config.js`, `.env.example`, or anywhere
else in this repo. Secret *values* are never documented here — names
only.

## Automation: flow and gates

How a sequence is supposed to run, end to end:

1. **Authoring** — a rule (trigger + ordered steps referencing email
   templates) is built in the Automation page, or installed from one of
   the 5 starter packs as drafts. Drafts send nothing.
2. **Activation** — only via the `manage-automation` Edge Function
   (authenticated). Activation freezes a runtime snapshot of the rule;
   it does **not** enroll pre-existing contacts.
3. **Enrollment** — trigger events (contact created/status changed,
   time-based triggers such as follow-up-due / no-contact / stale
   status, deal stage change, or manual enroll) create enrollments
   after an eligibility check (suppression list, revoked consent,
   prior reply/unsubscribe stops, duplicates).
4. **Execution** — the `process-automation` worker (machine-only,
   invoked by a scheduled `pg_cron` job — recommended every 2 minutes,
   see `docs/deployment/setup-cron.sql`) recovers stale leases,
   processes trigger events, claims due jobs, and sends each step.
   Transport per fresh message: the acting member's connected mailbox,
   then the shared workspace mailbox, then Resend, per workspace
   sending policy. Every automated email carries a signed unsubscribe
   link; replies can be auto-detected via `INBOUND_REPLY_DOMAIN`.
5. **Stops & feedback** — `resend-webhook` (delivery/bounce/complaint/
   reply), `email-unsubscribe` (link + one-click), and manual
   mark-replied / mark-unsubscribed actions all funnel into one
   server-side stop entry point that cancels pending jobs.

**Gates — all of these must hold before a sequence can actually send:**

- An **enabled sender profile** (`email_sender_profiles.is_enabled =
  true`, provider `resend`, with a valid Reply-To) for the rule owner.
  The worker refuses the job (`sender_profile_unavailable`) without it,
  even on the mailbox path.
- The **five required Edge Function secrets** present and non-empty —
  `RESEND_API_KEY`, `RESEND_SENDING_DOMAIN`, `RESEND_WEBHOOK_SECRET`,
  `AUTOMATION_WORKER_SECRET`, `UNSUBSCRIBE_SIGNING_SECRET` (≥32 chars).
  `manage-automation` checks their *presence* at activation and refuses
  with `provider_not_configured` if any is missing.
- The **`process-automation` function deployed** and the
  **`process-automation-worker` cron job scheduled** with the matching
  `AUTOMATION_WORKER_SECRET` header. Without the cron, jobs simply sit
  pending — nothing sends, and nothing errors in the UI.
- For mailbox sending additionally: the mailbox OAuth secrets set
  (`GOOGLE_*` / `MICROSOFT_*`, `MAILBOX_OAUTH_STATE_SECRET`,
  `MAILBOX_TOKEN_ENCRYPTION_KEY`, `MAILBOX_OAUTH_REDIRECT_URL`,
  `MAILBOX_APP_URL`) and the member's mailbox actually connected.
  Missing provider secrets degrade routing to plain Resend.
- Consent/suppression state: a contact who unsubscribed, complained,
  hard-bounced, or revoked consent is stopped/suppressed server-side
  regardless of rule state.

> **Honest live status:** the automation engine, UI, and offline tests
> are built, and a one-off test send through the mailbox/Resend path has
> been proven live — but **end-to-end live sequence sending is not yet
> proven**: no real sequence email has been verified to arrive via the
> cron-driven worker in production. Treat "automation is configured"
> banners or an enabled-looking UI as *not* proof of delivery; proof is
> a received email from an activated rule plus the corresponding
> `outbound_messages`/job rows. The dated deployment playbooks in
> `docs/deployment/` describe earlier states and are banner-marked
> historical — verify current secrets/cron/deployment in the Supabase
> dashboard rather than trusting them.

## Edge Functions

All under `supabase/functions/`; `verify_jwt` per `supabase/config.toml`.

| Function | Auth | Purpose |
|---|---|---|
| `create-sheet-connection` | User JWT | Register/rotate a Google Sheets connection; returns a one-time connector token + ingest URL |
| `ingest-sheet-leads` | Connector token (no user JWT) | Atomically import a batch of normalized sheet rows; timestamp/nonce/replay/rate-limit checked |
| `import-lead-file` | User JWT | One-time CSV/XLSX lead import from browser-mapped rows; idempotent, quota-limited |
| `mailbox-connect` | Self-authenticating (user JWT on POST; HMAC state token on OAuth callback) | Connect/disconnect personal & shared Gmail/Outlook mailboxes; status; workspace sending policy |
| `send-direct-email` | User JWT | One-to-one email to a contact via resolved mailbox, Resend fallback; atomic claim, suppression + rate limits |
| `send-test-email` | User JWT | One controlled test email to the caller's own saved Reply-To |
| `manage-automation` | User JWT | Activate/pause/resume/archive rules, manual enroll, retry job, stop summary, mark replied/unsubscribed |
| `process-automation` | Worker secret header (no user JWT) | Cron-invoked engine: trigger events, due jobs, sends, push notifications |
| `resend-webhook` | Svix webhook signature | Delivery/bounce/complaint/reply events; stop logic; inbound reply detection |
| `email-unsubscribe` | Signed expiring token | Public unsubscribe: GET confirms only, POST / RFC 8058 one-click unsubscribes |

Shared helpers live in `supabase/functions/_shared/` (`runtime.ts`,
`mailbox-oauth.ts`, `mailbox-send.ts`, `unsubscribe-token.ts`,
`reply-detection.ts`, `push.ts`, `notification-copy.ts`).

## Testing

Offline Node suite in `tests/` — **99 test files** (20 `edge/`,
29 `sql/`, 49 `frontend/`, 1 `security/`, plus `helpers/`). It never
contacts Supabase, Resend, or any network service: Edge Functions run
through their real handlers against an in-memory fake DB, SQL runs
against in-process PGlite, frontend pages render in jsdom. Requires
Node ≥ 23.6. See `tests/README.md` for layout and known limits
(offline coverage is not proof of live behaviour).

**Run targeted tests only** (standing rule in `AGENTS.md` — never run
the full suite unless the owner explicitly asks; always
`--test-concurrency=1`, one command at a time):

```bash
cd tests
npm install   # once: PGlite, jsdom, parsers
node --import ./helpers/register.mjs --test --test-concurrency=1 edge/<file>.test.mjs
node --import ./helpers/register.mjs --test --test-concurrency=1 frontend/<file>.test.mjs
node --import ./helpers/register.mjs --test --test-concurrency=1 sql/<file>.test.mjs
```

Full suite (owner runs manually, ~3.5 min):

```bash
cd tests && npm run test:quiet
```

## Deployment notes

- This project lives inside a larger repository (website + CRM). Work
  lands on the **`sync/local-state-2026-12-04`** branch first; the owner
  pulls it, checks locally, merges/pushes to the repository owner's
  **`main`**, and publishes. **Agents do not push to `main` and do not
  publish/deploy** — merging, deploying Edge Functions, applying
  migrations, and setting secrets are the owner's steps, each approved
  separately.
- Frontend publish = `npm run build` output (`../../deployment/dist-crm`)
  served as static files over HTTPS, with the deployed origin added to
  Supabase Auth redirect URLs. A service worker/PWA is included, so
  HTTPS (or localhost) is required for push and installability.
- After any schema change: new migration + rollback file, owner applies
  it, then deploy the compatible Edge Functions/frontend — in that
  order. Never edit an already-applied migration.
- The dated playbooks under `docs/deployment/` (Phase 4F/4G) and other
  phase documents are **historical records**, banner-marked as such;
  their live-state claims (migration counts, deployed functions, cron
  status) are stale. Current truth: this README,
  `docs/deployment/environment-variables.md`, the code, and the
  Supabase dashboard.

## Contributing

1. Follow `AGENTS.md` (targeted tests only, explicit-path staging, no
   live Supabase changes, no npm install/update without asking).
2. Keep the hybrid shape: new pages as Preact components in `src/pages/`
   mounted into the vanilla shell; shared logic in `app/assets/js/core/`
   or `src/components/`/`src/hooks/` as appropriate. Do not reintroduce
   a second app entry point.
3. Never commit a secret value (service-role key, OAuth client secret,
   connector token, VAPID private key, …) anywhere in the repo.
4. Schema changes: new forward-only migration + rollback file; never
   edit an applied migration.
5. Small, clearly-scoped commits; state draft/local/live status
   accurately — do not claim deployed or live without evidence.

## License

No license file is currently included in this repository. All rights
reserved by the project owner unless/until a license is added.
