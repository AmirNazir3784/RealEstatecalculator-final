// Option 1 (Vite bundle + lazy route splitting) regression checks:
// ensures core shell, settings categories, contacts import, and boot.js
// work cleanly both with classic <script> globals (app/) and Vite dynamic
// imports (src/page-loaders.js -> deployment/dist-crm/).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { browser, settle } from "../helpers/browser.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "../..");
const REPO_ROOT = path.resolve(PROJECT_ROOT, "../..");
const DIST_CRM_DIR = path.join(REPO_ROOT, "deployment", "dist-crm");

function defaultConfig() {
  return { teamMode: true, enabledModules: {}, dashboardWidgets: {} };
}

test("App.app.route lazy-loads missing page modules via App.loadPage before resolving params and calling handler", async (t) => {
  const config = defaultConfig();
  const b = await browser([
    "assets/js/core/utils.js",
    "assets/js/core/customization.js",
    "assets/js/app.js",
  ], {
    store: {
      getState: () => ({ settings: { customization: config }, metadata: {} }),
      _defaultCustomization: defaultConfig,
    },
  });
  assert.ok(b, "jsdom is required");
  t.after(() => b.close());

  const { App } = b.window;
  App.cloud = { getUser: () => ({ id: "u-1" }), getClient: () => ({}) };
  App.workspace = { can: () => true, canView: () => true };

  const loaded = [];
  const rendered = [];
  App.loadPage = async (mod) => {
    loaded.push(mod);
    if (mod === "automation") {
      App.pages.automation = {
        render: async (el) => rendered.push(["automation", el.id]),
      };
    } else if (mod === "commission") {
      App.pages.commission = {
        render: async (el) => rendered.push(["commission", el.id]),
      };
    } else if (mod === "teamJoin") {
      App.pages.teamJoin = {
        tokenFromPath: (rawPath) => new URL("http://x" + rawPath).searchParams.get("token"),
        render: async (el, token) => rendered.push(["teamJoin", el.id, token]),
      };
    }
    return App.pages[mod] || null;
  };

  App.app.renderShell();
  b.window.scrollTo = () => {};

  for (const [hash, expectedLoad, expectedRender] of [
    ["#/automation", "automation", ["automation", "page"]],
    ["#/commission", "commission", ["commission", "page"]],
    ["#/join?token=tok_xyz", "teamJoin", ["teamJoin", "page", "tok_xyz"]],
  ]) {
    b.window.history.replaceState(null, "", hash);
    await App.app.route();
    assert.ok(loaded.includes(expectedLoad), `expected loadPage(${expectedLoad})`);
    assert.deepEqual(rendered[rendered.length - 1], expectedRender);
  }
  assert.deepEqual(loaded, ["automation", "commission", "teamJoin"]);
});

