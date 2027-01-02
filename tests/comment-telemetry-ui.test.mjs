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
const {
  CommentTelemetrySection,
  DEFAULT_PSYCHOLOGY_CONFIG,
  PSYCHOLOGY_THEORIES,
  findTopConverter,
  findTopTheoryConverter,
  normalizePsychologyConfig,
  normalizeTelemetry,
} = mod;

const controlsMod = await vite.ssrLoadModule("/components/admin-writing/psychology-controls.tsx");
const { PsychologyControls, setMoodPinInConfig, toggleTheoryInConfig } = controlsMod;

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
  assert.doesNotMatch(htmlUndef, /By Psychology Theory/);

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

test("normalizeTelemetry defaults missing byTheory and weightingStatus gracefully and preserves populated values", () => {
  const empty = normalizeTelemetry(undefined);
  assert.equal(Object.keys(empty.byTheory).length, 7);
  for (const theory of PSYCHOLOGY_THEORIES) {
    assert.equal(empty.byTheory[theory.key].drafted, 0);
    assert.equal(empty.weightingStatus.effectiveWeights[theory.key], 16.7);
  }
  assert.equal(empty.byTheory.untagged.drafted, 0);
  assert.equal(empty.weightingStatus.enabled, true);
  assert.equal(empty.weightingStatus.activeScope, "cold_start");
  assert.equal(empty.weightingStatus.globalPosted, 0);
  assert.equal(empty.weightingStatus.minPostedGlobal, 100);
  assert.equal(empty.weightingStatus.minPostedPerGroup, 20);
  assert.equal(empty.weightingStatus.explorationRatePct, 20);
  assert.equal(empty.weightingStatus.topWinnerTheory, null);

  const populated = normalizeTelemetry({
    totals: bucket({ drafted: 150, posted: 120, followups: 48, followupRatePct: 40, avgWords: 54 }),
    byTheory: {
      autonomy_contrast: bucket({ drafted: 30, posted: 25, followups: 12, followupRatePct: 48, avgWords: 50 }),
      loss_aversion: bucket({ drafted: 28, posted: 22, followups: 9, followupRatePct: 40.9, avgWords: 52 }),
      cognitive_ease: bucket({ drafted: 25, posted: 20, followups: 6, followupRatePct: 30, avgWords: 48 }),
      sensory_future_pacing: bucket({ drafted: 22, posted: 18, followups: 5, followupRatePct: 27.8, avgWords: 60 }),
      local_authority: bucket({ drafted: 25, posted: 20, followups: 11, followupRatePct: 55, avgWords: 57 }),
      value_anchoring: bucket({ drafted: 20, posted: 15, followups: 5, followupRatePct: 33.3, avgWords: 56 }),
      untagged: bucket(),
    },
    weightingStatus: {
      enabled: true,
      activeScope: "group",
      globalPosted: 120,
      minPostedGlobal: 100,
      minPostedPerGroup: 20,
      activeGroupCount: 3,
      explorationRatePct: 20,
      effectiveWeights: {
        autonomy_contrast: 22,
        loss_aversion: 15,
        cognitive_ease: 8,
        sensory_future_pacing: 7,
        local_authority: 38,
        value_anchoring: 10,
      },
      topWinnerTheory: "local_authority",
    },
  });

  assert.equal(populated.byTheory.local_authority.followupRatePct, 55);
  assert.equal(populated.weightingStatus.activeScope, "group");
  assert.equal(populated.weightingStatus.activeGroupCount, 3);
  assert.equal(populated.weightingStatus.effectiveWeights.local_authority, 38);
  assert.equal(populated.weightingStatus.topWinnerTheory, "local_authority");
});

