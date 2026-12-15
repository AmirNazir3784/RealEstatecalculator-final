import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");

// Regression: src/index.html links ../app/assets/css/realtoros.css so the
// production Vite build bundles it. Browsers normalize that href to
// /app/assets/css/realtoros.css in dev; the dev static fallback must strip
// the leading app/ segment or the request returns SPA HTML and the login
// page renders unstyled on localhost.
test("dev static fallback serves the stylesheet at the browser-normalized path", () => {
  const html = read("src/index.html");
  assert.match(html, /<link rel="stylesheet" href="\.\.\/app\/assets\/css\/realtoros\.css">/);
  assert.ok(existsSync(new URL("../../app/assets/css/realtoros.css", import.meta.url)));
  const vite = read("vite.config.mjs");
  assert.match(vite, /\.replace\(\/\^app\\\//);
  assert.match(vite, /devStaticFallback\(appDir\)/);
});
