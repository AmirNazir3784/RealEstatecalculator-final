// Frontend: Follow-up Plans two-column redesign.
// Stats/filters/search must reflect the real loaded rules, actions must
// match each status (Delete only via the draft overflow menu, Archive
// visible for active/paused), and expanding steps widens the card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { page, setField, settle } from "./crm-helpers.mjs";

const SCRIPTS = [
  "assets/js/core/utils.js",
  "assets/js/core/commission.js",
  "assets/js/core/derived.js",
  "assets/js/core/customization.js",
  "assets/js/app.js",
  "assets/js/pages/automation.js",
];

const base = {
  trigger_type: "new_lead",
  trigger_config: {},
  audience_filter: {},
  timezone: "Asia/Karachi",
  daily_enrollment_limit: 100,
  stop_on_reply: true,
  stop_on_unsubscribe: true,
};
const RULES = [
  { ...base, id: "r-active", name: "New buyer lead", status: "active", audience_filter: { type_in: ["Buyer"] } },
  { ...base, id: "r-draft", name: "New seller lead", status: "draft", audience_filter: { type_in: ["Seller"] } },
  { ...base, id: "r-paused", name: "Cold lead revival", status: "paused", trigger_type: "no_contact", trigger_config: { days: 60, fire_hour: 8 } },
  { ...base, id: "r-archived", name: "Birthday greeting", status: "archived", trigger_type: "birthday", trigger_config: { days_before: 0, fire_hour: 8 } },
  { ...base, id: "r-draft2", name: "Open-house visitor", status: "draft" },
  { ...base, id: "r-manual", name: "Manual plan", status: "active", trigger_type: "manual" },
];

async function plansPage(t) {
  const p = await page(SCRIPTS, {});
  if (!p) { t.skip("DOM runtime unavailable"); return null; }
  p.store.automationRules = { list: async () => RULES };
  p.store.automationSteps = { list: async () => [] };
  p.store.messageTemplates = { list: async () => [] };
  p.store.automationRuntime = {
    stopSummary: async () => ({}),
    listFailures: async () => [],
    listEnrollments: async () => [],
  };
  p.store.team = { members: async () => [] };
  await p.window.App.pages.automation.render(p.pane);
  await settle(p.window);
  return p;
}

const cardIds = (p) =>
  Array.from(p.pane.querySelectorAll(".plan-grid .plan-card"), (el) => el.getAttribute("data-rule-id"));

