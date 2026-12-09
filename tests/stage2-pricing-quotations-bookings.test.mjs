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

const SESSION_SECRET = "stage2-owner-secret-at-least-32-chars-long";
globalThis.__stage2Env = { DB: d1, WAYDIDI_ADMIN_SESSION_SECRET: SESSION_SECRET, RATE_LIMIT_SALT: "stage2-salt-32-characters-minimum" };
globalThis.__stage2Admin = null;

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "stage2-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0stage2-env";
        if (id === "@/lib/admin" || id.endsWith("/lib/admin") || id.endsWith("/lib/admin.ts")) return "\0stage2-admin";
      },
      load(id) {
        if (id === "\0stage2-env") return "export const env = globalThis.__stage2Env;";
        if (id === "\0stage2-admin") return "export async function getWaydidiAdmin() { return globalThis.__stage2Admin; }";
      },
    },
  ],
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__stage2Env;
  delete globalThis.__stage2Admin;
});

const agencyContracts = await vite.ssrLoadModule("/lib/modules/pricing/agency-contracts.ts");
const quotations = await vite.ssrLoadModule("/lib/modules/quotations/index.ts");
const bookingsMod = await vite.ssrLoadModule("/lib/modules/bookings/index.ts");
const bookingV1Route = await vite.ssrLoadModule("/app/api/v1/bookings/[reference]/route.ts");
const customerAuth = await vite.ssrLoadModule("/lib/customer-auth.ts");

const now = new Date().toISOString();

test("Stage 2 Agency Contract Pricing: fails closed when contract is missing or out of date (never falls back to retail)", async () => {
  const missing = await agencyContracts.quoteAgencyContract({
    agencyId: "agency-no-contract",
    serviceDate: "2026-12-20",
    routeKey: "bkk-pattaya",
    vehicleClass: "economy_sedan",
  }, d1);
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "AGENCY_CONTRACT_MISSING");

  await agencyContracts.createAgencyContract({
    agencyId: "agency-vip",
    name: "2026 Q4 Net Contract",
    effectiveFrom: "2026-10-01",
    effectiveTo: "2026-12-31",
    rateCard: [
      { routeKey: "BKK-Pattaya", vehicleClass: "economy_sedan", priceMinor: 125000 },
      { routeKey: "BKK-Pattaya", vehicleClass: "premium_minivan", priceMinor: 210000 },
    ],
  }, d1);

  const ok = await agencyContracts.quoteAgencyContract({
    agencyId: "agency-vip",
    serviceDate: "2026-12-20",
    routeKey: "bkk-pattaya",
    vehicleClass: "premium_minivan",
  }, d1);
  assert.equal(ok.ok, true);
  assert.equal(ok.priceMinor, 210000);

  const expiredDate = await agencyContracts.quoteAgencyContract({
    agencyId: "agency-vip",
    serviceDate: "2027-01-05",
    routeKey: "bkk-pattaya",
    vehicleClass: "premium_minivan",
  }, d1);
  assert.equal(expiredDate.ok, false);
  assert.equal(expiredDate.code, "AGENCY_CONTRACT_MISSING");

  const uncontractedRoute = await agencyContracts.quoteAgencyContract({
    agencyId: "agency-vip",
    serviceDate: "2026-12-20",
    routeKey: "bkk-chiangmai",
    vehicleClass: "premium_minivan",
  }, d1);
  assert.equal(uncontractedRoute.ok, false);
  assert.equal(uncontractedRoute.code, "AGENCY_ROUTE_NOT_CONTRACTED");
});

test("Stage 2 Quotations: multi-option, multi-leg, immutable versions, and direct conversion to 3-leg booking", async () => {
  const futureExpiry = new Date(Date.now() + 24 * 3600_000).toISOString();
  const created = await quotations.createQuotation({
    customerName: "Somchai Traveller",
    customerEmail: "somchai@example.invalid",
    customerPhone: "+66812345678",
    title: "3-Day Bangkok -> Pattaya -> Hua Hin Private Chauffeur",
    expiresAt: futureExpiry,
    createdBy: "owner-1",
    ownerId: "owner-1",
    approveAndSend: true,
    options: [
      { vehicleClass: "comfort_suv", label: "Comfort SUV (Fortuner)", priceMinor: 900000, discountMinor: 50000, inclusions: ["Tolls", "Fuel"] },
      { vehicleClass: "premium_minivan", label: "VIP Van (Commuter)", priceMinor: 1150000, recommended: true, inclusions: ["Tolls", "Fuel", "Water"] },
    ],
    legs: [
      { legType: "transfer", serviceDate: "2026-12-20", serviceTime: "09:00", pickupLabel: "Suvarnabhumi Airport (BKK)", dropoffLabel: "Pattaya Hotel" },
      { legType: "multi_stop", serviceDate: "2026-12-21", serviceTime: "10:00", pickupLabel: "Pattaya Hotel", dropoffLabel: "Hua Hin Resort" },
      { legType: "return", serviceDate: "2026-12-22", serviceTime: "14:00", pickupLabel: "Hua Hin Resort", dropoffLabel: "Suvarnabhumi Airport (BKK)" },
    ],
  }, d1);

  assert.equal(created.status, "sent");
  assert.ok(created.publicToken);
  assert.equal(created.options.length, 2);

  // Edit quotation -> creates immutable v2 snapshot
  const updated = await quotations.updateQuotation(created.id, {
    title: "3-Day Private Chauffeur (Updated)",
    approveAndSend: true,
    ownerId: "owner-1",
  }, d1);
  assert.equal(updated.ok, true);
  assert.equal(updated.version, 2);

  // Verify quotation_versions immutability trigger
  await assert.rejects(
    () => d1.prepare("UPDATE quotation_versions SET snapshot_json='{}' WHERE quotation_id=?").bind(created.id).run(),
    /immutable/,
  );

  // Direct convert to 3-leg booking using VIP Van option
  const vipOption = created.options.find((o) => o.vehicleClass === "premium_minivan");
  const accepted = await quotations.acceptQuotationToBooking({
    token: updated.publicToken,
    optionId: vipOption.id,
    paymentMethod: "transfer",
    passengers: [
      { fullName: "Somchai Traveller", isLead: true, nationality: "TH" },
      { fullName: "Malee Traveller", nationality: "TH" },
    ],
  }, d1);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.legIds.length, 3);
  assert.equal(accepted.totalMinor, 1150000);

  // Idempotent repeat returns same booking without double-creating
  const repeat = await quotations.acceptQuotationToBooking({
    token: updated.publicToken,
    optionId: vipOption.id,
    paymentMethod: "transfer",
  }, d1);
  assert.equal(repeat.ok, true);
  assert.equal(repeat.alreadyConverted, true);
  assert.equal(repeat.bookingReference, accepted.bookingReference);

  // Verify 3 legs + 2 passengers stored in DB
  const loaded = await bookingsMod.getBookingWithLegs(accepted.bookingReference, d1);
  assert.equal(loaded.legs.length, 3);
  assert.equal(loaded.passengers.length, 2);
});

