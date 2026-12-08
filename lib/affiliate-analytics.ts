import { env } from "cloudflare:workers";
import { ensureAffiliateTables } from "@/lib/affiliates";
import { ensurePartnerHubTables } from "@/lib/partner-hub-db";
import type { SecurityDatabase } from "@/lib/worker-db";
import {
  analyticsRangeDays,
  bangkokDaysAgo,
  bangkokToday,
  computeAnalyticsKpis,
  csvEscapeCell,
  isBookingPastHold,
  normalizeSubId,
  shortPlaceLabel,
  type AnalyticsKpis,
  type AnalyticsRange,
} from "@/lib/affiliate-rules";

const db = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;

const CANCELLED_SET = new Set(["cancelled", "no_show", "binned", "expired", "refunded", "payment_failed"]);
const CANCELLED_SQL = "'cancelled','no_show','binned','expired','refunded','payment_failed'";

export type AnalyticsSeriesPoint = {
  day: string;
  clicks: number;
  bookings: number;
  commissionThb: number;
};

export type AnalyticsSubIdPoint = {
  subId: string;
  clicks: number;
  bookings: number;
  conversionRatePct: number;
  commissionThb: number;
};

export type PartnerAnalyticsPayload = {
  ok: true;
  range: AnalyticsRange;
  kpis: AnalyticsKpis;
  series: AnalyticsSeriesPoint[];
  subIds: AnalyticsSubIdPoint[];
};

export type StatementRow = {
  pickupDate: string;
  route: string;
  channel: string;
  subId: string;
  status: string;
  netFareThb: number;
  commissionRatePct: number;
  commissionThb: number;
  payoutStatus: string;
};

const STATEMENT_HEADERS = [
  "Pickup Date",
  "Route",
  "Channel",
  "SubID",
  "Status",
  "Net Fare (THB)",
  "Commission Rate (%)",
  "Commission (THB)",
  "Payout Status",
] as const;

export function buildStatementCsv(rows: ReadonlyArray<StatementRow>): string {
  const lines: string[] = [STATEMENT_HEADERS.map((h) => csvEscapeCell(h)).join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.pickupDate,
        r.route,
        r.channel,
        r.subId,
        r.status,
        r.netFareThb,
        r.commissionRatePct,
        r.commissionThb,
        r.payoutStatus,
      ]
        .map((cell) => csvEscapeCell(cell))
        .join(","),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

function bangkokDayFromIso(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso.slice(0, 10);
  return new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);
}

function buildDateRangeDays(days: number, nowMs = Date.now()): string[] {
  const out: string[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    out.push(bangkokDaysAgo(offset, nowMs));
  }
  return out;
}

function computePayoutStatusLabel(bookingStatus: string, paidAt: string | null | undefined, pickupDate: string): string {
  if (CANCELLED_SET.has(bookingStatus)) return "Cancelled";
  if (paidAt) return "Paid";
  if (bookingStatus === "completed") {
    return isBookingPastHold(pickupDate) ? "Ready to pay" : "In 14-day hold";
  }
  return "Pending ride";
}

function formatChannelLabel(via: string): string {
  if (via === "code") return "Promo code";
  if (via === "chat") return "Chat / Quote";
  if (via === "qr") return "QR code";
  if (via === "admin") return "Admin";
  if (via === "portal") return "Referral link";
  return "Referral link";
}

/** Record a non-bot, non-prefetch click on a Partner Hub `?ref=` link (and optional SubID). */
export async function countPartnerHubClick(
  partnerId: string,
  subId?: string | null,
  database: SecurityDatabase = db(),
): Promise<boolean> {
  if (!partnerId) return false;
  await ensurePartnerHubTables().catch(() => undefined);
  const day = bangkokToday();
  const normalizedSub = normalizeSubId(subId);
  const stmts = [
    database
      .prepare(
        "INSERT INTO partner_hub_clicks(partner_id, day, clicks) VALUES(?, ?, 1) ON CONFLICT(partner_id, day) DO UPDATE SET clicks = clicks + 1",
      )
      .bind(partnerId, day),
    ...(normalizedSub
      ? [
          database
            .prepare(
              "INSERT INTO partner_hub_subid_clicks(partner_id, day, sub_id, clicks) VALUES(?, ?, ?, 1) ON CONFLICT(partner_id, day, sub_id) DO UPDATE SET clicks = clicks + 1",
            )
            .bind(partnerId, day, normalizedSub),
        ]
      : []),
  ];
  await database.batch(stmts);
  return true;
}

