import { env } from "cloudflare:workers";
import { WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { sendTripEmail, type EmailDelivery } from "@/lib/email";
import {
  WAYDIDI_TRIPADVISOR_URL,
  type PostReviewRewardPayload,
} from "@/lib/modules/reviews/shared";
import { hasConfiguredReviewSecret } from "@/lib/modules/reviews";
import { normalizeCode } from "@/lib/promo";
import { FRIEND_DISCOUNT, MIN_FARE, referralCode } from "@/lib/referrals";
import { sha256 } from "@/lib/security";
import { publicSiteUrl } from "@/lib/site";
import { esc } from "@/lib/telegram/cards";
import { sendCard, telegramConfigured } from "@/lib/telegram/client";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";
import type { SecurityDatabase } from "@/lib/worker-db";

export const POST_TRIP_SETTING_KEY = "post_trip_followup_enabled";
export const WAIT_AFTER_COMPLETION_MS = 2 * 60 * 60 * 1000;
export const MAX_BACKFILL_LOOKBACK_MS = 72 * 60 * 60 * 1000;
export const MAX_PICKUP_LOOKBACK_DAYS = 7;
export const MAX_BATCH_PER_RUN = 15;
export const MAX_SEND_ATTEMPTS = 3;
export const RETRY_BACKOFF_MS = 30 * 60 * 1000;

export const GUEST_DISCOUNT_THB = 100;
export const GUEST_MIN_FARE_THB = 500;
export const GUEST_MAX_USES = 5;
export const GUEST_CODE_TTL_DAYS = 180;

const GUEST_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const GUEST_CODE_RE = /^RIDE[A-HJ-NP-Z2-9]{8}$/;
const DELIVERABLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BLOCKED_EMAIL_DOMAINS = [".invalid", ".example", "waydidi.internal"];
const BAD_PAYMENT_STATUSES = new Set(["refunded", "disputed", "failed", "expired"]);
const BAD_REFUND_STATUSES = new Set([
  "refunded",
  "partially_refunded",
  "approved",
  "awaiting_approval",
  "processing",
]);
const RELEASED_PROMO_STATUSES = ["expired", "payment_failed"] as const;

export type PostTripFollowupDeps = {
  db?: SecurityDatabase;
  envVars?: Record<string, string | undefined>;
  now?: () => Date;
  sendEmailImpl?: typeof sendTripEmail;
  sendTelegramImpl?: typeof sendCard;
};

const defaultDb = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;
const defaultVars = (): Record<string, string | undefined> =>
  env as unknown as Record<string, string | undefined>;

const BOOTSTRAP_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_by TEXT,
    updated_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS post_trip_followups (
    booking_reference TEXT PRIMARY KEY REFERENCES bookings(reference),
    id TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
      'pending',
      'sending',
      'sent',
      'outcome_unknown',
      'failed_retryable',
      'failed',
      'skipped_reviewed',
      'skipped_ineligible'
    )),
    channel TEXT NOT NULL DEFAULT 'email' CHECK(channel IN ('email')),
    completed_at TEXT NOT NULL,
    eligible_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_attempt_at TEXT,
    next_retry_at TEXT,
    sent_at TEXT,
    last_error TEXT,
    referral_code TEXT,
    referral_kind TEXT CHECK(referral_kind IS NULL OR referral_kind IN ('member_friend', 'guest_share')),
    customer_id TEXT,
    owner_email_hash TEXT,
    owner_phone_last9 TEXT,
    referral_discount_thb INTEGER NOT NULL DEFAULT 100,
    referral_min_fare_thb INTEGER NOT NULL DEFAULT 500,
    referral_max_uses INTEGER NOT NULL DEFAULT 5,
    referral_expires_at TEXT,
    reviewed_at TEXT,
    review_id TEXT,
    review_rating INTEGER CHECK(review_rating IS NULL OR (review_rating >= 1 AND review_rating <= 5)),
    low_rating_alert_sent_at TEXT,
    triggered_by TEXT NOT NULL DEFAULT 'cron',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_post_trip_followups_status_eligible
    ON post_trip_followups(status, eligible_at)`,
  `CREATE INDEX IF NOT EXISTS idx_post_trip_followups_sent_at
    ON post_trip_followups(sent_at DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uidx_post_trip_followups_guest_code
    ON post_trip_followups(referral_code)
    WHERE referral_kind = 'guest_share' AND referral_code IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_post_trip_followups_referral_code
    ON post_trip_followups(referral_code)
    WHERE referral_code IS NOT NULL`,
] as const;

const schemaReady = new WeakMap<SecurityDatabase, Promise<void>>();

/** Idempotent runtime DDL bootstrap (Cloudflare Workers Builds does not auto-run migrations). */
export function ensurePostTripFollowupSchema(
  database: SecurityDatabase = defaultDb(),
): Promise<void> {
  let pending = schemaReady.get(database);
  if (!pending) {
    pending = database
      .batch(BOOTSTRAP_STATEMENTS.map((sql) => database.prepare(sql)))
      .then(() => undefined)
      .catch((err) => {
        schemaReady.delete(database);
        throw err;
      });
    schemaReady.set(database, pending);
  }
  return pending;
}

export function isPostTripShareCode(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return GUEST_CODE_RE.test(normalizeCode(raw));
}

export function isValidDeliverableEmail(raw: string | null | undefined): boolean {
  const email = (raw ?? "").trim().toLowerCase();
  if (!email || !DELIVERABLE_EMAIL_RE.test(email)) return false;
  const domain = email.slice(email.lastIndexOf("@") + 1);
  return !BLOCKED_EMAIL_DOMAINS.some(
    (blocked) => domain === blocked.replace(/^\./, "") || domain.endsWith(blocked),
  );
}

export function resolveGoogleReviewUrl(
  vars: Record<string, string | undefined> = defaultVars(),
): string | null {
  const url = String(vars.GOOGLE_BUSINESS_REVIEW_URL || vars.WAYDIDI_REVIEW_URL || "").trim();
  return /^https:\/\//.test(url) ? url : null;
}

export function resolveTripadvisorReviewUrl(
  vars: Record<string, string | undefined> = defaultVars(),
): string {
  const url = String(vars.TRIPADVISOR_REVIEW_URL || "").trim();
  if (/^https:\/\//.test(url)) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" && parsed.hostname) return url;
    } catch {
      // Fall back to the verified Waydidi TripAdvisor URL below.
    }
  }
  return WAYDIDI_TRIPADVISOR_URL;
}

function parseUtcTimestampMs(raw: string): number {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(trimmed)) {
    return Date.parse(`${trimmed.replace(" ", "T")}Z`);
  }
  return Date.parse(trimmed);
}

function siteOrigin(vars: Record<string, string | undefined> = defaultVars()): string {
  return publicSiteUrl(vars.WAYDIDI_PUBLIC_URL);
}

function bangkokDate(timestampMs: number): string {
  return new Date(timestampMs + 7 * 3_600_000).toISOString().slice(0, 10);
}

function normalizePhone(phone: string | null | undefined): string {
  return (phone ?? "").replace(/[^\d+]/g, "");
}

function digitsLast9(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "").slice(-9);
  return digits.length >= 8 ? digits : null;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[ch] ?? ch,
  );
}

function vehicleDisplayName(vehicle: string): string {
  const spec = VEHICLES[vehicle as VehicleId];
  if (spec) return spec.name;
  return vehicle.replaceAll("_", " ");
}

function shortRouteSummary(pickup: string, dropoff: string): string {
  const from = pickup.split(",")[0]?.trim() || pickup;
  const to = dropoff.split(",")[0]?.trim() || dropoff;
  return to ? `${from} → ${to}` : from;
}

async function listExistingTables(database: SecurityDatabase): Promise<Set<string>> {
  const { results } = await database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all<{ name: string }>()
    .catch(() => ({ results: [] }));
  return new Set(results.map((r) => r.name));
}

export type PostTripFollowupSetting = {
  enabled: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
};

export async function getPostTripFollowupSetting(
  database: SecurityDatabase = defaultDb(),
): Promise<PostTripFollowupSetting> {
  await ensurePostTripFollowupSchema(database);
  const row = await database
    .prepare("SELECT value, updated_by, updated_at FROM site_settings WHERE key = ? LIMIT 1")
    .bind(POST_TRIP_SETTING_KEY)
    .first<{ value: string; updated_by: string | null; updated_at: string | null }>()
    .catch(() => null);
  return {
    enabled: row?.value === "on",
    updatedBy: row?.updated_by ?? null,
    updatedAt: row?.updated_at ?? null,
  };
}

export async function setPostTripFollowupEnabled(
  on: boolean,
  updatedBy: string,
  database: SecurityDatabase = defaultDb(),
  nowIso = new Date().toISOString(),
): Promise<PostTripFollowupSetting> {
  await ensurePostTripFollowupSchema(database);
  await database
    .prepare(
      `INSERT INTO site_settings(key, value, updated_by, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`,
    )
    .bind(POST_TRIP_SETTING_KEY, on ? "on" : "off", updatedBy, nowIso)
    .run();
  return { enabled: on, updatedBy, updatedAt: nowIso };
}

/** Records authoritative completion time once the parent booking becomes completed. */
export async function enqueuePostTripFollowup(
  bookingReference: string,
  completedAtIso = new Date().toISOString(),
  database: SecurityDatabase = defaultDb(),
): Promise<void> {
  const ref = bookingReference.trim();
  if (!ref) return;
  await ensurePostTripFollowupSchema(database);
  const completedMs = parseUtcTimestampMs(completedAtIso);
  const safeCompletedIso = Number.isFinite(completedMs)
    ? new Date(completedMs).toISOString()
    : new Date().toISOString();
  const eligibleAtIso = new Date(
    Date.parse(safeCompletedIso) + WAIT_AFTER_COMPLETION_MS,
  ).toISOString();

  await database
    .prepare(
      `INSERT OR IGNORE INTO post_trip_followups (
        booking_reference, id, status, channel, completed_at, eligible_at,
        triggered_by, created_at, updated_at
      ) VALUES (?, ?, 'pending', 'email', ?, ?, 'cron', ?, ?)`,
    )
    .bind(ref, crypto.randomUUID(), safeCompletedIso, eligibleAtIso, safeCompletedIso, safeCompletedIso)
    .run();
}

type FollowupBookingRow = {
  id: number;
  reference: string;
  customer_name: string;
  customer_surname: string | null;
  customer_email: string;
  customer_phone: string | null;
  pickup: string;
  dropoff: string;
  pickup_date: string;
  return_date: string | null;
  vehicle: string;
  status: string;
  payment_method: string;
  payment_status: string | null;
  refund_status: string | null;
  cancelled_at: string | null;
  binned_at: string | null;
  updated_at: string;
};

type ResolvedReferral = {
  code: string;
  kind: "member_friend" | "guest_share";
  customerId: string | null;
  discountThb: number;
  minFareThb: number;
  maxUses: number;
  expiresAt: string | null;
};

async function resolveBookingMember(
  bookingReference: string,
  database: SecurityDatabase,
): Promise<{ id: string; name: string | null } | null> {
  return database
    .prepare(
      `SELECT c.id, c.name
         FROM customer_booking_links l
         JOIN customers c ON c.id = l.customer_id
        WHERE UPPER(l.booking_reference) = UPPER(?)
        LIMIT 1`,
    )
    .bind(bookingReference)
    .first<{ id: string; name: string | null }>()
    .catch(() => null);
}

function randomGuestShareCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let suffix = "";
  for (const b of bytes) {
    suffix += GUEST_CODE_ALPHABET[b % GUEST_CODE_ALPHABET.length];
  }
  return `RIDE${suffix}`;
}

async function guestCodeCollides(code: string, database: SecurityDatabase): Promise<boolean> {
  const inFollowups = await database
    .prepare("SELECT 1 AS x FROM post_trip_followups WHERE referral_code = ? LIMIT 1")
    .bind(code)
    .first<{ x: number }>()
    .catch(() => null);
  if (inFollowups) return true;

  const inPromos = await database
    .prepare("SELECT 1 AS x FROM promo_codes WHERE UPPER(code) = ? LIMIT 1")
    .bind(code)
    .first<{ x: number }>()
    .catch(() => null);
  if (inPromos) return true;

  const inReferrals = await database
    .prepare("SELECT 1 AS x FROM referral_codes WHERE UPPER(code) = ? LIMIT 1")
    .bind(code)
    .first<{ x: number }>()
    .catch(() => null);
  return Boolean(inReferrals);
}

async function resolveOrMintCodeForBooking(
  booking: Pick<FollowupBookingRow, "reference" | "customer_name" | "customer_email" | "customer_phone">,
  nowIso: string,
  database: SecurityDatabase,
): Promise<ResolvedReferral> {
  const existing = await database
    .prepare(
      `SELECT referral_code, referral_kind, customer_id,
              referral_discount_thb, referral_min_fare_thb, referral_max_uses, referral_expires_at
         FROM post_trip_followups
        WHERE booking_reference = ?
        LIMIT 1`,
    )
    .bind(booking.reference)
    .first<{
      referral_code: string | null;
      referral_kind: "member_friend" | "guest_share" | null;
      customer_id: string | null;
      referral_discount_thb: number;
      referral_min_fare_thb: number;
      referral_max_uses: number;
      referral_expires_at: string | null;
    }>();

  if (existing?.referral_code && existing.referral_kind) {
    return {
      code: existing.referral_code,
      kind: existing.referral_kind,
      customerId: existing.customer_id,
      discountThb: existing.referral_discount_thb,
      minFareThb: existing.referral_min_fare_thb,
      maxUses: existing.referral_max_uses,
      expiresAt: existing.referral_expires_at,
    };
  }

  const member = await resolveBookingMember(booking.reference, database);
  if (member) {
    const code = await referralCode({ id: member.id, name: member.name || booking.customer_name });
    await database
      .prepare(
        `UPDATE post_trip_followups
            SET referral_code = ?,
                referral_kind = 'member_friend',
                customer_id = ?,
                referral_discount_thb = ?,
                referral_min_fare_thb = ?,
                referral_expires_at = NULL,
                updated_at = ?
          WHERE booking_reference = ?`,
      )
      .bind(code, member.id, FRIEND_DISCOUNT, MIN_FARE, nowIso, booking.reference)
      .run();
    return {
      code,
      kind: "member_friend",
      customerId: member.id,
      discountThb: FRIEND_DISCOUNT,
      minFareThb: MIN_FARE,
      maxUses: GUEST_MAX_USES,
      expiresAt: null,
    };
  }

  const emailHash = booking.customer_email
    ? await sha256(booking.customer_email.trim().toLowerCase())
    : null;
  const phoneLast9 = digitsLast9(booking.customer_phone);
  const expiresAt = new Date(
    Date.parse(nowIso) + GUEST_CODE_TTL_DAYS * 86_400_000,
  ).toISOString();

  for (let attempt = 0; attempt < 25; attempt++) {
    const code = randomGuestShareCode();
    if (await guestCodeCollides(code, database)) continue;
    try {
      await database
        .prepare(
          `UPDATE post_trip_followups
              SET referral_code = ?,
                  referral_kind = 'guest_share',
                  customer_id = NULL,
                  owner_email_hash = ?,
                  owner_phone_last9 = ?,
                  referral_discount_thb = ?,
                  referral_min_fare_thb = ?,
                  referral_max_uses = ?,
                  referral_expires_at = ?,
                  updated_at = ?
            WHERE booking_reference = ?
              AND referral_code IS NULL`,
        )
        .bind(
          code,
          emailHash,
          phoneLast9,
          GUEST_DISCOUNT_THB,
          GUEST_MIN_FARE_THB,
          GUEST_MAX_USES,
          expiresAt,
          nowIso,
          booking.reference,
        )
        .run();

      const confirmed = await database
        .prepare(
          `SELECT referral_code, referral_kind, customer_id,
                  referral_discount_thb, referral_min_fare_thb, referral_max_uses, referral_expires_at
             FROM post_trip_followups
            WHERE booking_reference = ?
            LIMIT 1`,
        )
        .bind(booking.reference)
        .first<{
          referral_code: string | null;
          referral_kind: "member_friend" | "guest_share" | null;
          customer_id: string | null;
          referral_discount_thb: number;
          referral_min_fare_thb: number;
          referral_max_uses: number;
          referral_expires_at: string | null;
        }>();
      if (confirmed?.referral_code && confirmed.referral_kind) {
        return {
          code: confirmed.referral_code,
          kind: confirmed.referral_kind,
          customerId: confirmed.customer_id,
          discountThb: confirmed.referral_discount_thb,
          minFareThb: confirmed.referral_min_fare_thb,
          maxUses: confirmed.referral_max_uses,
          expiresAt: confirmed.referral_expires_at,
        };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/UNIQUE constraint failed/i.test(msg)) continue;
      throw err;
    }
  }
  throw new Error("Could not generate a unique guest share code.");
}

/**
 * Validates a guest post-trip share code (`RIDE<8-CHAR>`) strictly against `post_trip_followups`
 * (never `promo_codes`). Enforces expiry, min fare, max total uses (5), and 1 use per customer.
 */
export async function checkPostTripShareCode(
  input: {
    code: string;
    total: number;
    email?: string;
    phone?: string;
    customerId?: string | null;
    now?: Date;
  },
  database: SecurityDatabase = defaultDb(),
): Promise<
  | {
      ok: true;
      discount: number;
      finalTotal: number;
      promo: { id: string; code: string; title: string };
    }
  | { ok: false; reason: string }
  | null
> {
  const code = normalizeCode(input.code);
  if (!GUEST_CODE_RE.test(code)) return null;

  await ensurePostTripFollowupSchema(database).catch(() => undefined);
  const row = await database
    .prepare(
      `SELECT id, referral_code, referral_discount_thb, referral_min_fare_thb,
              referral_max_uses, referral_expires_at
         FROM post_trip_followups
        WHERE referral_code = ? AND referral_kind = 'guest_share'
        LIMIT 1`,
    )
    .bind(code)
    .first<{
      id: string;
      referral_code: string;
      referral_discount_thb: number;
      referral_min_fare_thb: number;
      referral_max_uses: number;
      referral_expires_at: string | null;
    }>()
    .catch(() => null);

  if (!row) return null;

  const nowMs = (input.now ?? new Date()).getTime();
  if (!row.referral_expires_at || Date.parse(row.referral_expires_at) <= nowMs) {
    return { ok: false, reason: "This share code has expired." };
  }

  if (input.total < row.referral_min_fare_thb) {
    return {
      ok: false,
      reason: `This share code works on rides from ฿${row.referral_min_fare_thb.toLocaleString("en-US")}.`,
    };
  }

  const promoId = `posttrip:${row.id}`;
  const releasedPlaceholders = RELEASED_PROMO_STATUSES.map(() => "?").join(",");

  const totalRow = await database
    .prepare(
      `SELECT COUNT(*) AS cnt
         FROM promo_redemptions pr
         JOIN bookings b ON b.reference = pr.booking_reference
        WHERE pr.promo_id = ?
          AND b.status NOT IN (${releasedPlaceholders})`,
    )
    .bind(promoId, ...RELEASED_PROMO_STATUSES)
    .first<{ cnt: number }>()
    .catch(() => ({ cnt: 0 }));

  if (Number(totalRow?.cnt ?? 0) >= row.referral_max_uses) {
    return { ok: false, reason: "This share code has reached its maximum uses." };
  }

  const email = (input.email ?? "").trim().toLowerCase();
  const phone = normalizePhone(input.phone);
  const customerId = input.customerId?.trim() || null;

  if (email || phone || customerId) {
    const customerRow = await database
      .prepare(
        `SELECT COUNT(*) AS cnt
           FROM promo_redemptions pr
           JOIN bookings b ON b.reference = pr.booking_reference
          WHERE pr.promo_id = ?
            AND b.status NOT IN (${releasedPlaceholders})
            AND (
              LOWER(pr.customer_email) = ?
              OR pr.customer_phone = ?
              OR (pr.customer_id IS NOT NULL AND pr.customer_id = ?)
            )`,
      )
      .bind(promoId, ...RELEASED_PROMO_STATUSES, email || "-", phone || "-", customerId)
      .first<{ cnt: number }>()
      .catch(() => ({ cnt: 0 }));

    if (Number(customerRow?.cnt ?? 0) >= 1) {
      return { ok: false, reason: "You have already used this share code." };
    }
  }

  const discount = Math.min(row.referral_discount_thb, Math.max(0, input.total - 1));
  return {
    ok: true,
    discount,
    finalTotal: input.total - discount,
    promo: {
      id: promoId,
      code: row.referral_code,
      title: `Waydidi traveler share · ฿${row.referral_discount_thb} off`,
    },
  };
}

/** Builds the shared PostReviewRewardPayload for verified preview / post-submit responses. */
export async function buildPostReviewPayload(
  input: {
    bookingReference: string;
    rating?: number | null;
    existingReviewRating?: number | null;
  },
  deps: Pick<PostTripFollowupDeps, "db" | "envVars"> = {},
): Promise<PostReviewRewardPayload> {
  const database = deps.db ?? defaultDb();
  const vars = deps.envVars ?? defaultVars();
  const effectiveRating = input.rating ?? input.existingReviewRating ?? null;

  let referral: {
    code: string;
    kind: "member_friend" | "guest_share";
    discountThb: number;
    minFareThb: number;
    expiresAt: string | null;
  } | null = null;

  // Never expose a referral code push on a 1-3 star review.
  if (effectiveRating == null || effectiveRating >= 4) {
    const row = await database
      .prepare(
        `SELECT referral_code, referral_kind, referral_discount_thb, referral_min_fare_thb, referral_expires_at
           FROM post_trip_followups
          WHERE UPPER(booking_reference) = UPPER(?)
          LIMIT 1`,
      )
      .bind(input.bookingReference)
      .first<{
        referral_code: string | null;
        referral_kind: "member_friend" | "guest_share" | null;
        referral_discount_thb: number;
        referral_min_fare_thb: number;
        referral_expires_at: string | null;
      }>()
      .catch(() => null);

    if (row?.referral_code && row.referral_kind) {
      referral = {
        code: row.referral_code,
        kind: row.referral_kind,
        discountThb: row.referral_discount_thb,
        minFareThb: row.referral_min_fare_thb,
        expiresAt: row.referral_expires_at,
      };
    }
  }

  return {
    referralCode: referral?.code ?? null,
    referralKind: referral?.kind ?? null,
    discountThb: referral?.discountThb ?? GUEST_DISCOUNT_THB,
    minFareThb: referral?.minFareThb ?? GUEST_MIN_FARE_THB,
    expiresAt: referral?.expiresAt ?? null,
    googleReviewUrl: resolveGoogleReviewUrl(vars),
    tripadvisorUrl: resolveTripadvisorReviewUrl(vars),
    whatsappSupportUrl: WHATSAPP_URL,
  };
}

/**
 * Syncs `post_trip_followups` when a verified review is submitted:
 * - Prevents the 2h cron from sending a redundant review request email.
 * - For 4-5 star early reviewers, mints/resolves their share or referral code immediately.
 */
export async function syncPostTripReviewOutcome(
  input: {
    booking: {
      reference: string;
      customer_name: string;
      customer_email: string;
      customer_phone?: string | null;
    };
    reviewId: string;
    rating: number;
    nowIso: string;
  },
  deps: Pick<PostTripFollowupDeps, "db" | "envVars"> = {},
): Promise<PostReviewRewardPayload> {
  const database = deps.db ?? defaultDb();
  await ensurePostTripFollowupSchema(database);

  const existing = await database
    .prepare("SELECT status FROM post_trip_followups WHERE booking_reference = ? LIMIT 1")
    .bind(input.booking.reference)
    .first<{ status: string }>();

  if (!existing) {
    await database
      .prepare(
        `INSERT OR IGNORE INTO post_trip_followups (
          booking_reference, id, status, channel, completed_at, eligible_at,
          reviewed_at, review_id, review_rating, triggered_by, created_at, updated_at
        ) VALUES (?, ?, 'skipped_reviewed', 'email', ?, ?, ?, ?, ?, 'review', ?, ?)`,
      )
      .bind(
        input.booking.reference,
        crypto.randomUUID(),
        input.nowIso,
        input.nowIso,
        input.nowIso,
        input.reviewId,
        input.rating,
        input.nowIso,
        input.nowIso,
      )
      .run();
  } else {
    await database
      .prepare(
        `UPDATE post_trip_followups
            SET reviewed_at = COALESCE(reviewed_at, ?),
                review_id = COALESCE(review_id, ?),
                review_rating = ?,
                status = CASE WHEN status IN ('pending', 'failed_retryable', 'failed') THEN 'skipped_reviewed' ELSE status END,
                updated_at = ?
          WHERE booking_reference = ?`,
      )
      .bind(input.nowIso, input.reviewId, input.rating, input.nowIso, input.booking.reference)
      .run();
  }

  if (input.rating >= 4) {
    await resolveOrMintCodeForBooking(
      {
        reference: input.booking.reference,
        customer_name: input.booking.customer_name,
        customer_email: input.booking.customer_email,
        customer_phone: input.booking.customer_phone ?? null,
      },
      input.nowIso,
      database,
    ).catch(() => undefined);
  }

  return buildPostReviewPayload(
    { bookingReference: input.booking.reference, rating: input.rating },
    deps,
  );
}

/** Sends a deduped, HTML-escaped, zero-PII Telegram ops alert for 1-3 star verified reviews. */
export async function notifyLowRatingReviewTelegram(
  input: {
    reviewId: string;
    bookingReference: string;
    rating: number;
    punctualityRating: number | null;
    vehicleRating: number | null;
    driverRating: number | null;
    routeLabel: string;
    driverFirstName: string | null;
    reviewerName: string;
    comment: string;
    nowIso: string;
  },
  deps: Pick<PostTripFollowupDeps, "db" | "envVars" | "sendTelegramImpl"> = {},
): Promise<boolean> {
  if (input.rating > 3) return false;
  const database = deps.db ?? defaultDb();
  const vars = deps.envVars ?? defaultVars();

  const isConfigured = deps.sendTelegramImpl
    ? true
    : Boolean(vars.TELEGRAM_BOT_TOKEN && vars.TELEGRAM_CHAT_ID) || telegramConfigured();
  if (!isConfigured) return false;

  const providerEventId = `low_review_alert:${input.reviewId}`;
  let claimed = true;

  try {
    const res = await database
      .prepare(
        `INSERT OR IGNORE INTO booking_events (booking_reference, event_type, provider_event_id, created_at)
         VALUES (?, 'low_review_alert', ?, ?)`,
      )
      .bind(input.bookingReference, providerEventId, input.nowIso)
      .run();
    claimed = Number(res.meta?.changes ?? 0) === 1;
  } catch {
    // Fallback dedupe via post_trip_followups if booking_events is absent in minimal fixtures.
    const row = await database
      .prepare(
        "SELECT low_rating_alert_sent_at FROM post_trip_followups WHERE booking_reference = ? LIMIT 1",
      )
      .bind(input.bookingReference)
      .first<{ low_rating_alert_sent_at: string | null }>()
      .catch(() => null);
    claimed = !row?.low_rating_alert_sent_at;
  }

  if (!claimed) return false;

  const stars = "★".repeat(input.rating) + "☆".repeat(5 - input.rating);
  const subParts = [
    input.punctualityRating != null ? `P:${input.punctualityRating}` : null,
    input.vehicleRating != null ? `V:${input.vehicleRating}` : null,
    input.driverRating != null ? `D:${input.driverRating}` : null,
  ].filter(Boolean);

  const trimmedComment = input.comment.trim().slice(0, 400);
  const lines = [
    "🔴 <b>LOW TRIP REVIEW · Recovery needed</b>",
    "",
    `Booking: <b>${esc(input.bookingReference)}</b>`,
    `Rating: <b>${stars} ${input.rating}/5</b>${subParts.length ? ` (${esc(subParts.join(" · "))})` : ""}`,
    `Route: ${esc(input.routeLabel)}`,
    `Driver: ${esc(input.driverFirstName || "Unassigned")}`,
    `Reviewer: ${esc(input.reviewerName)}`,
    ...(trimmedComment ? ["", `<blockquote>${esc(trimmedComment)}</blockquote>`] : []),
  ];

  const base = siteOrigin(vars);
  const keyboard = [
    [
      {
        text: "Open booking",
        url: `${base}/admin/journeys/${encodeURIComponent(input.bookingReference)}`,
      },
      {
        text: "Post-trip loop",
        url: `${base}/admin/settings#post-trip-loop`,
      },
    ],
  ];

  const cardRow = await database
    .prepare("SELECT telegram_message_id FROM telegram_booking_cards WHERE booking_reference = ? LIMIT 1")
    .bind(input.bookingReference)
    .first<{ telegram_message_id: number }>()
    .catch(() => null);

  const sender = deps.sendTelegramImpl ?? sendCard;
  await sender(lines.join("\n"), keyboard, cardRow?.telegram_message_id ?? undefined);

  await database
    .prepare(
      `UPDATE post_trip_followups
          SET low_rating_alert_sent_at = ?, updated_at = ?
        WHERE booking_reference = ?`,
    )
    .bind(input.nowIso, input.nowIso, input.bookingReference)
    .run()
    .catch(() => undefined);

  return true;
}

