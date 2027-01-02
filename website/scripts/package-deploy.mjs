// Build the clean production deployment directory for the website.
//
//   node website/scripts/package-deploy.mjs [--out <dir>]
//
// Default output: website/dist-production/ (gitignored — it is a build
// artifact, never committed). Uses the locked esbuild dependency and
// runs identically on Windows, macOS and Linux.
//
// What ships: exactly the files the live website needs — every page, tool,
// stylesheet, script, font, image and the font licence texts. What never
// ships: the test suites (tests/), the design reference mockup
// (reference/), these packaging scripts (scripts/), development documents
// (*.md) and any previous build output.
//
// After copying, the script verifies the package:
//   1. packaged files match the build or optimized asset bytes (HTML pages
//      are compared after recomputing their asset-version stamps, which the
//      copy step below adds deterministically);
//   2. no excluded artifact is present in the package;
//   3. every href/src (HTML) and url() (CSS) reference resolves to a file
//      inside the package (directories resolve to index.html); root-absolute
//      references (used by 404.html, which is served at arbitrary URL depth)
//      resolve against the package root, which is the live site root;
//   4. every packaged JavaScript file parses;
//   5. no packaged page carries an inline event-handler attribute, a
//      javascript: URL, or an inline <script> block, so the site stays
//      compatible with a strict script-src 'self' CSP.
// Any failure exits non-zero and names the offending file/reference.

import fs from 'node:fs';
import { transform } from 'esbuild';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distRoot = path.join(websiteRoot, 'dist');
// Packaging always uses the Astro build output. Fail loudly rather than
// silently packaging the source tree (which also holds src/ and public/).
if (!fs.existsSync(path.join(distRoot, 'index.html'))) {
  console.error('website/dist not found. Run "npm --prefix website run build" first (the Astro build output is what gets packaged).');
  process.exit(1);
}
const root = distRoot;
// The CRM subdomain owns this directory on the shared host. Fail rather
// than silently exclude a reintroduced marketing folder or app copy.
if (fs.existsSync(path.join(root, 'realtorcrm')) || fs.existsSync(path.join(root, 'realtoros'))) {
  throw new Error('Reserved CRM/legacy route in website source; use real-estate-crm/ for marketing.');
}
if (!fs.existsSync(path.join(root, 'real-estate-crm', 'index.html'))) {
  throw new Error('Missing real-estate-crm marketing page.');
}
const args = process.argv.slice(2);
const outFlag = args.indexOf('--out');
const outDir = outFlag >= 0 ? path.resolve(args[outFlag + 1]) : path.join(websiteRoot, 'dist-production');

// Top-level directories that are development-only.
const EXCLUDED_DIRS = new Set(['tests', 'reference', 'scripts', 'dist-production']);
// Development documents, wherever they sit.
const EXCLUDED_EXTS = new Set(['.md']);
// Archived homepage screenshots and unused launcher icons stay in source.
// Keep the live poster, captions, browser favicons and Apple touch icon.
const EXCLUDED_FILES = new Set([
  '.gitignore',
  'assets/android-chrome-192x192.png', 'assets/android-chrome-512x512.png',
  'video/deals.webp', 'video/deals-480.webp', 'video/deals-768.webp',
  'video/today.webp', 'video/today-480.webp', 'video/today-768.webp',
]);

const toPosix = p => p.split(path.sep).join('/');
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');

function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full, base) : [path.relative(base, full)];
  });
}

// ---- collect the production file set --------------------------------------
// Keep the development build readable. Group adjacent shared files only,
// retaining stylesheet order and keeping site-config separately revalidatable.
const bundles = new Map([
  ['assets/site.css', ['assets/site.css', 'assets/theme.css', 'assets/calculator-menu.css']],
  ['assets/site.js', ['assets/site.js', 'assets/tool-search.js', 'assets/calculator-menu.js']],
]);
const merged = new Set([...bundles.values()].flatMap(files => files.slice(1)));
const relFiles = walk(root).filter(rel => {
  const posix = toPosix(rel);
  if (merged.has(posix)) return false;
  const firstSegment = posix.split('/')[0];
  if (EXCLUDED_DIRS.has(firstSegment)) return false;
  if (EXCLUDED_FILES.has(posix)) return false;
  if (EXCLUDED_EXTS.has(path.extname(posix).toLowerCase())) return false;
  // Never ingest a previous build, wherever --out pointed.
  const abs = path.join(root, rel);
  if (abs === outDir || abs.startsWith(outDir + path.sep)) return false;
  return true;
}).sort();