function assembleAnalyticsPayload(params: {
  range: AnalyticsRange;
  nowMs?: number;
  clickRows: ReadonlyArray<{ day: string; clicks: number }>;
  subClickRows: ReadonlyArray<{ sub_id: string; clicks: number }>;
  bookingRows: ReadonlyArray<{
    created_at: string;
    status: string;
    net_fare_thb: number;
    commission_thb: number;
    sub_id: string | null;
  }>;
}): PartnerAnalyticsPayload {
  const nowMs = params.nowMs ?? Date.now();
  const daysCount = analyticsRangeDays(params.range);

  const dayMap = new Map<string, AnalyticsSeriesPoint>();
  if (daysCount) {
    for (const day of buildDateRangeDays(daysCount, nowMs)) {
      dayMap.set(day, { day, clicks: 0, bookings: 0, commissionThb: 0 });
    }
  }

  let totalClicks = 0;
  for (const r of params.clickRows) {
    const c = Math.max(0, Number(r.clicks ?? 0));
    totalClicks += c;
    const pt = dayMap.get(r.day) ?? { day: r.day, clicks: 0, bookings: 0, commissionThb: 0 };
    pt.clicks += c;
    dayMap.set(r.day, pt);
  }

  const subMap = new Map<string, { subId: string; clicks: number; bookings: number; commissionThb: number }>();
  for (const r of params.subClickRows) {
    const key = r.sub_id;
    const existing = subMap.get(key) ?? { subId: key, clicks: 0, bookings: 0, commissionThb: 0 };
    existing.clicks += Math.max(0, Number(r.clicks ?? 0));
    subMap.set(key, existing);
  }

  let totalBookings = 0;
  let completedBookings = 0;
  let grossSalesThb = 0;
  let totalCommissionThb = 0;

  for (const b of params.bookingRows) {
    totalBookings += 1;
    if (b.status === "completed") completedBookings += 1;
    const sale = Math.max(0, Math.round(Number(b.net_fare_thb ?? 0)));
    const comm = Math.max(0, Math.round(Number(b.commission_thb ?? 0)));
    grossSalesThb += sale;
    totalCommissionThb += comm;

    const day = bangkokDayFromIso(b.created_at);
    const pt = dayMap.get(day) ?? { day, clicks: 0, bookings: 0, commissionThb: 0 };
    pt.bookings += 1;
    pt.commissionThb += comm;
    dayMap.set(day, pt);

    if (b.sub_id) {
      const s = subMap.get(b.sub_id) ?? { subId: b.sub_id, clicks: 0, bookings: 0, commissionThb: 0 };
      s.bookings += 1;
      s.commissionThb += comm;
      subMap.set(b.sub_id, s);
    }
  }

  const series = [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day));
  const subIds: AnalyticsSubIdPoint[] = [...subMap.values()]
    .map((s) => ({
      subId: s.subId,
      clicks: s.clicks,
      bookings: s.bookings,
      conversionRatePct: s.clicks > 0 ? Math.round((s.bookings / s.clicks) * 1000) / 10 : 0,
      commissionThb: s.commissionThb,
    }))
    .sort((a, b) => b.commissionThb - a.commissionThb || b.bookings - a.bookings || b.clicks - a.clicks || a.subId.localeCompare(b.subId))
    .slice(0, 20);

  return {
    ok: true,
    range: params.range,
    kpis: computeAnalyticsKpis({
      clicks: totalClicks,
      bookings: totalBookings,
      completedBookings,
      grossSalesThb,
      commissionThb: totalCommissionThb,
    }),
    series,
    subIds,
  };
}