test("release.renderSettings awaits App.loadPage for all 7 lazy settings sub-pages", async (t) => {
  const config = defaultConfig();
  const b = await browser([
    "assets/js/core/utils.js",
    "assets/js/core/commission.js",
    "assets/js/core/derived.js",
    "assets/js/core/customization.js",
    "assets/js/app.js",
    "assets/js/pages/release.js",
  ], {
    store: {
      ensureLoaded: async () => {},
      getState: () => ({ settings: { customization: config, profile: {} }, metadata: {} }),
      _defaultCustomization: defaultConfig,
    },
  });
  assert.ok(b, "jsdom is required");
  t.after(() => b.close());

  const { App } = b.window;
  App.cloud = { getUser: () => ({ id: "u-1" }), getClient: () => ({}) };
  App.workspace = { can: () => true, canView: () => true, id: () => "ws-1" };

  const expectedMap = {
    "custom-fields": "customFieldsSettings",
    "team-access": "teamManagement",
    "team-permissions": "teamPermissions",
    "google-sheets": "googleSheetsSettings",
    "sheet-imports": "googleSheetsImportHistory",
    "email-sending": "emailSendingSettings",
    "notifications": "pushSettings",
  };

  const calls = [];
  App.loadPage = async (mod) => {
    calls.push(["loadPage", mod]);
    App.pages[mod] = {
      render: async (pane, member) => {
        calls.push(["render", mod, member ?? null]);
        pane.dataset.rendered = mod;
      },
    };
    return App.pages[mod];
  };

  const container = b.document.createElement("div");
  b.document.body.appendChild(container);

  await App.pages.release.renderSettings(container, "email-sending");
  await settle(b.window);
  assert.deepEqual(calls.slice(0, 2), [
    ["loadPage", "emailSendingSettings"],
    ["render", "emailSendingSettings", null],
  ]);

  // Second visit while already loaded should render directly without calling loadPage again
  calls.length = 0;
  await App.pages.release.renderSettings(container, "email-sending");
  await settle(b.window);
  assert.deepEqual(calls, [["render", "emailSendingSettings", null]]);

  // Reset cached modules and verify all 7 lazy categories load on first visit
  for (const mod of Object.values(expectedMap)) delete App.pages[mod];

  for (const [cat, mod] of Object.entries(expectedMap)) {
    calls.length = 0;
    const queryCat = cat === "team-permissions" ? "team-permissions?member=tm_42" : cat;
    await App.pages.release.renderSettings(container, queryCat);
    await settle(b.window);
    assert.deepEqual(calls[0], ["loadPage", mod], `category ${cat} should load ${mod}`);
    assert.equal(calls[1][0], "render");
    assert.equal(calls[1][1], mod);
    if (cat === "team-permissions") assert.equal(calls[1][2], "tm_42");
  }
});

test("contacts.openFileImport awaits App.loadPage('leadFileImport') before opening dialog", async (t) => {
  const b = await browser([
    "assets/js/core/utils.js",
    "assets/js/core/commission.js",
    "assets/js/core/derived.js",
    "assets/js/core/customization.js",
    "assets/js/ui/custom-fields-ui.js",
    "assets/js/app.js",
    "assets/js/pages/contacts.js",
  ]);
  assert.ok(b, "jsdom is required");
  t.after(() => b.close());

  const { App } = b.window;
  const events = [];
  App.loadPage = async (mod) => {
    events.push(["loadPage", mod]);
    App.pages.leadFileImport = {
      open: async () => { events.push(["open", mod]); },
    };
    return App.pages.leadFileImport;
  };

  await App.pages.contacts.openFileImport();
  assert.deepEqual(events, [
    ["loadPage", "leadFileImport"],
    ["open", "leadFileImport"],
  ]);
});

test("boot.js initializes immediately when document.readyState is complete (ESM module execution)", async (t) => {
  const b = await browser(["assets/js/core/utils.js"]);
  assert.ok(b, "jsdom is required");
  t.after(() => b.close());

  let initCount = 0;
  b.window.App.app = {
    init: async () => { initCount += 1; },
  };
  Object.defineProperty(b.document, "readyState", { configurable: true, get: () => "complete" });

  const bootSrc = fs.readFileSync(path.join(PROJECT_ROOT, "app/assets/js/boot.js"), "utf8");
  b.window.eval(bootSrc);
  await settle(b.window);
  assert.equal(initCount, 1);

  Object.defineProperty(b.document, "readyState", { configurable: true, get: () => "loading" });
  b.window.eval(bootSrc);
  assert.equal(initCount, 1);
  b.document.dispatchEvent(new b.window.Event("DOMContentLoaded"));
  await settle(b.window);
  assert.equal(initCount, 2);
});

