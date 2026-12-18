// Mobile (<=720px) Contacts / Deals cards: rows become cards, the
// pipeline board stacks instead of scrolling sideways, and the
// call / email / open tap actions survive. Desktop is untouched —
// the email action is mobile-only and hidden above the breakpoint.
import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("contacts and deals lists carry the mobile-card hooks and tap actions", () => {
  const contacts = read("../../src/pages/ContactsPage.jsx");
  const deals = read("../../src/pages/DealsPage.jsx");
  assert.match(contacts, /table-wrap table-wrap-mobile-cards/);
  assert.match(contacts, /tbl tbl-responsive tbl-mobile-cards contacts-mobile-cards/);
  // Open (name link + row), call (tel:) and email (mailto:) all present.
  assert.match(contacts, /href=\{`#\/contacts\/\$\{c\.id\}`\}/);
  assert.match(contacts, /href=\{`tel:\$\{tel\}`\}/);
  assert.match(contacts, /href=\{`mailto:\$\{c\.email\}`\}[\s\S]*?mobile-card-action/);
  assert.match(deals, /table-wrap table-wrap-scroll table-wrap-mobile-cards/);
  assert.match(deals, /tbl tbl-responsive tbl-mobile-cards deals-mobile-cards/);
  assert.match(deals, /navigate\(`\/pipeline\/\$\{d\.id\}`\)/);
});

test("mobile card CSS stacks at 720px with no horizontal scroll", () => {
  const css = read("../../app/assets/css/realtoros.css");
  const block = css.slice(css.indexOf("MOBILE CONTACTS / DEALS CARDS"));
  assert.ok(block.length > 0, "mobile cards block exists");
  // Email action hidden on desktop, shown only inside the breakpoint.
  assert.match(block, /\.mobile-card-action \{ display: none; \}[\s\S]*?@media \(max-width: 720px\)/);
  assert.match(block, /\.table-wrap-mobile-cards \{[^}]*overflow-x: visible;/s);
  assert.match(block, /\.tbl-mobile-cards tbody tr \{[^}]*border: 1px solid var\(--border\);[^}]*border-radius: var\(--radius-lg\);/s);
  assert.match(block, /\.tbl-mobile-cards tbody td\.primary-cell::before \{ display: none; \}/);
  assert.match(block, /\.tbl-mobile-cards tbody td \{[^}]*overflow-wrap: anywhere;/s);
  assert.match(block, /min-height: 44px/, "44px tap targets");
  // Pipeline board: columns stack vertically, scroll container opens up.
  assert.match(block, /\.kanban-scroll \{ overflow-x: visible;/);
  assert.match(block, /\.kanban \{[^}]*flex-direction: column;[^}]*min-width: 0;/s);
  assert.match(block, /\.kanban-col \{ min-height: 0; width: 100%;/);
  assert.match(block, /\.kanban-card-line \{[^}]*white-space: normal;/s);
  assert.doesNotMatch(block, /#[0-9a-f]{6}\b/i,
    "token colours only — dark mode must keep working");
});
