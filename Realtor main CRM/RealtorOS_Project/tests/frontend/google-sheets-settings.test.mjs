// Frontend: Google Sheets settings plain-language tidy.
// One Connect action, install guide collapsed until a connection
// exists, no developer jargon in the page copy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const page = readFileSync(path.join(ROOT, "src/pages/GoogleSheetsSettingsPage.jsx"), "utf8");
const release = readFileSync(path.join(ROOT, "src/pages/ReleasePage.jsx"), "utf8");
const css = readFileSync(path.join(ROOT, "app/assets/css/realtoros.css"), "utf8");

test("Sheets settings: narrow shell with plain subtitle", () => {
  assert.match(release, /activeCat === "google-sheets"/);
  assert.match(release, /New leads in your Sheet arrive here automatically\./);
});

test("Sheets settings: exactly one Connect Google Sheet button", () => {
  assert.equal((page.match(/Connect Google Sheet/g) || []).length, 1);
  assert.match(page, /No Google Sheets connections yet/);
});

test("Sheets settings: install guide collapsed until connected", () => {
  assert.match(page, /connections\.length > 0 \? \(/);
  assert.match(page, /Finish setting up your Sheet/);
  assert.match(page, /<details>/);
  assert.match(page, /Advanced setup guide/);
  assert.doesNotMatch(page, /Installing the Apps Script connector/);
});

test("Sheets settings: plain wording, Raw/Ready explained", () => {
  for (const jargon of ["deduplicated", "normalized", "per-connection token", "rotates that connection", "Rotate Token"]) {
    assert.ok(!page.includes(jargon), `jargon removed: ${jargon}`);
  }
  assert.match(page, /Paste leads into the Raw Leads tab/);
  assert.match(page, /Ready tab is prepared automatically/);
  assert.match(page, /Get a new setup code/);
  assert.match(css, /\.gs-settings \.card \{/);
});
