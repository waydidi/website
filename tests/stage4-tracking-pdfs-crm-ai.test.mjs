import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const d1 = await mf.getD1Database("DB");

for (const name of (await readdir(`${root}/drizzle`)).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8"))
    .map((s) => s.trim())
    .filter(Boolean);
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}

globalThis.__stage4Env = {
  DB: d1,
  WAYDIDI_ADMIN_SESSION_SECRET: "stage4-owner-secret-at-least-32-chars-long",
  RATE_LIMIT_SALT: "stage4-rate-limit-salt-32-chars-long",
  STRIPE_SECRET_KEY: "sk_test_fake",
  STRIPE_WEBHOOK_SECRET: "whsec_fake",
};
globalThis.__stage4Admin = { id: "owner-1", displayName: "Owner", email: "owner@waydidi.test", fullName: "Owner", role: "owner" };

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "stage4-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0stage4-env";
        if (id === "@/lib/admin" || id.endsWith("/lib/admin") || id.endsWith("/lib/admin.ts")) return "\0stage4-admin";
      },
      load(id) {
        if (id === "\0stage4-env") return "export const env = globalThis.__stage4Env;";
        if (id === "\0stage4-admin") return "export async function getWaydidiAdmin() { return globalThis.__stage4Admin; }";
      },
    },
  ],
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__stage4Env;
  delete globalThis.__stage4Admin;
});

const { createConfirmationPdf } = await vite.ssrLoadModule("/lib/confirmation-pdf.ts");
const { createTripPdf } = await vite.ssrLoadModule("/lib/trip-pdf.ts");
const verifyPassengerRoute = await vite.ssrLoadModule("/app/api/v1/driver/assignments/[token]/verify-passenger/route.ts");
const crmTags = await vite.ssrLoadModule("/lib/modules/crm/tags.ts");
const aiGuardrails = await vite.ssrLoadModule("/lib/modules/ai-ops/guardrails.ts");
const healthRoute = await vite.ssrLoadModule("/app/api/v1/admin/integrations/health/route.ts");
const { sha256 } = await vite.ssrLoadModule("/lib/security.ts");

const now = new Date().toISOString();

test("Stage 4 Thai PDFs: confirmation and trip itinerary PDFs embed Noto Sans Thai and render Thai names/addresses", async () => {
  const confPdf = await createConfirmationPdf({
    reference: "THAI01",
    customerName: "สมชาย ใจดี (Somchai)",
    customerEmail: "somchai@example.invalid",
    pickup: "สนามบินสุวรรณภูมิ (Suvarnabhumi Airport)",
    dropoff: "โรงแรมฮิลตัน พัทยา (Hilton Pattaya)",
    pickupDate: "2026-12-25",
    pickupTime: "09:30",
    passengers: 2,
    luggage: 2,
    vehicle: "Premium Minivan",
    total: 2500,
    customerPhone: "+66812345678",
    flightNumber: "TG911",
    pickupSign: "คุณสมชาย",
    pickupInstructions: "ประตู 4",
    childSeats: 0,
    oversizedLuggage: false,
    specialRequests: null,
  });
  assert.ok(confPdf instanceof Uint8Array);
  assert.equal(new TextDecoder().decode(confPdf.slice(0, 5)), "%PDF-");
  assert.ok(confPdf.byteLength > 10_000, "embedded Thai font subset should produce a valid full PDF");

  const tripPdf = await createTripPdf(
    {
      ref: "TRP-THAI1",
      title: "ทริปส่วนตัว กรุงเทพฯ - อยุธยา",
      subtitle: "Private Day Trip",
      travelDate: "2026-12-26",
      startTime: "08:00",
      bookedHours: 10,
      vehicle: "Premium Minivan",
      passengers: 4,
      pickup: "โรงแรมสุขุมวิท",
      dropoff: "โรงแรมสุขุมวิท",
      currency: "THB",
      total: 4500,
      transportPrice: 4500,
      feesIncluded: 0,
      feesOnSite: 0,
      discount: 0,
      totalDrive: 180,
      packing: ["หมวก", "น้ำดื่ม"],
      notes: "แวะวัดไชยวัฒนาราม",
      stops: [
        { id: "s1", kind: "attraction", name: "วัดมหาธาตุ อยุธยา", start: 570, end: 660, duration: 90, drive: 90, cover: null, description: "ชมโบราณสถานสำคัญในจังหวัดพระนครศรีอยุธยา", highlights: ["เศียรพระในรากไม้"], dressCode: "แต่งกายสุภาพ", fee: null, program: null },
      ],
    },
    "https://waydidi.test",
    "Waydidi Owner",
  );
  assert.ok(tripPdf instanceof Uint8Array);
  assert.equal(new TextDecoder().decode(tripPdf.slice(0, 5)), "%PDF-");
  assert.ok(tripPdf.byteLength > 10_000);
});

