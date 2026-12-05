# Website deployment packaging

## Existing nested CRM hosting

Marketing uses `/real-estate-crm/`; `/realtorcrm/` is reserved for the existing
CRM subdomain directory. Before publishing, follow
[the deployment ownership rules](../deployment/REALTORCRM-MIGRATION.md).
Do not upload/mirror the website across that reserved directory or use a
pre-migration artifact. The build directory alone does not prove Hostinger
preserves previously tracked or untracked CRM files.


The website is built with Astro. What gets deployed is **not** the `website/`
folder as it sits in the repository: first Astro builds the site into `dist/`,
then the packaging script creates a clean deployment package from that build.

## Build the package

```bash
cd website
npm run build
node scripts/package-deploy.mjs
```

- The Astro build requires the website dependencies. The packaging script uses
  Node.js built-in modules and requires no additional packages.
- Output: `website/dist-production/` — a build artifact, gitignored,
  never committed. Rebuild it whenever a website file changes.
- A different output folder can be chosen with `--out <dir>`.

## What the package contains

The package contains roughly 120 files: the built pages and the assets needed
by the live site, including stylesheets, scripts, fonts and images.

## What is excluded, and why

| Excluded | Why |
|---|---|
| `tests/` | Development-only; they stay in the repo and run in CI. |
| `reference/` | Design references — kept in the repo, never shipped. |
| `scripts/` | The packaging tooling itself. |
| `*.md` documents (incl. this file) | Development documentation. |
| `.gitignore`, `dist-production/` | Repo/build housekeeping. |

## Verification (runs as part of the build)

The build fails with a non-zero exit and a named problem list unless all
of these hold for the packaged directory:

1. Every packaged file is **byte-identical** to its source file.
2. **No excluded artifact** is present in the package.
3. Every relative `href`/`src` in the packaged HTML and every `url()` in
   the packaged CSS **resolves to a file inside the package** (directory
   links resolve to their `index.html`).
4. Every packaged JavaScript file **parses**.
5. No packaged page carries an **inline event-handler attribute**, a
   **javascript: URL**, or an **inline `<script>` block** — the site stays
   compatible with a strict `script-src 'self'` Content Security Policy
   (the header itself is a hosting setting, enabled separately).

The build and packaging checks run in CI (`.github/workflows/deploy-website.yml`),
which also uploads the verified package as the
`website-production` workflow artifact.

## Deploying

Upload the **contents** of `website/dist-production/` as the web root —
not the folder itself, and not the repository's `website/` folder.

Hosting security headers/CSP, HTTPS/HSTS and reviewed legal pages remain
deployment considerations. See the deployment runbooks for hosting guidance.
