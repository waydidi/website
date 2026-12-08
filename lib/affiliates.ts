import { env } from "cloudflare:workers";
import { commissionState } from "@/lib/storefront";
import { tripSecretHmacHex } from "@/lib/trip-secret";
import { executeOwnerPayoutBatch } from "@/lib/modules/finance/ledger";
import { KIT_DEFAULT_PRICES } from "@/lib/partner-kit";
import { getPayoutProfile, getPayoutProfilesMap, toPayoutSummary, type PayoutSummaryDto } from "@/lib/payout-profiles";
import {
  sendPartnerBookingAttributedEmail,
  sendPartnerPayoutSettledEmail,
  sendPartnerTierUpgradeEmail,
} from "@/lib/affiliate-emails";
import type { SecurityDatabase } from "@/lib/worker-db";
import {
  ANALYTICS_RANGES,
  DEFAULT_COMMISSION,
  DEFAULT_DISCOUNT,
  DEFAULT_MIN_PAYOUT_THB,
  MIN_PAYOUT_MAX_THB,
  MIN_PAYOUT_MIN_THB,
  PAYOUT_HOLD_DAYS,
  PAYOUT_METHODS,
  REF_COOKIE,
  REF_DAYS,
  REF_SUB_COOKIE,
  TIERS,
  WHT_ENTITY_TYPES,
  affiliateCommission,
  affiliateDiscount,
  allocatePayoutItemsWithClawbacks,
  analyticsRangeDays,
  bangkokDaysAgo,
  bangkokMonthStart,
  bangkokMonthStartUtcIso,
  bangkokNowIso,
  bangkokToday,
  buildCandidateSlugAndCode,
  canAdminEditAffiliateTransition,
  cleanCode,
  cleanSlug,
  computeAnalyticsKpis,
  computeRefundClawbackThb,
  csvEscapeCell,
  defaultWhtBpsForEntity,
  effectiveRate,
  extractRefFromText,
  isBookingPastHold,
  isBotUserAgent,
  isDashboardAccessibleStatus,
  isPrefetchRequest,
  isSelfReferralMatch,
  isSlug,
  maskSecretTail,
  normalizeEmailForSelfReferral,
  normalizeRefKey,
  normalizeRefParam,
  normalizeSubId,
  normalizeThaiTaxId,
  parseAnalyticsRange,
  parseStatementMonth,
  payoutHoldCutoffDate,
  resolveSubIdFromUrl,
  shortPlaceLabel,
  shouldAutoApplyLinkDiscount,
  shouldDropPassiveLinkForReferral,
  shouldSkipPassiveStorefront,
  subIdFromRequest,
  tierFor,
  validatePostbackUrl,
  type AnalyticsKpis,
  type AnalyticsRange,
  type PayoutMethod,
  type WhtEntityType,
} from "@/lib/affiliate-rules";

export {
  ANALYTICS_RANGES,
  DEFAULT_COMMISSION,
  DEFAULT_DISCOUNT,
  DEFAULT_MIN_PAYOUT_THB,
  MIN_PAYOUT_MAX_THB,
  MIN_PAYOUT_MIN_THB,
  PAYOUT_HOLD_DAYS,
  PAYOUT_METHODS,
  REF_COOKIE,
  REF_DAYS,
  REF_SUB_COOKIE,
  TIERS,
  WHT_ENTITY_TYPES,
  affiliateCommission,
  affiliateDiscount,
  allocatePayoutItemsWithClawbacks,
  analyticsRangeDays,
  bangkokDaysAgo,
  bangkokMonthStart,
  bangkokMonthStartUtcIso,
  bangkokNowIso,
  bangkokToday,
  buildCandidateSlugAndCode,
  canAdminEditAffiliateTransition,
  cleanCode,
  cleanSlug,
  computeAnalyticsKpis,
  computeRefundClawbackThb,
  csvEscapeCell,
  defaultWhtBpsForEntity,
  effectiveRate,
  extractRefFromText,
  isBookingPastHold,
  isBotUserAgent,
  isDashboardAccessibleStatus,
  isPrefetchRequest,
  isSelfReferralMatch,
  isSlug,
  maskSecretTail,
  normalizeEmailForSelfReferral,
  normalizeRefKey,
  normalizeRefParam,
  normalizeSubId,
  normalizeThaiTaxId,
  parseAnalyticsRange,
  parseStatementMonth,
  payoutHoldCutoffDate,
  resolveSubIdFromUrl,
  shortPlaceLabel,
  shouldAutoApplyLinkDiscount,
  shouldDropPassiveLinkForReferral,
  shouldSkipPassiveStorefront,
  subIdFromRequest,
  tierFor,
  validatePostbackUrl,
  type AnalyticsKpis,
  type AnalyticsRange,
  type PayoutMethod,
  type WhtEntityType,
};

// Affiliates: partners (bloggers, hotels, guides) who send customers with their own link
// (waydidi.com/?ref=mint, remembered for 30 days) or code (MINT5, gives the customer a discount).
// They earn a commission on the net vehicle fare the customer pays, once the ride is completed.

export type Affiliate = {
  id: string;
  slug: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  kind: string;
  commission_percent: number;
  discount_percent: number;
  status: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  link_version?: number;
  website?: string | null;
  audience?: string | null;
  pitch?: string | null;
  decided_at?: string | null;
  decided_by?: string | null;
  tier_notified?: string | null;
  auto_apply_discount?: number;
  postback_url?: string | null;
  postback_secret_enc?: string | null;
  postback_secret_last4?: string | null;
};

export type AffiliateAdjustment = {
  id: string;
  affiliate_id: string;
  booking_reference: string | null;
  amount_thb: number;
  reason: string;
  dedupe_key: string | null;
  settled_payout_id: string | null;
  settled_at: string | null;
  created_at: string;
};

const db = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;

const CANCELLED_STATUSES_SQL = "'cancelled','no_show','binned','expired','refunded','payment_failed'";

const readyByDb = new WeakMap<object, Promise<unknown>>();