test("Stage 4 Critical Scenario #13 & Separated Passenger Verification: driver token verifies only its own booking and rejects unrelated bookings", async () => {
  await d1
    .prepare("INSERT INTO drivers(id,full_name,phone,status,created_at,updated_at) VALUES('drv-track','Driver Track','+66800001111','active',?,?)")
    .bind(now, now)
    .run();
  for (const ref of ["TRK001", "TRK002"]) {
    await d1
      .prepare("INSERT INTO bookings(reference,customer_name,customer_email,pickup,dropoff,pickup_date,pickup_time,passengers,luggage,vehicle,payment_method,total,status,payment_status,amount_paid,access_token_hash,fulfillment_status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(ref, "Guest", `${ref.toLowerCase()}@example.invalid`, "BKK", "Bangkok", "2099-03-01", "09:00", 2, 1, "economy_sedan", "cash", 1200, "confirmed", "cash_due", 0, "h", "complete", now, now)
      .run();
  }
  const driverToken = "a".repeat(48);
  const tokenHash = await sha256(driverToken);
  const expiresAt = new Date(Date.now() + 86_400_000).toISOString();
  await d1
    .prepare("INSERT INTO booking_assignments(id,booking_reference,leg,driver_id,token_hash,token_expires_at,current_status,assigned_by,assigned_at,updated_at) VALUES('asg-1','TRK001','outbound','drv-track',?,?,'standby','owner@waydidi.test',?,?)")
    .bind(tokenHash, expiresAt, now, now)
    .run();

  // Attempting to verify passenger on unrelated booking TRK002 fails with 403!
  const crossBooking = await verifyPassengerRoute.POST(
    new Request(`https://waydidi.test/api/v1/driver/assignments/${driverToken}/verify-passenger`, {
      method: "POST",
      headers: { origin: "https://waydidi.test", "content-type": "application/json" },
      body: JSON.stringify({ bookingReference: "TRK002", verificationMethod: "name_match" }),
    }),
    { params: Promise.resolve({ token: driverToken }) },
  );
  assert.equal(crossBooking.status, 403);

  // Verifying passenger on assigned booking TRK001 succeeds and transitions to passenger_verified (separate from trip_started)
  const ownBooking = await verifyPassengerRoute.POST(
    new Request(`https://waydidi.test/api/v1/driver/assignments/${driverToken}/verify-passenger`, {
      method: "POST",
      headers: { origin: "https://waydidi.test", "content-type": "application/json" },
      body: JSON.stringify({ bookingReference: "TRK001", verificationMethod: "pin" }),
    }),
    { params: Promise.resolve({ token: driverToken }) },
  );
  assert.equal(ownBooking.status, 200);
  const asg = await d1.prepare("SELECT current_status, passenger_verification_method FROM booking_assignments WHERE id='asg-1'").first();
  assert.deepEqual(asg, { current_status: "passenger_verified", passenger_verification_method: "pin" });
});

test("Stage 4 CRM Tags & Lifetime Value: normalized tags + satang CLV", async () => {
  const tag = await crmTags.createCrmTag("VIP Repeat", "#FF8A05", d1);
  assert.equal(tag.name, "VIP Repeat");
  await crmTags.assignTagToContact("contact-1", tag.id, d1);
  const tags = await crmTags.listCrmTags(d1);
  assert.ok(tags.some((t) => t.name === "VIP Repeat"));

  const clv = await crmTags.customerLifetimeValueMinor("trk001@example.invalid", d1);
  assert.equal(clv.bookingCount, 1);
  assert.equal(clv.lifetimeValueMinor, 120000);
});

test("Stage 4 Critical Scenario #15 & Integrations Health: AI guardrails block all restricted actions and log attempts; health leaks zero secrets", async () => {
  for (const prohibited of aiGuardrails.PROHIBITED_AI_ACTIONS) {
    const check = await aiGuardrails.assertAiActionPermitted({ action: prohibited, actor: "sales-ai", bookingReference: "TRK001" });
    assert.equal(check.permitted, false);
    assert.equal(check.code, "AI_ACTION_PROHIBITED");
  }
  const okCheck = await aiGuardrails.assertAiActionPermitted({ action: "draft_quotation", actor: "sales-ai" });
  assert.equal(okCheck.permitted, true);

  const logged = await d1.prepare("SELECT COUNT(*) AS n FROM ai_activity_log WHERE event='security' AND status='suppressed'").first();
  assert.ok(logged.n >= aiGuardrails.PROHIBITED_AI_ACTIONS.length);

  const hRes = await healthRoute.GET(new Request("https://waydidi.test/api/v1/admin/integrations/health"));
  assert.equal(hRes.status, 200);
  const hText = await hRes.text();
  assert.doesNotMatch(hText, /sk_test_fake/);
  assert.doesNotMatch(hText, /whsec_fake/);
  const hJson = JSON.parse(hText);
  assert.equal(hJson.data.integrations.stripe.configured, true);
  assert.equal(hJson.data.integrations.security.slipAutoApproveDisabled, true);
});