test("findTopTheoryConverter enforces posted >= 3, tie-breaks deterministically, and ignores untagged", () => {
  const below = normalizeTelemetry({
    byTheory: {
      autonomy_contrast: bucket({ drafted: 2, posted: 2, followups: 2, followupRatePct: 100 }),
      loss_aversion: bucket({ drafted: 5, posted: 5, followups: 0, followupRatePct: 0 }),
      cognitive_ease: bucket(),
      sensory_future_pacing: bucket(),
      local_authority: bucket(),
      value_anchoring: bucket(),
      untagged: bucket({ drafted: 10, posted: 10, followups: 10, followupRatePct: 100 }),
    },
  });
  assert.equal(findTopTheoryConverter(below.byTheory), null);

  const tiedRateMoreFollowups = normalizeTelemetry({
    byTheory: {
      autonomy_contrast: bucket({ drafted: 10, posted: 6, followups: 3, followupRatePct: 50 }),
      loss_aversion: bucket({ drafted: 14, posted: 10, followups: 5, followupRatePct: 50 }),
      cognitive_ease: bucket({ drafted: 8, posted: 4, followups: 1, followupRatePct: 25 }),
      sensory_future_pacing: bucket(),
      local_authority: bucket({ drafted: 2, posted: 2, followups: 2, followupRatePct: 100 }),
      value_anchoring: bucket(),
      untagged: bucket({ drafted: 8, posted: 8, followups: 8, followupRatePct: 100 }),
    },
  });
  assert.equal(findTopTheoryConverter(tiedRateMoreFollowups.byTheory), "loss_aversion");

  const clearWinner = normalizeTelemetry({
    byTheory: {
      autonomy_contrast: bucket({ drafted: 10, posted: 8, followups: 4, followupRatePct: 50 }),
      loss_aversion: bucket({ drafted: 10, posted: 8, followups: 3, followupRatePct: 37.5 }),
      cognitive_ease: bucket({ drafted: 6, posted: 4, followups: 1, followupRatePct: 25 }),
      sensory_future_pacing: bucket({ drafted: 6, posted: 5, followups: 2, followupRatePct: 40 }),
      local_authority: bucket({ drafted: 12, posted: 10, followups: 6, followupRatePct: 60 }),
      value_anchoring: bucket({ drafted: 8, posted: 6, followups: 2, followupRatePct: 33.3 }),
      untagged: bucket({ drafted: 5, posted: 5, followups: 5, followupRatePct: 100 }),
    },
  });
  assert.equal(findTopTheoryConverter(clearWinner.byTheory), "local_authority");
});

