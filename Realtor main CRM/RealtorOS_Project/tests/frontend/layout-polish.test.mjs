// Regression tests for the 4 UI layout fixes:
// 1. Tabbed pages re-rendering (e.g. Deals Active/Closed toggle) do not duplicate .page-header
// 2. Commission puts All Deals table full-width outside .detail-grid with .table-wrap-scroll
// 3. Income & Expenses combines all 6 KPI cards into one .stat-row-6
// 4. Scheduler arranges all 5 KPI cards into one .stat-row-5
import { test } from "node:test";
import assert from "node:assert/strict";
import { browser, settle, SKIP_DOM } from "../helpers/browser.mjs";
import { page } from "./crm-helpers.mjs";

const BASE = [
  "assets/js/core/utils.js",
  "assets/js/core/commission.js",
  "assets/js/core/derived.js",
  "assets/js/core/customization.js",
  "assets/js/ui/custom-fields-ui.js",
  "assets/js/app.js",
];

test("Deals re-render after switching tabs does not duplicate page-header or orphan + Add Deal", async (t) => {
  const b = await page([...BASE, "assets/js/pages/deals.js"], {
    deals: [
      { id: "d1", name: "Oak Deal", stage: "New", salePrice: 500000, commissionRate: 2.5, brokerageFee: 20, taxReserve: 25, probability: 10, createdAt: "2026-01-01" },
      { id: "d2", name: "Elm Closed", stage: "Closed", salePrice: 400000, commissionRate: 2.5, brokerageFee: 20, taxReserve: 25, probability: 100, createdAt: "2026-01-02" },
    ],
    contacts: [{ id: "ct_1", name: "Alex Buyer", role: "Buyer", stage: "Client" }],
  });
  if (!b) { t.skip(SKIP_DOM); return; }
  try {
    b.window.App.cloud = {
      getUser: () => ({ id: "u-1", email: "agent@example.com", user_metadata: { full_name: "Agent" } }),
      getClient: () => ({ auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } }),
    };
    b.window.scrollTo = () => {};
    b.window.App.app.renderShell();
    b.window.location.hash = "#/pipeline";
    await b.window.App.app.route();
    await settle(b.window);

    assert.equal(b.document.querySelectorAll("#page .page-header").length, 0);
    assert.equal(b.document.querySelectorAll("#hubTabActions #addDealBtn").length, 1);

    // Switch to Closed / Lost (re-renders pipeline inside #page)
    b.document.getElementById("viewTerminal").click();
    await settle(b.window);

    assert.equal(b.document.querySelectorAll("#page .page-header").length, 0, "no duplicate page-header after tab toggle");
    assert.equal(b.document.querySelectorAll("#addDealBtn").length, 1, "only one #addDealBtn in #hubTabActions");
    assert.ok(b.document.querySelector("#hubTabActions #addDealBtn"), "#addDealBtn lives in #hubTabActions");

    b.document.querySelector("#hubTabActions #addDealBtn").click();
    await settle(b.window);
    assert.ok(b.document.querySelector(".modal"), "relocated #addDealBtn still opens New Deal modal");
  } finally {
    b.close();
  }
});

test("Commission places All Deals table full-width outside .detail-grid with scroll wrapper and single-row KPIs", async (t) => {
  const p = await page([...BASE, "assets/js/pages/commission.js"], {
    deals: [{ id: "d1", name: "Oak Deal", stage: "New", salePrice: 500000, commissionRate: 2.5, brokerageFee: 20, taxReserve: 25, probability: 10 }],
    contacts: [],
    properties: [],
    teamMembers: [],
  });
  if (!p) { t.skip(SKIP_DOM); return; }
  try {
    await p.window.App.pages.commission.render(p.pane);
    await settle(p.window);
    const statRow = p.pane.querySelector(".stat-row.stat-row-compact.stat-row-6");
    assert.ok(statRow, "commission uses single-row 6-card grid");
    assert.equal(statRow.querySelectorAll(".stat-card").length, 6);
    const tblCard = p.pane.querySelector("#dealsCommissionTable").closest(".card");
    assert.equal(tblCard.closest(".detail-grid"), null, "All Deals table is full-width outside .detail-grid");
    assert.ok(p.pane.querySelector("#dealsCommissionTable .table-wrap.table-wrap-scroll"), "table uses scroll wrapper");
  } finally {
    p.close();
  }
});

test("Income & Expenses uses one 6-card row and Scheduler uses one 5-card row", async (t) => {
  const fp = await page([...BASE, "assets/js/pages/finances.js"], { income: [], expenses: [] });
  if (!fp) { t.skip(SKIP_DOM); return; }
  try {
    await fp.window.App.pages.finances.render(fp.pane);
    await settle(fp.window);
    const fRows = fp.pane.querySelectorAll(".stat-row");
    assert.equal(fRows.length, 1, "merged into one single stat row");
    assert.ok(fRows[0].classList.contains("stat-row-6"));
    assert.equal(fRows[0].querySelectorAll(".stat-card").length, 6);
  } finally {
    fp.close();
  }

  const sp = await page([...BASE, "assets/js/pages/scheduler.js"], { scheduledItems: [], scripts: [] });
  if (!sp) { t.skip(SKIP_DOM); return; }
  try {
    sp.store.messageTemplates = { list: async () => [] };
    await sp.window.App.pages.scheduler.render(sp.pane);
    await settle(sp.window);
    const sRow = sp.pane.querySelector(".stat-row.stat-row-compact.stat-row-5");
    assert.ok(sRow, "scheduler uses 5-card single row");
    assert.equal(sRow.querySelectorAll(".stat-card").length, 5);
  } finally {
    sp.close();
  }
});
