# RealtorCRM (RealtorOS) — docs index

A cloud-backed CRM and commission tracker for independent real estate
agents: contacts, properties, deals/pipeline, milestones, tasks,
activities, calendar, scheduler, referrals, goals, finances, reports,
team, email templates, automation sequences, and settings — synced live
through Supabase.

> **Current architecture (verified against the code, 2026-12-14):** a
> **hybrid** frontend — Vite 6 bundles Preact 11 JSX pages (`src/`)
> together with the vanilla JS shell and core/data modules
> (`app/assets/js/`). There is a build step and there are npm
> dependencies; earlier revisions of this file claiming "no build step,
> no bundler, no framework" are superseded. The root
> [`../README.md`](../README.md) is the main project document (features,
> structure, automation flow/gates, Edge Functions, testing, deployment
> notes).

## Which document to trust

| Document | Status |
|---|---|
| [`../README.md`](../README.md) | **Current.** Architecture, structure, automation gates, testing, deployment workflow |
| [`SUPABASE_SETUP.md`](SUPABASE_SETUP.md) | **Current.** Where config lives, auth redirect URLs, storage, deployment shape |
| [`deployment/environment-variables.md`](deployment/environment-variables.md) | **Current.** Name-only inventory of all 23 Edge Function env vars, incl. mailbox/VAPID/inbound |
| [`../tests/README.md`](../tests/README.md) | **Current.** Offline test suite (99 files), targeted-run commands, limits |
| [`../AGENTS.md`](../AGENTS.md) | **Current.** Standing working rules (targeted tests, no live Supabase, explicit staging) |
| `deployment/phase-4f-deployment-playbook.md`, `deployment/phase-4g-acceptance-tests.md` | **Historical** (banner-marked). Phase-era runbook/checklist; live-state claims are stale |
| `PHASE_2A_NOTES.md`, `T4_SPEC.md`, `TEAM_MANUAL_TEST_SCRIPT.md`, `TEAM_ACCESS_ARCHITECTURE.md` | **Historical** (banner-marked). Phase specs/notes; verify against code before relying on them |
| `UX_U1C.md`, `crm-notifications-refinement.md` | Implementation notes for specific features; useful context, not live-state proof |
| `archive/` | Historical audit/completion reports |
| `auth-email-templates/` | Supabase Auth email templates + notes |
| `deployment/setup-cron.sql`, `verify-migrations.sql`, `security-audit.sql` | Operator SQL snippets; review before running anywhere near production |

## Layout (summary — full tree in the root README)

```
RealtorOS_Project/
├── src/            — Vite root: index.html, main.js, Preact pages/components/hooks
├── app/            — vanilla shell (assets/js/app.js, core/, data/), CSS, fonts/icons/i18n,
│                     PWA manifest + service worker, unsubscribe.html, .env.example
├── supabase/       — config.toml, functions/ (10 Edge Functions + _shared/),
│                     migrations/ (42 + 8 APPLY_* copies), rollback/, pending/, tests/
├── integrations/   — google-sheets/ Apps Script lead connector
├── docs/           — this folder
├── tests/          — offline Node suite (edge/ sql/ frontend/ security/ helpers/)
└── tools/          — VAPID key + PWA icon generators
```

## Running locally

```bash
cd RealtorOS_Project
npm install
npm run dev        # Vite dev server; open the URL it prints
npm run build      # -> ../../deployment/dist-crm
```

Serving must be over `http://`/`https://` (not `file://`): Supabase Auth
redirects need a real origin, and each origin must be allow-listed in
Supabase **Authentication → URL Configuration → Redirect URLs** (see
`SUPABASE_SETUP.md`).

## Testing

Targeted files only, serially — see root README §Testing and
`tests/README.md`. Full suite is owner-run: `cd tests && npm run test:quiet`.

## Deployment

Work lands on `sync/local-state-2026-12-04`; the owner pulls, checks,
merges/pushes to the repository owner's `main`, and publishes. Agents do
not push to `main`, deploy, apply migrations, or set secrets. Details in
root README §Deployment notes.