test("renders KPI strip, 6 psychology theories, Winner Weighting states, archetypes, conditional Untagged row, and Live D1 Price comparison", () => {
  const telemetry = {
    totals: bucket({ drafted: 14, posted: 10, followups: 4, followupRatePct: 40, avgWords: 58.4, priceGuardHits: 0 }),
    byArchetype: {
      quick_punch: bucket({ drafted: 6, posted: 5, followups: 3, followupRatePct: 60, avgWords: 42, priceGuardHits: 0 }),
      insider_tip: bucket({ drafted: 4, posted: 3, followups: 1, followupRatePct: 33.3, avgWords: 68, priceGuardHits: 0 }),
      itinerary: bucket({ drafted: 3, posted: 2, followups: 0, followupRatePct: 0, avgWords: 82, priceGuardHits: 0 }),
      empathetic_relief: bucket({ drafted: 1, posted: 0, followups: 0, followupRatePct: 0, avgWords: 55, priceGuardHits: 0 }),
      untagged: bucket(),
    },
    byTheory: {
      autonomy_contrast: bucket({ drafted: 4, posted: 3, followups: 2, followupRatePct: 66.7, avgWords: 51 }),
      loss_aversion: bucket({ drafted: 3, posted: 2, followups: 1, followupRatePct: 50, avgWords: 54 }),
      cognitive_ease: bucket({ drafted: 2, posted: 2, followups: 1, followupRatePct: 50, avgWords: 45 }),
      sensory_future_pacing: bucket({ drafted: 2, posted: 1, followups: 0, followupRatePct: 0, avgWords: 63 }),
      local_authority: bucket({ drafted: 2, posted: 1, followups: 0, followupRatePct: 0, avgWords: 60 }),
      value_anchoring: bucket({ drafted: 1, posted: 1, followups: 0, followupRatePct: 0, avgWords: 58 }),
      untagged: bucket(),
    },
    weightingStatus: {
      enabled: true,
      activeScope: "cold_start",
      globalPosted: 42,
      minPostedGlobal: 100,
      minPostedPerGroup: 20,
      activeGroupCount: 0,
      explorationRatePct: 20,
      effectiveWeights: {
        autonomy_contrast: 16.7,
        loss_aversion: 16.7,
        cognitive_ease: 16.7,
        sensory_future_pacing: 16.7,
        local_authority: 16.7,
        value_anchoring: 16.5,
      },
      topWinnerTheory: null,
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
  assert.match(html, /By Psychology Theory/);
  assert.match(html, /Autonomy &amp; Honest Contrast/);
  assert.match(html, /Loss Aversion &amp; Certainty/);
  assert.match(html, /Cognitive Ease/);
  assert.match(html, /Sensory Future Pacing/);
  assert.match(html, /Local Authority &amp; Specificity/);
  assert.match(html, /Per-Car Value Anchoring/);
  assert.match(html, /Price framing · live D1 all-in per-car quote/);
  assert.doesNotMatch(html, /Per-Person Value Anchoring/);
  assert.match(html, /Phase 3: Winner Weighting Live Status/);
  assert.match(html, /Warming Up \(42 \/ 100 posted\)/);
  assert.match(html, /Exploration Reserve:/);
  assert.match(html, /Live Selection Weights/);
  assert.match(html, /Quick Punch/);
  assert.match(html, /Insider Tip/);
  assert.match(html, /Itinerary/);
  assert.match(html, /Empathetic Relief/);
  assert.match(html, /Top converter/);
  assert.doesNotMatch(html, /Untagged/);
  assert.match(html, /With Live Price/);
  assert.match(html, /Without Price/);
  assert.match(html, /\+25 pts with live price/);

  // Active (Per-Group) + untagged drafts & price guard hits > 0
  const withActiveGroup = {
    ...telemetry,
    totals: { ...telemetry.totals, drafted: 16, priceGuardHits: 2 },
    byArchetype: {
      ...telemetry.byArchetype,
      untagged: bucket({ drafted: 2, posted: 1, followups: 0, followupRatePct: 0, avgWords: 70, priceGuardHits: 2 }),
    },
    byTheory: {
      ...telemetry.byTheory,
      untagged: bucket({ drafted: 2, posted: 1, followups: 0, followupRatePct: 0, avgWords: 70 }),
    },
    weightingStatus: {
      ...telemetry.weightingStatus,
      activeScope: "group",
      globalPosted: 140,
      activeGroupCount: 4,
      topWinnerTheory: "autonomy_contrast",
    },
  };
  const htmlActive = renderToStaticMarkup(React.createElement(CommentTelemetrySection, { telemetry: withActiveGroup }));
  assert.match(htmlActive, /2 price guard hits/);
  assert.match(htmlActive, /Untagged/);
  assert.match(htmlActive, /Active \(Per-Group\)/);
  assert.match(htmlActive, /Active Groups:/);

  // Active (Global) and Paused pills
  const htmlGlobal = renderToStaticMarkup(
    React.createElement(CommentTelemetrySection, {
      telemetry: { ...telemetry, weightingStatus: { ...telemetry.weightingStatus, activeScope: "global" } },
    }),
  );
  assert.match(htmlGlobal, /Active \(Global\)/);

  const htmlPaused = renderToStaticMarkup(
    React.createElement(CommentTelemetrySection, {
      telemetry: { ...telemetry, weightingStatus: { ...telemetry.weightingStatus, enabled: false } },
    }),
  );
  assert.match(htmlPaused, />Paused</);
});

test("PsychologyControls helpers guard last enabled theory, auto-clear disabled mood pins, and clamp numeric bounds", () => {
  // Pin a mood to local_authority, then disable local_authority -> pin auto-clears
  let cfg = setMoodPinInConfig(DEFAULT_PSYCHOLOGY_CONFIG, "stressed", "local_authority");
  assert.equal(cfg.moodPins.stressed, "local_authority");

  cfg = toggleTheoryInConfig(cfg, "local_authority");
  assert.equal(cfg.enabledTheories.includes("local_authority"), false);
  assert.equal(cfg.moodPins.stressed, undefined);

  // Disable 4 more theories so only 1 remains
  cfg = toggleTheoryInConfig(cfg, "loss_aversion");
  cfg = toggleTheoryInConfig(cfg, "cognitive_ease");
  cfg = toggleTheoryInConfig(cfg, "sensory_future_pacing");
  cfg = toggleTheoryInConfig(cfg, "value_anchoring");
  assert.deepEqual(cfg.enabledTheories, ["autonomy_contrast"]);

  // Attempting to disable the last remaining theory must be blocked
  const guarded = toggleTheoryInConfig(cfg, "autonomy_contrast");
  assert.deepEqual(guarded.enabledTheories, ["autonomy_contrast"]);

  // SSR render with 1 remaining theory shows disabled switch + guard helper text
  const htmlGuarded = renderToStaticMarkup(React.createElement(PsychologyControls, { config: guarded }));
  assert.match(htmlGuarded, /Psychology Controls/);
  assert.match(htmlGuarded, /1 of 6 enabled/);
  assert.match(htmlGuarded, /Keep at least 1 theory enabled/);
  assert.match(htmlGuarded, /Auto \(smart rotation\)/);
  assert.match(htmlGuarded, /Auto-weight top-performing theories/);
  assert.match(htmlGuarded, /Save Psychology Settings/);
  assert.match(htmlGuarded, /id="psych-theory-autonomy_contrast"[^>]*disabled/);

  // Bounds clamping in normalizePsychologyConfig
  const clamped = normalizePsychologyConfig({
    enabledTheories: [],
    winnerWeighting: {
      enabled: false,
      minPostedPerGroup: 1,
      minPostedGlobal: 99999,
      explorationRatePct: 90,
    },
  });
  assert.equal(clamped.enabledTheories.length, 6);
  assert.equal(clamped.winnerWeighting.enabled, false);
  assert.equal(clamped.winnerWeighting.minPostedPerGroup, 5);
  assert.equal(clamped.winnerWeighting.minPostedGlobal, 2000);
  assert.equal(clamped.winnerWeighting.explorationRatePct, 50);
});

test("WritingAssistant places CommentTelemetrySection then PsychologyControls above Playbook with zero dangerouslySetInnerHTML", async () => {
  const waSrc = await readFile(root + "/components/admin-writing/writing-assistant.tsx", "utf8");
  const telSrc = await readFile(root + "/components/admin-writing/comment-telemetry.tsx", "utf8");
  const ctrlSrc = await readFile(root + "/components/admin-writing/psychology-controls.tsx", "utf8");
  const telIdx = waSrc.indexOf("<CommentTelemetrySection");
  const ctrlIdx = waSrc.indexOf("<PsychologyControls");
  const playbookIdx = waSrc.indexOf(">Playbook<");
  assert.ok(telIdx > 0, "renders CommentTelemetrySection");
  assert.ok(ctrlIdx > telIdx, "PsychologyControls appears below CommentTelemetrySection");
  assert.ok(ctrlIdx < playbookIdx, "PsychologyControls appears above Playbook");
  assert.doesNotMatch(waSrc + telSrc + ctrlSrc, /dangerouslySetInnerHTML/);
});
