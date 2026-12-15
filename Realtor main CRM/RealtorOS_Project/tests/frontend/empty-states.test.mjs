import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

// Simple-design empty pattern (DESIGN.md section 5) on the main pages:
// icon + plain title + one-line explanation + dashed EXAMPLE + one
// primary button. Contacts/Deals/Tasks are covered by their DOM tests;
// Plans and Reports are pinned here, and Today already had its all-clear.
test("plans and reports use the simple empty pattern", () => {
  const plans = read("src/pages/AutomationPage.jsx");
  assert.match(plans, /icon=\{<Icon name="zap" \/>\}[\s\S]{0,200}No follow-up plans yet/);
  assert.match(plans, /exampleLabel=\{t\("Example"\)\}/);
  assert.match(plans, /Set up follow-ups/);

  const reports = read("src/pages/ReportsPage.jsx");
  assert.match(reports, /icon=\{<Icon name="chart" \/>\}[\s\S]{0,200}Nothing to report yet/);
  assert.match(reports, /exampleLabel=\{t\("Example"\)\}/);
  assert.match(reports, /t\("Add leads"\)/);

  const today = read("src/pages/ReleasePage.jsx");
  assert.match(today, /today-allclear/);
  assert.match(today, /All clear for today/);
});

test("empty-state strings exist in all 7 locales", () => {
  const keys = [
    "Sarah Khan", "Buyer · New Lead", "+ Add your first deal",
    "When you add a deal it shows here with its stage, value and next step.",
    "123 Maple Street", "Ahmed Khan · Viewing · $450,000",
    "+ Add your first task", "Call Sarah Khan back", "Due today · High priority",
    "Add your first task and it will show here with its due date.",
    "New Buyer Lead", "3 emails · over 14 days",
    "Nothing to report yet", "Add leads", "This week at a glance",
    "Add your first leads and your pipeline, follow-ups and closings will show here.",
    "12 leads in follow-up · 9 emails sent this week · 2 deals closing soon",
    "No follow-up plans yet", "Set up follow-ups",
  ];
  for (const loc of ["en", "ar", "de", "es", "fr", "it", "pt"]) {
    const catalog = JSON.parse(read(`app/assets/i18n/${loc}.json`));
    for (const key of keys) assert.ok(key in catalog, `${loc} missing: ${key}`);
  }
});