type EligibilityCheckResult =
  | { ok: true }
  | { ok: false; reason: string; status: "skipped_reviewed" | "skipped_ineligible" | "too_early" };

async function checkBookingEligibility(
  booking: FollowupBookingRow,
  completedAtIso: string,
  opts: { nowMs: number; manualOverride: boolean; tables: Set<string> },
  database: SecurityDatabase,
): Promise<EligibilityCheckResult> {
  if (booking.status !== "completed" || booking.cancelled_at || booking.binned_at) {
    return { ok: false, reason: "booking_not_completed", status: "skipped_ineligible" };
  }

  if (opts.tables.has("journey_legs")) {
    const incompleteLeg = await database
      .prepare(
        `SELECT 1 AS x FROM journey_legs
          WHERE booking_reference = ? AND status <> 'completed'
          LIMIT 1`,
      )
      .bind(booking.reference)
      .first<{ x: number }>()
      .catch(() => null);
    if (incompleteLeg) {
      return { ok: false, reason: "incomplete_journey_leg", status: "skipped_ineligible" };
    }
  }

  if (booking.payment_method.toLowerCase() === "test") {
    return { ok: false, reason: "test_booking", status: "skipped_ineligible" };
  }
  if (BAD_PAYMENT_STATUSES.has((booking.payment_status ?? "").toLowerCase())) {
    return { ok: false, reason: "payment_status_excluded", status: "skipped_ineligible" };
  }
  if (BAD_REFUND_STATUSES.has((booking.refund_status ?? "").toLowerCase())) {
    return { ok: false, reason: "refund_excluded", status: "skipped_ineligible" };
  }

  if (opts.tables.has("booking_payments")) {
    const badPayment = await database
      .prepare(
        `SELECT 1 AS x FROM booking_payments
          WHERE booking_reference = ?
            AND (
              LOWER(provider) = 'test'
              OR LOWER(status) = 'refunded'
              OR LOWER(COALESCE(dispute_status, 'none')) <> 'none'
            )
          LIMIT 1`,
      )
      .bind(booking.reference)
      .first<{ x: number }>()
      .catch(() => null);
    if (badPayment) {
      return { ok: false, reason: "booking_payment_excluded", status: "skipped_ineligible" };
    }
  }

  if (!isValidDeliverableEmail(booking.customer_email)) {
    return { ok: false, reason: "invalid_email", status: "skipped_ineligible" };
  }

  if (opts.tables.has("trip_reviews")) {
    const reviewed = await database
      .prepare(
        `SELECT 1 AS x FROM trip_reviews
          WHERE booking_id = ? OR UPPER(booking_reference) = UPPER(?)
          LIMIT 1`,
      )
      .bind(booking.id, booking.reference)
      .first<{ x: number }>()
      .catch(() => null);
    if (reviewed) {
      return { ok: false, reason: "already_reviewed", status: "skipped_reviewed" };
    }
  }

  if (opts.tables.has("smart_trips")) {
    const smartTrip = await database
      .prepare(
        `SELECT 1 AS x FROM smart_trips
          WHERE booking_reference = ? AND status = 'accepted'
          LIMIT 1`,
      )
      .bind(booking.reference)
      .first<{ x: number }>()
      .catch(() => null);
    if (smartTrip) {
      return { ok: false, reason: "smart_trip_handled", status: "skipped_ineligible" };
    }
  }

  if (!opts.manualOverride) {
    const completedMs = parseUtcTimestampMs(completedAtIso);
    if (!Number.isFinite(completedMs)) {
      return { ok: false, reason: "invalid_completed_at", status: "skipped_ineligible" };
    }
    const ageMs = opts.nowMs - completedMs;
    if (ageMs < WAIT_AFTER_COMPLETION_MS) {
      return { ok: false, reason: "waiting_2h_window", status: "too_early" };
    }
    if (ageMs > MAX_BACKFILL_LOOKBACK_MS) {
      return { ok: false, reason: "past_72h_lookback", status: "skipped_ineligible" };
    }
    const serviceDate = booking.return_date || booking.pickup_date;
    const minServiceDate = bangkokDate(opts.nowMs - MAX_PICKUP_LOOKBACK_DAYS * 86_400_000);
    if (serviceDate < minServiceDate) {
      return { ok: false, reason: "past_7d_pickup_guard", status: "skipped_ineligible" };
    }
  }

  return { ok: true };
}

