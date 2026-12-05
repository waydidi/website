import assert from "node:assert/strict";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});

after(async () => vite.close());

const {
  partnerApplySchema,
  partnerSettingsPatchSchema,
  partnerBookingsQuerySchema,
  partnerHistoryQuerySchema,
  partnerCommissionQuerySchema,
  partnerCommissionState,
  partnerCommissionPayoutStatus,
  summarizePartnerCommissions,
  computePartnerCommissionMinor,
  effectivePartnerCommissionMinor,
  maskEmail,
  maskPhone,
  formatZodError,
} = await vite.ssrLoadModule("/lib/partner-hub-rules.ts");

test("partnerSettingsPatchSchema accepts valid allowlisted fields", () => {
  const full = partnerSettingsPatchSchema.safeParse({
    address: "123 Sukhumvit Rd, Watthana, Bangkok 10110",
    phone: "+66 81-234-5678",
    category: "hotel",
  });
  assert.equal(full.success, true);

  const partial = partnerSettingsPatchSchema.safeParse({ category: "store" });
  assert.equal(partial.success, true);
});

test("partnerSettingsPatchSchema rejects extra/immutable fields (mass assignment)", () => {
  for (const forbidden of [
    { address: "123 Beach Rd, Phuket", status: "approved" },
    { phone: "+66 81 234 5678", commissionPercent: 50 },
    { category: "hotel", discountPercent: 25 },
    { category: "store", partnerId: "other-partner-id" },
    { category: "hotel", email: "hacked@example.com" },
    { category: "hotel", id: "fake-id" },
  ]) {
    const res = partnerSettingsPatchSchema.safeParse(forbidden);
    assert.equal(res.success, false, `Expected rejection for ${JSON.stringify(forbidden)}`);
  }
});

test("partnerSettingsPatchSchema rejects invalid category, empty payload, and HTML", () => {
  assert.equal(partnerSettingsPatchSchema.safeParse({ category: "Hotel" }).success, false);
  assert.equal(partnerSettingsPatchSchema.safeParse({ category: "agency" }).success, false);
  assert.equal(partnerSettingsPatchSchema.safeParse({}).success, false);
  assert.equal(
    partnerSettingsPatchSchema.safeParse({ address: "<script>alert(1)</script>" }).success,
    false,
  );
  assert.equal(partnerSettingsPatchSchema.safeParse({ phone: "123" }).success, false);
});

test("partnerApplySchema validates onboarding payload and rejects honeypot/extra keys", () => {
  const valid = partnerApplySchema.safeParse({
    businessName: "Siam Boutique Hotel",
    contactName: "Niran S.",
    email: "  Desk@SiamHotel.co.th ",
    phone: "+66 2 123 4567",
    address: "88 Rama I Rd, Pathum Wan, Bangkok",
    category: "hotel",
    agree: true,
    company: "",
  });
  assert.equal(valid.success, true);
  assert.equal(valid.data.email, "desk@siamhotel.co.th");

  // Honeypot filled
  assert.equal(
    partnerApplySchema.safeParse({
      businessName: "Bot Co",
      contactName: "Bot",
      email: "bot@example.com",
      phone: "+66 81 111 2222",
      address: "123 Main St, Bangkok",
      category: "store",
      agree: true,
      company: "Spam LLC",
    }).success,
    false,
  );

  // Attempting to self-approve or inject commission rate
  assert.equal(
    partnerApplySchema.safeParse({
      businessName: "Siam Store",
      contactName: "Somchai",
      email: "shop@example.com",
      phone: "+66 81 111 2222",
      address: "123 Main St, Bangkok",
      category: "store",
      agree: true,
      status: "approved",
    }).success,
    false,
  );
});