// Tables are created on first use (CREATE … IF NOT EXISTS), so the feature works even before
// migrations (0096, 0149, 0150) run on prod D1.
export function ensureAffiliateTables(database: SecurityDatabase = db()) {
  const existing = readyByDb.get(database as unknown as object);
  if (existing) return existing;
  const p = (async () => {
    for (const sql of [
      "CREATE TABLE IF NOT EXISTS affiliates (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, email TEXT, phone TEXT, kind TEXT NOT NULL DEFAULT 'creator', commission_percent REAL NOT NULL DEFAULT 8, discount_percent REAL NOT NULL DEFAULT 5, status TEXT NOT NULL DEFAULT 'active', notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
      "CREATE TABLE IF NOT EXISTS affiliate_clicks (affiliate_id TEXT NOT NULL, day TEXT NOT NULL, clicks INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (affiliate_id, day))",
      "CREATE TABLE IF NOT EXISTS affiliate_subid_clicks (affiliate_id TEXT NOT NULL, day TEXT NOT NULL, sub_id TEXT NOT NULL, clicks INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (affiliate_id, day, sub_id))",
      "CREATE INDEX IF NOT EXISTS idx_affiliate_subid_clicks_aff ON affiliate_subid_clicks(affiliate_id, day)",
      "CREATE TABLE IF NOT EXISTS booking_affiliates (booking_reference TEXT PRIMARY KEY, affiliate_id TEXT NOT NULL, via TEXT NOT NULL, fare_before_discount INTEGER NOT NULL, discount INTEGER NOT NULL DEFAULT 0, commission_percent REAL NOT NULL, commission INTEGER NOT NULL, paid_at TEXT, created_at TEXT NOT NULL)",
      "CREATE INDEX IF NOT EXISTS idx_booking_affiliates_affiliate ON booking_affiliates(affiliate_id)",
      `CREATE TABLE IF NOT EXISTS affiliate_adjustments (
        id TEXT PRIMARY KEY,
        affiliate_id TEXT NOT NULL,
        booking_reference TEXT,
        amount_thb INTEGER NOT NULL,
        reason TEXT NOT NULL,
        dedupe_key TEXT UNIQUE,
        settled_payout_id TEXT,
        settled_at TEXT,
        created_at TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS idx_affiliate_adjustments_aff ON affiliate_adjustments(affiliate_id, settled_payout_id)",
      `CREATE TABLE IF NOT EXISTS affiliate_postback_deliveries (
        id TEXT PRIMARY KEY,
        affiliate_id TEXT NOT NULL,
        event TEXT NOT NULL,
        booking_reference TEXT,
        url TEXT NOT NULL,
        status_code INTEGER,
        ok INTEGER NOT NULL DEFAULT 0,
        error TEXT,
        duration_ms INTEGER,
        created_at TEXT NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS idx_affiliate_postback_deliveries_aff ON affiliate_postback_deliveries(affiliate_id, created_at)",
    ]) {
      await database.prepare(sql).run();
    }
    // Safe idempotent column additions across 0096 -> 0149 -> 0150 -> 0151.
    for (const col of [
      "link_version INTEGER NOT NULL DEFAULT 0",
      "website TEXT",
      "audience TEXT",
      "pitch TEXT",
      "decided_at TEXT",
      "decided_by TEXT",
      "tier_notified TEXT",
      "auto_apply_discount INTEGER NOT NULL DEFAULT 0",
      "postback_url TEXT",
      "postback_secret_enc TEXT",
      "postback_secret_last4 TEXT",
    ]) {
      await database.prepare(`ALTER TABLE affiliates ADD COLUMN ${col}`).run().catch(() => undefined);
    }
    await database.prepare("ALTER TABLE booking_affiliates ADD COLUMN payout_id TEXT").run().catch(() => undefined);
    await database.prepare("ALTER TABLE booking_affiliates ADD COLUMN sub_id TEXT").run().catch(() => undefined);
  })().catch((e) => {
    readyByDb.delete(database as unknown as object);
    throw e;
  });
  readyByDb.set(database as unknown as object, p);
  return p;
}

export async function affiliateBySlug(slug: string, database: SecurityDatabase = db()) {
  const normalized = normalizeRefParam(slug);
  if (!normalized || !isSlug(normalized)) return null;
  await ensureAffiliateTables(database).catch(() => undefined);
  return database
    .prepare("SELECT * FROM affiliates WHERE slug=? AND status='active'")
    .bind(normalized)
    .first<Affiliate>()
    .catch(() => null);
}

export async function affiliateByCode(code: string, database: SecurityDatabase = db()) {
  const c = cleanCode(code);
  if (c.length < 3) return null;
  await ensureAffiliateTables(database).catch(() => undefined);
  return database
    .prepare("SELECT * FROM affiliates WHERE code=? AND status='active'")
    .bind(c)
    .first<Affiliate>()
    .catch(() => null);
}

/** One more click on a partner link (counted per Bangkok calendar day, plus optional SubID breakdown). */
export async function countClick(
  slug: string,
  subIdOrDatabase?: string | null | SecurityDatabase,
  databaseArg?: SecurityDatabase,
) {
  const isDbArg =
    subIdOrDatabase !== null &&
    typeof subIdOrDatabase === "object" &&
    "prepare" in subIdOrDatabase;
  const database: SecurityDatabase = isDbArg ? (subIdOrDatabase as SecurityDatabase) : (databaseArg ?? db());
  const subId = isDbArg ? null : normalizeSubId(subIdOrDatabase as string | null | undefined);

  const a = await affiliateBySlug(slug, database);
  if (!a) return false;
  const day = bangkokToday();
  const stmts = [
    database
      .prepare("INSERT INTO affiliate_clicks(affiliate_id,day,clicks) VALUES(?,?,1) ON CONFLICT(affiliate_id,day) DO UPDATE SET clicks=clicks+1")
      .bind(a.id, day),
    ...(subId
      ? [
          database
            .prepare(
              "INSERT INTO affiliate_subid_clicks(affiliate_id,day,sub_id,clicks) VALUES(?,?,?,1) ON CONFLICT(affiliate_id,day,sub_id) DO UPDATE SET clicks=clicks+1",
            )
            .bind(a.id, day, subId),
        ]
      : []),
  ];
  await database.batch(stmts);
  return true;
}

export async function completedRides(affiliateId: string, database: SecurityDatabase = db()) {
  const r = await database
    .prepare("SELECT COUNT(*) n FROM booking_affiliates ba JOIN bookings b ON b.reference=ba.booking_reference WHERE ba.affiliate_id=? AND b.status='completed'")
    .bind(affiliateId)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

/** Read the remembered partner from the request's cookie (case-normalized). */
export function refFromRequest(request: Request) {
  const m = (request.headers.get("cookie") ?? "").match(/(?:^|;\s*)wd_ref=([A-Za-z0-9-]{2,41})/);
  return m ? normalizeRefParam(m[1]) : null;
}

/** A partner can't earn on their own bookings (checks Gmail dot/+alias normalization, phone tail, and signed-in account email). */
export function isSelfReferral(
  a: Pick<Affiliate, "email" | "phone">,
  email?: string | null,
  phone?: string | null,
  accountEmail?: string | null,
) {
  return isSelfReferralMatch(a, { email, phone, accountEmail });
}

/** The partner's commission row for a booking, ready to save in the same batch as the booking itself. */
export async function affiliateLinkStatement(
  input: {
    reference: string;
    affiliate: Affiliate;
    via: "link" | "code" | "chat";
    fare: number;
    discount: number;
    subId?: string | null;
  },
  database: SecurityDatabase = db(),
) {
  await ensureAffiliateTables(database);
  // The rate when the booking is made (own rate + tier bonus) stays with the booking.
  const rate = effectiveRate(input.affiliate, await completedRides(input.affiliate.id, database).catch(() => 0));
  const netFare = Math.max(0, input.fare - input.discount);
  const commission = affiliateCommission(netFare, rate);
  const subId = normalizeSubId(input.subId);
  return database
    .prepare(
      "INSERT INTO booking_affiliates(booking_reference,affiliate_id,via,fare_before_discount,discount,commission_percent,commission,sub_id,created_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(booking_reference) DO NOTHING",
    )
    .bind(input.reference, input.affiliate.id, input.via, input.fare, input.discount, rate, commission, subId, new Date().toISOString());
}

export async function linkBooking(
  input: Parameters<typeof affiliateLinkStatement>[0],
  database: SecurityDatabase = db(),
) {
  await (await affiliateLinkStatement(input, database)).run();
}

/**
 * Resolve & persist affiliate or approved Partner Hub attribution for external channels
 * (WhatsApp, website chat payment links, CRM quotes). Idempotent via ON CONFLICT DO NOTHING,
 * enforces self-referral checks, and fires zero-PII booking attribution email.
 */
export async function attributeExternalBooking(
  input: {
    reference: string;
    refSlug?: string | null;
    subId?: string | null;
    via?: "chat" | "link";
    fareThb: number;
    customerEmail?: string | null;
    customerPhone?: string | null;
    accountEmail?: string | null;
    pickup: string;
    dropoff: string;
    pickupDate: string;
  },
  database: SecurityDatabase = db(),
): Promise<{ attributed: false } | { attributed: true; target: "affiliate" | "partner_hub"; partnerId: string; commissionThb: number }> {
  const normalizedRef = normalizeRefParam(input.refSlug);
  if (!normalizedRef || !Number.isFinite(input.fareThb) || input.fareThb <= 0) {
    return { attributed: false };
  }
  const subId = normalizeSubId(input.subId);
  const via = input.via ?? "chat";

  const aff = await affiliateBySlug(normalizedRef, database);
  if (aff) {
    if (isSelfReferral(aff, input.customerEmail, input.customerPhone, input.accountEmail)) {
      return { attributed: false };
    }
    const rate = effectiveRate(aff, await completedRides(aff.id, database).catch(() => 0));
    const commissionThb = affiliateCommission(input.fareThb, rate);
    const stmt = await affiliateLinkStatement(
      { reference: input.reference, affiliate: aff, via, fare: Math.round(input.fareThb), discount: 0, subId },
      database,
    );
    const res = (await stmt.run().catch(() => ({ meta: { changes: 0 } }))) as { meta?: { changes?: number } };
    if ((res.meta?.changes ?? 0) > 0) {
      await sendPartnerBookingAttributedEmail({
        email: aff.email,
        partnerName: aff.name,
        partnerId: aff.id,
        linkVersion: aff.link_version ?? 0,
        reference: input.reference,
        pickup: input.pickup,
        dropoff: input.dropoff,
        pickupDate: input.pickupDate,
        estimatedCommissionThb: commissionThb,
        via,
        subId,
      }).catch(() => undefined);
      await import("@/lib/affiliate-postbacks")
        .then((m) => m.notifyAffiliatePostbackForBooking(input.reference, "booking_created", { database }))
        .catch(() => undefined);
    }
    return { attributed: true, target: "affiliate", partnerId: aff.id, commissionThb };
  }

  const partnerHub = await import("@/lib/partner-hub").catch(() => null);
  if (!partnerHub) return { attributed: false };
  const hubPartner = await partnerHub.approvedPartnerByRef(normalizedRef).catch(() => null);
  if (!hubPartner) return { attributed: false };
  if (partnerHub.isPartnerSelfReferral(hubPartner, input.customerEmail, input.customerPhone, input.accountEmail)) {
    return { attributed: false };
  }
  const stmt = await partnerHub.partnerBookingStatement({
    reference: input.reference,
    partner: hubPartner,
    via: "portal",
    netVehicleFareThb: Math.round(input.fareThb),
    subId,
  });
  const res = (await stmt.run().catch(() => ({ meta: { changes: 0 } }))) as { meta?: { changes?: number } };
  const commissionThb = affiliateCommission(Math.round(input.fareThb), hubPartner.commissionPercent);
  if ((res.meta?.changes ?? 0) > 0) {
    await sendPartnerBookingAttributedEmail({
      email: hubPartner.email,
      partnerName: hubPartner.businessName,
      reference: input.reference,
      pickup: input.pickup,
      dropoff: input.dropoff,
      pickupDate: input.pickupDate,
      estimatedCommissionThb: commissionThb,
      via,
      subId,
    }).catch(() => undefined);
  }
  return { attributed: true, target: "partner_hub", partnerId: hubPartner.id, commissionThb };
}

/**
 * Check whether completing a booking pushed its affiliate into Silver (10) or Gold (30) tier,
 * atomically claiming `affiliates.tier_notified` so the upgrade email sends strictly once per tier.
 */
export async function checkAndNotifyTierUpgrade(
  bookingReference: string,
  database: SecurityDatabase = db(),
): Promise<{ upgraded: false } | { upgraded: true; tierId: string; tierName: string; emailed: boolean }> {
  await ensureAffiliateTables(database).catch(() => undefined);
  const link = await database
    .prepare("SELECT affiliate_id FROM booking_affiliates WHERE booking_reference = ?")
    .bind(bookingReference)
    .first<{ affiliate_id: string }>()
    .catch(() => null);
  if (!link) return { upgraded: false };

  const a = await database
    .prepare("SELECT * FROM affiliates WHERE id = ? AND status = 'active'")
    .bind(link.affiliate_id)
    .first<Affiliate>()
    .catch(() => null);
  if (!a) return { upgraded: false };

  const done = await completedRides(a.id, database).catch(() => 0);
  const { tier } = tierFor(done);
  if (tier.id !== "silver" && tier.id !== "gold") return { upgraded: false };

  const now = new Date().toISOString();
  const claim = (await database
    .prepare(
      `UPDATE affiliates
       SET tier_notified = ?, updated_at = ?
       WHERE id = ?
         AND COALESCE(tier_notified, '') <> ?
         AND (? = 'gold' OR COALESCE(tier_notified, '') <> 'gold')`,
    )
    .bind(tier.id, now, a.id, tier.id, tier.id)
    .run()
    .catch(() => ({ meta: { changes: 0 } }))) as { meta?: { changes?: number } };

  if ((claim.meta?.changes ?? 0) !== 1) return { upgraded: false };

  const emailed = await sendPartnerTierUpgradeEmail(a, {
    tierId: tier.id,
    tierName: tier.name,
    newRatePercent: effectiveRate(a, done),
    completedRides: done,
  }).catch(() => false);

  return { upgraded: true, tierId: tier.id, tierName: tier.name, emailed };
}

export type AffiliateSummary = Affiliate & {
  clicks30: number;
  bookings: number;
  sales: number;
  pending: number;
  earned: number;
  paid: number;
  adjustments: number;
  readyToPay: number;
  inHold: number;
  minPayoutThb: number;
  meetsThreshold: boolean;
  payoutSummary: PayoutSummaryDto | null;
  completed: number;
  tier: string;
  rate: number;
};

/** Every partner with clicks (30 Bangkok days), bookings, sales, adjustments, hold buckets, payout summary, and commission. */
export async function affiliateSummaries(database: SecurityDatabase = db()): Promise<AffiliateSummary[]> {
  await ensureAffiliateTables(database);
  const since = bangkokDaysAgo(30);
  const holdCutoff = payoutHoldCutoffDate();
  const [list, clicks, rows, adjs, profilesMap] = await Promise.all([
    database.prepare("SELECT * FROM affiliates ORDER BY created_at DESC").all<Affiliate>(),
    database
      .prepare("SELECT affiliate_id,SUM(clicks) n FROM affiliate_clicks WHERE day>=? GROUP BY affiliate_id")
      .bind(since)
      .all<{ affiliate_id: string; n: number }>(),
    database
      .prepare(
        "SELECT ba.affiliate_id,ba.commission,ba.fare_before_discount-ba.discount sale,ba.paid_at,b.status,b.pickup_date FROM booking_affiliates ba JOIN bookings b ON b.reference=ba.booking_reference",
      )
      .all<{ affiliate_id: string; commission: number; sale: number; paid_at: string | null; status: string; pickup_date: string }>(),
    database
      .prepare("SELECT affiliate_id, COALESCE(SUM(amount_thb), 0) AS open_adj FROM affiliate_adjustments WHERE settled_payout_id IS NULL GROUP BY affiliate_id")
      .all<{ affiliate_id: string; open_adj: number }>(),
    getPayoutProfilesMap("affiliate", database),
  ]);
  const clickMap = new Map(clicks.results.map((c) => [c.affiliate_id, c.n]));
  const adjMap = new Map(adjs.results.map((a) => [a.affiliate_id, Number(a.open_adj ?? 0)]));
  return list.results.map((a) => {
    const allMine = rows.results.filter((r) => r.affiliate_id === a.id && r.status !== "pending_payment");
    const live = allMine.filter(
      (r) =>
        commissionState(r.status) !== "cancelled" &&
        r.status !== "expired" &&
        r.status !== "refunded" &&
        r.status !== "payment_failed",
    );
    const sumLive = (f: (r: (typeof live)[number]) => boolean) => live.filter(f).reduce((n, r) => n + r.commission, 0);
    const completed = live.filter((r) => r.status === "completed").length;
    const unpaidRaw = sumLive((r) => commissionState(r.status) === "earned" && !r.paid_at);
    const readyRaw = sumLive((r) => commissionState(r.status) === "earned" && !r.paid_at && r.pickup_date <= holdCutoff);
    const inHold = sumLive((r) => commissionState(r.status) === "earned" && !r.paid_at && r.pickup_date > holdCutoff);
    const adjustments = adjMap.get(a.id) ?? 0;
    const readyToPay = Math.max(0, readyRaw + adjustments);
    const profile = profilesMap.get(a.id) ?? null;
    const minPayoutThb = profile?.minPayoutThb ?? DEFAULT_MIN_PAYOUT_THB;
    const paid = allMine.filter((r) => Boolean(r.paid_at)).reduce((n, r) => n + r.commission, 0);
    return {
      ...a,
      completed,
      tier: tierFor(completed).tier.name,
      rate: effectiveRate(a, completed),
      clicks30: clickMap.get(a.id) ?? 0,
      bookings: live.length,
      sales: live.reduce((n, r) => n + r.sale, 0),
      pending: sumLive((r) => commissionState(r.status) === "pending"),
      earned: Math.max(0, unpaidRaw + adjustments),
      paid,
      adjustments,
      readyToPay,
      inHold,
      minPayoutThb,
      meetsThreshold: readyToPay >= minPayoutThb,
      payoutSummary: toPayoutSummary(profile),
    };
  });
}

export async function affiliateBookings(affiliateId: string, database: SecurityDatabase = db()) {
  await ensureAffiliateTables(database);
  const { results } = await database
    .prepare(
      `SELECT ba.*,b.customer_name,b.pickup_date,b.pickup,b.dropoff,b.status FROM booking_affiliates ba JOIN bookings b ON b.reference=ba.booking_reference
       WHERE ba.affiliate_id=? ORDER BY ba.created_at DESC LIMIT 200`,
    )
    .bind(affiliateId)
    .all<{
      booking_reference: string;
      via: string;
      sub_id?: string | null;
      fare_before_discount: number;
      discount: number;
      commission: number;
      paid_at: string | null;
      payout_id?: string | null;
      customer_name: string;
      pickup_date: string;
      pickup: string;
      dropoff: string;
      status: string;
    }>();
  return results.map((r) => ({ ...r, state: commissionState(r.status) }));
}

// ---- Partner dashboard: a private link per partner (waydidi.com/partner/<id>/<key>), no password ----

const dashKey = async (a: Pick<Affiliate, "id" | "link_version">) =>
  (await tripSecretHmacHex(`aff-dash:${a.id}:${a.link_version ?? 0}`)).slice(0, 32);

export async function dashboardPath(a: Pick<Affiliate, "id" | "link_version">) {
  return `/partner/${a.id}/${await dashKey(a)}`;
}

/** The partner for a dashboard link, or null if wrong, replaced, or not active/paused. */
export async function affiliateForDashboard(id: string, key: string, database: SecurityDatabase = db()) {
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f]{32}$/.test(key)) return null;
  await ensureAffiliateTables(database).catch(() => undefined);
  const a = await database.prepare("SELECT * FROM affiliates WHERE id=?").bind(id).first<Affiliate>().catch(() => null);
  if (!a || !isDashboardAccessibleStatus(a.status)) return null;
  const expected = await dashKey(a);
  let diff = 0;
  for (let i = 0; i < 32; i++) diff |= expected.charCodeAt(i) ^ key.charCodeAt(i);
  return diff === 0 ? a : null;
}

