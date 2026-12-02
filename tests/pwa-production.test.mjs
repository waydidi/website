import assert from "node:assert/strict";
import { globSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test, { after } from "node:test";
import { Miniflare } from "miniflare";

const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const paths = globSync(`${root}/dist/server/**/*.js`).sort((a, b) => a === `${root}/dist/server/index.js` ? -1 : b === `${root}/dist/server/index.js` ? 1 : 0);
const mf = new Miniflare({ modules: paths.map((path) => ({ type: "ESModule", path })), compatibilityDate: "2026-05-15", compatibilityFlags: ["nodejs_compat"], d1Databases: ["DB"], assets: { directory: `${root}/dist/client`, routerConfig: { has_user_worker: true } } });
after(() => mf.dispose());

test("PWA decommission: production homepage omits manifest and Apple PWA install meta", async () => {
  const response = await mf.dispatchFetch("https://waydidi.example/");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.doesNotMatch(html, /rel="manifest"/);
  assert.doesNotMatch(html, /name="apple-mobile-web-app-capable"/);
});

test("PWA decommission: sw.js stays reachable with no-cache so returning browsers safely unregister", async () => {
  const response = await mf.dispatchFetch("https://waydidi.example/sw.js");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /application\/javascript|text\/javascript/);
  assert.match(response.headers.get("Cache-Control"), /no-cache/);
  assert.match(await response.text(), /unregister/);
});