test("src/page-loaders.js covers every lazy module and maps to existing app/assets/js/pages files", () => {
  const loadersSrc = fs.readFileSync(path.join(PROJECT_ROOT, "src/page-loaders.js"), "utf8");
  const mainSrc = fs.readFileSync(path.join(PROJECT_ROOT, "src/main.js"), "utf8");

  const entries = [...loadersSrc.matchAll(/(\w+):\s*\(\)\s*=>\s*import\("([^"]+)"\)/g)];
  assert.ok(entries.length >= 21, `expected at least 21 lazy loaders, got ${entries.length}`);

  const loaderKeys = new Set();
  for (const [, key, relPath] of entries) {
    loaderKeys.add(key);
    const resolved = path.resolve(PROJECT_ROOT, "src", relPath);
    assert.ok(fs.existsSync(resolved), `loader target missing: ${relPath}`);
  }

  const eagerModules = new Set(
    [...mainSrc.matchAll(/import\s+"\.\.\/app\/assets\/js\/pages\/([^"]+)"/g)].map(([, f]) => f),
  );
  // Confirm every lazy import isn't accidentally duplicated in eager main.js
  for (const [, , relPath] of entries) {
    const file = path.basename(relPath);
    assert.ok(!eagerModules.has(file), `${file} is in both eager main.js and lazy page-loaders.js`);
  }

  // Confirm every route handler module in app.js is either eager in main.js or lazy in page-loaders.js
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, "app/assets/js/app.js"), "utf8");
  const routeModules = new Set(
    [...appSrc.matchAll(/handler:\s*"([a-zA-Z0-9_]+)\./g)].map(([, mod]) => mod),
  );
  const eagerGlobalNames = new Set(["contacts", "properties", "deals", "pipeline", "activities", "tasks", "release", "onboarding", "notifications"]);
  for (const mod of routeModules) {
    assert.ok(
      eagerGlobalNames.has(mod) || loaderKeys.has(mod),
      `route handler module '${mod}' is missing from both eager main.js and page-loaders.js`,
    );
  }

  // Confirm ReleasePage.jsx SETTINGS_PAGE_MODULE and contacts leadFileImport are in page-loaders.js
  const releaseSrc = fs.readFileSync(path.join(PROJECT_ROOT, "src/pages/ReleasePage.jsx"), "utf8");
  const settingsBlock = releaseSrc.match(/SETTINGS_PAGE_MODULE\s*=\s*\{([\s\S]*?)\};/);
  assert.ok(settingsBlock, "SETTINGS_PAGE_MODULE must exist in release.js");
  for (const [, mod] of settingsBlock[1].matchAll(/:\s*"(\w+)"/g)) {
    assert.ok(loaderKeys.has(mod), `settings lazy module '${mod}' missing from src/page-loaders.js`);
  }
  assert.ok(loaderKeys.has("leadFileImport"), "leadFileImport must be in src/page-loaders.js");
});

test("packaged deployment/dist-crm bundle has valid hashed assets and accurate sw.js SHELL manifest", (t) => {
  if (!fs.existsSync(path.join(DIST_CRM_DIR, "index.html")) ||
      !fs.existsSync(path.join(DIST_CRM_DIR, "sw.js"))) {
    return t.skip("deployment/dist-crm not built in this run (run node deployment/package-crm.mjs)");
  }
  const html = fs.readFileSync(path.join(DIST_CRM_DIR, "index.html"), "utf8");
  assert.match(html, /<script type="module"[^>]+src="\.\/assets\/main-[A-Za-z0-9_-]+\.js"/);
  assert.match(html, /<link rel="stylesheet"[^>]+href="\.\/assets\/index-[A-Za-z0-9_-]+\.css"/);
  assert.ok(!html.includes("<script>") && !html.includes("onload="), "CSP forbids inline scripts/handlers");

  const swSrc = fs.readFileSync(path.join(DIST_CRM_DIR, "sw.js"), "utf8");
  const shellMatch = swSrc.match(/const SHELL\s*=\s*(\[[\s\S]*?\]);/);
  assert.ok(shellMatch, "sw.js SHELL array must exist");
  const shell = new Function("return " + shellMatch[1])();
  assert.ok(shell.includes("./assets/js/config.js"));
  assert.ok(shell.includes("./assets/js/core/preferences.js"));

  for (const entry of shell) {
    const rel = entry === "./" ? "index.html" : entry.replace(/^\.\//, "");
    const target = path.join(DIST_CRM_DIR, rel);
    assert.ok(fs.existsSync(target), `sw.js SHELL entry does not exist on disk: ${entry}`);
  }
});