test("Stage 2 Critical Scenarios #1, #8, #9: customer isolation, cancelled never reverts to confirmed, unaccepted driver never appears confirmed", async () => {
  await d1
    .prepare("INSERT INTO customers(id,email,name,created_at,updated_at,last_seen_at) VALUES(?,?,?,?,?,?)")
    .bind("cust-a", "a@example.invalid", "Alice", now, now, now)
    .run();
  await d1
    .prepare("INSERT INTO customers(id,email,name,created_at,updated_at,last_seen_at) VALUES(?,?,?,?,?,?)")
    .bind("cust-b", "b@example.invalid", "Bob", now, now, now)
    .run();
  const tokenA = await customerAuth.createCustomerSession("cust-a", "Test");
  const tokenB = await customerAuth.createCustomerSession("cust-b", "Test");

  const b = await bookingsMod.createMultiLegBooking({
    customerId: "cust-a",
    customerName: "Alice",
    customerEmail: "a@example.invalid",
    customerPhone: "+66811111111",
    paymentMethod: "transfer",
    legs: [
      { legType: "transfer", serviceDate: "2026-12-25", serviceTime: "08:00", pickupLabel: "BKK", dropoffLabel: "Bangkok", vehicleClass: "economy_sedan", customerPriceMinor: 120000 },
      { legType: "return", serviceDate: "2026-12-28", serviceTime: "18:00", pickupLabel: "Bangkok", dropoffLabel: "BKK", vehicleClass: "comfort_suv", customerPriceMinor: 150000 },
    ],
  }, d1);

  // Assign a driver ID to leg 1 WITHOUT supplier acceptance yet (offered only)
  await d1
    .prepare("UPDATE booking_legs SET assigned_driver_id='drv-pending', supplier_acceptance_status='offered' WHERE id=?")
    .bind(b.legIds[0])
    .run();

  // Critical Scenario #1: Customer B cannot access Customer A's booking
  const denied = await bookingV1Route.GET(
    new Request(`https://waydidi.test/api/v1/bookings/${b.reference}`, { headers: { authorization: `Bearer ${tokenB}` } }),
    { params: Promise.resolve({ reference: b.reference }) },
  );
  assert.equal(denied.status, 403);

  // Critical Scenario #9: Customer A sees customerConfirmed=false (unpaid) and driverConfirmed=false (driver hidden!)
  const allowed = await bookingV1Route.GET(
    new Request(`https://waydidi.test/api/v1/bookings/${b.reference}`, { headers: { authorization: `Bearer ${tokenA}` } }),
    { params: Promise.resolve({ reference: b.reference }) },
  );
  assert.equal(allowed.status, 200);
  const view = (await allowed.json()).data.booking;
  assert.equal(view.customerConfirmed, false);
  assert.equal(view.legs[0].driverConfirmed, false);
  assert.equal(view.legs[0].assignedDriverId, null, "unaccepted driver must not be exposed as confirmed");

  // Once driver explicitly accepts, driverConfirmed flips true
  await d1
    .prepare("UPDATE booking_legs SET supplier_acceptance_status='accepted' WHERE id=?")
    .bind(b.legIds[0])
    .run();
  const afterAccept = await bookingV1Route.GET(
    new Request(`https://waydidi.test/api/v1/bookings/${b.reference}`, { headers: { authorization: `Bearer ${tokenA}` } }),
    { params: Promise.resolve({ reference: b.reference }) },
  );
  const view2 = (await afterAccept.json()).data.booking;
  assert.equal(view2.legs[0].driverConfirmed, true);
  assert.equal(view2.legs[0].assignedDriverId, "drv-pending");

  // Critical Scenario #8: Cancelled booking can NEVER silently return to confirmed
  const cancelRes = await bookingsMod.transitionBookingStatus(b.reference, "cancelled", { actorType: "owner", actorId: "owner-1", reason: "Customer requested" }, d1);
  assert.equal(cancelRes.ok, true);
  const revertRes = await bookingsMod.transitionBookingStatus(b.reference, "confirmed", { actorType: "owner", actorId: "owner-1" }, d1);
  assert.equal(revertRes.ok, false);
  assert.equal(revertRes.code, "INVALID_STATE_TRANSITION");
});
