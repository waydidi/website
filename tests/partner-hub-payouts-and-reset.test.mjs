import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default { fetch() { return new Response("test"); } }',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");

// Apply ALL Drizzle migrations sequentially (verifies 0159_partner_hub_payouts_and_reset.sql applies cleanly).
for (const name of (await readdir(`${root}/drizzle`)).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8"))
    .map((s) => s.trim())
    .filter(Boolean);
  if (statements.length) await db.batch(statements.map((sql) => db.prepare(sql)));
}

globalThis.__phCompEnv = {
  DB: db,
  RATE_LIMIT_SALT: "ph-completion-test-salt",
  PII_ENCRYPTION_KEY: "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
  TRIP_LINK_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  WAYDIDI_ADMIN_SESSION_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
};
globalThis.__phCompAdmin = {
  id: "owner-1",
  displayName: "Owner",
  email: "owner@waydidi.test",
  fullName: "Owner",
  role: "owner",
};
globalThis.__phCompSentEmails = [];

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "partner-hub-completion-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0phcomp-env";
        if (id === "@/lib/admin" || id.endsWith("/lib/admin")) return "\0phcomp-admin";
        if (id === "@/lib/email" || id.endsWith("/lib/email")) return "\0phcomp-email";
      },
      load(id) {
        if (id === "\0phcomp-env") return "export const env = globalThis.__phCompEnv;";
        if (id === "\0phcomp-admin") {
          return `
            export async function getWaydidiAdmin() { return globalThis.__phCompAdmin; }
            export async function requireWaydidiAdmin() { return { user: globalThis.__phCompAdmin, authorized: !!globalThis.__phCompAdmin, configured: true }; }
          `;
        }
        if (id === "\0phcomp-email") {
          return `
            export async function sendTripEmail(payload) {
              globalThis.__phCompSentEmails.push(payload);
              return { status: "sent" };
            }
          `;
        }
      },
    },
  ],
  server: { middlewareMode: true, ws: false },
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__phCompEnv;
  delete globalThis.__phCompAdmin;
  delete globalThis.__phCompSentEmails;
});

const affiliateRules = await vite.ssrLoadModule("/lib/affiliate-rules.ts");
const security = await vite.ssrLoadModule("/lib/security.ts");
const staffSecurity = await vite.ssrLoadModule("/lib/staff-security.ts");
const payoutProfiles = await vite.ssrLoadModule("/lib/payout-profiles.ts");
const partnerHubAuth = await vite.ssrLoadModule("/lib/partner-hub-auth.ts");

const adminPayoutsRoute = await vite.ssrLoadModule("/app/api/admin/partner-hub/payouts/route.ts");
const commissionRoute = await vite.ssrLoadModule("/app/api/partner-hub/commission/route.ts");
const signInRoute = await vite.ssrLoadModule("/app/api/partner-hub/auth/sign-in/route.ts");
const meRoute = await vite.ssrLoadModule("/app/api/partner-hub/me/route.ts");
const forgotRoute = await vite.ssrLoadModule("/app/api/partner-hub/auth/forgot-password/route.ts");
const resetRoute = await vite.ssrLoadModule("/app/api/partner-hub/auth/reset-password/route.ts");

const OWNER_STAFF = {
  id: "owner-1",
  displayName: "Owner",
  email: "owner@waydidi.test",
  fullName: "Owner",
  role: "owner",
};

const OPS_STAFF = {
  id: "ops-1",
  displayName: "Ops Staff",
  email: "ops@waydidi.test",
  fullName: "Ops Staff",
  role: "operations",
};

const FINANCE_STAFF = {
  id: "fin-1",
  displayName: "Finance Staff",
  email: "fin@waydidi.test",
  fullName: "Finance Staff",
  role: "finance",
};

