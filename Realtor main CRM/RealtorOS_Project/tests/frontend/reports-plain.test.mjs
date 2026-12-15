// Simple design 03: Reports opens with "This week at a glance" — three
// headline numbers and one plain "What to do" line — above the existing
// detail sections, which must stay exactly as they were.
//
// The numbers prefer the follow-up aggregate the Today card uses
// (automationRuntime.followupStats); without that facade they are
// derived from the contacts/activities/deals this page already loads.
// Both paths are pinned here, plus the empty state.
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
  "assets/js/core/response-stats.js",
  "assets/js/core/customization.js",
  "assets/js/app.js",
];

const TODAY = "2026-10-15";

let compiledCode = null;
let esbuildLoadError = null;
try {
  if (fs.existsSync(path.join(ROOT_NM, "esbuild")) && fs.existsSync(path.join(ROOT_NM, "preact"))) {
    const require = createRequire(path.join(PROJECT_ROOT, "package.json"));
    const esbuild = require("esbuild");
    const result = await esbuild.build({
      entryPoints: [path.join(PROJECT_ROOT, "src/pages/ReportsPage.jsx")],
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

const contact = (over = {}) => Object.assign({
  id: "ct_1", name: "Sarah Khan", role: "Buyer", stage: "New Lead",
  temperature: "Warm", source: "Website", email: "", phone: "",
  createdAt: "2026-10-14T09:00:00Z", firstTouchedAt: "2026-10-14T10:00:00Z",
  nextFollowUp: null,
}, over);

const deal = (over = {}) => Object.assign({
  id: "dl_1", name: "Khan — 12 Elm Road", contactId: "ct_1", side: "Buyer",
  stage: "New", probability: 10, salePrice: 500000, commissionRate: 3,
  teamSplit: 0, brokerageFee: 20, referralFee: 0, taxReserve: 25,
  closeDate: null, createdAt: "2026-01-01T00:00:00Z",
}, over);

async function mountReports(seed = {}, { followupStats } = {}) {
  const p = await page(SCRIPTS, Object.assign({ today: TODAY }, seed));
  assert.ok(p, "jsdom is required");
  if (followupStats) {
    p.store.automationRuntime = { followupStats: async () => followupStats };
  }
  p.window.eval(compiledCode);
  await p.window.App.pages.reports.render(p.pane);
  await settle(p.window);
  return p;
}

const glanceNums = (p) => Array.from(
  p.pane.querySelectorAll(".simple-glance-num"),
).map((el) => el.textContent.trim());

function skipIfUncompiled(t) {
  if (esbuildLoadError) throw esbuildLoadError;
  if (!compiledCode) {
    t.skip("root node_modules (preact/esbuild) not installed in this environment");
    return true;
  }
  return false;
}

test("glance card derives its three numbers from loaded rows when no follow-up aggregate exists", async (t) => {
  if (skipIfUncompiled(t)) return;
  const p = await mountReports({
    contacts: [
      contact({ id: "ct_1", nextFollowUp: "2026-10-10" }), // overdue
      contact({
        id: "ct_2", name: "Omar Byrne", stage: "Qualified",
        createdAt: "2026-10-13T09:00:00Z", nextFollowUp: "2026-10-20",
      }),
      contact({
        id: "ct_3", name: "Past Client", stage: "Past Client",
        createdAt: "2026-01-01T09:00:00Z", nextFollowUp: "2026-10-01",
      }),
    ],
    activities: [
      { id: "ac_1", type: "Email", date: "2026-10-14" },
      { id: "ac_2", type: "Email", date: "2026-10-09" },
      { id: "ac_3", type: "Email", date: "2026-10-01" }, // before this week
      { id: "ac_4", type: "Call", date: "2026-10-14" },
    ],
    deals: [
      deal({ id: "dl_1", closeDate: "2026-10-18" }), // closing this week
      deal({ id: "dl_2", stage: "Under Contract", closeDate: "2026-11-10" }), // soon
      deal({ id: "dl_3", stage: "Closed", closeDate: "2026-10-16" }), // terminal
      deal({ id: "dl_4", closeDate: "2026-12-01" }), // not soon
    ],
    tasks: [
      { id: "tk_1", title: "Chase lender", status: "Open", dueDate: "2026-10-12" },
    ],
  });
  t.after(() => p.close());

  assert.match(p.text(), /This week at a glance/);
  // 2 live leads with a follow-up date, 2 emails in the last 7 days,
  // 2 active deals closing within 30 days.
  assert.deepEqual(glanceNums(p), ["2", "2", "2"]);
  assert.match(p.text(), /leads in follow-up/);
  assert.match(p.text(), /▲ 2 new this week/);
  assert.match(p.text(), /emails sent this week/);
  assert.match(p.text(), /1 overdue follow-ups/);
  assert.match(p.text(), /deals closing soon/);
  assert.match(p.text(), /1 closing this week/);

  // One action line, specific counts, most urgent first.
  const action = p.pane.querySelector(".simple-action-text").textContent;
  assert.match(action, /What to do:/);
  assert.match(action, /follow up with 1 overdue leads/);
  assert.match(action, /chase 1 deals closing this week/);
  assert.match(action, /clear 1 overdue tasks/);
  const btn = p.pane.querySelector(".simple-action-btn");
  assert.equal(btn.textContent.trim(), "View contacts");
  btn.click();
  await settle(p.window);
  assert.deepEqual(p.navigated, ["/contacts"]);

  // The existing detail sections are all still below, unchanged.
  for (const section of ["Sales / Pipeline", "Commission", "Contacts / Leads",
    "Activities", "Tasks", "Referrals", "Financial"]) {
    assert.match(p.text(), new RegExp(section.replace("/", "\\/")), section);
  }
  assert.ok(p.pane.querySelector("#reportExportBtn"), "export menu still there");
});

test("glance card prefers the real follow-up aggregate, replies included", async (t) => {
  if (skipIfUncompiled(t)) return;
  const p = await mountReports(
    {
      contacts: [contact()],
      deals: [deal({ closeDate: "2026-10-18" })],
    },
    { followupStats: { leadsInFollowup: 12, sentThisWeek: 9, repliesPaused: 3, nextEmailAt: null } },
  );
  t.after(() => p.close());

  assert.deepEqual(glanceNums(p), ["12", "9", "1"]);
  assert.match(p.text(), /follow-up emails sent/);
  assert.match(p.text(), /3 replies — plans paused/);

  const action = p.pane.querySelector(".simple-action-text").textContent;
  assert.match(action, /call the 3 leads who replied/);
  assert.match(action, /Everything else is handled automatically\./);
  p.pane.querySelector(".simple-action-btn").click();
  await settle(p.window);
  assert.deepEqual(p.navigated, ["/contacts"]);
});

test("empty reports show an example and one Add leads button", async (t) => {
  if (skipIfUncompiled(t)) return;
  const p = await mountReports({ contacts: [], deals: [], activities: [] });
  t.after(() => p.close());

  const empty = p.pane.querySelector(".simple-empty");
  assert.ok(empty, "empty state renders instead of three zeroes");
  assert.match(empty.textContent, /Nothing to report yet/);
  assert.match(empty.textContent, /Example/);
  assert.match(empty.textContent, /12 leads in follow-up/);
  assert.equal(p.pane.querySelectorAll(".simple-glance-num").length, 0);

  const btn = p.pane.querySelector(".simple-empty-btn");
  assert.equal(btn.textContent.trim(), "Add leads");
  btn.click();
  await settle(p.window);
  // No lead-import page in this harness, so openAddLeads falls back to
  // Contacts — the same fallback the Today card relies on.
  assert.deepEqual(p.navigated, ["/contacts"]);

  // Detail sections still render below the empty card.
  assert.match(p.text(), /Sales \/ Pipeline/);
});
