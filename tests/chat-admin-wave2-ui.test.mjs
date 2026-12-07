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
  DEFAULT_WHATSAPP_TEMPLATES,
  normalizeTemplateCatalog,
  prefillTemplateParams,
  renderTemplatePreview,
  evaluateTemplateSendGuard,
  formatMetaTemplateError,
} = await vite.ssrLoadModule("/components/chat-admin/whatsapp-template-drawer.tsx");

const {
  isImageMedia,
  slipStatusBadgeMeta,
  resolveSlipReviewUrl,
} = await vite.ssrLoadModule("/components/chat-admin/whatsapp-media-card.tsx");

const { buildQuoteCheckoutPayload } = await vite.ssrLoadModule("/components/crm/quote-accept.tsx");

test("WhatsApp template catalog matches all 5 Meta templates and merges server metadata cleanly", () => {
  const names = DEFAULT_WHATSAPP_TEMPLATES.map((t) => t.name);
  assert.deepEqual(names, [
    "waydidi_booking_confirmed",
    "waydidi_driver_assigned",
    "waydidi_quote_ready",
    "waydidi_support_reopen",
    "waydidi_quote_followup",
  ]);

  const byName = Object.fromEntries(DEFAULT_WHATSAPP_TEMPLATES.map((t) => [t.name, t]));
  assert.equal(byName.waydidi_booking_confirmed.category, "utility");
  assert.deepEqual(
    byName.waydidi_booking_confirmed.params.map((p) => p.key),
    ["booking_ref", "route", "pickup_datetime", "vehicle"],
  );
  assert.deepEqual(
    byName.waydidi_driver_assigned.params.map((p) => p.key),
    ["booking_ref", "driver_name", "car_model_plate", "meeting_info"],
  );
  assert.deepEqual(
    byName.waydidi_quote_ready.params.map((p) => p.key),
    ["route", "price_thb", "quote_url"],
  );
  assert.deepEqual(
    byName.waydidi_support_reopen.params.map((p) => p.key),
    ["customer_name", "topic_summary"],
  );
  assert.equal(byName.waydidi_quote_followup.category, "marketing");
  assert.deepEqual(
    byName.waydidi_quote_followup.params.map((p) => p.key),
    ["customer_name", "route", "quote_url"],
  );

  // Fallback when server omits whatsapp_templates
  assert.equal(normalizeTemplateCatalog(null).length, 5);
  assert.equal(normalizeTemplateCatalog([]).length, 5);

  // Merges minimal server entries with local previews & labels
  const merged = normalizeTemplateCatalog([
    { name: "waydidi_quote_ready", category: "utility", params: ["route", "price_thb", "quote_url"] },
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].label, "Quote Ready");
  assert.match(merged[0].preview.th, /ใบเสนอราคา/);
});

test("Template prefill, live EN/TH preview, STOP opt-out guardrails, and Meta 132001 errors work accurately", () => {
  const supportTpl = DEFAULT_WHATSAPP_TEMPLATES.find((t) => t.name === "waydidi_support_reopen");
  const marketingTpl = DEFAULT_WHATSAPP_TEMPLATES.find((t) => t.name === "waydidi_quote_followup");

  const prefilled = prefillTemplateParams(supportTpl, {
    customerName: "Elena Rostova",
    topic: "Hua Hin Transfer Inquiry",
  });
  assert.deepEqual(prefilled, ["Elena Rostova", "Hua Hin Transfer Inquiry"]);

  const enPreview = renderTemplatePreview(supportTpl, "en", ["Elena", ""]);
  assert.match(enPreview, /Hi Elena,/);
  assert.match(enPreview, /\[Topic summary\]/);

  const thPreview = renderTemplatePreview(supportTpl, "th", ["เอเลน่า", "จองรถไปหัวหิน"]);
  assert.match(thPreview, /สวัสดีคุณ เอเลน่า/);
  assert.match(thPreview, /จองรถไปหัวหิน/);

  // Marketing strictly blocked when opted out even if override is true
  const mktBlocked = evaluateTemplateSendGuard({
    template: marketingTpl,
    optedOut: true,
    activePaidBookingOverride: true,
    params: ["Elena", "BKK → Pattaya", "https://waydidi.com/quote/abc"],
  });
  assert.equal(mktBlocked.allowed, false);
  assert.equal(mktBlocked.blockedReason, "Blocked · Customer opted out via STOP");

  // Utility requires explicit override checkbox when opted out
  const utilBlocked = evaluateTemplateSendGuard({
    template: supportTpl,
    optedOut: true,
    activePaidBookingOverride: false,
    params: ["Elena", "Paid booking WD-2026-100"],
  });
  assert.equal(utilBlocked.allowed, false);

  const utilAllowed = evaluateTemplateSendGuard({
    template: supportTpl,
    optedOut: true,
    activePaidBookingOverride: true,
    params: ["Elena", "Paid booking WD-2026-100"],
  });
  assert.equal(utilAllowed.allowed, true);

  // Blank parameters block send
  const missingParams = evaluateTemplateSendGuard({
    template: supportTpl,
    optedOut: false,
    activePaidBookingOverride: false,
    params: ["Elena", "   "],
  });
  assert.equal(missingParams.allowed, false);

  assert.match(formatMetaTemplateError("Meta error 132001"), /not yet approved/i);
});

