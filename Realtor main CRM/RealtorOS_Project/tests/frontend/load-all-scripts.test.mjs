// Smoke test: load every <script src="..."> listed in src/index.html (including
// compiling the Vite entry src/main.js with esbuild) into jsdom in order,
// asserting none throw on evaluation. External CDN scripts are skipped.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadJsdom, SKIP_DOM } from "../helpers/browser.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(here, "../..");
const APP_DIR = path.join(PROJECT_ROOT, "app");
const SRC_DIR = path.join(PROJECT_ROOT, "src");

test("every <script src> in src/index.html loads without throwing", async (t) => {
  const JSDOM = await loadJsdom();
  if (!JSDOM) { t.skip(SKIP_DOM); return; }

  const html = fs.readFileSync(path.join(SRC_DIR, "index.html"), "utf8");
  const srcs = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/g)].map((m) => m[1]);
  assert.ok(srcs.length > 0, "no scripts found in src/index.html");

  const dom = new JSDOM(
    `<!doctype html><html><head></head><body><div id="root"></div></body></html>`,
    { url: "https://local.test/", runScripts: "outside-only", pretendToBeVisual: true },
  );
  dom.window.supabase = { createClient: () => ({ auth: { onAuthStateChange: () => {} } }) };
  // Prevent boot.js from firing async App.app.init() on eval before dom.window.close().
  Object.defineProperty(dom.window.document, "readyState", { configurable: true, get: () => "loading" });

  const require = createRequire(path.join(PROJECT_ROOT, "package.json"));
  const esbuild = require("esbuild");

  for (const src of srcs) {
    if (/^https?:\/\//.test(src)) continue; // CDN script — skipped
    const clean = src.replace(/^\.?\//, "");
    let code;
    if (clean === "main.js") {
      const result = await esbuild.build({
        entryPoints: [path.join(SRC_DIR, "main.js")],
        bundle: true,
        write: false,
        format: "iife",
        platform: "browser",
        jsx: "automatic",
        jsxImportSource: "preact",
        nodePaths: [path.join(PROJECT_ROOT, "node_modules")],
      });
      code = result.outputFiles[0].text;
    } else {
      code = fs.readFileSync(path.join(APP_DIR, clean), "utf8");
    }
    try {
      dom.window.eval(code);
    } catch (e) {
      assert.fail(`script threw during load: ${src}\n${e.stack || e.message}`);
    }
  }

  const App = dom.window.App;
  assert.ok(App, "App namespace not created");
  assert.ok(App.util, "App.util missing");
  assert.ok(App.app, "App.app missing");
  assert.ok(App.pages && App.pages.contacts, "App.pages.contacts missing");
  dom.window.close();
});
