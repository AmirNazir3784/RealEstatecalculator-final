// Activity log filter bar (mockup 02-activity-filters): search + type +
// contact + deal + sort + count in ONE row on desktop (search grows, no
// wrap, no empty space), collapsing behind a "Filters" toggle on mobile.
// The page reuses the Contacts toolbar classes, so the responsive rules
// live in the shared CSS and no page-specific CSS is added.
import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
const page = read("../../src/pages/ActivitiesPage.jsx");

test("activity filters are one inline row: search, type, contact, deal, sort, count", () => {
  assert.match(page, /class="contacts-toolbar filter-bar"/);
  // Search grows to absorb the row instead of leaving empty space.
  assert.match(page, /class="search-wrap" style=\{\{ flex: "1 1 240px", maxWidth: "none" \}\}/);
  const order = ["aSearch", "aType", "aContact", "aDeal", "aSort", "toolbar-count"]
    .map((id) => page.indexOf(id));
  assert.ok(order.every((i) => i >= 0), "all filter controls and the count are present");
  assert.deepEqual(order, [...order].sort((a, b) => a - b),
    "search → type → contact → deal → sort → count, in that order");
  // Count sits inline in the bar, not as a card title above the list.
  assert.match(page, /<span class="toolbar-count" style=\{\{ marginLeft: "auto" \}\}>\{countLabel\}<\/span>/);
  assert.doesNotMatch(page, /<Card title=\{countLabel\}/);
  assert.doesNotMatch(page, /FilterBar/, "old wrapping filter bar is gone");
});

test("mobile filters collapse behind a Filters toggle with an active badge", () => {
  assert.match(page, /const \[filtersOpen, setFiltersOpen\] = useState\(false\)/);
  assert.match(page, /class=\{`btn filters-toggle\$\{activeFilterCount > 0 \? " has-active" : ""\}`\}/);
  assert.match(page, /aria-expanded=\{String\(filtersOpen\)\}/);
  assert.match(page, /aria-controls="aFilterPanel"/);
  assert.match(page, /onClick=\{\(\) => setFiltersOpen\(\(o\) => !o\)\}/);
  assert.match(page, /\{t\("Filters"\)\}/);
  assert.match(page, /activeFilterCount > 0 && <span class="filters-count">\{activeFilterCount\}<\/span>/);
  // All four selects live inside the collapsible panel.
  const panel = page.slice(page.indexOf('id="aFilterPanel"'), page.indexOf("toolbar-count"));
  for (const id of ["aType", "aContact", "aDeal", "aSort"]) {
    assert.ok(panel.includes(`id="${id}"`), `${id} inside the filter panel`);
  }
  assert.match(page, /class=\{`contacts-filter-panel\$\{filtersOpen \? " open" : ""\}`\}/);
});

test("reused toolbar CSS keeps desktop on one row and collapses at 640px", () => {
  const css = read("../../app/assets/css/realtoros.css");
  assert.match(css, /\.contacts-toolbar\.filter-bar \{[^}]*flex-wrap: nowrap;/s,
    "desktop toolbar does not wrap");
  assert.match(css, /\.contacts-filter-panel \{ display: contents; \}/,
    "desktop panel is transparent so selects sit in the row");
  assert.match(css, /\.filters-toggle \{ display: none; \}/,
    "toggle hidden on desktop");
  const mobile = css.slice(css.indexOf("@media (max-width: 640px)", css.indexOf(".contacts-toolbar.filter-bar")));
  assert.match(mobile, /\.filters-toggle \{[^}]*display: inline-flex;/s,
    "toggle shown on mobile");
  assert.match(mobile, /\.contacts-filter-panel \{[^}]*display: none;/s,
    "panel hidden on mobile until opened");
  assert.match(mobile, /\.contacts-filter-panel\.open \{[^}]*display: grid;/s,
    "opened panel shows the selects");
});

test("filter logic and saved-filter persistence are unchanged", () => {
  assert.match(page, /\(a\.subject \|\| ""\)\.toLowerCase\(\)\.includes\(q\) \|\| \(a\.notes \|\| ""\)\.toLowerCase\(\)\.includes\(q\)/);
  assert.match(page, /if \(typeFilter\) out = out\.filter\(\(a\) => a\.type === typeFilter\)/);
  assert.match(page, /if \(contactFilter\) out = out\.filter\(\(a\) => a\.contactId === contactFilter\)/);
  assert.match(page, /if \(dealFilter\) out = out\.filter\(\(a\) => a\.dealId === dealFilter\)/);
  assert.match(page, /sort === "date-asc"/);
  for (const key of ["search", "type", "contactId", "dealId", "sort"]) {
    assert.ok(page.includes(`savedFilters.${key} =`), `savedFilters.${key} still persisted`);
  }
  assert.match(page, /<option value="date-desc">\{t\("Newest first"\)\}<\/option>/);
  assert.match(page, /<option value="date-asc">\{t\("Oldest first"\)\}<\/option>/);
});