test("WhatsApp media helpers classify thumbnails, payment slip statuses, and safe review URLs", () => {
  assert.equal(
    isImageMedia({
      media_id: "m1",
      kind: "image",
      mime_type: "image/jpeg",
      media_category: "flight_ticket",
      status: "processed",
      has_file: true,
      preview_url: "/api/admin/media/m1",
      slip_id: null,
      slip_review_url: null,
      extracted: null,
    }),
    true,
  );

  assert.equal(
    isImageMedia({
      media_id: "m2",
      kind: "audio",
      mime_type: "audio/ogg",
      media_category: "voice_note",
      status: "processed",
      has_file: true,
      preview_url: "/api/admin/media/m2",
      slip_id: null,
      slip_review_url: null,
      extracted: null,
    }),
    false,
  );

  // Payment slip is NEVER marked approved/paid unless slipStatus === "approved"
  assert.deepEqual(slipStatusBadgeMeta("approved"), {
    label: "Approved",
    tone: "emerald",
    isPaid: true,
  });
  assert.deepEqual(slipStatusBadgeMeta("rejected"), {
    label: "Rejected",
    tone: "danger",
    isPaid: false,
  });
  assert.deepEqual(slipStatusBadgeMeta("pending"), {
    label: "Needs review",
    tone: "amber",
    isPaid: false,
  });
  assert.deepEqual(slipStatusBadgeMeta(null), {
    label: "Needs review",
    tone: "amber",
    isPaid: false,
  });

  // Safe review queue URL resolution
  assert.equal(
    resolveSlipReviewUrl({
      media_id: "s1",
      kind: "image",
      mime_type: "image/png",
      media_category: "payment_slip",
      status: "processed",
      has_file: false,
      preview_url: null,
      slip_id: "slip-1",
      slip_review_url: "/admin/payments?slip=slip-1",
      extracted: null,
    }),
    "/admin/payments?slip=slip-1",
  );
  assert.equal(
    resolveSlipReviewUrl({
      media_id: "s2",
      kind: "image",
      mime_type: "image/png",
      media_category: "payment_slip",
      status: "processed",
      has_file: false,
      preview_url: null,
      slip_id: null,
      slip_review_url: "javascript:alert(1)",
      extracted: null,
    }),
    "/admin/payments",
  );
});

