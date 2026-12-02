// Loads the real RealtorOS page scripts into jsdom, with App.store /
// App.derived replaced by test stubs. No network: no <script> or <link>
// from index.html is ever loaded; only the files passed to browser() run,
// via window.eval.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reportSkipReason } from "./skip-reason.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(here, "..", "..");
const APP_DIR = path.join(PROJECT_ROOT, "app");
const SRC_PAGES_DIR = path.join(PROJECT_ROOT, "src", "pages");
const ROOT_NM = path.join(PROJECT_ROOT, "node_modules");
const compiledPageCache = new Map();

async function compilePreactPage(jsxPath) {
  if (compiledPageCache.has(jsxPath)) return compiledPageCache.get(jsxPath);
  const require = createRequire(path.join(PROJECT_ROOT, "package.json"));
  const esbuild = require("esbuild");
  const result = await esbuild.build({
    entryPoints: [jsxPath],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    jsx: "automatic",
    jsxImportSource: "preact",
    nodePaths: [ROOT_NM],
  });
  const code = result.outputFiles[0].text;
  compiledPageCache.set(jsxPath, code);
  return code;
}

function resolveLegacyPageJsx(rel) {
  const m = rel.replace(/\\/g, "/").match(/^assets\/js\/pages\/([^/]+)\.js$/);
  if (!m) return null;
  const pascal = m[1]
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
  return { name: m[1], jsxPath: path.join(SRC_PAGES_DIR, `${pascal}Page.jsx`) };
}

export async function loadJsdom() {
  try {
    return (await import("jsdom")).JSDOM;
  } catch (err) {
    // The exact condition behind every SKIP_DOM skip, printed once.
    reportSkipReason("jsdom", err);
    return null;
  }
}

export const SKIP_DOM = "jsdom not installed — run `npm install` in tests/ to enable frontend tests";

// The shell elements app.js normally builds at boot and pages write into.
const SHELL = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>RealtorOS</title></head><body>
  <div id="root"><header><nav id="breadcrumbs"></nav><span class="topbar-brand-sep"></span><div id="topActions"></div></header></div>
  <div id="modalRoot"></div><div id="toastRoot"></div>
</body></html>`;

export async function browser(scripts, { store, derived, now } = {}) {
  const JSDOM = await loadJsdom();
  if (!JSDOM) return null;
  const dom = new JSDOM(SHELL, { runScripts: "outside-only", pretendToBeVisual: true, url: "https://app.example.test/" });
  const { window } = dom;
  // Make rAF flush on 0ms timers so Preact useEffect/debounceRendering completes inside settle().
  window.__PREACT_SYNC_RENDER__ = true;
  window.requestAnimationFrame = (cb) => window.setTimeout(() => cb(Date.now()), 0);
  window.cancelAnimationFrame = (id) => window.clearTimeout(id);
  const nativeDate = window.Date;
  if (now) {
    const fixedTime = nativeDate.parse(now);
    if (!Number.isFinite(fixedTime)) throw new TypeError(`Invalid test clock: ${now}`);
    class FixedDate extends nativeDate {
      constructor(...args) {
        super(...(args.length ? args : [fixedTime]));
      }

      static now() {
        return fixedTime;
      }
    }
    window.Date = FixedDate;
  }
  const toasts = [];
  window.eval("window.App = window.App || {}; App.pages = App.pages || {};");
  window.eval(fs.readFileSync(path.join(APP_DIR, "assets/js/core/i18n.js"), "utf8"));
  for (const rel of scripts) {
    const mapped = resolveLegacyPageJsx(rel);
    if (mapped) {
      if (mapped.name === "notifications") {
        window.eval(fs.readFileSync(path.join(APP_DIR, "assets/js/core/notifications-ui.js"), "utf8"));
      }
      window.eval(await compilePreactPage(mapped.jsxPath));
    } else {
      window.eval(fs.readFileSync(path.join(APP_DIR, rel), "utf8"));
    }
  }
  if (store) window.App.store = store;
  if (derived) window.App.derived = derived;
  const realToast = window.App.app && window.App.app.toast;
  if (window.App.app) {
    // opts carries the Phase 2F toast actions, so it is recorded and
    // passed on rather than dropped.
    window.App.app.toast = (message, kind, opts) => {
      toasts.push({ message, kind, opts });
      if (realToast) realToast(message, kind, opts);
    };
  }
  return {
    window,
    document: window.document,
    toasts,
    close: () => {
      window.Date = nativeDate;
      window.close();
    },
  };
}

export async function loadAppScripts(window, scripts) {
  for (const rel of scripts) {
    const mapped = resolveLegacyPageJsx(rel);
    if (mapped) {
      if (mapped.name === "notifications") {
        window.eval(fs.readFileSync(path.join(APP_DIR, "assets/js/core/notifications-ui.js"), "utf8"));
      }
      window.eval(await compilePreactPage(mapped.jsxPath));
    } else {
      window.eval(fs.readFileSync(path.join(APP_DIR, rel), "utf8"));
    }
  }
}

// Lets pending promises, timers and animation frames settle.
export async function settle(window, ms = 0) {
  for (let i = 0; i < 8; i++) await new Promise((r) => window.setTimeout(r, ms));
}
