// Sync indicator: silence means saved. The permanent "Synced" label is
// hidden; only syncing, offline and failed states show an indicator.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const appJs = readFileSync(join(here, "../../app/assets/js/app.js"), "utf8");
const css = readFileSync(join(here, "../../app/assets/css/realtoros.css"), "utf8");

test("synced state shows no permanent indicator", () => {
  assert.doesNotMatch(appJs, /<span>Synced<\/span>/);
  assert.match(appJs, /state\.status === "synced"\) \{\s*\/\/ Professional pattern[\s\S]*?el\.innerHTML = "";/);
  assert.match(css, /\.sync-status:empty \{\s*display: none;/);
});

test("syncing and offline states show a small indicator", () => {
  assert.match(appJs, /state\.status === "saving"[\s\S]*?<span>Syncing…<\/span>/);
  assert.match(appJs, /state\.status === "offline"[\s\S]*?Offline — changes will sync when you're back/);
  assert.match(appJs, /state\.status === "error"[\s\S]*?Sync failed/);
});