/** Everything a partner sees: this month's numbers, SQL-aggregated lifetime totals (no 300-row cap), hold buckets, SubID breakdown, payout summary, and 30 recent bookings (no customer names). */
export async function partnerDashboard(a: Affiliate, database: SecurityDatabase = db()) {
  await ensureAffiliateTables(database);
  const monthStart = bangkokMonthStart();
  const monthStartUtc = bangkokMonthStartUtcIso();
  const holdCutoff = payoutHoldCutoffDate();
  const [clicks, agg, adjRow, recentRows, subClickRows, subBookingRows, payoutProfile] = await Promise.all([
    database
      .prepare("SELECT COALESCE(SUM(clicks),0) n FROM affiliate_clicks WHERE affiliate_id=? AND day>=?")
      .bind(a.id, monthStart)
      .first<{ n: number }>(),
    database
      .prepare(
        `SELECT
          COALESCE(SUM(CASE WHEN ba.created_at >= ? AND b.status NOT IN (${CANCELLED_STATUSES_SQL}) THEN 1 ELSE 0 END), 0) AS month_bookings,
          COALESCE(SUM(CASE WHEN ba.paid_at IS NULL AND b.status = 'completed' THEN ba.commission ELSE 0 END), 0) AS owed_raw,
          COALESCE(SUM(CASE WHEN ba.paid_at IS NULL AND b.status = 'completed' AND b.pickup_date <= ? THEN ba.commission ELSE 0 END), 0) AS ready_raw,
          COALESCE(SUM(CASE WHEN ba.paid_at IS NULL AND b.status = 'completed' AND b.pickup_date > ? THEN ba.commission ELSE 0 END), 0) AS in_hold,
          COALESCE(SUM(CASE WHEN ba.paid_at IS NULL AND b.status NOT IN ('completed', ${CANCELLED_STATUSES_SQL}) THEN ba.commission ELSE 0 END), 0) AS pending,
          COALESCE(SUM(CASE WHEN ba.paid_at IS NOT NULL THEN ba.commission ELSE 0 END), 0) AS paid,
          COALESCE(SUM(CASE WHEN b.status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_rides
        FROM booking_affiliates ba
        JOIN bookings b ON b.reference = ba.booking_reference
        WHERE ba.affiliate_id = ? AND b.status <> 'pending_payment'`,
      )
      .bind(monthStartUtc, holdCutoff, holdCutoff, a.id)
      .first<{
        month_bookings: number;
        owed_raw: number;
        ready_raw: number;
        in_hold: number;
        pending: number;
        paid: number;
        completed_rides: number;
      }>(),
    database
      .prepare("SELECT COALESCE(SUM(amount_thb), 0) AS open_adjustments FROM affiliate_adjustments WHERE affiliate_id = ? AND settled_payout_id IS NULL")
      .bind(a.id)
      .first<{ open_adjustments: number }>(),
    database
      .prepare(
        `SELECT ba.booking_reference,ba.via,ba.sub_id,ba.fare_before_discount,ba.discount,ba.commission,ba.paid_at,ba.created_at,b.pickup_date,b.pickup,b.dropoff,b.status
         FROM booking_affiliates ba JOIN bookings b ON b.reference=ba.booking_reference
         WHERE ba.affiliate_id=? AND b.status<>'pending_payment'
         ORDER BY ba.created_at DESC LIMIT 30`,
      )
      .bind(a.id)
      .all<{
        booking_reference: string;
        via: string;
        sub_id: string | null;
        fare_before_discount: number;
        discount: number;
        commission: number;
        paid_at: string | null;
        created_at: string;
        pickup_date: string;
        pickup: string;
        dropoff: string;
        status: string;
      }>(),
    database
      .prepare("SELECT sub_id, COALESCE(SUM(clicks), 0) AS clicks FROM affiliate_subid_clicks WHERE affiliate_id = ? GROUP BY sub_id")
      .bind(a.id)
      .all<{ sub_id: string; clicks: number }>()
      .catch(() => ({ results: [] as Array<{ sub_id: string; clicks: number }> })),
    database
      .prepare(
        `SELECT ba.sub_id, COUNT(*) AS bookings, COALESCE(SUM(ba.commission), 0) AS commission
         FROM booking_affiliates ba JOIN bookings b ON b.reference = ba.booking_reference
         WHERE ba.affiliate_id = ?
           AND ba.sub_id IS NOT NULL
           AND ba.sub_id <> ''
           AND b.status NOT IN ('pending_payment', ${CANCELLED_STATUSES_SQL})
         GROUP BY ba.sub_id`,
      )
      .bind(a.id)
      .all<{ sub_id: string; bookings: number; commission: number }>()
      .catch(() => ({ results: [] as Array<{ sub_id: string; bookings: number; commission: number }> })),
    getPayoutProfile("affiliate", a.id, database).catch(() => null),
  ]);

  const completedCount = Number(agg?.completed_rides ?? 0);
  const openAdjustments = Number(adjRow?.open_adjustments ?? 0);
  const owed = Math.max(0, Number(agg?.owed_raw ?? 0) + openAdjustments);
  const readyToPay = Math.max(0, Number(agg?.ready_raw ?? 0) + openAdjustments);
  const inHold = Number(agg?.in_hold ?? 0);
  const minPayoutThb = payoutProfile?.minPayoutThb ?? DEFAULT_MIN_PAYOUT_THB;
  const pending = Number(agg?.pending ?? 0);
  const paid = Number(agg?.paid ?? 0);
  const t = tierFor(completedCount);

  const subMap = new Map<string, { subId: string; clicks: number; bookings: number; commission: number }>();
  for (const row of subClickRows.results) {
    subMap.set(row.sub_id, { subId: row.sub_id, clicks: Number(row.clicks ?? 0), bookings: 0, commission: 0 });
  }
  for (const row of subBookingRows.results) {
    const existing = subMap.get(row.sub_id) ?? { subId: row.sub_id, clicks: 0, bookings: 0, commission: 0 };
    existing.bookings = Number(row.bookings ?? 0);
    existing.commission = Number(row.commission ?? 0);
    subMap.set(row.sub_id, existing);
  }
  const subIds = [...subMap.values()]
    .sort((x, y) => y.commission - x.commission || y.bookings - x.bookings || y.clicks - x.clicks || x.subId.localeCompare(y.subId))
    .slice(0, 20);

  const recent = recentRows.results.map((r) => {
    const state = r.paid_at
      ? ("paid" as const)
      : commissionState(r.status) === "earned"
        ? ("owed" as const)
        : commissionState(r.status);
    return {
      date: r.pickup_date,
      from: r.pickup,
      to: r.dropoff,
      via: r.via,
      subId: r.sub_id ?? null,
      commission: r.commission,
      state,
    };
  });

  return {
    monthName: new Date(`${monthStart}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }),
    month: { clicks: Number(clicks?.n ?? 0), bookings: Number(agg?.month_bookings ?? 0) },
    owed,
    readyToPay,
    inHold,
    minPayoutThb,
    meetsThreshold: readyToPay >= minPayoutThb,
    payoutSummary: toPayoutSummary(payoutProfile),
    pending,
    paid,
    adjustments: openAdjustments,
    completedRides: completedCount,
    tier: t.tier.name,
    rate: effectiveRate(a, completedCount),
    next: t.next
      ? {
          name: t.next.name,
          rate: a.commission_percent + t.next.bonus,
          ridesToNext: t.ridesToNext,
          progress: Math.round(((completedCount - t.tier.rides) / (t.next.rides - t.tier.rides)) * 100),
        }
      : null,
    subIds,
    recent,
  };
}

// ---- Cross-table code & slug collision checks ----

export type CodeCollisionSource = "affiliate" | "promo" | "referral" | "partner_hub";

export async function findCodeCollision(
  code: string,
  options: { slug?: string; excludeAffiliateId?: string } = {},
  database: SecurityDatabase = db(),
): Promise<CodeCollisionSource | null> {
  await ensureAffiliateTables(database);
  const upperCode = cleanCode(code);
  const normalizedSlug = options.slug ? cleanSlug(options.slug) : null;
  const dashlessLower = normalizeRefKey(upperCode);

  const [affClash, promoClash, refClash, hubClash] = await Promise.all([
    normalizedSlug
      ? database
          .prepare(
            options.excludeAffiliateId
              ? "SELECT 1 x FROM affiliates WHERE (slug=? OR UPPER(code)=?) AND id<>? LIMIT 1"
              : "SELECT 1 x FROM affiliates WHERE slug=? OR UPPER(code)=? LIMIT 1",
          )
          .bind(...(options.excludeAffiliateId ? [normalizedSlug, upperCode, options.excludeAffiliateId] : [normalizedSlug, upperCode]))
          .first()
      : database
          .prepare(
            options.excludeAffiliateId
              ? "SELECT 1 x FROM affiliates WHERE UPPER(code)=? AND id<>? LIMIT 1"
              : "SELECT 1 x FROM affiliates WHERE UPPER(code)=? LIMIT 1",
          )
          .bind(...(options.excludeAffiliateId ? [upperCode, options.excludeAffiliateId] : [upperCode]))
          .first(),
    database.prepare("SELECT 1 x FROM promo_codes WHERE UPPER(code)=? LIMIT 1").bind(upperCode).first().catch(() => null),
    database.prepare("SELECT 1 x FROM referral_codes WHERE UPPER(code)=? LIMIT 1").bind(upperCode).first().catch(() => null),
    database
      .prepare("SELECT 1 x FROM partner_profiles WHERE UPPER(referral_code)=? OR REPLACE(LOWER(referral_code),'-','')=? LIMIT 1")
      .bind(upperCode, dashlessLower)
      .first()
      .catch(() => null),
  ]);

  if (affClash) return "affiliate";
  if (promoClash) return "promo";
  if (refClash) return "referral";
  if (hubClash) return "partner_hub";
  return null;
}

// ---- Applications from the public join page (waydidi.com/partners) ----

export async function freeSlugAndCode(wanted: string, name: string, database: SecurityDatabase = db()) {
  for (let i = 0; i < 50; i++) {
    const { slug, code } = buildCandidateSlugAndCode(wanted, name, i, DEFAULT_DISCOUNT);
    if (!isSlug(slug) || code.length < 3) continue;
    const clash = await findCodeCollision(code, { slug }, database);
    if (!clash) return { slug, code };
  }
  const r = crypto.randomUUID().slice(0, 6);
  return { slug: `partner-${r}`, code: cleanCode(`P${r}${DEFAULT_DISCOUNT}`) };
}

export type Application = {
  name: string;
  email: string;
  phone: string;
  kind: string;
  website: string;
  audience: string;
  pitch: string;
  wanted: string;
};

export async function applyAsAffiliate(a: Application, database: SecurityDatabase = db()) {
  await ensureAffiliateTables(database);
  const dup = await database
    .prepare("SELECT status FROM affiliates WHERE LOWER(email)=? AND status IN ('applied','active','paused')")
    .bind(a.email.toLowerCase())
    .first<{ status: string }>();
  if (dup) {
    return {
      ok: false as const,
      reason:
        dup.status === "applied"
          ? "We already have your application. We'll reply by email soon."
          : "This email is already a Waydidi partner.",
    };
  }
  const { slug, code } = await freeSlugAndCode(a.wanted, a.name, database);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await database
    .prepare(
      "INSERT INTO affiliates(id,slug,code,name,email,phone,kind,commission_percent,discount_percent,status,website,audience,pitch,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,'applied',?,?,?,?,?)",
    )
    .bind(
      id,
      slug,
      code,
      a.name,
      a.email.toLowerCase(),
      a.phone || null,
      a.kind,
      DEFAULT_COMMISSION,
      DEFAULT_DISCOUNT,
      a.website || null,
      a.audience || null,
      a.pitch || null,
      now,
      now,
    )
    .run();
  return { ok: true as const, id, slug, code };
}

// ---- Commission sync on booking edits, cancellations, unbin restores, and refunds ----

export async function syncAffiliateCommissionOnBookingChange(
  reference: string,
  options: { newNetFareThb?: number; status?: string; reason?: string; restoreUnpaid?: boolean } = {},
  database: SecurityDatabase = db(),
) {
  await ensureAffiliateTables(database);
  const ba = await database
    .prepare(
      `SELECT ba.booking_reference, ba.affiliate_id, ba.fare_before_discount, ba.discount, ba.commission_percent, ba.commission, ba.paid_at, b.status
       FROM booking_affiliates ba
       LEFT JOIN bookings b ON b.reference = ba.booking_reference
       WHERE ba.booking_reference = ?`,
    )
    .bind(reference)
    .first<{
      booking_reference: string;
      affiliate_id: string;
      fare_before_discount: number;
      discount: number;
      commission_percent: number;
      commission: number;
      paid_at: string | null;
      status: string | null;
    }>();
  if (!ba) return { ok: true as const, action: "none" as const };

  const status = options.status ?? ba.status ?? "";
  const isCancelled =
    commissionState(status) === "cancelled" || status === "expired" || status === "refunded" || status === "payment_failed";

  if (isCancelled) {
    if (!ba.paid_at) {
      if (ba.commission > 0) {
        await database
          .prepare("UPDATE booking_affiliates SET commission = 0 WHERE booking_reference = ? AND paid_at IS NULL")
          .bind(reference)
          .run();
        await import("@/lib/affiliate-postbacks")
          .then((m) =>
            m.notifyAffiliatePostbackForBooking(reference, "booking_cancelled", {
              statusOverride: status || "cancelled",
              commissionOverrideThb: 0,
              database,
            }),
          )
          .catch(() => undefined);
      }
      return { ok: true as const, action: "zeroed_unpaid" as const };
    }
    if (ba.commission > 0) {
      const existing = await database
        .prepare("SELECT COALESCE(SUM(amount_thb), 0) AS total_adj FROM affiliate_adjustments WHERE booking_reference = ? AND amount_thb < 0")
        .bind(reference)
        .first<{ total_adj: number }>();
      const alreadyClawed = Math.abs(Number(existing?.total_adj ?? 0));
      const delta = ba.commission - alreadyClawed;
      if (delta > 0) {
        const now = new Date().toISOString();
        await database
          .prepare(
            "INSERT INTO affiliate_adjustments(id, affiliate_id, booking_reference, amount_thb, reason, dedupe_key, created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(dedupe_key) DO NOTHING",
          )
          .bind(
            crypto.randomUUID(),
            ba.affiliate_id,
            reference,
            -delta,
            options.reason ?? `Booking ${status} after payout`,
            `cancel:${reference}`,
            now,
          )
          .run();
        await import("@/lib/affiliate-postbacks")
          .then((m) =>
            m.notifyAffiliatePostbackForBooking(reference, "booking_cancelled", {
              statusOverride: status || "cancelled",
              commissionOverrideThb: 0,
              database,
            }),
          )
          .catch(() => undefined);
        return { ok: true as const, action: "clawback_recorded" as const, clawbackThb: delta };
      }
    }
    return { ok: true as const, action: "already_clawed_back" as const };
  }

  if (options.newNetFareThb !== undefined && !ba.paid_at) {
    const netFare = Math.max(0, Math.round(options.newNetFareThb));
    const newCommission = affiliateCommission(netFare, ba.commission_percent);
    await database
      .prepare("UPDATE booking_affiliates SET fare_before_discount = ?, commission = ? WHERE booking_reference = ? AND paid_at IS NULL")
      .bind(netFare + ba.discount, newCommission, reference)
      .run();
    return { ok: true as const, action: "recalculated_unpaid" as const, commission: newCommission };
  }

  if (options.restoreUnpaid && !ba.paid_at) {
    const restoredCommission = affiliateCommission(
      Math.max(0, ba.fare_before_discount - ba.discount),
      ba.commission_percent,
    );
    if (restoredCommission !== ba.commission) {
      await database
        .prepare("UPDATE booking_affiliates SET commission = ? WHERE booking_reference = ? AND paid_at IS NULL")
        .bind(restoredCommission, reference)
        .run();
    }
    return { ok: true as const, action: "restored_unpaid" as const, commission: restoredCommission };
  }

  return { ok: true as const, action: "none" as const };
}

export async function clawbackAffiliateOnRefund(
  reference: string,
  refundedMinor: number,
  originalMinor: number,
  reason = "Booking refunded",
  database: SecurityDatabase = db(),
) {
  await ensureAffiliateTables(database);
  const ba = await database
    .prepare(
      "SELECT booking_reference, affiliate_id, fare_before_discount, discount, commission_percent, commission, paid_at FROM booking_affiliates WHERE booking_reference = ?",
    )
    .bind(reference)
    .first<{
      booking_reference: string;
      affiliate_id: string;
      fare_before_discount: number;
      discount: number;
      commission_percent: number;
      commission: number;
      paid_at: string | null;
    }>();
  if (!ba) return { ok: true as const, action: "none" as const, clawbackThb: 0 };

  if (!ba.paid_at) {
    const baseCommission = affiliateCommission(Math.max(0, ba.fare_before_discount - ba.discount), ba.commission_percent);
    const clawbackThb = computeRefundClawbackThb(baseCommission, refundedMinor, originalMinor);
    const targetCommission = Math.max(0, baseCommission - clawbackThb);
    if (targetCommission !== ba.commission) {
      await database
        .prepare("UPDATE booking_affiliates SET commission = ? WHERE booking_reference = ? AND paid_at IS NULL")
        .bind(targetCommission, reference)
        .run();
      if (targetCommission === 0 && (originalMinor <= 0 || refundedMinor >= originalMinor)) {
        await import("@/lib/affiliate-postbacks")
          .then((m) =>
            m.notifyAffiliatePostbackForBooking(reference, "booking_cancelled", {
              statusOverride: "refunded",
              commissionOverrideThb: 0,
              database,
            }),
          )
          .catch(() => undefined);
      }
    }
    return { ok: true as const, action: "reduced_unpaid" as const, clawbackThb, commission: targetCommission };
  }

  const totalClawback = computeRefundClawbackThb(ba.commission, refundedMinor, originalMinor);
  if (totalClawback <= 0) return { ok: true as const, action: "none" as const, clawbackThb: 0 };

  const existing = await database
    .prepare("SELECT COALESCE(SUM(amount_thb), 0) AS total_adj FROM affiliate_adjustments WHERE booking_reference = ? AND amount_thb < 0")
    .bind(reference)
    .first<{ total_adj: number }>();
  const alreadyClawed = Math.abs(Number(existing?.total_adj ?? 0));
  const delta = totalClawback - alreadyClawed;
  if (delta <= 0) return { ok: true as const, action: "already_clawed_back" as const, clawbackThb: 0 };

  const now = new Date().toISOString();
  await database
    .prepare(
      "INSERT INTO affiliate_adjustments(id, affiliate_id, booking_reference, amount_thb, reason, dedupe_key, created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(dedupe_key) DO NOTHING",
    )
    .bind(
      crypto.randomUUID(),
      ba.affiliate_id,
      reference,
      -delta,
      reason,
      `refund:${reference}:${Math.round(refundedMinor)}`,
      now,
    )
    .run();

  if (originalMinor <= 0 || refundedMinor >= originalMinor) {
    await import("@/lib/affiliate-postbacks")
      .then((m) =>
        m.notifyAffiliatePostbackForBooking(reference, "booking_cancelled", {
          statusOverride: "refunded",
          commissionOverrideThb: 0,
          database,
        }),
      )
      .catch(() => undefined);
  }

  return { ok: true as const, action: "clawback_recorded" as const, clawbackThb: delta };
}

// ---- Monthly payouts: 14-day hold buckets + V2 Finance Ledger settlement ----

export async function payoutList(month: string, database: SecurityDatabase = db()) {
  if (!/^\d{4}-\d{2}$/.test(month)) return [];
  await ensureAffiliateTables(database);
  const holdCutoff = payoutHoldCutoffDate();
  const [{ results }, adjRows, profilesMap] = await Promise.all([
    database
      .prepare(
        `SELECT a.id,a.name,a.email,a.phone,a.notes,COUNT(*) rides,SUM(ba.commission) amount,
          SUM(CASE WHEN ba.paid_at IS NULL THEN ba.commission ELSE 0 END) unpaid,
          SUM(CASE WHEN ba.paid_at IS NULL AND b.pickup_date <= ? THEN ba.commission ELSE 0 END) ready_raw,
          SUM(CASE WHEN ba.paid_at IS NULL AND b.pickup_date > ? THEN ba.commission ELSE 0 END) in_hold,
          MAX(ba.paid_at) paid_at
         FROM booking_affiliates ba JOIN bookings b ON b.reference=ba.booking_reference JOIN affiliates a ON a.id=ba.affiliate_id
         WHERE b.status='completed' AND b.pickup_date LIKE ? GROUP BY a.id ORDER BY unpaid DESC, amount DESC`,
      )
      .bind(holdCutoff, holdCutoff, `${month}-%`)
      .all<{
        id: string;
        name: string;
        email: string | null;
        phone: string | null;
        notes: string | null;
        rides: number;
        amount: number;
        unpaid: number;
        ready_raw: number;
        in_hold: number;
        paid_at: string | null;
      }>(),
    database
      .prepare("SELECT affiliate_id, COALESCE(SUM(amount_thb), 0) AS open_adj FROM affiliate_adjustments WHERE settled_payout_id IS NULL GROUP BY affiliate_id")
      .all<{ affiliate_id: string; open_adj: number }>(),
    getPayoutProfilesMap("affiliate", database),
  ]);
  const adjMap = new Map(adjRows.results.map((r) => [r.affiliate_id, Number(r.open_adj ?? 0)]));
  return results.map((r) => {
    const adjustments = adjMap.get(r.id) ?? 0;
    const readyToPay = Math.max(0, Number(r.ready_raw ?? 0) + adjustments);
    const inHold = Number(r.in_hold ?? 0);
    const profile = profilesMap.get(r.id) ?? null;
    const minPayoutThb = profile?.minPayoutThb ?? DEFAULT_MIN_PAYOUT_THB;
    return {
      id: r.id,
      name: r.name,
      email: r.email,
      phone: r.phone,
      notes: r.notes,
      rides: Number(r.rides ?? 0),
      amount: Number(r.amount ?? 0),
      unpaid: Math.max(0, Number(r.unpaid ?? 0) + adjustments),
      paid_at: r.paid_at,
      adjustments,
      readyToPay,
      inHold,
      minPayoutThb,
      meetsThreshold: readyToPay >= minPayoutThb,
      payoutSummary: toPayoutSummary(profile),
    };
  });
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Execute an Owner-approved affiliate payout through the V2 Finance Ledger (`executeOwnerPayoutBatch`):
 * - Enforces 14-day post-ride refund hold unless `includeHeld: true`
 * - Creates canonical `payouts`, `payout_items`, and `financial_ledger_entries` (with optional Thai WHT & transfer ref)
 * - Deducts open `affiliate_adjustments` (refund/cancel clawbacks) before payout
 * - Stamps `booking_affiliates.paid_at` & `payout_id`, settles included `affiliate_adjustments`, and sends remittance email
 */
export async function executeAffiliatePayout(
  input: {
    affiliateId: string;
    ownerId: string;
    month?: string;
    whtBps?: number;
    transferReference?: string | null;
    includeHeld?: boolean;
    ipHash?: string | null;
    idempotencyKey?: string;
  },
  database: SecurityDatabase = db(),
) {
  await ensureAffiliateTables(database);
  const month = input.month && /^\d{4}-\d{2}$/.test(input.month) ? input.month : undefined;
  const includeHeld = Boolean(input.includeHeld);
  const holdCutoff = payoutHoldCutoffDate();
  const whtBps = input.whtBps ?? 0;
  if (!Number.isInteger(whtBps) || whtBps < 0 || whtBps > 1500) {
    return { ok: false as const, status: 400, code: "INVALID_WHT_BPS", error: "WHT rate must be between 0 and 1500 basis points (0–15%)." };
  }
  const transferReference = input.transferReference?.trim().slice(0, 120) || null;

  const holdSql = includeHeld ? "" : " AND b.pickup_date <= ?";
  const eligibleBindings = [
    input.affiliateId,
    ...(month ? [`${month}-%`] : []),
    ...(includeHeld ? [] : [holdCutoff]),
  ];

  const [unpaidRows, heldCountRow, openAdjustments] = await Promise.all([
    database
      .prepare(
        `SELECT ba.booking_reference, ba.commission
         FROM booking_affiliates ba
         JOIN bookings b ON b.reference = ba.booking_reference
         WHERE ba.affiliate_id = ? AND ba.paid_at IS NULL AND ba.commission > 0 AND b.status = 'completed'${month ? " AND b.pickup_date LIKE ?" : ""}${holdSql}
         ORDER BY ba.created_at ASC, ba.booking_reference ASC`,
      )
      .bind(...eligibleBindings)
      .all<{ booking_reference: string; commission: number }>(),
    includeHeld
      ? Promise.resolve({ n: 0 })
      : database
          .prepare(
            `SELECT COUNT(*) AS n
             FROM booking_affiliates ba
             JOIN bookings b ON b.reference = ba.booking_reference
             WHERE ba.affiliate_id = ? AND ba.paid_at IS NULL AND ba.commission > 0 AND b.status = 'completed'${month ? " AND b.pickup_date LIKE ?" : ""} AND b.pickup_date > ?`,
          )
          .bind(...[input.affiliateId, ...(month ? [`${month}-%`] : []), holdCutoff])
          .first<{ n: number }>(),
    database
      .prepare(
        "SELECT id, booking_reference, amount_thb FROM affiliate_adjustments WHERE affiliate_id = ? AND settled_payout_id IS NULL ORDER BY created_at ASC, id ASC",
      )
      .bind(input.affiliateId)
      .all<{ id: string; booking_reference: string | null; amount_thb: number }>(),
  ]);

  if (!includeHeld && unpaidRows.results.length === 0 && Number(heldCountRow?.n ?? 0) > 0) {
    return {
      ok: false as const,
      status: 409,
      code: "RIDES_IN_HOLD",
      error: "Completed rides are still within the 14-day refund hold window. Check 'Include held rides' to override.",
    };
  }

  const alloc = allocatePayoutItemsWithClawbacks(
    unpaidRows.results.map((r) => ({ bookingReference: r.booking_reference, commissionThb: r.commission })),
    openAdjustments.results.map((a) => ({ id: a.id, bookingReference: a.booking_reference, amountThb: a.amount_thb })),
  );

  if (!alloc.ok) {
    if (alloc.reason === "EMPTY") {
      return {
        ok: true as const,
        duplicate: false,
        paid: 0,
        payoutId: null,
        grossMinor: 0,
        whtMinor: 0,
        netMinor: 0,
        adjustmentsSettled: 0,
      };
    }
    return {
      ok: false as const,
      status: 409,
      code: "NET_PAYOUT_NON_POSITIVE",
      error: `Open clawback adjustments (${alloc.adjustmentsThb} THB) offset unpaid commission (${alloc.rawGrossThb} THB). Net payable must be positive before issuing a payout.`,
    };
  }

  const fingerprint = await sha256Hex(
    `${input.affiliateId}:${month ?? "all"}:${alloc.settledBookingRefs.join(",")}:${alloc.settledAdjustmentIds.join(",")}:${whtBps}`,
  );
  const idempotencyKey = input.idempotencyKey?.trim().slice(0, 120) || `aff-payout:${fingerprint.slice(0, 40)}`;

  const batch = await executeOwnerPayoutBatch(
    {
      idempotencyKey,
      payeeType: "affiliate",
      payeeId: input.affiliateId,
      whtBps,
      transferReference,
      items: alloc.items,
      actorType: "owner",
      ownerId: input.ownerId,
      ipHash: input.ipHash,
    },
    database,
  );

  if (!batch.ok) {
    return { ok: false as const, status: batch.status, code: batch.code, error: batch.message };
  }

  const now = new Date().toISOString();
  const settleStmts = [
    ...alloc.settledBookingRefs.map((ref) =>
      database
        .prepare("UPDATE booking_affiliates SET paid_at = ?, payout_id = ? WHERE booking_reference = ? AND affiliate_id = ? AND paid_at IS NULL")
        .bind(now, batch.payoutId, ref, input.affiliateId),
    ),
    ...alloc.settledAdjustmentIds.map((adjId) =>
      database
        .prepare("UPDATE affiliate_adjustments SET settled_payout_id = ?, settled_at = ? WHERE id = ? AND affiliate_id = ? AND settled_payout_id IS NULL")
        .bind(batch.payoutId, now, adjId, input.affiliateId),
    ),
  ];
  if (settleStmts.length) {
    await database.batch(settleStmts);
  }

  if (!batch.duplicate && alloc.settledBookingRefs.length > 0) {
    const affiliateRow = await database
      .prepare("SELECT id, name, email, link_version FROM affiliates WHERE id = ?")
      .bind(input.affiliateId)
      .first<Pick<Affiliate, "id" | "name" | "email" | "link_version">>()
      .catch(() => null);
    if (affiliateRow?.email) {
      await sendPartnerPayoutSettledEmail(affiliateRow, {
        payoutId: batch.payoutId,
        ridesCount: alloc.settledBookingRefs.length,
        grossMinor: batch.grossMinor,
        whtMinor: batch.whtMinor,
        netMinor: batch.netMinor,
        transferReference,
        month,
      }).catch(() => undefined);
    }
  }

  return {
    ok: true as const,
    duplicate: batch.duplicate,
    paid: alloc.settledBookingRefs.length,
    payoutId: batch.payoutId,
    grossMinor: batch.grossMinor,
    whtMinor: batch.whtMinor,
    netMinor: batch.netMinor,
    adjustmentsSettled: alloc.settledAdjustmentIds.length,
  };
}

/** Legacy helper retained for compatibility; prefer `executeAffiliatePayout` for V2 Finance Ledger settlement. */
export async function markPaid(affiliateId: string, month?: string, database: SecurityDatabase = db()) {
  const now = new Date().toISOString();
  const r = (await database
    .prepare(
      `UPDATE booking_affiliates SET paid_at=? WHERE affiliate_id=? AND paid_at IS NULL
       AND booking_reference IN (SELECT reference FROM bookings WHERE status='completed'${month ? " AND pickup_date LIKE ?" : ""})`,
    )
    .bind(...(month ? [now, affiliateId, `${month}-%`] : [now, affiliateId]))
    .run()) as { meta: { changes: number } };
  return r.meta.changes;
}

// ---- Content kit "from" prices (defaults synced to Waydidi baseline fares + admin overrides in site_settings) ----

export async function kitPriceOverrides(database: SecurityDatabase = db()): Promise<Record<string, number>> {
  const row = await database
    .prepare("SELECT value FROM site_settings WHERE key='partner_kit_prices'")
    .first<{ value: string }>()
    .catch(() => null);
  try {
    return row ? (JSON.parse(row.value) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export async function kitPrices(database: SecurityDatabase = db()): Promise<Record<string, number>> {
  const overrides = await kitPriceOverrides(database);
  return { ...KIT_DEFAULT_PRICES, ...overrides };
}

export async function saveKitPrices(prices: Record<string, number>, by: string, database: SecurityDatabase = db()) {
  await database.prepare("CREATE TABLE IF NOT EXISTS site_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_by TEXT, updated_at TEXT)").run();
  await database
    .prepare("INSERT INTO site_settings(key,value,updated_by,updated_at) VALUES('partner_kit_prices',?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=excluded.updated_at")
    .bind(JSON.stringify(prices), by, new Date().toISOString())
    .run();
}
