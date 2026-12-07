import { env } from "cloudflare:workers";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { bookings, bookingStorefronts, storefronts } from "@/db/schema";
import type { SecurityDatabase, SecurityStatement } from "@/lib/worker-db";

export type Storefront = typeof storefronts.$inferSelect;
export const STORE_COOKIE = "wd_store";
export const STORE_COOKIE_DAYS = 30;
export const STORE_SLUG_RE = /^[a-z0-9-]{2,40}$/;
export const STORE_SOURCE_PATTERN = /^store:[a-z0-9-]{2,40}$/;
export const STOREFRONT_LOGO_PREFIX = "/api/storefront-logos/";
export const STOREFRONT_LOGO_NAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export const storeSource = (slug: string) => `store:${slug}`;

export function isSafeStorefrontLogoUrl(url: string): boolean {
  return (
    typeof url === "string" &&
    url.startsWith(STOREFRONT_LOGO_PREFIX) &&
    STOREFRONT_LOGO_NAME_RE.test(url.slice(STOREFRONT_LOGO_PREFIX.length))
  );
}

export type PublicStorefrontBranding = {
  slug: string;
  name: string;
  logoUrl: string | null;
  discountPercent: number;
};

/** Safe public branding payload only — never exposes phone, contactName, commissionPercent, or internal IDs. */
export function toPublicStorefrontBranding(
  store: Pick<Storefront, "slug" | "name" | "logoUrl" | "discountPercent">,
): PublicStorefrontBranding {
  return {
    slug: store.slug,
    name: store.name,
    logoUrl: store.logoUrl && isSafeStorefrontLogoUrl(store.logoUrl) ? store.logoUrl : null,
    discountPercent: store.discountPercent,
  };
}

