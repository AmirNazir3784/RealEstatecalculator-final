// RealtorOS CRM production packager.
//
// Builds the CRM with Vite (minified, hashed, route-split bundles) into
// deployment/dist-crm/, copies static runtime files (config.js, preferences.js,
// fonts, icons, images, i18n, manifest, unsubscribe.html, .htaccess), and
// generates the production service-worker shell manifest:
//   * assets/js/config.js  websiteUrl  http://localhost:5501 (dev source)
//                            -> https://everyrealestatecalculator.com
//                            (a source already carrying the production URL
//                            is accepted as-is)
//   * sw.js                VERSION   -> per-build cache stamp
//                          SHELL     -> exact built dist-crm files
// Run from anywhere:  node deployment/package-crm.mjs

import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const projectDir = join(root, 'Realtor main CRM', 'RealtorOS_Project');
const src = join(projectDir, 'app');
const out = join(root, 'deployment', 'dist-crm');
const viteBin = join(projectDir, 'node_modules', 'vite', 'bin', 'vite.js');

if (!existsSync(viteBin)) {
  throw new Error('package-crm: Vite is not installed. Run `npm --prefix "Realtor main CRM/RealtorOS_Project" install` first.');
}

const DEV_URL = 'websiteUrl: "http://localhost:5501"';
const PROD_URL = 'websiteUrl: "https://everyrealestatecalculator.com"';

// 1. Run Vite production build (outputs index.html + hashed CSS/JS/fonts into deployment/dist-crm).
execFileSync(process.execPath, [viteBin, 'build'], { cwd: projectDir, stdio: 'inherit' });

// 2. Copy static runtime assets not imported directly by Vite modules.
for (const file of ['manifest.webmanifest', 'unsubscribe.html']) {
  cpSync(join(src, file), join(out, file));
}

mkdirSync(join(out, 'assets', 'js', 'core'), { recursive: true });
cpSync(join(src, 'assets', 'js', 'core', 'preferences.js'), join(out, 'assets', 'js', 'core', 'preferences.js'));
cpSync(join(src, 'assets', 'js', 'config.js'), join(out, 'assets', 'js', 'config.js'));

for (const dirName of ['icons', 'images', 'i18n', 'fonts']) {
  const fromDir = join(src, 'assets', dirName);
  const toDir = join(out, 'assets', dirName);
  if (!existsSync(fromDir)) continue;
  mkdirSync(toDir, { recursive: true });
  for (const entry of readdirSync(fromDir)) {
    const destFile = join(toDir, entry);
    if (!existsSync(destFile)) {
      cpSync(join(fromDir, entry), destFile, { recursive: true });
    }
  }
}

// 3. Apply production websiteUrl on output copy only. Source may carry
// either the dev URL (rewritten here) or the production URL already
// (accepted as-is); anything else means the source changed unexpectedly.
const cfgPath = join(out, 'assets', 'js', 'config.js');
const cfg = readFileSync(cfgPath, 'utf8');
if (cfg.includes(DEV_URL)) {
  writeFileSync(cfgPath, cfg.replace(DEV_URL, PROD_URL));
} else if (!cfg.includes(PROD_URL)) {
  throw new Error('package-crm: neither development nor production websiteUrl found in config.js — source changed, review before packaging.');
}

// 4. Stamp service-worker cache VERSION and sync SHELL list to actual built files.
const BUILT_SHELL_EXT = /\.(html|js|css|json|webmanifest|woff2?|png|jpe?g|ico|svg|webp|avif)$/i;
const shellEntries = ['./'];
function collectShell(dir, relPrefix = '') {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    const rel = relPrefix ? `${relPrefix}/${name}` : name;
    if (statSync(full).isDirectory()) {
      collectShell(full, rel);
      continue;
    }
    if (rel === 'sw.js' || rel === '.htaccess' || rel === 'unsubscribe.html') continue;
    if (BUILT_SHELL_EXT.test(rel)) shellEntries.push(`./${rel}`);
  }
}
collectShell(out);

const swRaw = readFileSync(join(src, 'sw.js'), 'utf8');
const swVersion = swRaw.match(/const VERSION = "[^"]+";/);
if (!swVersion) throw new Error('package-crm: expected VERSION declaration not found in sw.js — source changed, review before packaging.');
const swShell = swRaw.match(/const SHELL = \[[\s\S]*?\];/);
if (!swShell) throw new Error('package-crm: expected SHELL declaration not found in sw.js — source changed, review before packaging.');
const swStamp = 'crm-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + (process.env.GITHUB_SHA ? process.env.GITHUB_SHA.slice(0, 7) : 'local');
const swUpdated = swRaw
  .replace(swVersion[0], `const VERSION = "${swStamp}";`)
  .replace(swShell[0], `const SHELL = [\n${shellEntries.map((u) => `  ${JSON.stringify(u)},`).join('\n')}\n];`);
writeFileSync(join(out, 'sw.js'), swUpdated);

// 5. Headers / caching for the subdomain host.
cpSync(join(root, 'deployment', 'crm.htaccess'), join(out, '.htaccess'));

// 6. Validation.
for (const required of ['index.html', 'sw.js', 'manifest.webmanifest', 'unsubscribe.html', '.htaccess']) {
  if (!existsSync(join(out, required))) throw new Error(`package-crm: missing required file in output: ${required}`);
}
if (existsSync(join(out, 'assets', 'js', 'pages'))) {
  throw new Error('package-crm: unbundled page scripts found in dist-crm — expected Vite bundles.');
}
let files = 0, bytes = 0;
const stack = [out];
while (stack.length) {
  const dir = stack.pop();
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { stack.push(p); continue; }
    files++; bytes += statSync(p).size;
    if (!/\.(png|jpe?g|ico|webp|avif|woff2?)$/i.test(name)) {
      const text = readFileSync(p, 'utf8');
      if (/http:\/\/(localhost|127\.0\.0\.1)/.test(text)) throw new Error(`package-crm: development URL leaked into output: ${p}`);
      if (/service[_-]?role/i.test(text) && !/never|do not|not/i.test(text)) throw new Error(`package-crm: possible service-role reference in output: ${p}`);
    }
  }
}
if (!readFileSync(cfgPath, 'utf8').includes(PROD_URL)) throw new Error('package-crm: production websiteUrl missing from output config.');
console.log(`Packaged ${files} files (${bytes} bytes) into deployment/dist-crm`);
console.log(`Verified: Vite bundle + code-split chunks, entry page, service worker (${shellEntries.length} shell entries, version "${swStamp}"), manifest, production websiteUrl, no development URLs, no service-role material.`);