test("commission rules enforce integer satang, 0 on cancelled, and no self-dealing", () => {
  assert.equal(partnerCommissionState("completed"), "earned");
  assert.equal(partnerCommissionState("cancelled"), "cancelled");
  assert.equal(partnerCommissionState("no_show"), "cancelled");
  assert.equal(partnerCommissionState("binned"), "cancelled");
  assert.equal(partnerCommissionState("confirmed"), "pending");

  // 1500 THB * 8% = 120 THB = 12000 satang
  assert.equal(
    computePartnerCommissionMinor({
      totalThb: 1500,
      commissionPercent: 8,
      bookingStatus: "completed",
      partnerEmail: "desk@hotel.com",
      customerEmail: "guest@gmail.com",
    }),
    12_000,
  );

  // Cancelled always yields 0
  assert.equal(
    computePartnerCommissionMinor({
      totalThb: 1500,
      commissionPercent: 8,
      bookingStatus: "cancelled",
      partnerEmail: "desk@hotel.com",
      customerEmail: "guest@gmail.com",
    }),
    0,
  );

  // Self-dealing (case-insensitive) always yields 0
  assert.equal(
    computePartnerCommissionMinor({
      totalThb: 1500,
      commissionPercent: 8,
      bookingStatus: "completed",
      partnerEmail: "desk@hotel.com",
      customerEmail: " DESK@HOTEL.COM ",
    }),
    0,
  );

  // Stored commission is zeroed on cancelled or self-dealing
  assert.equal(
    effectivePartnerCommissionMinor({
      storedCommissionMinor: 12_000,
      bookingStatus: "cancelled",
      partnerEmail: "desk@hotel.com",
      customerEmail: "guest@gmail.com",
    }),
    0,
  );
  assert.equal(
    effectivePartnerCommissionMinor({
      storedCommissionMinor: 12_000,
      bookingStatus: "completed",
      partnerEmail: "desk@hotel.com",
      customerEmail: "desk@hotel.com",
    }),
    0,
  );
  assert.equal(
    effectivePartnerCommissionMinor({
      storedCommissionMinor: 12_000,
      bookingStatus: "completed",
      partnerEmail: "desk@hotel.com",
      customerEmail: "guest@gmail.com",
    }),
    12_000,
  );
});

test("PDPA masking hides raw email local part and phone prefix", () => {
  assert.equal(maskEmail("alice@example.com"), "a***@example.com");
  assert.equal(maskEmail("not-an-email"), null);
  assert.equal(maskPhone("+66 81-234-5678"), "***5678");
  assert.equal(maskPhone("12"), null);
});

test("query schemas and Zod error formatting enforce bounds", () => {
  const bq = partnerBookingsQuerySchema.parse({});
  assert.equal(bq.status, "all");
  assert.equal(bq.limit, 50);
  assert.equal(bq.offset, 0);

  assert.equal(partnerBookingsQuerySchema.safeParse({ limit: 500 }).success, false);
  assert.equal(partnerHistoryQuerySchema.safeParse({ offset: -1 }).success, false);

  const cq = partnerCommissionQuerySchema.parse({});
  assert.equal(cq.status, "all");
  assert.equal(cq.limit, 50);
  assert.equal(cq.offset, 0);
  assert.equal(partnerCommissionQuerySchema.safeParse({ status: "awaiting_payout" }).success, true);
  assert.equal(partnerCommissionQuerySchema.safeParse({ status: "invalid_status" }).success, false);

  const bad = partnerSettingsPatchSchema.safeParse({ category: "invalid" });
  assert.equal(bad.success, false);
  const formatted = formatZodError(bad.error);
  assert.equal(typeof formatted.error, "string");
  assert.ok(formatted.fieldErrors.category);
});

test("commission payout status and ledger summary totals aggregate satang accurately", () => {
  assert.equal(partnerCommissionPayoutStatus("completed", "2026-12-01T04:00:00.000Z"), "paid");
  assert.equal(partnerCommissionPayoutStatus("completed", null), "awaiting_payout");
  assert.equal(partnerCommissionPayoutStatus("confirmed", null), "pending");
  assert.equal(partnerCommissionPayoutStatus("pending_payment", null), "pending");
  assert.equal(partnerCommissionPayoutStatus("cancelled", null), "cancelled");
  assert.equal(partnerCommissionPayoutStatus("cancelled", "2026-12-01T04:00:00.000Z"), "cancelled");

  const summary = summarizePartnerCommissions([
    { commissionMinor: 22_800, payoutStatus: "paid" },
    { commissionMinor: 36_000, payoutStatus: "paid" },
    { commissionMinor: 17_600, payoutStatus: "awaiting_payout" },
    { commissionMinor: 30_400, payoutStatus: "awaiting_payout" },
    { commissionMinor: 12_800, payoutStatus: "pending" },
    { commissionMinor: 0, payoutStatus: "cancelled" },
  ]);

  assert.equal(summary.totalEarnedMinor, 106_800);
  assert.equal(summary.paidOutMinor, 58_800);
  assert.equal(summary.awaitingPayoutMinor, 48_000);
  assert.equal(summary.pendingMinor, 12_800);
  assert.equal(summary.earnedCount, 4);
  assert.equal(summary.paidCount, 2);
  assert.equal(summary.awaitingPayoutCount, 2);
  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.cancelledCount, 1);
});
