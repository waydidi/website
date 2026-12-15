import assert from "node:assert/strict";
import test, { after } from "node:test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  esbuild: { jsx: "automatic" },
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true },
});
after(async () => {
  await vite.close();
});

const mod = await vite.ssrLoadModule("/components/admin-writing/comment-telemetry.tsx");
const { CommentTelemetrySection, findTopConverter, normalizeTelemetry } = mod;

function bucket(overrides = {}) {
  return {
    drafted: 0,
    posted: 0,
    followups: 0,
    followupRatePct: 0,
    avgWords: 0,
    priceGuardHits: 0,
    ...overrides,
  };
}

test("renders graceful empty state when telemetry is undefined or drafted is 0", () => {
  const htmlUndef = renderToStaticMarkup(React.createElement(CommentTelemetrySection, { telemetry: undefined }));
  assert.match(htmlUndef, /Comment Conversion Telemetry/);
  assert.match(htmlUndef, /No comment telemetry yet/);
  assert.doesNotMatch(htmlUndef, /By Comment Archetype/);

  const zero = normalizeTelemetry(null);
  const htmlZero = renderToStaticMarkup(React.createElement(CommentTelemetrySection, { telemetry: zero }));
  assert.match(htmlZero, /No comment telemetry yet/);
  assert.doesNotMatch(htmlZero, /Top converter/);
});

test("findTopConverter highlights highest-converting archetype only when posted >= 3", () => {
  const belowThreshold = normalizeTelemetry({
    byArchetype: {
      quick_punch: bucket({ drafted: 2, posted: 2, followups: 2, followupRatePct: 100 }),
      insider_tip: bucket({ drafted: 2, posted: 2, followups: 1, followupRatePct: 50 }),
      itinerary: bucket(),
      empathetic_relief: bucket(),
      untagged: bucket(),
    },
  });
  assert.equal(findTopConverter(belowThreshold.byArchetype), null);

  const aboveThreshold = normalizeTelemetry({
    byArchetype: {
      quick_punch: bucket({ drafted: 5, posted: 4, followups: 2, followupRatePct: 50 }),
      insider_tip: bucket({ drafted: 6, posted: 5, followups: 3, followupRatePct: 60 }),
      itinerary: bucket({ drafted: 2, posted: 2, followups: 2, followupRatePct: 100 }),
      empathetic_relief: bucket({ drafted: 3, posted: 3, followups: 1, followupRatePct: 33.3 }),
      untagged: bucket({ drafted: 4, posted: 4, followups: 4, followupRatePct: 100 }),
    },
  });
  assert.equal(findTopConverter(aboveThreshold.byArchetype), "insider_tip");
});

test("renders KPI strip, price guard pills, archetypes, conditional Untagged row, and Live D1 Price comparison", () => {
  const telemetry = {
    totals: bucket({ drafted: 14, posted: 10, followups: 4, followupRatePct: 40, avgWords: 58.4, priceGuardHits: 0 }),
    byArchetype: {
      quick_punch: bucket({ drafted: 6, posted: 5, followups: 3, followupRatePct: 60, avgWords: 42, priceGuardHits: 0 }),
      insider_tip: bucket({ drafted: 4, posted: 3, followups: 1, followupRatePct: 33.3, avgWords: 68, priceGuardHits: 0 }),
      itinerary: bucket({ drafted: 3, posted: 2, followups: 0, followupRatePct: 0, avgWords: 82, priceGuardHits: 0 }),
      empathetic_relief: bucket({ drafted: 1, posted: 0, followups: 0, followupRatePct: 0, avgWords: 55, priceGuardHits: 0 }),
      untagged: bucket(),
    },
    byHasPrice: {
      withPrice: bucket({ drafted: 8, posted: 6, followups: 3, followupRatePct: 50, avgWords: 52, priceGuardHits: 0 }),
      withoutPrice: bucket({ drafted: 6, posted: 4, followups: 1, followupRatePct: 25, avgWords: 66, priceGuardHits: 0 }),
    },
  };

  const html = renderToStaticMarkup(React.createElement(CommentTelemetrySection, { telemetry }));
  assert.match(html, /Drafted/);
  assert.match(html, /Posted/);
  assert.match(html, /Follow-up Rate/);
  assert.match(html, /40%/);
  assert.match(html, /4 \/ 10 posted/);
  assert.match(html, /58\.4/);
  assert.match(html, /0 unverified blocked/);
  assert.match(html, /Quick Punch/);
  assert.match(html, /Insider Tip/);
  assert.match(html, /Itinerary/);
  assert.match(html, /Empathetic Relief/);
  assert.match(html, /Top converter/);
  assert.doesNotMatch(html, /Untagged/);
  assert.match(html, /With Live Price/);
  assert.match(html, /Without Price/);
  assert.match(html, /\+25 pts with live price/);

  // With untagged drafts & price guard hits > 0
  const withHits = {
    ...telemetry,
    totals: { ...telemetry.totals, drafted: 16, priceGuardHits: 2 },
    byArchetype: {
      ...telemetry.byArchetype,
      untagged: bucket({ drafted: 2, posted: 1, followups: 0, followupRatePct: 0, avgWords: 70, priceGuardHits: 2 }),
    },
  };
  const htmlHits = renderToStaticMarkup(React.createElement(CommentTelemetrySection, { telemetry: withHits }));
  assert.match(htmlHits, /2 price guard hits/);
  assert.match(htmlHits, /Untagged/);
});

test("WritingAssistant places CommentTelemetrySection above Playbook with zero dangerouslySetInnerHTML", async () => {
  const waSrc = await readFile(root + "/components/admin-writing/writing-assistant.tsx", "utf8");
  const telSrc = await readFile(root + "/components/admin-writing/comment-telemetry.tsx", "utf8");
  assert.ok(waSrc.indexOf("<CommentTelemetrySection") > 0, "renders CommentTelemetrySection");
  assert.ok(
    waSrc.indexOf("<CommentTelemetrySection") < waSrc.indexOf(">Playbook<"),
    "CommentTelemetrySection appears above Playbook"
  );
  assert.doesNotMatch(waSrc + telSrc, /dangerouslySetInnerHTML/);
});
