// Option 2 (Preact pilot): compiles real src/pages/CommissionPage.jsx +
// src/ui/mount.js + src/hooks/* + src/components/* with esbuild and verifies
// rendering, XSS escaping, Staff hiding, route unmount safety, and locale updates.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { page, settle } from "./crm-helpers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "../..");
const ROOT_NM = path.join(PROJECT_ROOT, "node_modules");

const SCRIPTS = [
  "assets/js/core/i18n.js",
  "assets/js/core/utils.js",
  "assets/js/core/commission.js",
  "assets/js/core/derived.js",
  "assets/js/core/customization.js",
  "assets/js/app.js",
];

let compiledCode = null;
let esbuildLoadError = null;
try {
  if (fs.existsSync(path.join(ROOT_NM, "esbuild")) && fs.existsSync(path.join(ROOT_NM, "preact"))) {
    const require = createRequire(path.join(PROJECT_ROOT, "package.json"));
    const esbuild = require("esbuild");
    const result = await esbuild.build({
      entryPoints: [path.join(PROJECT_ROOT, "src/pages/CommissionPage.jsx")],
      bundle: true,
      write: false,
      format: "iife",
      platform: "browser",
      jsx: "automatic",
      jsxImportSource: "preact",
      nodePaths: [ROOT_NM],
    });
    compiledCode = result.outputFiles[0].text;
  }
} catch (err) {
  esbuildLoadError = err;
}

const deal = (over = {}) => Object.assign({
  id: "dl_1",
  name: "Khan — 12 Elm Road",
  contactId: "ct_1",
  side: "Buyer",
  stage: "Closed",
  probability: 100,
  salePrice: 500000,
  commissionRate: 3,
  teamSplit: 0,
  brokerageFee: 20,
  referralFee: 0,
  taxReserve: 25,
  closeDate: "2026-09-30",
  createdAt: "2026-01-01T00:00:00Z",
}, over);

async function mountCommission({ role = "Owner", deals } = {}) {
  const p = await page(SCRIPTS, {
    deals: deals || [deal()],
    contacts: [{ id: "ct_1", name: "Sarah Khan", role: "Buyer", stage: "Client" }],
    properties: [],
    teamMembers: [],
  }, {
    workspace: {
      can: () => true,
      seesAll: () => true,
      teamMemberId: () => null,
      currentRole: () => role,
      commissionFiguresHidden: () => role === "Staff",
      load: async () => {},
    },
  });
  assert.ok(p, "jsdom is required");
  p.window.eval(compiledCode);
  await p.window.App.pages.commission.render(p.pane);
  await settle(p.window);
  return p;
}

test("Preact CommissionPage compiles and renders KPIs, chart, table, and escapes untrusted names", async (t) => {
  if (esbuildLoadError) throw esbuildLoadError;
  if (!compiledCode) return t.skip("root node_modules (preact/esbuild) not installed in this environment");

  const p = await mountCommission({
    deals: [deal({ id: "dl_xss", name: '<img src=x onerror="window.__xss=1"> Oak Villa' })],
  });
  t.after(() => p.close());

  assert.ok(p.pane.querySelector(".crm-preact-root"), "mounts inside dedicated Preact root");
  assert.equal(p.pane.querySelectorAll(".stat-card").length, 6);
  assert.ok(p.pane.querySelector('svg[role="img"]'), "renders 12-month SVG chart");
  assert.ok(p.pane.querySelector(".table-wrap-scroll table.tbl"), "renders ScrollTable");
  const dealsCard = p.pane.querySelector("#dealsCommissionTable");
  assert.ok(dealsCard, "renders All Deals card");
  assert.equal(dealsCard.closest(".col"), p.pane.querySelector(".detail-grid > .col"),
    "All Deals sits in the left column under the disclaimer, leaving no empty gap");
  assert.match(p.text(), /15,000|15000/, "gross commission appears on screen");
  assert.equal(p.pane.querySelector("img"), null, "JSX escapes untrusted deal names safely");
  assert.equal(p.window.__xss, undefined);

  const row = p.pane.querySelector('tr[data-row-id="dl_xss"]');
  assert.ok(row, "renders deal row with data-row-id");
  row.click();
  await settle(p.window);
  assert.deepEqual(p.navigated, ["/pipeline/dl_xss"]);
});

test("Preact CommissionPage hides all financial figures when viewing as Staff", async (t) => {
  if (!compiledCode) return t.skip("root node_modules (preact/esbuild) not installed in this environment");

  const p = await mountCommission({ role: "Staff" });
  t.after(() => p.close());

  const html = p.html();
  assert.match(p.text(), /Commission figures are hidden/i);
  assert.ok(!/15,?000/.test(html), "no gross commission in DOM");
  assert.ok(!/500,?000/.test(html), "no sale price in DOM");
  assert.deepEqual(html.match(/\$[\d,]+/g), null, "no currency figures anywhere");

  const btn = p.pane.querySelector("#commissionHiddenSettingsBtn");
  assert.ok(btn);
  btn.click();
  await settle(p.window);
  assert.deepEqual(p.navigated, ["/settings/team-access"]);
});

test("Preact mount bridge survives transitions to vanilla innerHTML routes and back without collisions", async (t) => {
  if (!compiledCode) return t.skip("root node_modules (preact/esbuild) not installed in this environment");

  const p = await mountCommission();
  t.after(() => p.close());

  assert.ok(p.pane.querySelector(".crm-preact-root"));
  // Simulate navigating away to a vanilla route that overwrites container.innerHTML
  p.window.App.unmountPage(p.pane);
  p.pane.innerHTML = `<div id="legacyPage">Legacy Vanilla View</div>`;
  assert.equal(p.pane.querySelector(".crm-preact-root"), null);

  // Navigate back to Preact CommissionPage cleanly
  await p.window.App.pages.commission.render(p.pane);
  await settle(p.window);
  assert.equal(p.pane.querySelectorAll(".stat-card").length, 6);
  assert.equal(p.pane.querySelector("#legacyPage"), null);
});

test("useI18n hook re-renders Preact CommissionPage labels on realtorcrm:language events", async (t) => {
  if (!compiledCode) return t.skip("root node_modules (preact/esbuild) not installed in this environment");

  const p = await mountCommission();
  t.after(() => p.close());

  p.window.App.i18n.register("de", { Commission: "Provision", Weighted: "Gewichtet" });
  p.window.App.i18n.setLocale("de");
  await p.window.App.i18n.ready();
  await settle(p.window);

  assert.match(p.pane.querySelector(".page-title").textContent, /Provision/);
  assert.match(p.text(), /Gewichtet/);
});