test("Quote 1-tap checkout payload builder trims, normalizes, and matches POST /api/quotes/[token] contract", () => {
  const payload = buildQuoteCheckoutPayload({
    paymentMethod: "stripe",
    leadName: "  Sarah Chen  ",
    leadEmail: " sarah@example.com ",
    leadPhone: " +65 9123 4567 ",
    flightNumber: " tg 911 ",
    passengers: 3,
    luggage: 2,
  });

  assert.deepEqual(payload, {
    action: "checkout",
    paymentMethod: "stripe",
    leadName: "Sarah Chen",
    leadEmail: "sarah@example.com",
    leadPhone: "+65 9123 4567",
    flightNumber: "TG 911",
    passengers: 3,
    luggage: 2,
  });

  const cashPayload = buildQuoteCheckoutPayload({
    paymentMethod: "cash",
    leadName: "Marcus",
    leadEmail: "m@example.de",
    leadPhone: "+49 170 5550192",
    passengers: 0,
    luggage: -1,
  });
  assert.equal(cashPayload.paymentMethod, "cash");
  assert.equal(cashPayload.passengers, 1);
  assert.equal(cashPayload.luggage, 0);
  assert.equal(cashPayload.flightNumber, "");
});

test("Wave 2 Admin Inbox, Quote, and Chat-Pay UIs enforce WCAG AAA orange contrast and contracts", () => {
  const inboxSrc = read("components/chat-admin/inbox.tsx");
  const drawerSrc = read("components/chat-admin/whatsapp-template-drawer.tsx");
  const mediaSrc = read("components/chat-admin/whatsapp-media-card.tsx");
  const quotePageSrc = read("app/quote/[token]/page.tsx");
  const quoteAcceptSrc = read("components/crm/quote-accept.tsx");
  const chatPayPageSrc = read("app/chat-pay/[id]/page.tsx");
  const chatPayBtnSrc = read("app/chat-pay/[id]/pay-button.tsx");

  // Admin Inbox Wave 2 integrations
  assert.match(inboxSrc, /<WhatsAppTemplateDrawer/);
  assert.match(inboxSrc, /<WhatsAppMediaCard/);
  assert.match(inboxSrc, /data-open-template-drawer="true"/);
  assert.match(inboxSrc, /data-open-template-header="true"/);
  assert.match(inboxSrc, /whatsapp_templates\?:/);
  assert.match(drawerSrc, /action:\s*"send_template"/);
  assert.match(drawerSrc, /Confirm: active paid booking update only/);
  assert.match(drawerSrc, /Blocked · Customer opted out via STOP/);

  // Media card copy & safety contracts
  assert.match(mediaSrc, /AI extracted from attachment — verify before confirming/);
  assert.match(mediaSrc, /Open Slip Review Queue →/);
  assert.match(mediaSrc, /Voice note · not transcribed/);

  // Quote & Chat-Pay Stripe + checkout contracts
  assert.match(quotePageSrc, /stripePaymentProvider\.enabled/);
  assert.match(quotePageSrc, /service_type\?:/);
  assert.match(quotePageSrc, /hours\?:/);
  assert.match(quotePageSrc, /legs_json\?:/);
  assert.match(quotePageSrc, /Free airport Meet &amp; Greet/);
  assert.match(quotePageSrc, /Flight tracking included/);
  assert.match(quotePageSrc, /No hidden fees/);
  assert.match(quoteAcceptSrc, /Use the full booking form →/);
  assert.match(quoteAcceptSrc, /body:\s*"\{\}"/);
  assert.match(chatPayPageSrc, /stripePaymentProvider\.enabled \|\| paysoConfigured\(\)/);
  assert.match(
    chatPayPageSrc,
    /Secure encrypted checkout \(Card, Apple Pay, Google Pay &amp; PromptPay\)\. Never share card\s+details in chat\./,
  );
  assert.match(chatPayBtnSrc, /go\("test_pay"\)/);

  // Strict WCAG AAA contrast check: ZERO bg-brand with text-white across all Wave 2 UI files
  for (const [name, src] of [
    ["inbox.tsx", inboxSrc],
    ["whatsapp-template-drawer.tsx", drawerSrc],
    ["whatsapp-media-card.tsx", mediaSrc],
    ["app/quote/[token]/page.tsx", quotePageSrc],
    ["components/crm/quote-accept.tsx", quoteAcceptSrc],
    ["app/chat-pay/[id]/page.tsx", chatPayPageSrc],
    ["app/chat-pay/[id]/pay-button.tsx", chatPayBtnSrc],
  ]) {
    assert.doesNotMatch(src, /bg-brand[^"\n]*text-white/, `${name} must not pair bg-brand with text-white`);
  }
});
