import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const workspaceSrc = await readFile(`${root}/components/trip-planner/attractions-workspace.tsx`, "utf8");
const modalSrc = await readFile(`${root}/components/trip-planner/attractions-bulk-modal.tsx`, "utf8");

test("AttractionsWorkspace toolbar exposes Fix missing locations + Bulk import (14 cities) and preserves core controls", () => {
  assert.doesNotMatch(workspaceSrc, /Bangkok starter list/, "legacy single-city starter button must be replaced");
  assert.match(workspaceSrc, /Fix missing locations/);
  assert.match(workspaceSrc, /Bulk import \(14 cities\)/);
  assert.match(workspaceSrc, /Supplier contacts/);
  assert.match(workspaceSrc, /Add attraction/);
  assert.match(workspaceSrc, /setBulkTab\("backfill"\)/);
  assert.match(workspaceSrc, /setBulkTab\("starter"\)/);
  assert.match(workspaceSrc, /needsBackfill/);
  assert.match(workspaceSrc, /<AttractionsBulkModal\s+initialTab=\{bulkTab\}\s+onClose=\{.*\}\s+onChanged=\{load\}\s*\/>/);
});

test("AttractionsWorkspace status filter supports No map location", () => {
  assert.match(workspaceSrc, /<option value="no-location">No map location<\/option>/);
  assert.match(workspaceSrc, /state === "no-location" \? \(i\.latitude == null \|\| i\.longitude == null\)/);
});

test("AttractionsBulkModal keeps client bundle clean, implements 3 accessible tabs, chunks by MAX_BULK_CHUNK, and avoids browser alerts", () => {
  assert.match(modalSrc, /^"use client";/);
  assert.match(modalSrc, /import type \{[^}]*BulkOverview[^}]*\} from "@\/lib\/attractions-bulk";/);
  assert.doesNotMatch(modalSrc, /^import\s+\{[^}]*\}\s+from\s+"@\/lib\/attractions-bulk"/m, "must use type-only import from server module");

  assert.match(modalSrc, /MAX_BULK_CHUNK/);
  assert.match(modalSrc, /parseCustomPlaceNames/);
  assert.match(modalSrc, /from "@\/components\/ui\/modal"/);
  assert.match(modalSrc, /role="tablist"/);
  assert.match(modalSrc, /role="tab"/);
  assert.match(modalSrc, /role="tabpanel"/);

  // All 3 tabs & backend actions
  assert.match(modalSrc, /Thailand starter pack/);
  assert.match(modalSrc, /Paste custom list/);
  assert.match(modalSrc, /Fix missing locations & hours/);
  assert.match(modalSrc, /action:\s*"import_starter"/);
  assert.match(modalSrc, /action:\s*"import_custom"/);
  assert.match(modalSrc, /action:\s*"backfill"/);
  assert.match(modalSrc, /chunkArray\(items,\s*MAX_BULK_CHUNK\)/);

  // Starter quick-select controls
  assert.match(modalSrc, /Select all top stops \(popular\)/);
  assert.match(modalSrc, /Select remaining in city/);
  assert.match(modalSrc, /Select all remaining \(14 cities\)/);
  assert.match(modalSrc, /Clear selection/);

  // Progress bar, counters, stop control, and no native alert/confirm dialogs
  assert.match(modalSrc, /role="progressbar"/);
  assert.match(modalSrc, /Added:/);
  assert.match(modalSrc, /Updated:/);
  assert.match(modalSrc, /Skipped:/);
  assert.match(modalSrc, /Not found:/);
  assert.match(modalSrc, /Failed:/);
  assert.match(modalSrc, /stopRef\.current\s*=\s*true/);
  assert.doesNotMatch(modalSrc, /\b(?:window\.)?(?:alert|confirm)\s*\(/, "bulk modal must use inline UI instead of alert/confirm");
});
