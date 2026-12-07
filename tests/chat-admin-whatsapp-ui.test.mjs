import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

const vite = await createServer({
  appType: "custom",
  configFile: false,
  logLevel: "error",
  optimizeDeps: { noDiscovery: true },
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
});
after(async () => vite.close());

const {
  formatWindowCountdown,
  deliveryBadgeMeta,
  pauseReasonMeta,
} = await vite.ssrLoadModule("/components/chat-admin/whatsapp-status.tsx");

test("formatWindowCountdown classifies open, expiring (<3h), closed, and unknown WhatsApp 24h windows accurately", () => {
  const now = Date.parse("2026-12-07T10:00:00.000Z");

  const openRes = formatWindowCountdown(
    new Date(now + (18 * 60 + 25) * 60_000).toISOString(),
    now,
    true,
  );
  assert.deepEqual(openRes, {
    state: "open",
    label: "24h window open · 18h 25m left",
  });

  const expiringRes = formatWindowCountdown(
    new Date(now + (1 * 60 + 40) * 60_000).toISOString(),
    now,
    true,
  );
  assert.deepEqual(expiringRes, {
    state: "expiring",
    label: "Closing soon · 1h 40m left",
  });

  const minsOnlyRes = formatWindowCountdown(
    new Date(now + 12 * 60_000).toISOString(),
    now,
    true,
  );
  assert.deepEqual(minsOnlyRes, {
    state: "expiring",
    label: "Closing soon · 12m left",
  });

  const expiredRes = formatWindowCountdown(
    new Date(now - 5 * 60_000).toISOString(),
    now,
  );
  assert.deepEqual(expiredRes, {
    state: "closed",
    label: "24h window closed",
  });

  const flagClosedRes = formatWindowCountdown(null, now, false);
  assert.deepEqual(flagClosedRes, {
    state: "closed",
    label: "24h window closed",
  });

  const unknownRes = formatWindowCountdown(null, now);
  assert.deepEqual(unknownRes, {
    state: "unknown",
    label: "24h window status pending",
  });
});

test("deliveryBadgeMeta returns exact labels, tones, and error-code annotations for every WhatsApp delivery status", () => {
  assert.equal(deliveryBadgeMeta("sent")?.label, "Sent");
  assert.equal(deliveryBadgeMeta("sent")?.tone, "neutral");

  assert.equal(deliveryBadgeMeta("delivered")?.label, "Delivered");
  assert.equal(deliveryBadgeMeta("delivered")?.icon, "double-check");

  assert.equal(deliveryBadgeMeta("read")?.label, "Read");
  assert.equal(deliveryBadgeMeta("read")?.tone, "info");

  const failedWithCode = deliveryBadgeMeta("failed", "131026");
  assert.equal(failedWithCode?.label, "Failed (131026)");
  assert.equal(failedWithCode?.tone, "danger");
  assert.match(failedWithCode?.description ?? "", /131026/);

  assert.equal(deliveryBadgeMeta("failed", null)?.label, "Failed");

  const outsideWindow = deliveryBadgeMeta("outside_window");
  assert.equal(outsideWindow?.label, "Not sent · 24h window closed");
  assert.equal(outsideWindow?.tone, "warning");

  const optOut = deliveryBadgeMeta("suppressed_opt_out");
  assert.equal(optOut?.label, "Not sent · Customer opted out");
  assert.equal(optOut?.tone, "danger");

  const breaker = deliveryBadgeMeta("suppressed_circuit_breaker");
  assert.equal(breaker?.label, "Paused · Meta rate protection");
  assert.equal(breaker?.tone, "warning");

  assert.equal(deliveryBadgeMeta(null), null);
  assert.equal(deliveryBadgeMeta(undefined), null);
});

test("pauseReasonMeta maps coexistence_app_reply and every bot pause reason cleanly", () => {
  assert.equal(
    pauseReasonMeta("coexistence_app_reply")?.label,
    "Replied from WhatsApp App · AI paused",
  );
  assert.equal(pauseReasonMeta("human_handover")?.label, "Human handover · AI paused");
  assert.equal(pauseReasonMeta("opted_out")?.label, "Customer sent STOP · AI paused");
  assert.equal(
    pauseReasonMeta("circuit_breaker")?.label,
    "Meta quality protection · AI paused",
  );
  assert.equal(pauseReasonMeta("burst_cap")?.label, "Bot burst cap reached · AI paused");
  assert.equal(pauseReasonMeta("manual")?.label, "Manually paused");
  assert.equal(pauseReasonMeta(null), null);
});

test("ChatInbox integrates WhatsApp delivery badges, 24h window guard, opt-out override, coexistence pause badge, and preserves web/LINE behavior", () => {
  const inboxSrc = read("components/chat-admin/inbox.tsx");

  // Additive optional contract fields & activeChannel fallback
  assert.match(inboxSrc, /whatsapp_window_expires_at\?: string \| null/);
  assert.match(inboxSrc, /whatsapp_window_open\?: boolean/);
  assert.match(inboxSrc, /whatsapp_opted_out\?: boolean/);
  assert.match(inboxSrc, /bot_pause_reason\?: string \| null/);
  assert.match(inboxSrc, /delivery_status\?: WhatsAppDeliveryStatus \| null/);
  assert.match(inboxSrc, /delivery_error_code\?: string \| null/);
  assert.match(
    inboxSrc,
    /const activeChannel =\s*c\?\.channel \?\? data\?\.conversations\.find\(\(r\) => r\.id === c\?\.id\)\?\.channel \?\? "web"/,
  );

  // Per-message delivery badges, window banner & composer guard, opt-out guard, coexistence badge
  assert.match(inboxSrc, /<WhatsAppDeliveryBadge/);
  assert.match(inboxSrc, /<WhatsAppWindowBanner/);
  assert.match(inboxSrc, /<WhatsAppPauseBadge/);
  assert.match(inboxSrc, /data-whatsapp-window-guard="true"/);
  assert.match(inboxSrc, /Send Approved Template \(Wave 2\)/);
  assert.match(inboxSrc, /data-whatsapp-optout-guard="true"/);
  assert.match(inboxSrc, /Override for active paid booking/);
  assert.match(inboxSrc, /Opted Out \(STOP\)/);
  assert.match(inboxSrc, /data-whatsapp-status-card="true"/);
  assert.match(inboxSrc, /if \(windowClosed \|\| composerBlockedByOptOut\) return;/);

  // Preserves LINE & Web chat paths and WCAG AAA orange contrast
  assert.match(inboxSrc, /activeChannel === "line"/);
  assert.match(inboxSrc, /bg-brand[^\n"]*text-ink/);
  assert.doesNotMatch(inboxSrc, /bg-brand[^"\n]*text-white/);
});
