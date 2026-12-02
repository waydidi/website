import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const publicFile = (path) => readFile(new URL(`../public/${path}`, import.meta.url));
const source = (await publicFile("sw.js")).toString();

function worker() {
  const handlers = {};
  const storage = new Map();
  let unregistered = false;
  let skippedWaiting = false;
  const caches = {
    async keys() { return [...storage.keys()]; },
    async delete(name) { return storage.delete(name); },
  };
  const self = {
    location: { origin: "https://waydidi.example" },
    skipWaiting: async () => { skippedWaiting = true; },
    registration: { unregister: async () => { unregistered = true; return true; } },
    addEventListener: (name, handler) => { handlers[name] = handler; },
  };
  vm.runInNewContext(source, { self, caches });
  async function lifecycle(name) {
    let work;
    handlers[name]({ waitUntil(promise) { work = promise; } });
    await work;
  }
  return { handlers, lifecycle, storage, unregistered: () => unregistered, skippedWaiting: () => skippedWaiting };
}

test("PWA decommission: service worker never registers a fetch interceptor", () => {
  const w = worker();
  assert.equal(w.handlers.fetch, undefined);
});

test("PWA decommission: activation removes legacy waydidi-pwa-* caches and unregisters itself", async () => {
  const w = worker();
  w.storage.set("waydidi-pwa-v1", new Map());
  w.storage.set("waydidi-pwa-old", new Map());
  w.storage.set("driver-offline-queue", new Map());
  await w.lifecycle("install");
  await w.lifecycle("activate");
  assert.equal(w.skippedWaiting(), true);
  assert.equal(w.unregistered(), true);
  assert.equal(w.storage.has("waydidi-pwa-v1"), false);
  assert.equal(w.storage.has("waydidi-pwa-old"), false);
  assert.equal(w.storage.has("driver-offline-queue"), true);
});