/** Read and strictly validate the co-branded storefront slug from the `wd_store` cookie. */
export function storeFromRequest(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${STORE_COOKIE}=`)) continue;
    const raw = trimmed.slice(STORE_COOKIE.length + 1).trim();
    return STORE_SLUG_RE.test(raw) ? raw : null;
  }
  return null;
}

export function storefrontCookieHeader(slug: string, secure: boolean): string {
  return `${STORE_COOKIE}=${slug}; Path=/; Max-Age=${STORE_COOKIE_DAYS * 86400}; SameSite=Lax; HttpOnly${secure ? "; Secure" : ""}`;
}

const rawDb = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;

let readyForDb: SecurityDatabase | null = null;
let readyPromise: Promise<void> | null = null;

/**
 * Idempotent schema ensure for co-branded QR storefronts (`logo_url`, `storefront_scans`,
 * `storefront_transactions`). Mirrors `ensureAffiliateTables()` so the feature works cleanly
 * even before `drizzle/0146_storefront_cobrand_transactions.sql` is applied remotely.
 */
export function ensureStorefrontCobrandTables(): Promise<void> {
  const db = rawDb();
  if (readyForDb === db && readyPromise) return readyPromise;
  readyForDb = db;
  readyPromise = (async () => {
    for (const sql of [
      `CREATE TABLE IF NOT EXISTS storefront_scans (
        storefront_id TEXT NOT NULL,
        day TEXT NOT NULL,
        scans INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (storefront_id, day)
      )`,
      `CREATE TABLE IF NOT EXISTS storefront_transactions (
        booking_reference TEXT PRIMARY KEY,
        storefront_id TEXT NOT NULL,
        storefront_slug TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        customer_email TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        service_type TEXT NOT NULL,
        vehicle TEXT NOT NULL,
        pickup TEXT NOT NULL,
        dropoff TEXT NOT NULL,
        pickup_date TEXT NOT NULL,
        pickup_time TEXT NOT NULL,
        fare_before_discount INTEGER NOT NULL,
        discount_percent REAL NOT NULL,
        discount INTEGER NOT NULL,
        total_paid INTEGER NOT NULL,
        commission_percent REAL NOT NULL,
        commission INTEGER NOT NULL,
        payment_method TEXT NOT NULL,
        payment_status TEXT NOT NULL DEFAULT 'pending' CHECK(payment_status IN ('pending', 'paid', 'cash_at_store', 'cancelled', 'refunded')),
        paid_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_storefront_tx_store_created ON storefront_transactions(storefront_id, created_at DESC)`,
    ]) {
      await db.prepare(sql).run();
    }
    await db
      .prepare("ALTER TABLE storefronts ADD COLUMN logo_url TEXT")
      .run()
      .catch(() => undefined);
  })().catch((error) => {
    readyForDb = null;
    readyPromise = null;
    throw error;
  });
  return readyPromise;
}

/** URL-safe store code, e.g. "Siam Hotel" → "siam-hotel". */
export function storeSlug(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "store";
}

export async function storefrontBySlug(slug: string, activeOnly = true): Promise<Storefront | null> {
  const clean = slug.trim().toLowerCase();
  if (!STORE_SLUG_RE.test(clean)) return null;
  await ensureStorefrontCobrandTables().catch(() => undefined);
  const [row] = await getDb().select().from(storefronts).where(eq(storefronts.slug, clean)).limit(1).catch(() => []);
  if (!row || (activeOnly && !row.active)) return null;
  return row;
}

/** Validates an active storefront slug and increments today's Bangkok daily QR scan count. */
export async function recordStorefrontScan(slug: string): Promise<Storefront | null> {
  const store = await storefrontBySlug(slug, true);
  if (!store) return null;
  await ensureStorefrontCobrandTables();
  const day = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  await rawDb()
    .prepare(
      `INSERT INTO storefront_scans (storefront_id, day, scans)
       VALUES (?, ?, 1)
       ON CONFLICT(storefront_id, day) DO UPDATE SET scans = scans + 1`,
    )
    .bind(store.id, day)
    .run();
  return store;
}

/** Returns map of storefrontId → total QR scans over the past `days` days (Bangkok time). */
export async function storefrontScanCounts(days = 30): Promise<Map<string, number>> {
  await ensureStorefrontCobrandTables();
  const safeDays = Math.max(1, Math.min(365, Math.trunc(days)));
  const since = new Date(Date.now() + 7 * 3600_000 - safeDays * 86400_000).toISOString().slice(0, 10);
  const { results } = await rawDb()
    .prepare(
      `SELECT storefront_id, COALESCE(SUM(scans), 0) AS total
       FROM storefront_scans
       WHERE day >= ?
       GROUP BY storefront_id`,
    )
    .bind(since)
    .all<{ storefront_id: string; total: number }>();
  return new Map(results.map((r) => [r.storefront_id, Number(r.total ?? 0)]));
}

export type StorefrontTransactionPaymentStatus =
  | "pending"
  | "paid"
  | "cash_at_store"
  | "cancelled"
  | "refunded";

export type StorefrontTransactionRow = {
  bookingReference: string;
  storefrontId: string;
  storefrontSlug: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  serviceType: string;
  vehicle: string;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  pickupTime: string;
  fareBeforeDiscount: number;
  discountPercent: number;
  discount: number;
  totalPaid: number;
  commissionPercent: number;
  commission: number;
  paymentMethod: string;
  paymentStatus: StorefrontTransactionPaymentStatus;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type RawStorefrontTransactionRow = {
  booking_reference: string;
  storefront_id: string;
  storefront_slug: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  service_type: string;
  vehicle: string;
  pickup: string;
  dropoff: string;
  pickup_date: string;
  pickup_time: string;
  fare_before_discount: number;
  discount_percent: number;
  discount: number;
  total_paid: number;
  commission_percent: number;
  commission: number;
  payment_method: string;
  payment_status: StorefrontTransactionPaymentStatus;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
};

/** Prepared atomic statement to collect a full storefront transaction inside checkout's batch. */
export async function storefrontTransactionStatement(input: {
  bookingReference: string;
  storefrontId: string;
  storefrontSlug: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  serviceType: string;
  vehicle: string;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  pickupTime: string;
  fareBeforeDiscount: number;
  discountPercent: number;
  discount: number;
  totalPaid: number;
  commissionPercent: number;
  commission: number;
  paymentMethod: string;
  paymentStatus: StorefrontTransactionPaymentStatus;
  paidAt?: string | null;
  createdAt: string;
}): Promise<SecurityStatement> {
  await ensureStorefrontCobrandTables();
  return rawDb()
    .prepare(
      `INSERT INTO storefront_transactions (
        booking_reference, storefront_id, storefront_slug,
        customer_name, customer_email, customer_phone,
        service_type, vehicle, pickup, dropoff, pickup_date, pickup_time,
        fare_before_discount, discount_percent, discount, total_paid,
        commission_percent, commission, payment_method, payment_status,
        paid_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(booking_reference) DO NOTHING`,
    )
    .bind(
      input.bookingReference,
      input.storefrontId,
      input.storefrontSlug,
      input.customerName,
      input.customerEmail,
      input.customerPhone,
      input.serviceType,
      input.vehicle,
      input.pickup,
      input.dropoff,
      input.pickupDate,
      input.pickupTime,
      input.fareBeforeDiscount,
      input.discountPercent,
      input.discount,
      input.totalPaid,
      input.commissionPercent,
      input.commission,
      input.paymentMethod,
      input.paymentStatus,
      input.paidAt ?? null,
      input.createdAt,
      input.createdAt,
    );
}

/** Lists collected transaction rows for a storefront partner, newest first. */
export async function storefrontTransactions(
  storefrontId: string,
  limit = 200,
): Promise<StorefrontTransactionRow[]> {
  await ensureStorefrontCobrandTables();
  const bounded = Math.max(1, Math.min(500, Math.trunc(limit)));
  const { results } = await rawDb()
    .prepare(
      `SELECT booking_reference, storefront_id, storefront_slug,
              customer_name, customer_email, customer_phone,
              service_type, vehicle, pickup, dropoff, pickup_date, pickup_time,
              fare_before_discount, discount_percent, discount, total_paid,
              commission_percent, commission, payment_method, payment_status,
              paid_at, created_at, updated_at
       FROM storefront_transactions
       WHERE storefront_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .bind(storefrontId, bounded)
    .all<RawStorefrontTransactionRow>();

  return results.map((r) => ({
    bookingReference: r.booking_reference,
    storefrontId: r.storefront_id,
    storefrontSlug: r.storefront_slug,
    customerName: r.customer_name,
    customerEmail: r.customer_email,
    customerPhone: r.customer_phone,
    serviceType: r.service_type,
    vehicle: r.vehicle,
    pickup: r.pickup,
    dropoff: r.dropoff,
    pickupDate: r.pickup_date,
    pickupTime: r.pickup_time,
    fareBeforeDiscount: Number(r.fare_before_discount),
    discountPercent: Number(r.discount_percent),
    discount: Number(r.discount),
    totalPaid: Number(r.total_paid),
    commissionPercent: Number(r.commission_percent),
    commission: Number(r.commission),
    paymentMethod: r.payment_method,
    paymentStatus: r.payment_status,
    paidAt: r.paid_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

/**
 * Updates a collected storefront transaction's payment status once payment finishes,
 * cancels, or is refunded. Safe no-op for bookings not attributed to a storefront.
 */
export async function syncStorefrontTransactionPayment(
  bookingReference: string,
  status: "paid" | "cancelled" | "refunded",
  paidAt?: string | null,
): Promise<number> {
  if (!bookingReference) return 0;
  await ensureStorefrontCobrandTables();
  const now = new Date().toISOString();
  const effectivePaidAt = status === "paid" ? (paidAt ?? now) : null;
  const result = await rawDb()
    .prepare(
      `UPDATE storefront_transactions
       SET payment_status = ?,
           paid_at = CASE WHEN ? = 'paid' THEN COALESCE(paid_at, ?) ELSE paid_at END,
           updated_at = ?
       WHERE booking_reference = ?`,
    )
    .bind(status, status, effectivePaidAt, now, bookingReference)
    .run();
  return Number(result.meta?.changes ?? 0);
}

/** The store's special price: a % off the fare (add-ons are never discounted). */
export function storeDiscount(fare: number, percent: number) {
  return Math.max(0, Math.min(fare, Math.round((fare * percent) / 100)));
}

/** Commission on the fare the customer actually pays (after the store's special price). */
export function storeCommission(fareAfterDiscount: number, percent: number) {
  return Math.max(0, Math.round((fareAfterDiscount * percent) / 100));
}

export type CommissionState = "pending" | "earned" | "cancelled";
/** Earned once the ride is completed; nothing is owed for cancelled rides. */
export function commissionState(bookingStatus: string): CommissionState {
  if (bookingStatus === "completed") return "earned";
  if (bookingStatus === "cancelled" || bookingStatus === "no_show" || bookingStatus === "binned") return "cancelled";
  return "pending";
}

export type StoreBookingRow = {
  reference: string; customerName: string; pickupDate: string; pickupTime: string; pickup: string; dropoff: string;
  status: string; total: number; discount: number; commission: number; cashAtStore: boolean; settledAt: string | null; state: CommissionState;
};

/** Every storefront booking, newest first, with its commission state. */
export async function storefrontBookings(storefrontIds?: string[]) {
  const rows = await getDb().select({
    storefrontId: bookingStorefronts.storefrontId, discount: bookingStorefronts.discount, commission: bookingStorefronts.commission,
    cashAtStore: bookingStorefronts.cashAtStore, settledAt: bookingStorefronts.settledAt,
    reference: bookings.reference, customerName: bookings.customerName, pickupDate: bookings.pickupDate, pickupTime: bookings.pickupTime,
    pickup: bookings.pickup, dropoff: bookings.dropoff, status: bookings.status, total: bookings.total,
  })
    .from(bookingStorefronts)
    .innerJoin(bookings, eq(bookings.reference, bookingStorefronts.bookingReference))
    .where(storefrontIds?.length ? inArray(bookingStorefronts.storefrontId, storefrontIds) : undefined)
    .limit(2000)
    .catch((error) => { console.error("storefrontBookings failed", error); return []; });
  return rows.map((r) => ({
    ...r,
    state: commissionState(r.status),
  })).sort((a, b) => `${b.pickupDate}${b.pickupTime}`.localeCompare(`${a.pickupDate}${a.pickupTime}`));
}

/**
 * Settlement for one store. Cash taken at the counter belongs to Waydidi minus the
 * store's commission; card payments come to Waydidi, which then owes the commission.
 * Positive = the store owes Waydidi; negative = Waydidi owes the store.
 */
export function storeBalance(rows: Pick<StoreBookingRow, "total" | "commission" | "cashAtStore" | "settledAt" | "state">[]) {
  let earned = 0, pendingCommission = 0, cashHeld = 0, balance = 0;
  for (const r of rows) {
    if (r.state === "pending") pendingCommission += r.commission;
    if (r.state !== "earned" || r.settledAt) continue;
    earned += r.commission;
    if (r.cashAtStore) { cashHeld += r.total; balance += r.total - r.commission; } else balance -= r.commission;
  }
  return { earned, pendingCommission, cashHeld, balance };
}

export async function settleStoreBookings(storefrontId: string) {
  const rows = await storefrontBookings([storefrontId]);
  const refs = rows.filter((r) => r.state === "earned" && !r.settledAt).map((r) => r.reference);
  if (refs.length) await getDb().update(bookingStorefronts).set({ settledAt: new Date().toISOString() })
    .where(and(eq(bookingStorefronts.storefrontId, storefrontId), inArray(bookingStorefronts.bookingReference, refs)));
  return refs.length;
}