function buildEmailContent(input: {
  booking: Pick<FollowupBookingRow, "reference" | "customer_name" | "pickup" | "dropoff" | "vehicle">;
  reviewUrl: string;
  referralCode: string;
  referralKind: "member_friend" | "guest_share";
  discountThb: number;
  minFareThb: number;
}): {
  kicker: string;
  title: string;
  intro: string;
  rows: [string, string][];
  cta: string;
  link: string;
  footer: string;
  tag: string;
  htmlPreview: string;
} {
  const firstName = input.booking.customer_name.trim().split(/\s+/)[0] || "";
  const kicker = "Share your experience on TripAdvisor";
  const title = firstName
    ? `Thanks for traveling with Waydidi, ${firstName}`
    : "Thanks for traveling with Waydidi";
  const route = shortRouteSummary(input.booking.pickup, input.booking.dropoff);
  const vehicle = vehicleDisplayName(input.booking.vehicle);
  const offerTerms =
    input.referralKind === "member_friend"
      ? `฿${input.discountThb} off a friend's first ride (min ฿${input.minFareThb}) + ฿${input.discountThb} thank-you coupon for you`
      : `฿${input.discountThb} off your next ride or share with friends (min ฿${input.minFareThb})`;
  const intro =
    "We hope you had a smooth and comfortable journey. If you enjoyed your trip, we'd love for you to leave a quick review on TripAdvisor—it helps fellow travelers in Thailand find us. We also included a personal ฿100 Waydidi discount code below for your next ride or friends.";
  const rows: [string, string][] = [
    ["Booking", input.booking.reference],
    ["Route", route],
    ["Vehicle", vehicle],
    [input.referralKind === "member_friend" ? "Friend invite code" : "Your share code", input.referralCode],
    ["Discount", offerTerms],
  ];
  const cta = "Review us on TripAdvisor";
  const footer = `Need help with anything from your trip? Message us anytime on WhatsApp: ${WHATSAPP}`;
  const tag = `post-trip-followup-${input.booking.reference.toUpperCase()}`;

  const rowsHtml = rows
    .map(
      ([label, val]) =>
        `<tr><td style="padding:10px 0;border-bottom:1px solid #edf0f4;color:#64748b;font-size:12px;font-weight:700;text-transform:uppercase">${escapeHtml(label)}</td><td style="padding:10px 0 10px 16px;border-bottom:1px solid #edf0f4;color:#0f172a;font-size:14px;font-weight:600;text-align:right">${escapeHtml(val)}</td></tr>`,
    )
    .join("");
  const htmlPreview = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
<p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#d97706">${escapeHtml(kicker)}</p>
<h2 style="margin:0 0 12px;font-size:22px;line-height:1.25">${escapeHtml(title)}</h2>
<p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#334155">${escapeHtml(intro)}</p>
<table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-bottom:20px">${rowsHtml}</table>
<p style="margin:0 0 18px;text-align:center"><a href="${escapeHtml(input.reviewUrl)}" style="display:inline-block;background:#ff8a05;color:#21140a;text-decoration:none;border-radius:999px;padding:12px 24px;font-size:15px;font-weight:700">${escapeHtml(cta)}</a></p>
<p style="margin:0;font-size:12px;line-height:1.5;color:#64748b">${escapeHtml(footer)}</p>
</div>`;

  return { kicker, title, intro, rows, cta, link: input.reviewUrl, footer, tag, htmlPreview };
}

async function discoverMissingCompletedBookings(
  nowMs: number,
  tables: Set<string>,
  database: SecurityDatabase,
): Promise<void> {
  const minServiceDate = bangkokDate(nowMs - MAX_PICKUP_LOOKBACK_DAYS * 86_400_000);
  const completedExprParts: string[] = [];
  if (tables.has("journey_legs")) {
    completedExprParts.push(
      "(SELECT MAX(jl.updated_at) FROM journey_legs jl WHERE jl.booking_reference = b.reference AND jl.status = 'completed')",
    );
  }
  if (tables.has("booking_assignments")) {
    completedExprParts.push(
      "(SELECT MAX(ba.completed_at) FROM booking_assignments ba WHERE ba.booking_reference = b.reference AND ba.completed_at IS NOT NULL)",
    );
  }
  completedExprParts.push("b.updated_at");
  const completedExpr =
    completedExprParts.length > 1
      ? `COALESCE(${completedExprParts.join(", ")})`
      : completedExprParts[0];

  const legFilter = tables.has("journey_legs")
    ? "AND NOT EXISTS (SELECT 1 FROM journey_legs jl WHERE jl.booking_reference = b.reference AND jl.status <> 'completed')"
    : "";

  const { results } = await database
    .prepare(
      `SELECT b.reference, ${completedExpr} AS completed_at
         FROM bookings b
        WHERE b.status = 'completed'
          AND b.cancelled_at IS NULL
          AND b.binned_at IS NULL
          AND COALESCE(b.return_date, b.pickup_date) >= ?
          ${legFilter}
          AND NOT EXISTS (
            SELECT 1 FROM post_trip_followups f WHERE f.booking_reference = b.reference
          )
        ORDER BY b.updated_at DESC
        LIMIT ?`,
    )
    .bind(minServiceDate, MAX_BATCH_PER_RUN * 3)
    .all<{ reference: string; completed_at: string }>()
    .catch(() => ({ results: [] }));

  for (const row of results) {
    await enqueuePostTripFollowup(row.reference, row.completed_at, database);
  }
}

async function claimAndSendOne(
  booking: FollowupBookingRow,
  completedAtIso: string,
  opts: {
    nowMs: number;
    nowIso: string;
    manualOverride: boolean;
    triggeredBy: string;
    tables: Set<string>;
    vars: Record<string, string | undefined>;
    sendEmail: typeof sendTripEmail;
  },
  database: SecurityDatabase,
): Promise<
  | { outcome: "sent"; referralCode: string; referralKind: "member_friend" | "guest_share" }
  | { outcome: "skipped"; reason: string }
  | { outcome: "failed"; reason: string; status: string }
> {
  const eligibility = await checkBookingEligibility(
    booking,
    completedAtIso,
    { nowMs: opts.nowMs, manualOverride: opts.manualOverride, tables: opts.tables },
    database,
  );
  if (!eligibility.ok) {
    if (eligibility.status !== "too_early" && !opts.manualOverride) {
      await database
        .prepare(
          `UPDATE post_trip_followups
              SET status = ?, last_error = ?, updated_at = ?
            WHERE booking_reference = ? AND status IN ('pending', 'failed_retryable')`,
        )
        .bind(eligibility.status, eligibility.reason, opts.nowIso, booking.reference)
        .run()
        .catch(() => undefined);
    }
    return { outcome: "skipped", reason: eligibility.reason };
  }

  const overrideFlag = opts.manualOverride ? 1 : 0;
  const claim = await database
    .prepare(
      `UPDATE post_trip_followups
          SET status = 'sending',
              attempts = attempts + 1,
              last_attempt_at = ?,
              triggered_by = ?,
              updated_at = ?
        WHERE booking_reference = ?
          AND (
            status = 'pending'
            OR (status = 'failed_retryable' AND attempts < ? AND (next_retry_at IS NULL OR next_retry_at <= ?))
            OR (? = 1 AND status = 'failed')
          )
          AND (? = 1 OR eligible_at <= ?)`,
    )
    .bind(
      opts.nowIso,
      opts.triggeredBy,
      opts.nowIso,
      booking.reference,
      MAX_SEND_ATTEMPTS,
      opts.nowIso,
      overrideFlag,
      overrideFlag,
      opts.nowIso,
    )
    .run();

  if (Number(claim.meta?.changes ?? 0) !== 1) {
    return { outcome: "skipped", reason: "already_claimed_or_sent" };
  }

  // Final pre-send re-check against trip_reviews to prevent race with an early reviewer.
  if (opts.tables.has("trip_reviews")) {
    const reviewed = await database
      .prepare(
        `SELECT id, rating, created_at FROM trip_reviews
          WHERE booking_id = ? OR UPPER(booking_reference) = UPPER(?)
          LIMIT 1`,
      )
      .bind(booking.id, booking.reference)
      .first<{ id: string; rating: number; created_at: string }>()
      .catch(() => null);
    if (reviewed) {
      await database
        .prepare(
          `UPDATE post_trip_followups
              SET status = 'skipped_reviewed',
                  reviewed_at = COALESCE(reviewed_at, ?),
                  review_id = COALESCE(review_id, ?),
                  review_rating = COALESCE(review_rating, ?),
                  updated_at = ?
            WHERE booking_reference = ?`,
        )
        .bind(reviewed.created_at, reviewed.id, reviewed.rating, opts.nowIso, booking.reference)
        .run();
      return { outcome: "skipped", reason: "already_reviewed" };
    }
  }

  const currentRow = await database
    .prepare("SELECT attempts FROM post_trip_followups WHERE booking_reference = ? LIMIT 1")
    .bind(booking.reference)
    .first<{ attempts: number }>();
  const attempts = Number(currentRow?.attempts ?? 1);

  const referral = await resolveOrMintCodeForBooking(booking, opts.nowIso, database);
  const reviewUrl = resolveTripadvisorReviewUrl(opts.vars);
  const emailContent = buildEmailContent({
    booking,
    reviewUrl,
    referralCode: referral.code,
    referralKind: referral.kind,
    discountThb: referral.discountThb,
    minFareThb: referral.minFareThb,
  });

  let delivery: EmailDelivery;
  try {
    delivery = await opts.sendEmail({
      to: booking.customer_email,
      kicker: emailContent.kicker,
      title: emailContent.title,
      intro: emailContent.intro,
      rows: emailContent.rows,
      cta: emailContent.cta,
      link: emailContent.link,
      footer: emailContent.footer,
      tag: emailContent.tag,
    });
  } catch {
    delivery = {
      status: "failed",
      retryable: false,
      outcomeUnknown: true,
      failureCode: "network_unknown",
    };
  }

  if (delivery.status === "sent") {
    await database
      .prepare(
        `UPDATE post_trip_followups
            SET status = 'sent', sent_at = ?, last_error = NULL, next_retry_at = NULL, updated_at = ?
          WHERE booking_reference = ?`,
      )
      .bind(opts.nowIso, opts.nowIso, booking.reference)
      .run();
    return { outcome: "sent", referralCode: referral.code, referralKind: referral.kind };
  }

  if (delivery.status === "pending_configuration") {
    await database
      .prepare(
        `UPDATE post_trip_followups
            SET status = 'pending',
                attempts = MAX(0, attempts - 1),
                last_error = 'email_unconfigured',
                next_retry_at = NULL,
                updated_at = ?
          WHERE booking_reference = ?`,
      )
      .bind(opts.nowIso, booking.reference)
      .run();
    return { outcome: "failed", reason: "email_unconfigured", status: "pending" };
  }

  if (delivery.outcomeUnknown) {
    const errCode = delivery.failureCode ?? "network_unknown";
    await database
      .prepare(
        `UPDATE post_trip_followups
            SET status = 'outcome_unknown', last_error = ?, next_retry_at = NULL, updated_at = ?
          WHERE booking_reference = ?`,
      )
      .bind(errCode, opts.nowIso, booking.reference)
      .run();
    return { outcome: "failed", reason: errCode, status: "outcome_unknown" };
  }

  if (delivery.retryable && attempts < MAX_SEND_ATTEMPTS) {
    const nextRetryIso = new Date(opts.nowMs + RETRY_BACKOFF_MS).toISOString();
    const errCode = delivery.failureCode ?? "retryable_error";
    await database
      .prepare(
        `UPDATE post_trip_followups
            SET status = 'failed_retryable', next_retry_at = ?, last_error = ?, updated_at = ?
          WHERE booking_reference = ?`,
      )
      .bind(nextRetryIso, errCode, opts.nowIso, booking.reference)
      .run();
    return { outcome: "failed", reason: errCode, status: "failed_retryable" };
  }

  const finalError = delivery.failureCode ?? "send_failed";
  await database
    .prepare(
      `UPDATE post_trip_followups
          SET status = 'failed', next_retry_at = NULL, last_error = ?, updated_at = ?
        WHERE booking_reference = ?`,
    )
    .bind(finalError, opts.nowIso, booking.reference)
    .run();
  return { outcome: "failed", reason: finalError, status: "failed" };
}

export type PostTripBatchSummary = {
  sent: number;
  skipped: number;
  failed: number;
  reason?: string;
};

/** 5-minute cron sweep: sends up to 15 eligible post-trip review & referral emails. */
export async function sendPostTripFollowups(
  at: Date = new Date(),
  deps: PostTripFollowupDeps = {},
): Promise<PostTripBatchSummary> {
  const database = deps.db ?? defaultDb();
  const vars = deps.envVars ?? defaultVars();
  const nowDate = deps.now ? deps.now() : at;
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();

  await ensurePostTripFollowupSchema(database);

  const setting = await getPostTripFollowupSetting(database);
  if (!setting.enabled) {
    return { sent: 0, skipped: 0, failed: 0, reason: "disabled" };
  }

  const tables = await listExistingTables(database);
  await discoverMissingCompletedBookings(nowMs, tables, database);

  const { results: candidates } = await database
    .prepare(
      `SELECT f.booking_reference, f.completed_at,
              b.id, b.reference, b.customer_name, b.customer_surname, b.customer_email, b.customer_phone,
              b.pickup, b.dropoff, b.pickup_date, b.return_date, b.vehicle, b.status,
              b.payment_method, b.payment_status, b.refund_status, b.cancelled_at, b.binned_at, b.updated_at
         FROM post_trip_followups f
         JOIN bookings b ON b.reference = f.booking_reference
        WHERE (
          f.status = 'pending'
          OR (f.status = 'failed_retryable' AND f.attempts < ? AND (f.next_retry_at IS NULL OR f.next_retry_at <= ?))
        )
          AND f.eligible_at <= ?
        ORDER BY f.eligible_at ASC
        LIMIT ?`,
    )
    .bind(MAX_SEND_ATTEMPTS, nowIso, nowIso, MAX_BATCH_PER_RUN)
    .all<FollowupBookingRow & { booking_reference: string; completed_at: string }>();

  const summary: PostTripBatchSummary = { sent: 0, skipped: 0, failed: 0 };
  const sendEmail = deps.sendEmailImpl ?? sendTripEmail;

  for (const row of candidates) {
    const res = await claimAndSendOne(
      row,
      row.completed_at,
      {
        nowMs,
        nowIso,
        manualOverride: false,
        triggeredBy: "cron",
        tables,
        vars,
        sendEmail,
      },
      database,
    );
    if (res.outcome === "sent") summary.sent += 1;
    else if (res.outcome === "skipped") summary.skipped += 1;
    else summary.failed += 1;
  }

  return summary;
}

/** Read-only preview for Admin Settings: never mutates D1 or sends an email. */
export async function previewFollowupEmail(
  bookingReference: string,
  deps: PostTripFollowupDeps = {},
): Promise<
  | {
      ok: true;
      bookingReference: string;
      subject: string;
      reviewPath: string;
      referralCodePreview: string | null;
      htmlPreview: string;
    }
  | { ok: false; status: number; error: string }
> {
  const database = deps.db ?? defaultDb();
  const vars = deps.envVars ?? defaultVars();
  const ref = bookingReference.trim().toUpperCase();
  if (!ref || ref.length < 4 || ref.length > 64) {
    return { ok: false, status: 400, error: "Enter a valid booking reference." };
  }

  await ensurePostTripFollowupSchema(database);
  const booking = await database
    .prepare(
      `SELECT id, reference, customer_name, customer_surname, customer_email, customer_phone,
              pickup, dropoff, pickup_date, return_date, vehicle, status,
              payment_method, payment_status, refund_status, cancelled_at, binned_at, updated_at
         FROM bookings
        WHERE UPPER(reference) = ?
        LIMIT 1`,
    )
    .bind(ref)
    .first<FollowupBookingRow>();

  if (!booking) {
    return { ok: false, status: 404, error: `Booking ${ref} not found.` };
  }

  const existing = await database
    .prepare(
      `SELECT referral_code, referral_kind, referral_discount_thb, referral_min_fare_thb
         FROM post_trip_followups
        WHERE booking_reference = ?
        LIMIT 1`,
    )
    .bind(booking.reference)
    .first<{
      referral_code: string | null;
      referral_kind: "member_friend" | "guest_share" | null;
      referral_discount_thb: number;
      referral_min_fare_thb: number;
    }>();

  let referralCodePreview = existing?.referral_code ?? null;
  let referralKind: "member_friend" | "guest_share" = existing?.referral_kind ?? "guest_share";

  if (!referralCodePreview) {
    const member = await resolveBookingMember(booking.reference, database);
    if (member) {
      referralKind = "member_friend";
      const existingMemberCode = await database
        .prepare("SELECT code FROM referral_codes WHERE customer_id = ? LIMIT 1")
        .bind(member.id)
        .first<{ code: string }>()
        .catch(() => null);
      referralCodePreview = existingMemberCode?.code ?? "FRIEND(auto-generated)";
    } else {
      referralKind = "guest_share";
      referralCodePreview = "RIDE********";
    }
  }

  const reviewPath = resolveTripadvisorReviewUrl(vars);

  const content = buildEmailContent({
    booking,
    reviewUrl: reviewPath,
    referralCode: referralCodePreview,
    referralKind,
    discountThb:
      existing?.referral_discount_thb ??
      (referralKind === "member_friend" ? FRIEND_DISCOUNT : GUEST_DISCOUNT_THB),
    minFareThb:
      existing?.referral_min_fare_thb ??
      (referralKind === "member_friend" ? MIN_FARE : GUEST_MIN_FARE_THB),
  });

  return {
    ok: true,
    bookingReference: booking.reference,
    subject: content.title,
    reviewPath,
    referralCodePreview,
    htmlPreview: content.htmlPreview,
  };
}

/** Owner manual single-booking send: works when cron is OFF, keeps all eligibility & idempotency guards. */
export async function sendManualFollowupNow(
  bookingReference: string,
  triggeredBy: string,
  deps: PostTripFollowupDeps = {},
): Promise<
  | { ok: true; bookingReference: string; referralCode: string; referralKind: "member_friend" | "guest_share" }
  | { ok: false; status: number; code: string; error: string }
> {
  const database = deps.db ?? defaultDb();
  const vars = deps.envVars ?? defaultVars();
  const nowDate = deps.now ? deps.now() : new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const ref = bookingReference.trim().toUpperCase();

  if (!ref || ref.length < 4 || ref.length > 64) {
    return { ok: false, status: 400, code: "INVALID_REFERENCE", error: "Enter a valid booking reference." };
  }
  if (!deps.sendEmailImpl && (!vars.RESEND_API_KEY || !vars.BOOKING_FROM_EMAIL)) {
    return {
      ok: false,
      status: 503,
      code: "EMAIL_UNCONFIGURED",
      error: "Configure RESEND_API_KEY and BOOKING_FROM_EMAIL before sending follow-up emails.",
    };
  }

  await ensurePostTripFollowupSchema(database);
  const booking = await database
    .prepare(
      `SELECT id, reference, customer_name, customer_surname, customer_email, customer_phone,
              pickup, dropoff, pickup_date, return_date, vehicle, status,
              payment_method, payment_status, refund_status, cancelled_at, binned_at, updated_at
         FROM bookings
        WHERE UPPER(reference) = ?
        LIMIT 1`,
    )
    .bind(ref)
    .first<FollowupBookingRow>();

  if (!booking) {
    return { ok: false, status: 404, code: "NOT_FOUND", error: `Booking ${ref} not found.` };
  }

  const existing = await database
    .prepare("SELECT status, completed_at FROM post_trip_followups WHERE booking_reference = ? LIMIT 1")
    .bind(booking.reference)
    .first<{ status: string; completed_at: string }>();

  if (existing && (existing.status === "sent" || existing.status === "outcome_unknown")) {
    return {
      ok: false,
      status: 409,
      code: "ALREADY_SENT",
      error: `Follow-up for ${booking.reference} already has status "${existing.status}".`,
    };
  }
  if (existing?.status === "skipped_reviewed") {
    return {
      ok: false,
      status: 409,
      code: "ALREADY_REVIEWED",
      error: `Booking ${booking.reference} already has a verified review.`,
    };
  }

  const tables = await listExistingTables(database);
  const completedAt = existing?.completed_at ?? booking.updated_at ?? nowIso;
  const eligibility = await checkBookingEligibility(
    booking,
    completedAt,
    { nowMs, manualOverride: true, tables },
    database,
  );
  if (!eligibility.ok) {
    return {
      ok: false,
      status: 409,
      code: eligibility.reason.toUpperCase(),
      error: `Booking ${booking.reference} is not eligible (${eligibility.reason.replaceAll("_", " ")}).`,
    };
  }

  await enqueuePostTripFollowup(booking.reference, completedAt, database);
  const res = await claimAndSendOne(
    booking,
    completedAt,
    {
      nowMs,
      nowIso,
      manualOverride: true,
      triggeredBy: `owner:${triggeredBy}`,
      tables,
      vars,
      sendEmail: deps.sendEmailImpl ?? sendTripEmail,
    },
    database,
  );

  if (res.outcome === "sent") {
    return {
      ok: true,
      bookingReference: booking.reference,
      referralCode: res.referralCode,
      referralKind: res.referralKind,
    };
  }
  if (res.outcome === "skipped") {
    return {
      ok: false,
      status: 409,
      code: res.reason.toUpperCase(),
      error: `Booking ${booking.reference} could not be sent (${res.reason.replaceAll("_", " ")}).`,
    };
  }
  if (res.reason === "email_unconfigured") {
    return {
      ok: false,
      status: 503,
      code: "EMAIL_UNCONFIGURED",
      error: "Email delivery is not configured.",
    };
  }
  return {
    ok: false,
    status: 502,
    code: "DELIVERY_FAILED",
    error: `Email delivery failed (${res.reason}).`,
  };
}

export type FunnelCounts = {
  sent: number;
  reviewed: number;
  avgRating: number | null;
  lowRatings: number;
  guestCodeRedemptions: number;
  memberReferralRedemptions: number;
  attributedRevenueThb: number;
};

export type RecentFollowupItem = {
  bookingReference: string;
  routeSummary: string;
  pickup: string | null;
  dropoff: string | null;
  pickupDate: string | null;
  status: string;
  sentAt: string | null;
  reviewRating: number | null;
  referralCode: string | null;
  referralKind: "member_friend" | "guest_share" | null;
  redemptionsCount: number;
  lastError: string | null;
};

export type PostTripFollowupDashboard = {
  enabled: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
  readiness: {
    emailConfigured: boolean;
    tripadvisorConfigured: boolean;
    reviewSecretConfigured: boolean;
    googleReviewConfigured: boolean;
    telegramConfigured: boolean;
  };
  stats: {
    last30d: FunnelCounts;
    allTime: FunnelCounts;
  };
  recent: RecentFollowupItem[];
};

async function computeFunnelCounts(
  sinceIso: string | null,
  tables: Set<string>,
  database: SecurityDatabase,
): Promise<FunnelCounts> {
  const sentRow = await database
    .prepare(
      sinceIso
        ? "SELECT COUNT(*) AS cnt FROM post_trip_followups WHERE status = 'sent' AND sent_at >= ?"
        : "SELECT COUNT(*) AS cnt FROM post_trip_followups WHERE status = 'sent'",
    )
    .bind(...(sinceIso ? [sinceIso] : []))
    .first<{ cnt: number }>();

  const reviewRow = await database
    .prepare(
      sinceIso
        ? `SELECT COUNT(*) AS cnt,
                  AVG(review_rating) AS avg_rating,
                  SUM(CASE WHEN review_rating <= 3 THEN 1 ELSE 0 END) AS low_cnt
             FROM post_trip_followups
            WHERE reviewed_at IS NOT NULL AND reviewed_at >= ?`
        : `SELECT COUNT(*) AS cnt,
                  AVG(review_rating) AS avg_rating,
                  SUM(CASE WHEN review_rating <= 3 THEN 1 ELSE 0 END) AS low_cnt
             FROM post_trip_followups
            WHERE reviewed_at IS NOT NULL`,
    )
    .bind(...(sinceIso ? [sinceIso] : []))
    .first<{ cnt: number; avg_rating: number | null; low_cnt: number | null }>();

  let guestCodeRedemptions = 0;
  let guestRevenueThb = 0;
  if (tables.has("promo_redemptions") && tables.has("bookings")) {
    const released = RELEASED_PROMO_STATUSES.map(() => "?").join(",");
    const guestRow = await database
      .prepare(
        sinceIso
          ? `SELECT COUNT(*) AS cnt, COALESCE(SUM(pr.final_total), 0) AS rev
               FROM promo_redemptions pr
               JOIN bookings b ON b.reference = pr.booking_reference
              WHERE pr.promo_id LIKE 'posttrip:%'
                AND b.status NOT IN (${released}, 'cancelled', 'no_show', 'binned')
                AND pr.created_at >= ?`
          : `SELECT COUNT(*) AS cnt, COALESCE(SUM(pr.final_total), 0) AS rev
               FROM promo_redemptions pr
               JOIN bookings b ON b.reference = pr.booking_reference
              WHERE pr.promo_id LIKE 'posttrip:%'
                AND b.status NOT IN (${released}, 'cancelled', 'no_show', 'binned')`,
      )
      .bind(...RELEASED_PROMO_STATUSES, ...(sinceIso ? [sinceIso] : []))
      .first<{ cnt: number; rev: number }>()
      .catch(() => ({ cnt: 0, rev: 0 }));
    guestCodeRedemptions = Number(guestRow?.cnt ?? 0);
    guestRevenueThb = Number(guestRow?.rev ?? 0);
  }

  let memberReferralRedemptions = 0;
  let memberRevenueThb = 0;
  if (tables.has("referral_uses") && tables.has("bookings")) {
    const memberRow = await database
      .prepare(
        sinceIso
          ? `SELECT COUNT(*) AS cnt, COALESCE(SUM(b.total), 0) AS rev
               FROM referral_uses ru
               JOIN bookings b ON b.reference = ru.booking_reference
              WHERE ru.status IN ('pending', 'rewarding', 'rewarded')
                AND b.status NOT IN ('expired', 'payment_failed', 'cancelled', 'no_show', 'binned')
                AND ru.created_at >= ?
                AND EXISTS (
                  SELECT 1 FROM post_trip_followups f
                   WHERE f.referral_kind = 'member_friend'
                     AND f.customer_id = ru.referrer_id
                     AND COALESCE(f.sent_at, f.reviewed_at, f.created_at) <= ru.created_at
                )`
          : `SELECT COUNT(*) AS cnt, COALESCE(SUM(b.total), 0) AS rev
               FROM referral_uses ru
               JOIN bookings b ON b.reference = ru.booking_reference
              WHERE ru.status IN ('pending', 'rewarding', 'rewarded')
                AND b.status NOT IN ('expired', 'payment_failed', 'cancelled', 'no_show', 'binned')
                AND EXISTS (
                  SELECT 1 FROM post_trip_followups f
                   WHERE f.referral_kind = 'member_friend'
                     AND f.customer_id = ru.referrer_id
                     AND COALESCE(f.sent_at, f.reviewed_at, f.created_at) <= ru.created_at
                )`,
      )
      .bind(...(sinceIso ? [sinceIso] : []))
      .first<{ cnt: number; rev: number }>()
      .catch(() => ({ cnt: 0, rev: 0 }));
    memberReferralRedemptions = Number(memberRow?.cnt ?? 0);
    memberRevenueThb = Number(memberRow?.rev ?? 0);
  }

  const avgRaw = reviewRow?.avg_rating;
  return {
    sent: Number(sentRow?.cnt ?? 0),
    reviewed: Number(reviewRow?.cnt ?? 0),
    avgRating: avgRaw != null && Number.isFinite(Number(avgRaw)) ? Number(Number(avgRaw).toFixed(2)) : null,
    lowRatings: Number(reviewRow?.low_cnt ?? 0),
    guestCodeRedemptions,
    memberReferralRedemptions,
    attributedRevenueThb: guestRevenueThb + memberRevenueThb,
  };
}

/** Owner dashboard payload: toggle state, readiness flags, 30d/all-time KPIs, and last 20 follow-ups. */
export async function getPostTripFollowupStats(
  deps: PostTripFollowupDeps = {},
): Promise<PostTripFollowupDashboard> {
  const database = deps.db ?? defaultDb();
  const vars = deps.envVars ?? defaultVars();
  const nowDate = deps.now ? deps.now() : new Date();
  const since30dIso = new Date(nowDate.getTime() - 30 * 86_400_000).toISOString();

  await ensurePostTripFollowupSchema(database);
  const [setting, tables] = await Promise.all([
    getPostTripFollowupSetting(database),
    listExistingTables(database),
  ]);

  const [last30d, allTime] = await Promise.all([
    computeFunnelCounts(since30dIso, tables, database),
    computeFunnelCounts(null, tables, database),
  ]);

  const recentRows = await database
    .prepare(
      `SELECT f.booking_reference, f.id, f.status, f.sent_at, f.review_rating,
              f.referral_code, f.referral_kind, f.customer_id, f.last_error,
              b.pickup, b.dropoff, b.pickup_date
         FROM post_trip_followups f
         LEFT JOIN bookings b ON b.reference = f.booking_reference
        ORDER BY COALESCE(f.sent_at, f.reviewed_at, f.created_at) DESC
        LIMIT 20`,
    )
    .all<{
      booking_reference: string;
      id: string;
      status: string;
      sent_at: string | null;
      review_rating: number | null;
      referral_code: string | null;
      referral_kind: "member_friend" | "guest_share" | null;
      customer_id: string | null;
      last_error: string | null;
      pickup: string | null;
      dropoff: string | null;
      pickup_date: string | null;
    }>();

  const redemptionsByPromoId = new Map<string, number>();
  if (tables.has("promo_redemptions") && tables.has("bookings") && recentRows.results.length) {
    const guestIds = recentRows.results
      .filter((r) => r.referral_kind === "guest_share")
      .map((r) => `posttrip:${r.id}`);
    if (guestIds.length) {
      const placeholders = guestIds.map(() => "?").join(",");
      const released = RELEASED_PROMO_STATUSES.map(() => "?").join(",");
      const counts = await database
        .prepare(
          `SELECT pr.promo_id, COUNT(*) AS cnt
             FROM promo_redemptions pr
             JOIN bookings b ON b.reference = pr.booking_reference
            WHERE pr.promo_id IN (${placeholders})
              AND b.status NOT IN (${released})
            GROUP BY pr.promo_id`,
        )
        .bind(...guestIds, ...RELEASED_PROMO_STATUSES)
        .all<{ promo_id: string; cnt: number }>()
        .catch(() => ({ results: [] }));
      for (const row of counts.results) {
        redemptionsByPromoId.set(row.promo_id, Number(row.cnt));
      }
    }
  }

  const recent: RecentFollowupItem[] = recentRows.results.map((r) => ({
    bookingReference: r.booking_reference,
    routeSummary: r.pickup ? shortRouteSummary(r.pickup, r.dropoff ?? "") : "—",
    pickup: r.pickup ?? null,
    dropoff: r.dropoff ?? null,
    pickupDate: r.pickup_date ?? null,
    status: r.status,
    sentAt: r.sent_at,
    reviewRating: r.review_rating,
    referralCode: r.referral_code,
    referralKind: r.referral_kind,
    redemptionsCount:
      r.referral_kind === "guest_share" ? (redemptionsByPromoId.get(`posttrip:${r.id}`) ?? 0) : 0,
    lastError: r.last_error,
  }));

  return {
    enabled: setting.enabled,
    updatedBy: setting.updatedBy,
    updatedAt: setting.updatedAt,
    readiness: {
      emailConfigured: Boolean(vars.RESEND_API_KEY && vars.BOOKING_FROM_EMAIL),
      tripadvisorConfigured: Boolean(resolveTripadvisorReviewUrl(vars)),
      reviewSecretConfigured: hasConfiguredReviewSecret(vars),
      googleReviewConfigured: Boolean(resolveGoogleReviewUrl(vars)),
      telegramConfigured: Boolean(vars.TELEGRAM_BOT_TOKEN && vars.TELEGRAM_CHAT_ID),
    },
    stats: { last30d, allTime },
    recent,
  };
}