export async function getAffiliateAnalytics(
  affiliateId: string,
  range: AnalyticsRange,
  database: SecurityDatabase = db(),
  nowMs = Date.now(),
): Promise<PartnerAnalyticsPayload> {
  await ensureAffiliateTables(database);
  const daysCount = analyticsRangeDays(range);
  const sinceDay = daysCount ? bangkokDaysAgo(daysCount - 1, nowMs) : null;
  const sinceUtc = sinceDay ? new Date(`${sinceDay}T00:00:00+07:00`).toISOString() : null;

  const [clicksRes, subClicksRes, bookingsRes] = await Promise.all([
    sinceDay
      ? database
          .prepare("SELECT day, clicks FROM affiliate_clicks WHERE affiliate_id = ? AND day >= ? ORDER BY day ASC")
          .bind(affiliateId, sinceDay)
          .all<{ day: string; clicks: number }>()
      : database
          .prepare("SELECT day, clicks FROM affiliate_clicks WHERE affiliate_id = ? ORDER BY day ASC")
          .bind(affiliateId)
          .all<{ day: string; clicks: number }>(),
    sinceDay
      ? database
          .prepare("SELECT sub_id, COALESCE(SUM(clicks), 0) AS clicks FROM affiliate_subid_clicks WHERE affiliate_id = ? AND day >= ? GROUP BY sub_id")
          .bind(affiliateId, sinceDay)
          .all<{ sub_id: string; clicks: number }>()
          .catch(() => ({ results: [] as Array<{ sub_id: string; clicks: number }> }))
      : database
          .prepare("SELECT sub_id, COALESCE(SUM(clicks), 0) AS clicks FROM affiliate_subid_clicks WHERE affiliate_id = ? GROUP BY sub_id")
          .bind(affiliateId)
          .all<{ sub_id: string; clicks: number }>()
          .catch(() => ({ results: [] as Array<{ sub_id: string; clicks: number }> })),
    sinceUtc
      ? database
          .prepare(
            `SELECT ba.created_at, b.status,
                    MAX(0, ba.fare_before_discount - ba.discount) AS net_fare_thb,
                    ba.commission AS commission_thb,
                    ba.sub_id
             FROM booking_affiliates ba
             JOIN bookings b ON b.reference = ba.booking_reference
             WHERE ba.affiliate_id = ?
               AND ba.created_at >= ?
               AND b.status NOT IN ('pending_payment', ${CANCELLED_SQL})`,
          )
          .bind(affiliateId, sinceUtc)
          .all<{ created_at: string; status: string; net_fare_thb: number; commission_thb: number; sub_id: string | null }>()
      : database
          .prepare(
            `SELECT ba.created_at, b.status,
                    MAX(0, ba.fare_before_discount - ba.discount) AS net_fare_thb,
                    ba.commission AS commission_thb,
                    ba.sub_id
             FROM booking_affiliates ba
             JOIN bookings b ON b.reference = ba.booking_reference
             WHERE ba.affiliate_id = ?
               AND b.status NOT IN ('pending_payment', ${CANCELLED_SQL})`,
          )
          .bind(affiliateId)
          .all<{ created_at: string; status: string; net_fare_thb: number; commission_thb: number; sub_id: string | null }>(),
  ]);

  return assembleAnalyticsPayload({
    range,
    nowMs,
    clickRows: clicksRes.results,
    subClickRows: subClicksRes.results,
    bookingRows: bookingsRes.results,
  });
}

export async function getPartnerHubAnalytics(
  partnerId: string,
  range: AnalyticsRange,
  database: SecurityDatabase = db(),
  nowMs = Date.now(),
): Promise<PartnerAnalyticsPayload> {
  await ensurePartnerHubTables().catch(() => undefined);
  const daysCount = analyticsRangeDays(range);
  const sinceDay = daysCount ? bangkokDaysAgo(daysCount - 1, nowMs) : null;
  const sinceUtc = sinceDay ? new Date(`${sinceDay}T00:00:00+07:00`).toISOString() : null;

  const [clicksRes, subClicksRes, bookingsRes] = await Promise.all([
    sinceDay
      ? database
          .prepare("SELECT day, clicks FROM partner_hub_clicks WHERE partner_id = ? AND day >= ? ORDER BY day ASC")
          .bind(partnerId, sinceDay)
          .all<{ day: string; clicks: number }>()
          .catch(() => ({ results: [] as Array<{ day: string; clicks: number }> }))
      : database
          .prepare("SELECT day, clicks FROM partner_hub_clicks WHERE partner_id = ? ORDER BY day ASC")
          .bind(partnerId)
          .all<{ day: string; clicks: number }>()
          .catch(() => ({ results: [] as Array<{ day: string; clicks: number }> })),
    sinceDay
      ? database
          .prepare("SELECT sub_id, COALESCE(SUM(clicks), 0) AS clicks FROM partner_hub_subid_clicks WHERE partner_id = ? AND day >= ? GROUP BY sub_id")
          .bind(partnerId, sinceDay)
          .all<{ sub_id: string; clicks: number }>()
          .catch(() => ({ results: [] as Array<{ sub_id: string; clicks: number }> }))
      : database
          .prepare("SELECT sub_id, COALESCE(SUM(clicks), 0) AS clicks FROM partner_hub_subid_clicks WHERE partner_id = ? GROUP BY sub_id")
          .bind(partnerId)
          .all<{ sub_id: string; clicks: number }>()
          .catch(() => ({ results: [] as Array<{ sub_id: string; clicks: number }> })),
    sinceUtc
      ? database
          .prepare(
            `SELECT pb.created_at, b.status,
                    b.total AS net_fare_thb,
                    CAST(ROUND(pb.commission_minor / 100.0) AS INTEGER) AS commission_thb,
                    pb.sub_id
             FROM partner_bookings pb
             JOIN bookings b ON b.reference = pb.booking_reference
             WHERE pb.partner_id = ?
               AND pb.created_at >= ?
               AND b.status NOT IN ('pending_payment', ${CANCELLED_SQL})`,
          )
          .bind(partnerId, sinceUtc)
          .all<{ created_at: string; status: string; net_fare_thb: number; commission_thb: number; sub_id: string | null }>()
      : database
          .prepare(
            `SELECT pb.created_at, b.status,
                    b.total AS net_fare_thb,
                    CAST(ROUND(pb.commission_minor / 100.0) AS INTEGER) AS commission_thb,
                    pb.sub_id
             FROM partner_bookings pb
             JOIN bookings b ON b.reference = pb.booking_reference
             WHERE pb.partner_id = ?
               AND b.status NOT IN ('pending_payment', ${CANCELLED_SQL})`,
          )
          .bind(partnerId)
          .all<{ created_at: string; status: string; net_fare_thb: number; commission_thb: number; sub_id: string | null }>(),
  ]);

  return assembleAnalyticsPayload({
    range,
    nowMs,
    clickRows: clicksRes.results,
    subClickRows: subClicksRes.results,
    bookingRows: bookingsRes.results,
  });
}

