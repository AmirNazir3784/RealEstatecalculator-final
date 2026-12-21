// Frontend: Follow-up Plans compact header + two-column redesign.
// No stat cards (counts live in the filter chips), tabs/buttons and
// chips/search each share one row, filters/search must reflect the real
// loaded rules, actions must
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

test("plans grid shows chip counts, one-row header/toolbar and per-status actions", async (t) => {
  const p = await plansPage(t);
  if (!p) return;
  try {
    assert.doesNotMatch(p.pane.textContent, /Loaded \d+ sequences?\./, "no redundant loaded-count line");
    assert.equal(p.pane.querySelector(".page-title").textContent.trim(), "Follow-up Plans");
    assert.ok(p.pane.querySelector("#autoCreateBtn"), "create action kept");
    assert.ok(p.pane.querySelector("#autoStarterPackBtn"), "starter action kept");
    // Both actions sit together in .page-actions, which the shell
    // relocates into the Plans/Activity hub-tab row (one row live).
    assert.deepEqual(
      Array.from(p.pane.querySelectorAll(".page-actions > button"), (b) => b.id),
      ["autoStarterPackBtn", "autoCreateBtn"],
    );
    assert.equal(p.pane.querySelector(".page-desc"), null, "no subtitle row");
    assert.ok(p.pane.querySelector(".plans-page"), "plans page spacing scope class");
    const css = readFileSync(new URL("../../app/assets/css/realtoros.css", import.meta.url), "utf8");
    assert.match(css, /@media \(min-width: 768px\) \{\s*\.plans-page \{ margin-top: -14px; \}/, "desktop gap reduced");
    assert.match(css, /\.plans-page \.profile-edit-message:empty \{ display: none; \}/, "empty status line hidden");
    // Header has only the two actions: no Create plan dropdown menu.
    assert.equal(p.pane.querySelector("#autoCreateMenuBtn"), null, "no create dropdown button");
    assert.equal(p.pane.querySelector("[data-create-blank]"), null, "no Blank plan menu item");
    assert.equal(p.pane.querySelector("[data-create-template]"), null, "no Use a template menu item");
    assert.equal(p.pane.querySelector("[data-create-email-templates]"), null, "no Email Templates menu item");

    // The 3 stat cards are gone; counts live in the filter chips and
    // come from the loaded rules, not constants.
    assert.equal(p.pane.querySelector("[data-plan-stats]"), null, "no stat cards");
    assert.equal(p.pane.querySelector("[data-plan-stat]"), null, "no stat cards");
    const chip = (k) => p.pane.querySelector(`[data-plan-filter="${k}"]`).textContent.trim();
    assert.equal(chip("all"), "All · 6");
    assert.equal(chip("active"), "Active · 2");
    assert.equal(chip("draft"), "Draft · 2");
    assert.equal(chip("paused"), "Paused · 1");
    assert.equal(chip("archived"), "Archived · 1");
    // Chips and search share one nowrap row, search pushed right.
    const toolbar = p.pane.querySelector(".plan-toolbar");
    assert.equal(toolbar.style.flexWrap, "nowrap");
    assert.equal(p.pane.querySelector(".plan-filters").style.flexWrap, "nowrap");
    assert.equal(p.pane.querySelector(".plan-filters").parentElement, toolbar);
    const search = p.pane.querySelector(".plan-search");
    assert.equal(search.parentElement, toolbar);
    assert.equal(search.style.marginLeft, "auto");
    // Equal-height compact cards, actions in one nowrap bottom row.
    const grid = p.pane.querySelector(".plan-grid");
    assert.equal(grid.style.alignItems, "stretch");
    const firstCard = p.pane.querySelector(".plan-grid .plan-card");
    assert.equal(firstCard.style.height, "100%");
    assert.equal(firstCard.style.padding, "16px 18px");
    assert.equal(firstCard.querySelector(".plan-settings").style.marginTop, "auto",
      "settings/actions pinned to card bottom");
    const actions = firstCard.querySelector(".plan-card-actions");
    assert.equal(actions.style.flexWrap, "nowrap");
    assert.equal(actions.style.overflowX, "auto");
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

    // Professional menu close behaviour: scroll, outside click and
    // Escape all close it; opening another card's menu replaces it.
    const deleteBtn = () => p.pane.querySelector("[data-delete-rule]");
    p.window.dispatchEvent(new p.window.Event("scroll"));
    await settle(p.window);
    assert.equal(deleteBtn(), null, "scroll closes the overflow menu");
    draft.querySelector("[data-plan-overflow]").click();
    await settle(p.window);
    assert.ok(deleteBtn(), "menu reopens");
    p.window.document.body.click();
    await settle(p.window);
    assert.equal(deleteBtn(), null, "outside click closes the overflow menu");
    draft.querySelector("[data-plan-overflow]").click();
    await settle(p.window);
    p.window.document.dispatchEvent(
      new p.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await settle(p.window);
    assert.equal(deleteBtn(), null, "Escape closes the overflow menu");
    draft.querySelector("[data-plan-overflow]").click();
    await settle(p.window);
    p.pane.querySelector('[data-rule-id="r-draft2"] [data-plan-overflow]').click();
    await settle(p.window);
    assert.equal(
      p.pane.querySelector('[data-rule-id="r-draft"] [data-delete-rule]'),
      null,
      "opening another menu closes the previous one",
    );
    assert.ok(
      p.pane.querySelector('[data-rule-id="r-draft2"] [data-delete-rule]'),
      "the newly opened menu is the one shown",
    );
    p.window.dispatchEvent(new p.window.Event("scroll"));
    await settle(p.window);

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

test("activity keeps its list without plan chips or search", async (t) => {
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
  assert.doesNotMatch(src, /Loading plans…/,
    "no duplicate top live-status line while loading");
  assert.match(src, /<LoadingState label=\{t\("automation plans"\)\} \/>/,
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
  assert.match(block, /\.plan-card \{[^}]*flex-direction: column;[^}]*height: 100%/s,
    "equal-height column cards");
  assert.match(block, /\.plan-card \{[^}]*background: var\(--card\)/);
  assert.match(block, /@media \(max-width: 720px\) \{[^}]*\.plan-grid \{ grid-template-columns: minmax\(0, 1fr\); \}/s);
  assert.doesNotMatch(block, /#FFFFFF|#E5E7EB|#172B3B|#64748B|#087F73/i,
    "no hardcoded prompt hexes — dark mode must keep working");
});