// ---- asset version stamping ------------------------------------------------
// HTML is cached briefly while static assets may sit in CDN/browser caches
// for days, so a deploy can pair new pages with stale CSS/JS. To keep a page
// and its assets in lockstep, every reference from a packaged page to a
// stylesheet, a script, or a brand/logo asset is stamped with ?v=<hash>,
// where <hash> is the first 10 hex chars of the target file's SHA-256 —
// derived from the build's own content, never invented. When an asset's
// content changes, its URL changes and no cache can serve the old copy for
// the new page; unchanged assets keep their URL and their cache.
const VERSIONED_EXTS = new Set(['.css', '.js', '.png', '.jpg', '.jpeg', '.svg', '.webp', '.avif', '.ico', '.woff', '.woff2', '.mp4', '.vtt']);
const optimized = new Map();
for (const rel of relFiles) {
  const name = toPosix(rel);
  const ext = path.extname(name);
  if (ext !== '.js' && ext !== '.css') continue;
  const files = bundles.get(name) || [name];
  const source = files.map(file => fs.readFileSync(path.join(root, file), 'utf8'))
    .join(ext === '.js' ? '\n;\n' : '\n');
  const result = await transform(source, {
    loader: ext.slice(1), minify: true, legalComments: 'inline', sourcefile: name,
  });
  optimized.set(rel, Buffer.from(result.code));
}
function assetBytes(rel) {
  return optimized.get(rel) ?? fs.readFileSync(path.join(root, rel));
}
const relSet = new Set(relFiles.map(toPosix));
const hash10 = new Map(relFiles.map(rel => [toPosix(rel), sha256(assetBytes(rel)).slice(0, 10)]));
// Version font URLs before stamping stylesheets, so CSS and font preloads agree.
for (const [rel, bytes] of optimized) {
  if (!rel.endsWith('.css')) continue;
  const name = toPosix(rel);
  const css = bytes.toString().replace(/url\((["']?)([^"')]+\.woff2?)\1\)/g, (all, quote, url) => {
    const hash = hash10.get(path.posix.join(path.posix.dirname(name), url));
    return hash ? `url(${quote}${url}?v=${hash}${quote})` : all;
  });
  optimized.set(rel, Buffer.from(css));
  hash10.set(name, sha256(optimized.get(rel)).slice(0, 10));
}
function stampHtml(content, pagePosix) {
  // Require adjacent tags with the same path prefix, including root-relative 404s.
  content = content
    .replace(/(<link rel="stylesheet" href="([^"]*)assets\/site\.css">)\s*<link rel="stylesheet" href="\2assets\/theme\.css">\s*<link rel="stylesheet" href="\2assets\/calculator-menu\.css">/g, '$1')
    .replace(/(<script src="([^"]*)assets\/site\.js" defer><\/script>)\s*<script src="\2assets\/tool-search\.js" defer><\/script>\s*<script src="\2assets\/calculator-menu\.js" defer><\/script>/g, '$1');
  const pageDir = path.posix.dirname(pagePosix);
  function version(ref) {
    if (!ref || /^(?:[a-z]+:|\/\/|#)/i.test(ref)) return ref;
    const fragAt = ref.indexOf('#');
    const frag = fragAt >= 0 ? ref.slice(fragAt) : '';
    const noFrag = fragAt >= 0 ? ref.slice(0, fragAt) : ref;
    const qAt = noFrag.indexOf('?');
    const refPath = qAt >= 0 ? noFrag.slice(0, qAt) : noFrag;
    if (!refPath) return ref;
    const decoded = decodeURIComponent(refPath);
    const target = decoded.startsWith('/')
      ? path.posix.normalize(decoded.slice(1))
      : path.posix.normalize(path.posix.join(pageDir, decoded));
    if (!relSet.has(target) || !VERSIONED_EXTS.has(path.posix.extname(target).toLowerCase())) return ref;
    const sep = qAt >= 0 ? '&' : '?';
    return `${noFrag}${sep}v=${hash10.get(target)}${frag}`;
  }
  return content
    .replace(/((?:href|src|poster)\s*=\s*["'])([^"']*)(["'])/g, (_, pre, ref, post) => pre + version(ref) + post)
    .replace(/srcset="([^"]+)"/g, (_, list) => 'srcset="' +
      list.replace(/(^|,\s*)([^,\s]+)/g, (_, gap, url) => gap + version(url)) + '"');
}

// ---- copy ------------------------------------------------------------------
fs.rmSync(outDir, { recursive: true, force: true });
for (const rel of relFiles) {
  const dest = path.join(outDir, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (path.extname(rel).toLowerCase() === '.html') {
    fs.writeFileSync(dest, stampHtml(fs.readFileSync(path.join(root, rel), 'utf8'), toPosix(rel)));
  } else {
    fs.writeFileSync(dest, assetBytes(rel));
  }
}

// ---- verify ----------------------------------------------------------------
const failures = [];
let totalBytes = 0;

// 1 + 2: byte-identity with the source, and no excluded artifacts packaged.
for (const rel of relFiles) {
  const src = assetBytes(rel);
  const dst = fs.readFileSync(path.join(outDir, rel));
  totalBytes += dst.length;
  if (path.extname(rel).toLowerCase() === '.html') {
    if (stampHtml(src.toString('utf8'), toPosix(rel)) !== dst.toString('utf8')) failures.push(`packaged page differs from its stamped source: ${toPosix(rel)}`);
  } else if (sha256(src) !== sha256(dst)) {
    failures.push(`packaged bytes differ from expected output: ${toPosix(rel)}`);
  }
}
for (const rel of walk(outDir)) {
  const posix = toPosix(rel);
  if (EXCLUDED_DIRS.has(posix.split('/')[0]) || EXCLUDED_FILES.has(posix) || EXCLUDED_EXTS.has(path.extname(posix).toLowerCase())) {
    failures.push(`excluded artifact present in package: ${posix}`);
  }
}

// 3 + 4: reference integrity and JavaScript syntax.
let references = 0;
const REF_PATTERNS = {
  '.html': /(?:href|src)\s*=\s*["']([^"']*)["']/g,
  '.css': /url\(\s*["']?([^"'\s)]+)["']?\s*\)/g
};
for (const rel of relFiles) {
  const posix = toPosix(rel);
  const ext = path.extname(posix).toLowerCase();
  const packaged = path.join(outDir, rel);
  if (ext === '.js') {
    try { new vm.Script(fs.readFileSync(packaged, 'utf8'), { filename: posix }); }
    catch (err) { failures.push(`JavaScript does not parse: ${posix} (${err.message})`); }
    continue;
  }
  const pattern = REF_PATTERNS[ext];
  if (!pattern) continue;
  const content = fs.readFileSync(packaged, 'utf8');
  for (const match of content.matchAll(pattern)) {
    const ref = match[1].split(/[?#]/)[0];
    if (!ref || /^(?:[a-z]+:|\/\/)/i.test(ref)) continue;
    references++;
    const decodedRef = decodeURIComponent(ref);
    let target = decodedRef.startsWith('/')
      ? path.resolve(outDir, '.' + decodedRef)
      : path.resolve(path.dirname(packaged), decodedRef);
    if (!target.startsWith(outDir)) { failures.push(`reference escapes the package: ${ref} in ${posix}`); continue; }
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
    if (!fs.existsSync(target)) failures.push(`unresolved reference: ${ref} in ${posix}`);
  }
}

// 5: CSP readiness of every packaged page.
for (const rel of relFiles) {
  const posix = toPosix(rel);
  if (path.extname(posix).toLowerCase() !== '.html') continue;
  const content = fs.readFileSync(path.join(outDir, rel), 'utf8');
  if (/<[^>]*\son[a-z]+\s*=/i.test(content)) failures.push(`inline event handler in packaged page: ${posix}`);
  if (/href\s*=\s*["']\s*javascript:/i.test(content)) failures.push(`javascript: URL in packaged page: ${posix}`);
  if (/<script(?![^>]*\bsrc=)(?![^>]*\btype=["']application\/ld\+json["'])/i.test(content)) failures.push(`inline <script> block in packaged page: ${posix}`);
}

// ---- report ------------------------------------------------------------------
if (failures.length) {
  console.error(`PACKAGING FAILED (${failures.length} problem${failures.length === 1 ? '' : 's'}):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`Packaged ${relFiles.length} files (${totalBytes.toLocaleString('en-US')} bytes) into ${toPosix(path.relative(process.cwd(), outDir)) || outDir}`);
console.log(`Verified: optimized assets and HTML version stamps matched, no excluded artifacts, ${references} internal references resolve, all JavaScript parses, no inline handlers or inline scripts (CSP-ready).`);