const jsonReq = (path, method, body, { cookie = "", ip = "203.0.113.50", origin = "https://waydidi.example" } = {}) =>
  new Request(`https://waydidi.example${path}`, {
    method,
    headers: {
      origin,
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      "cf-connecting-ip": ip,
      ...(cookie ? { cookie } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

const extractPartnerCookie = (response) => {
  const header = response.headers.get("set-cookie") ?? "";
  const match = /waydidi_partner_session=([^;]+)/.exec(header);
  return match ? `waydidi_partner_session=${match[1]}` : "";
};

async function seedPartner({
  id,
  businessName,
  email,
  status = "approved",
  referralCode,
  commissionPercent = 8,
  username = null,
  password = null,
}) {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO partner_profiles (
         id, customer_id, email, business_name, contact_name, category, address, phone,
         status, commission_percent, discount_percent, referral_code, created_at, updated_at
       ) VALUES (?, NULL, ?, ?, 'Front Desk', 'hotel', '88 Sukhumvit Rd, Bangkok', '+6621234567', ?, ?, 5, ?, ?, ?)`,
    )
    .bind(id, email.toLowerCase(), businessName, status, commissionPercent, referralCode, now, now)
    .run();

  if (password) {
    const res = await partnerHubAuth.adminSetPartnerCredentials("owner-1", {
      partnerId: id,
      username,
      password,
    });
    assert.equal(res.ok, true);
  }
}

async function seedPartnerBooking({
  reference,
  partnerId,
  status = "completed",
  totalThb = 10000,
  commissionMinor = 80000,
  pickupDate,
  customerName = "Private Guest Name",
  customerEmail = "guest.secret@example.com",
  customerPhone = "+66899991234",
}) {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO bookings (
         reference, customer_name, customer_email, customer_phone, pickup, dropoff,
         pickup_date, pickup_time, passengers, luggage, vehicle, payment_method, total,
         status, payment_status, access_token_hash, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'Suvarnabhumi Airport (BKK)', 'Pattaya Resort', ?, '10:00', 2, 2, 'economy_sedan', 'stripe', ?, ?, 'paid', 'tok-hash', ?, ?)`,
    )
    .bind(reference, customerName, customerEmail, customerPhone, pickupDate, totalThb, status, now, now)
    .run();

  await db
    .prepare(
      `INSERT INTO partner_bookings (
         booking_reference, partner_id, attribution_via, commission_minor, original_commission_minor, created_at
       ) VALUES (?, ?, 'portal', ?, ?, ?)`,
    )
    .bind(reference, partnerId, commissionMinor, commissionMinor, now)
    .run();
}

test("1. Partner Hub payout happy path: 14-day hold, includeHeld override, WHT satang math, ledger rows, Commission API transition, zero-PII email", async () => {
  globalThis.__phCompAdmin = OWNER_STAFF;
  globalThis.__phCompSentEmails = [];

  const partnerId = "ph-payout-hotel-1";
  const partnerPassword = "HotelSecret#2026";
  await seedPartner({
    id: partnerId,
    businessName: "Chao Phraya Grand Hotel",
    email: "finance@chaophraya.test",
    referralCode: "WD-CPGRAND1",
    commissionPercent: 8,
    username: "cp.grand",
    password: partnerPassword,
  });

  // Configure Thai company payout profile (default 3% WHT = 300 bps, min 1,000 THB = 100,000 satang)
  const profileSaved = await payoutProfiles.upsertPayoutProfile(
    "partner_hub",
    partnerId,
    {
      method: "thai_bank",
      accountName: "Chao Phraya Grand Co., Ltd.",
      bankName: "Kasikornbank",
      accountNumber: "0123459876",
      whtEntityType: "thai_company",
      taxId: "0105564001234",
      minPayoutThb: 1000,
    },
    db,
  );
  assert.equal(profileSaved.ok, true);

  const matureDate = affiliateRules.bangkokDaysAgo(20);
  const heldDate = affiliateRules.bangkokDaysAgo(3);
  const futureDate = affiliateRules.bangkokDaysAgo(-5);

  // Mature completed ride: 15,000 THB -> 8% = 1,200 THB = 120,000 satang
  await seedPartnerBooking({
    reference: "WD-PH-MATURE-1",
    partnerId,
    status: "completed",
    totalThb: 15000,
    commissionMinor: 120000,
    pickupDate: matureDate,
  });
  // Held completed ride (inside 14-day hold): 5,000 THB -> 8% = 400 THB = 40,000 satang
  await seedPartnerBooking({
    reference: "WD-PH-HELD-1",
    partnerId,
    status: "completed",
    totalThb: 5000,
    commissionMinor: 40000,
    pickupDate: heldDate,
  });
  // Pending (not completed) ride: must NOT be counted as unpaid completed or paid
  await seedPartnerBooking({
    reference: "WD-PH-CONF-1",
    partnerId,
    status: "confirmed",
    totalThb: 4000,
    commissionMinor: 32000,
    pickupDate: futureDate,
  });
  // Self-dealing completed ride: must be ignored (0 effective commission)
  await seedPartnerBooking({
    reference: "WD-PH-SELF-1",
    partnerId,
    status: "completed",
    totalThb: 2000,
    commissionMinor: 16000,
    pickupDate: matureDate,
    customerEmail: "finance@chaophraya.test",
  });

  // Invalid month rejected with 400
  const badMonthRes = await adminPayoutsRoute.GET(jsonReq("/api/admin/partner-hub/payouts?month=2026-13", "GET"));
  assert.equal(badMonthRes.status, 400);
  assert.equal(badMonthRes.headers.get("cache-control"), "no-store");

  // GET admin partner-hub payouts summary
  const listRes = await adminPayoutsRoute.GET(jsonReq("/api/admin/partner-hub/payouts", "GET"));
  assert.equal(listRes.status, 200);
  assert.equal(listRes.headers.get("cache-control"), "no-store");
  const listBody = await listRes.json();
  assert.equal(listBody.ok, true);
  assert.equal(listBody.month, null);
  assert.equal(listBody.holdCutoff, affiliateRules.payoutHoldCutoffDate());
  const row1 = listBody.partners.find((p) => p.id === partnerId);
  assert.ok(row1);
  assert.equal(row1.eligibleMinor, 120000);
  assert.equal(row1.eligibleRides, 1);
  assert.equal(row1.heldMinor, 40000);
  assert.equal(row1.heldRides, 1);
  assert.equal(row1.unpaidMinor, 160000);
  assert.equal(row1.unpaidRides, 2);
  assert.equal(row1.paidMinor, 0);
  assert.equal(row1.paidRides, 0);
  assert.equal(row1.defaultWhtBps, 300);
  assert.equal(row1.payoutProfile?.accountNumberMasked, "••••••9876");
  assert.equal(JSON.stringify(row1).includes("0123459876"), false, "raw bank account must never leak");

  // Sign in as partner and check Commission API BEFORE payout
  const signInRes = await signInRoute.POST(
    jsonReq("/api/partner-hub/auth/sign-in", "POST", {
      account: "cp.grand",
      password: partnerPassword,
    }),
  );
  assert.equal(signInRes.status, 200);
  const partnerCookie = extractPartnerCookie(signInRes);
  const commBeforeRes = await commissionRoute.GET(jsonReq("/api/partner-hub/commission", "GET", undefined, { cookie: partnerCookie }));
  assert.equal(commBeforeRes.status, 200);
  const commBefore = await commBeforeRes.json();
  assert.equal(commBefore.summary.awaitingPayoutMinor, 160000);
  assert.equal(commBefore.summary.paidOutMinor, 0);
  assert.equal(commBefore.items.find((i) => i.reference === "WD-PH-MATURE-1")?.payoutStatus, "awaiting_payout");

  // Execute default payout (14-day hold enforced -> pays ONLY mature ride, defaults WHT from payoutProfile = 300 bps)
  const payRes = await adminPayoutsRoute.POST(
    jsonReq("/api/admin/partner-hub/payouts", "POST", {
      partnerId,
      transferReference: "KBANK-2026-PH01",
    }),
  );
  assert.equal(payRes.status, 200);
  assert.equal(payRes.headers.get("cache-control"), "no-store");
  const payBody = await payRes.json();
  assert.deepEqual(payBody, {
    ok: true,
    paid: 1,
    payoutId: payBody.payoutId,
    grossMinor: 120000,
    whtMinor: 3600,
    netMinor: 116400,
    duplicate: false,
    emailSent: true,
  });
  assert.ok(typeof payBody.payoutId === "string" && payBody.payoutId.length > 10);

  // Verify V2 Finance Ledger tables (`payouts`, `payout_items`, `financial_ledger_entries`)
  const payoutRow = await db.prepare("SELECT * FROM payouts WHERE id = ?").bind(payBody.payoutId).first();
  assert.equal(payoutRow.payee_type, "affiliate", "must satisfy live D1 CHECK(payee_type IN (...))");
  assert.equal(payoutRow.payee_id, partnerId);
  assert.equal(payoutRow.gross_minor, 120000);
  assert.equal(payoutRow.wht_minor, 3600);
  assert.equal(payoutRow.net_minor, 116400);
  assert.equal(payoutRow.transfer_reference, "KBANK-2026-PH01");
  assert.equal(payoutRow.approved_by_owner_id, "owner-1");
  assert.ok(payoutRow.idempotency_key.startsWith("partner-hub-payout:"));

  const payoutItems = (await db.prepare("SELECT * FROM payout_items WHERE payout_id = ?").bind(payBody.payoutId).all()).results;
  assert.equal(payoutItems.length, 1);
  assert.equal(payoutItems[0].source_type, "commission");
  assert.equal(payoutItems[0].source_id, "partner-hub:WD-PH-MATURE-1");
  assert.equal(payoutItems[0].amount_minor, 120000);

  const ledgerRow = await db
    .prepare("SELECT * FROM financial_ledger_entries WHERE source_table = 'payouts' AND source_id = ?")
    .bind(payBody.payoutId)
    .first();
  assert.equal(ledgerRow.entry_type, "payout");
  assert.equal(ledgerRow.direction, "debit");
  assert.equal(ledgerRow.amount_minor, 116400);
  assert.equal(ledgerRow.counterparty_id, partnerId);

  // Verify partner_bookings.settled_at + payout_id stamped on mature ride only
  const maturePb = await db
    .prepare("SELECT settled_at, payout_id FROM partner_bookings WHERE booking_reference = 'WD-PH-MATURE-1'")
    .first();
  assert.ok(maturePb.settled_at);
  assert.equal(maturePb.payout_id, payBody.payoutId);

  const heldPb = await db
    .prepare("SELECT settled_at, payout_id FROM partner_bookings WHERE booking_reference = 'WD-PH-HELD-1'")
    .first();
  assert.equal(heldPb.settled_at, null);
  assert.equal(heldPb.payout_id, null);

  // Verify audit entry recorded with actor_type = 'staff', actor_id = owner-1
  const auditRow = await db
    .prepare("SELECT actor_type, actor_id, changes_json FROM partner_profile_audit WHERE partner_id = ? ORDER BY created_at DESC LIMIT 1")
    .bind(partnerId)
    .first();
  assert.equal(auditRow.actor_type, "staff");
  assert.equal(auditRow.actor_id, "owner-1");
  assert.equal(JSON.parse(auditRow.changes_json).payoutSettled.payoutId, payBody.payoutId);

  // Verify remittance email sent once with CTA to /partner/hub/commission and ZERO guest PII
  const remitEmails = globalThis.__phCompSentEmails.filter((e) => e.tag === `partner-hub-payout-${payBody.payoutId}`);
  assert.equal(remitEmails.length, 1);
  assert.equal(remitEmails[0].to, "finance@chaophraya.test");
  assert.match(remitEmails[0].link, /\/partner\/hub\/commission$/);
  const remitStr = JSON.stringify(remitEmails[0]);
  assert.ok(remitStr.includes("KBANK-2026-PH01"));
  assert.equal(remitStr.includes("Private Guest Name"), false, "must never leak guest name");
  assert.equal(remitStr.includes("guest.secret@example.com"), false, "must never leak guest email");
  assert.equal(remitStr.includes("899991234"), false, "must never leak guest phone");

  // Verify Partner Hub Commission API transitions mature ride -> paid while held stays awaiting_payout
  const commAfterRes = await commissionRoute.GET(jsonReq("/api/partner-hub/commission", "GET", undefined, { cookie: partnerCookie }));
  assert.equal(commAfterRes.status, 200);
  const commAfter = await commAfterRes.json();
  assert.equal(commAfter.summary.paidOutMinor, 120000);
  assert.equal(commAfter.summary.awaitingPayoutMinor, 40000);
  assert.equal(commAfter.items.find((i) => i.reference === "WD-PH-MATURE-1")?.payoutStatus, "paid");
  assert.equal(commAfter.items.find((i) => i.reference === "WD-PH-HELD-1")?.payoutStatus, "awaiting_payout");

  // Trying default payout again when ONLY held ride remains returns 409 RIDES_IN_HOLD
  const holdBlockedRes = await adminPayoutsRoute.POST(
    jsonReq("/api/admin/partner-hub/payouts", "POST", { partnerId }),
  );
  assert.equal(holdBlockedRes.status, 409);
  const holdBlockedBody = await holdBlockedRes.json();
  assert.equal(holdBlockedBody.code, "RIDES_IN_HOLD");

  // Override with includeHeld: true and explicit whtBps: 0 pays the held ride
  const heldPayRes = await adminPayoutsRoute.POST(
    jsonReq("/api/admin/partner-hub/payouts", "POST", {
      partnerId,
      includeHeld: true,
      whtBps: 0,
    }),
  );
  assert.equal(heldPayRes.status, 200);
  const heldPayBody = await heldPayRes.json();
  assert.equal(heldPayBody.paid, 1);
  assert.equal(heldPayBody.grossMinor, 40000);
  assert.equal(heldPayBody.whtMinor, 0);
  assert.equal(heldPayBody.netMinor, 40000);
  assert.equal(heldPayBody.emailSent, true);

  // Zero eligible unpaid rides remaining returns clean paid: 0, payoutId: null, emailSent: false
  const zeroRes = await adminPayoutsRoute.POST(
    jsonReq("/api/admin/partner-hub/payouts", "POST", { partnerId }),
  );
  assert.equal(zeroRes.status, 200);
  assert.deepEqual(await zeroRes.json(), {
    ok: true,
    paid: 0,
    payoutId: null,
    grossMinor: 0,
    whtMinor: 0,
    netMinor: 0,
    duplicate: false,
    emailSent: false,
  });
});

test("2. Denied access: unauthenticated and non-owner staff (operations, finance) rejected with 403 on GET and POST", async () => {
  // Defense-in-depth route guard check
  assert.equal(staffSecurity.allowedStaffRoute("owner", "/api/admin/partner-hub/payouts", "GET"), true);
  assert.equal(staffSecurity.allowedStaffRoute("owner", "/api/admin/partner-hub/payouts", "POST"), true);
  for (const role of ["operations", "finance", "support", "editor"]) {
    assert.equal(staffSecurity.allowedStaffRoute(role, "/api/admin/partner-hub/payouts", "GET"), false);
    assert.equal(staffSecurity.allowedStaffRoute(role, "/api/admin/partner-hub/payouts", "POST"), false);
  }

  for (const actor of [null, OPS_STAFF, FINANCE_STAFF]) {
    globalThis.__phCompAdmin = actor;
    const getRes = await adminPayoutsRoute.GET(jsonReq("/api/admin/partner-hub/payouts", "GET"));
    assert.equal(getRes.status, 403, `GET must reject ${actor?.role ?? "unauthenticated"}`);

    const postRes = await adminPayoutsRoute.POST(
      jsonReq("/api/admin/partner-hub/payouts", "POST", { partnerId: "ph-payout-hotel-1" }),
    );
    assert.equal(postRes.status, 403, `POST must reject ${actor?.role ?? "unauthenticated"}`);
  }

  // Cross-origin blocked even for owner
  globalThis.__phCompAdmin = OWNER_STAFF;
  const xOrigin = await adminPayoutsRoute.POST(
    jsonReq("/api/admin/partner-hub/payouts", "POST", { partnerId: "ph-payout-hotel-1" }, { origin: "https://evil.example" }),
  );
  assert.equal(xOrigin.status, 403);
});

test("3. Idempotency & concurrency: replay and concurrent POSTs never double-pay or double-email", async () => {
  globalThis.__phCompAdmin = OWNER_STAFF;
  globalThis.__phCompSentEmails = [];

  const partnerId = "ph-payout-idem-1";
  await seedPartner({
    id: partnerId,
    businessName: "Idempotent Suites",
    email: "billing@idemsuites.test",
    referralCode: "WD-IDEM01",
  });

  const matureDate = affiliateRules.bangkokDaysAgo(25);
  await seedPartnerBooking({
    reference: "WD-PH-IDEM-1",
    partnerId,
    status: "completed",
    totalThb: 10000,
    commissionMinor: 80000,
    pickupDate: matureDate,
  });

  // Case A: explicit idempotencyKey replay after completion
  const firstRes = await adminPayoutsRoute.POST(
    jsonReq("/api/admin/partner-hub/payouts", "POST", {
      partnerId,
      whtBps: 300,
      idempotencyKey: "owner-click-idem-001",
    }),
  );
  assert.equal(firstRes.status, 200);
  const firstBody = await firstRes.json();
  assert.equal(firstBody.duplicate, false);
  assert.equal(firstBody.paid, 1);
  assert.equal(firstBody.emailSent, true);

  const replayRes = await adminPayoutsRoute.POST(
    jsonReq("/api/admin/partner-hub/payouts", "POST", {
      partnerId,
      whtBps: 300,
      idempotencyKey: "owner-click-idem-001",
    }),
  );
  assert.equal(replayRes.status, 200);
  const replayBody = await replayRes.json();
  assert.equal(replayBody.duplicate, true);
  assert.equal(replayBody.payoutId, firstBody.payoutId);
  assert.equal(replayBody.grossMinor, 80000);
  assert.equal(replayBody.whtMinor, 2400);
  assert.equal(replayBody.netMinor, 77600);
  assert.equal(replayBody.emailSent, false);

  assert.equal(
    globalThis.__phCompSentEmails.filter((e) => e.tag === `partner-hub-payout-${firstBody.payoutId}`).length,
    1,
    "replay must not send a second remittance email",
  );

  // Case B: two concurrent POSTs without explicit idempotencyKey racing on a new mature booking
  await seedPartnerBooking({
    reference: "WD-PH-RACE-1",
    partnerId,
    status: "completed",
    totalThb: 5000,
    commissionMinor: 40000,
    pickupDate: matureDate,
  });

  const beforeEmailCount = globalThis.__phCompSentEmails.length;
  const [raceRes1, raceRes2] = await Promise.all([
    adminPayoutsRoute.POST(jsonReq("/api/admin/partner-hub/payouts", "POST", { partnerId, whtBps: 0 })),
    adminPayoutsRoute.POST(jsonReq("/api/admin/partner-hub/payouts", "POST", { partnerId, whtBps: 0 })),
  ]);
  assert.equal(raceRes1.status, 200);
  assert.equal(raceRes2.status, 200);
  const [raceBody1, raceBody2] = await Promise.all([raceRes1.json(), raceRes2.json()]);

  // Exactly one call creates the payout + sends the email; the other is either duplicate:true or paid:0
  const emailsSentInRace = Number(raceBody1.emailSent) + Number(raceBody2.emailSent);
  assert.equal(emailsSentInRace, 1, "concurrent payout requests must send strictly 1 remittance email");
  assert.equal(globalThis.__phCompSentEmails.length - beforeEmailCount, 1);

  const raceItems = (
    await db.prepare("SELECT * FROM payout_items WHERE source_id = 'partner-hub:WD-PH-RACE-1'").all()
  ).results;
  assert.equal(raceItems.length, 1, "concurrent payout requests must create strictly 1 payout_item");

  const payoutsForPartner = (
    await db.prepare("SELECT * FROM payouts WHERE payee_id = ?").bind(partnerId).all()
  ).results;
  assert.equal(payoutsForPartner.length, 2, "only 2 distinct payouts total (IDEM-1 + RACE-1)");
});

test("4. Forgot/reset password happy path: SHA-256 token_hash only, link in email, password updated, sessions revoked, old fails & new succeeds", async () => {
  globalThis.__phCompSentEmails = [];

  const partnerId = "ph-reset-hotel-1";
  const oldPassword = "OldHotelPass#2026";
  const newPassword = "NewHotelPass#2027";
  await seedPartner({
    id: partnerId,
    businessName: "Andaman Sunset Resort",
    email: "manager@andamansunset.test",
    referralCode: "WD-SUNSET1",
    username: "andaman.sunset",
    password: oldPassword,
  });

  // Create two active sessions before reset
  const login1 = await signInRoute.POST(
    jsonReq("/api/partner-hub/auth/sign-in", "POST", { account: "manager@andamansunset.test", password: oldPassword }),
  );
  const login2 = await signInRoute.POST(
    jsonReq("/api/partner-hub/auth/sign-in", "POST", { account: "andaman.sunset", password: oldPassword }),
  );
  assert.equal(login1.status, 200);
  assert.equal(login2.status, 200);
  const cookie1 = extractPartnerCookie(login1);
  const cookie2 = extractPartnerCookie(login2);
  assert.equal((await meRoute.GET(jsonReq("/api/partner-hub/me", "GET", undefined, { cookie: cookie1 }))).status, 200);
  assert.equal((await meRoute.GET(jsonReq("/api/partner-hub/me", "GET", undefined, { cookie: cookie2 }))).status, 200);

  // Request reset by username (case-insensitive)
  const forgotRes = await forgotRoute.POST(
    jsonReq("/api/partner-hub/auth/forgot-password", "POST", { account: "  ANDAMAN.SUNSET " }, { ip: "198.51.100.11" }),
  );
  assert.equal(forgotRes.status, 200);
  assert.equal(forgotRes.headers.get("cache-control"), "private, no-store");
  const forgotBody = await forgotRes.json();
  assert.equal(forgotBody.ok, true);
  assert.match(forgotBody.message, /If an approved Partner Hub account matches/i);

  // Email sent with /partner/reset-password?token=...
  const resetMails = globalThis.__phCompSentEmails.filter((e) => e.tag === `partner-hub-reset-${partnerId}`);
  assert.equal(resetMails.length, 1);
  assert.equal(resetMails[0].to, "manager@andamansunset.test");
  const tokenMatch = /\/partner\/reset-password\?token=([A-Za-z0-9_-]{32,128})$/.exec(resetMails[0].link);
  assert.ok(tokenMatch, `Expected reset URL with token, got ${resetMails[0].link}`);
  const rawToken1 = tokenMatch[1];

  // DB stores ONLY SHA-256 token_hash (never plaintext token)
  const expectedHash1 = await security.sha256(rawToken1);
  const dbRows1 = (
    await db.prepare("SELECT * FROM partner_password_resets WHERE partner_id = ?").bind(partnerId).all()
  ).results;
  assert.equal(dbRows1.length, 1);
  assert.equal(dbRows1[0].token_hash, expectedHash1);
  assert.notEqual(dbRows1[0].token_hash, rawToken1);
  assert.equal(JSON.stringify(dbRows1[0]).includes(rawToken1), false);
  assert.equal(dbRows1[0].used_at, null);
  assert.ok(dbRows1[0].requested_ip_hash && dbRows1[0].requested_ip_hash.length === 64);

  // Requesting a second reset invalidates the first unused token
  const forgotRes2 = await forgotRoute.POST(
    jsonReq("/api/partner-hub/auth/forgot-password", "POST", { account: "manager@andamansunset.test" }, { ip: "198.51.100.11" }),
  );
  assert.equal(forgotRes2.status, 200);
  const resetMails2 = globalThis.__phCompSentEmails.filter((e) => e.tag === `partner-hub-reset-${partnerId}`);
  assert.equal(resetMails2.length, 2);
  const rawToken2 = /\/partner\/reset-password\?token=([A-Za-z0-9_-]{32,128})$/.exec(resetMails2[1].link)?.[1];
  assert.ok(rawToken2 && rawToken2 !== rawToken1);

  // First token is now invalidated and rejected
  const staleRes = await resetRoute.POST(
    jsonReq("/api/partner-hub/auth/reset-password", "POST", { token: rawToken1, newPassword }, { ip: "198.51.100.12" }),
  );
  assert.equal(staleRes.status, 400);
  assert.equal((await staleRes.json()).error, "This reset link is invalid or has expired. Please request a new one.");

  // Complete reset with the latest valid token
  const resetRes = await resetRoute.POST(
    jsonReq("/api/partner-hub/auth/reset-password", "POST", { token: rawToken2, newPassword }, { ip: "198.51.100.12" }),
  );
  assert.equal(resetRes.status, 200);
  assert.equal(resetRes.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await resetRes.json(), { ok: true });

  // All prior partner_sessions must now be revoked (401)
  assert.equal((await meRoute.GET(jsonReq("/api/partner-hub/me", "GET", undefined, { cookie: cookie1 }))).status, 401);
  assert.equal((await meRoute.GET(jsonReq("/api/partner-hub/me", "GET", undefined, { cookie: cookie2 }))).status, 401);

  // Audit entry recorded without secrets
  const resetAudit = await db
    .prepare("SELECT actor_type, actor_id, changes_json FROM partner_profile_audit WHERE partner_id = ? ORDER BY created_at DESC LIMIT 1")
    .bind(partnerId)
    .first();
  assert.equal(resetAudit.actor_type, "partner");
  assert.equal(resetAudit.actor_id, partnerId);
  assert.equal(JSON.parse(resetAudit.changes_json).passwordResetViaEmail, true);
  assert.equal(resetAudit.changes_json.includes(newPassword), false);
  assert.equal(resetAudit.changes_json.includes(rawToken2), false);

  // Old password fails sign-in (401); new password succeeds (200)
  const oldLogin = await signInRoute.POST(
    jsonReq("/api/partner-hub/auth/sign-in", "POST", { account: "andaman.sunset", password: oldPassword }),
  );
  assert.equal(oldLogin.status, 401);

  const newLogin = await signInRoute.POST(
    jsonReq("/api/partner-hub/auth/sign-in", "POST", { account: "andaman.sunset", password: newPassword }),
  );
  assert.equal(newLogin.status, 200);
});

test("5. Password reset security edge cases: anti-enumeration, expired, reused, concurrent double-submit, and short password", async () => {
  globalThis.__phCompSentEmails = [];

  await seedPartner({
    id: "ph-pending-1",
    businessName: "Pending Hotel",
    email: "pending@hotel.test",
    status: "pending",
    referralCode: "WD-PEND01",
  });
  await seedPartner({
    id: "ph-paused-1",
    businessName: "Paused Hotel",
    email: "paused@hotel.test",
    status: "paused",
    referralCode: "WD-PAUS01",
  });
  await seedPartner({
    id: "ph-declined-1",
    businessName: "Declined Hotel",
    email: "declined@hotel.test",
    status: "declined",
    referralCode: "WD-DECL01",
  });
  await seedPartner({
    id: "ph-sec-approved-1",
    businessName: "Security Edge Resort",
    email: "sec@resort.test",
    status: "approved",
    referralCode: "WD-SEC001",
    username: "sec.resort",
    password: "InitialPassword#1",
  });

  // Anti-enumeration: unknown, pending, paused, declined all return identical 200 with zero emails & zero DB rows
  const expectedBody = {
    ok: true,
    message: "If an approved Partner Hub account matches those details, we've sent a password reset link.",
  };
  for (const [idx, account] of [
    "nobody@unknown.invalid",
    "pending@hotel.test",
    "paused@hotel.test",
    "declined@hotel.test",
  ].entries()) {
    const res = await forgotRoute.POST(
      jsonReq("/api/partner-hub/auth/forgot-password", "POST", { account }, { ip: `198.51.100.${20 + idx}` }),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), expectedBody);
  }
  assert.equal(globalThis.__phCompSentEmails.length, 0, "no email may be sent for unknown/non-approved accounts");

  // Issue a real reset token for approved partner
  const reqRes = await forgotRoute.POST(
    jsonReq("/api/partner-hub/auth/forgot-password", "POST", { account: "sec@resort.test" }, { ip: "198.51.100.30" }),
  );
  assert.equal(reqRes.status, 200);
  const tokenA = /token=([A-Za-z0-9_-]{32,128})$/.exec(globalThis.__phCompSentEmails[0].link)?.[1];
  assert.ok(tokenA);

  // Short password rejected with 400 and does NOT consume the valid token
  const shortPwRes = await resetRoute.POST(
    jsonReq("/api/partner-hub/auth/reset-password", "POST", { token: tokenA, newPassword: "short" }, { ip: "198.51.100.31" }),
  );
  assert.equal(shortPwRes.status, 400);
  const shortPwBody = await shortPwRes.json();
  assert.match(shortPwBody.error, /at least 8 characters/i);

  // Concurrent double-submit with the exact same valid token -> strictly ONE succeeds (200), ONE fails (400)
  const [race1, race2] = await Promise.all([
    resetRoute.POST(
      jsonReq("/api/partner-hub/auth/reset-password", "POST", { token: tokenA, newPassword: "ConcurrentPass#1" }, { ip: "198.51.100.32" }),
    ),
    resetRoute.POST(
      jsonReq("/api/partner-hub/auth/reset-password", "POST", { token: tokenA, newPassword: "ConcurrentPass#2" }, { ip: "198.51.100.33" }),
    ),
  ]);
  const statuses = [race1.status, race2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 400], "concurrent double-submit must succeed at most once");

  // Reusing the already-consumed token fails with generic 400
  const reuseRes = await resetRoute.POST(
    jsonReq("/api/partner-hub/auth/reset-password", "POST", { token: tokenA, newPassword: "ReuseAttempt#1" }, { ip: "198.51.100.34" }),
  );
  assert.equal(reuseRes.status, 400);
  assert.equal((await reuseRes.json()).error, "This reset link is invalid or has expired. Please request a new one.");

  // Expired token rejected with generic 400
  const reqRes2 = await forgotRoute.POST(
    jsonReq("/api/partner-hub/auth/forgot-password", "POST", { account: "sec@resort.test" }, { ip: "198.51.100.35" }),
  );
  assert.equal(reqRes2.status, 200);
  const tokenExpired = /token=([A-Za-z0-9_-]{32,128})$/.exec(globalThis.__phCompSentEmails[1].link)?.[1];
  assert.ok(tokenExpired);
  const expiredHash = await security.sha256(tokenExpired);
  const pastIso = new Date(Date.now() - 60_000).toISOString();
  await db
    .prepare("UPDATE partner_password_resets SET expires_at = ? WHERE token_hash = ?")
    .bind(pastIso, expiredHash)
    .run();

  const expiredRes = await resetRoute.POST(
    jsonReq("/api/partner-hub/auth/reset-password", "POST", { token: tokenExpired, newPassword: "ExpiredAttempt#1" }, { ip: "198.51.100.36" }),
  );
  assert.equal(expiredRes.status, 400);
  assert.equal((await expiredRes.json()).error, "This reset link is invalid or has expired. Please request a new one.");

  // Malformed/unknown token rejected with identical generic 400
  const unknownTokRes = await resetRoute.POST(
    jsonReq("/api/partner-hub/auth/reset-password", "POST", { token: "not-a-valid-token", newPassword: "ValidPassword#99" }, { ip: "198.51.100.37" }),
  );
  assert.equal(unknownTokRes.status, 400);
  assert.equal((await unknownTokRes.json()).error, "This reset link is invalid or has expired. Please request a new one.");
});