test("plans grid shows real stats, filters and per-status actions", async (t) => {
  const p = await plansPage(t);
  if (!p) return;
  try {
    assert.doesNotMatch(p.pane.textContent, /Loaded \d+ sequences?\./, "no redundant loaded-count line");
    assert.equal(p.pane.querySelector(".page-title").textContent.trim(), "Follow-up Plans");
    assert.ok(p.pane.querySelector("#autoCreateBtn"), "create action kept");
    assert.ok(p.pane.querySelector("#autoStarterPackBtn"), "starter action kept");
    // Header has only the two actions: no Create plan dropdown menu.
    assert.equal(p.pane.querySelector("#autoCreateMenuBtn"), null, "no create dropdown button");
    assert.equal(p.pane.querySelector("[data-create-blank]"), null, "no Blank plan menu item");
    assert.equal(p.pane.querySelector("[data-create-template]"), null, "no Use a template menu item");
    assert.equal(p.pane.querySelector("[data-create-email-templates]"), null, "no Email Templates menu item");

    // Stats come from the loaded rules, not constants.
    assert.match(p.pane.querySelector('[data-plan-stat="total"]').textContent, /Total plans\s*6/);
    assert.match(p.pane.querySelector('[data-plan-stat="active"]').textContent, /Active plans\s*2/);
    assert.match(p.pane.querySelector('[data-plan-stat="draft"]').textContent, /Draft plans\s*2/);
    assert.equal(cardIds(p).length, 6);
    // No oversized setting boxes remain on plan cards.
    assert.equal(p.pane.querySelectorAll(".plan-card .settings-status-card").length, 0);
    assert.match(p.pane.querySelector('[data-rule-id="r-active"]').textContent, /Daily limit 100/);
    assert.match(p.pane.querySelector('[data-rule-id="r-active"]').textContent, /Buyer/);

    // Actions per status.
    const active = p.pane.querySelector('[data-rule-id="r-active"]');
    assert.match(active.textContent, /Pause/);
    assert.match(active.textContent, /Archive/);
    assert.equal(active.querySelector("[data-delete-rule]"), null, "active has no Delete");
    assert.equal(active.querySelector("[data-edit-rule]"), null, "active has no Edit");
    const archived = p.pane.querySelector('[data-rule-id="r-archived"]');
    assert.ok(archived.querySelector("[data-view-steps]"), "archived can view steps");
    assert.deepEqual(
      Array.from(archived.querySelectorAll("button"), (b) => b.textContent.trim()),
      ["View Steps", "View Activity"],
    );
    const manual = p.pane.querySelector('[data-rule-id="r-manual"]');
    assert.match(manual.textContent, /Manually Enroll/);

    // Draft Delete lives in the overflow menu only.
    const draft = p.pane.querySelector('[data-rule-id="r-draft"]');
    assert.equal(draft.querySelector("[data-delete-rule]"), null, "delete hidden until overflow opens");
    draft.querySelector("[data-plan-overflow]").click();
    await settle(p.window);
    assert.ok(
      p.pane.querySelector('[data-rule-id="r-draft"] [data-delete-rule]'),
      "overflow menu reveals Delete for drafts",
    );

    // Status filter.
    p.pane.querySelector('[data-plan-filter="draft"]').click();
    await settle(p.window);
    assert.deepEqual(cardIds(p), ["r-draft", "r-draft2"]);
    assert.equal(
      p.pane.querySelector('[data-plan-filter="draft"]').getAttribute("aria-pressed"),
      "true",
    );

    // Search by name, then the no-match state clears back to all.
    p.pane.querySelector('[data-plan-filter="all"]').click();
    await settle(p.window);
    setField(p.pane, "#autoPlanSearch", "seller");
    await settle(p.window);
    assert.deepEqual(cardIds(p), ["r-draft"]);
    setField(p.pane, "#autoPlanSearch", "no such plan");
    await settle(p.window);
    assert.equal(cardIds(p).length, 0);
    assert.match(p.pane.textContent, /No plans match your search/);
    const clear = Array.from(p.pane.querySelectorAll("button")).find((b) =>
      /Clear filters/.test(b.textContent),
    );
    clear.click();
    await settle(p.window);
    assert.equal(cardIds(p).length, 6);

    // Expanding steps widens the card to the full row.
    p.pane.querySelector('[data-view-steps="r-active"]').click();
    await settle(p.window);
    assert.ok(
      p.pane.querySelector('[data-rule-id="r-active"]').classList.contains("is-expanded"),
      "expanded card spans the full row",
    );
  } finally {
    p.close();
  }
});

test("activity keeps its list without plan stats or filters", async (t) => {
  const p = await plansPage(t);
  if (!p) return;
  try {
    await p.window.App.pages.automation.renderActivity(p.pane);
    await settle(p.window);
    assert.deepEqual(cardIds(p), ["r-active", "r-paused", "r-archived", "r-manual"]);
    assert.equal(p.pane.querySelector("[data-plan-stats]"), null);
    assert.equal(p.pane.querySelector("[data-plan-filter]"), null);
    assert.equal(p.pane.querySelectorAll("[data-view-activity]").length, 4);
  } finally {
    p.close();
  }
});

test("loading shows one message: the centered spinner only", () => {
  const src = readFileSync(
    new URL("../../src/pages/AutomationPage.jsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(src, /Loading sequences…/,
    "no duplicate top live-status line while loading");
  assert.match(src, /<LoadingState label=\{t\("automation sequences"\)\} \/>/,
    "centered spinner kept");
});

test("plan grid CSS is two-column, token-based and responsive", () => {
  const css = readFileSync(
    new URL("../../app/assets/css/realtoros.css", import.meta.url),
    "utf8",
  );
  const block = css.slice(css.indexOf("FOLLOW-UP PLANS — two-column"));
  assert.match(block, /\.plan-grid \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(block, /\.plan-card\.is-expanded \{ grid-column: 1 \/ -1; \}/);
  assert.match(block, /\.plan-card \{[^}]*background: var\(--card\)/);
  assert.match(block, /@media \(max-width: 720px\) \{[^}]*\.plan-grid \{ grid-template-columns: minmax\(0, 1fr\); \}/s);
  assert.doesNotMatch(block, /#FFFFFF|#E5E7EB|#172B3B|#64748B|#087F73/i,
    "no hardcoded prompt hexes — dark mode must keep working");
});