export async function getAffiliateStatementCsv(
  affiliateId: string,
  month: string,
  database: SecurityDatabase = db(),
): Promise<string> {
  await ensureAffiliateTables(database);
  const { results } = await database
    .prepare(
      `SELECT b.pickup_date, b.pickup, b.dropoff, b.status,
              ba.via, ba.sub_id, ba.fare_before_discount, ba.discount,
              ba.commission_percent, ba.commission, ba.paid_at
       FROM booking_affiliates ba
       JOIN bookings b ON b.reference = ba.booking_reference
       WHERE ba.affiliate_id = ?
         AND b.pickup_date LIKE ?
         AND b.status <> 'pending_payment'
       ORDER BY b.pickup_date ASC, ba.created_at ASC`,
    )
    .bind(affiliateId, `${month}-%`)
    .all<{
      pickup_date: string;
      pickup: string;
      dropoff: string;
      status: string;
      via: string;
      sub_id: string | null;
      fare_before_discount: number;
      discount: number;
      commission_percent: number;
      commission: number;
      paid_at: string | null;
    }>();

  const rows: StatementRow[] = results.map((r) => ({
    pickupDate: r.pickup_date,
    route: `${shortPlaceLabel(r.pickup)} -> ${shortPlaceLabel(r.dropoff)}`,
    channel: formatChannelLabel(r.via),
    subId: r.sub_id ?? "",
    status: r.status,
    netFareThb: Math.max(0, Number(r.fare_before_discount ?? 0) - Number(r.discount ?? 0)),
    commissionRatePct: Number(r.commission_percent ?? 0),
    commissionThb: CANCELLED_SET.has(r.status) ? 0 : Math.max(0, Number(r.commission ?? 0)),
    payoutStatus: computePayoutStatusLabel(r.status, r.paid_at, r.pickup_date),
  }));

  return buildStatementCsv(rows);
}

export async function getPartnerHubStatementCsv(
  partnerId: string,
  commissionPercent: number,
  month: string,
  database: SecurityDatabase = db(),
): Promise<string> {
  await ensurePartnerHubTables().catch(() => undefined);
  const { results } = await database
    .prepare(
      `SELECT b.pickup_date, b.pickup, b.dropoff, b.status, b.total,
              pb.attribution_via, pb.sub_id, pb.commission_minor, pb.settled_at
       FROM partner_bookings pb
       JOIN bookings b ON b.reference = pb.booking_reference
       WHERE pb.partner_id = ?
         AND b.pickup_date LIKE ?
         AND b.status <> 'pending_payment'
       ORDER BY b.pickup_date ASC, pb.created_at ASC`,
    )
    .bind(partnerId, `${month}-%`)
    .all<{
      pickup_date: string;
      pickup: string;
      dropoff: string;
      status: string;
      total: number;
      attribution_via: string;
      sub_id: string | null;
      commission_minor: number;
      settled_at: string | null;
    }>();

  const rows: StatementRow[] = results.map((r) => ({
    pickupDate: r.pickup_date,
    route: `${shortPlaceLabel(r.pickup)} -> ${shortPlaceLabel(r.dropoff)}`,
    channel: formatChannelLabel(r.attribution_via),
    subId: r.sub_id ?? "",
    status: r.status,
    netFareThb: Math.max(0, Math.round(Number(r.total ?? 0))),
    commissionRatePct: Number(commissionPercent ?? 0),
    commissionThb: CANCELLED_SET.has(r.status) ? 0 : Math.max(0, Math.round(Number(r.commission_minor ?? 0) / 100)),
    payoutStatus: computePayoutStatusLabel(r.status, r.settled_at, r.pickup_date),
  }));

  return buildStatementCsv(rows);
}
