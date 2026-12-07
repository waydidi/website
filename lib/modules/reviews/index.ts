import { timingSafeEqual } from "node:crypto";
import { env } from "cloudflare:workers";
import { writeAuditLog } from "@/lib/modules/audit";
import { hmacSha256, sha256 } from "@/lib/security";
import { publicSiteUrl } from "@/lib/site";
import { TRANSFER_ROUTES } from "@/lib/transfer-routes";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";
import type { SecurityDatabase } from "@/lib/worker-db";
import {
  MAX_TIP_MINOR,
  MIN_TIP_MINOR,
  TIP_CURRENCY,
  isValidRouteSlug,
  maskBookingReference,
  reviewCategoryForRoute,
  routeLabelFromSlug,
  type PublicReviewItem,
  type RatingBreakdownRow,
  type ReviewCategory,
  type ReviewSummaryStats,
  type RouteReviewCount,
  type VerifiedBookingPreview,
} from "./shared";

export * from "./shared";

export type ReviewDeps = {
  db?: SecurityDatabase;
  envVars?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
};

const defaultDb = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;
const defaultVars = (): Record<string, string | undefined> =>
  env as unknown as Record<string, string | undefined>;

const ELIGIBLE_BOOKING_STATUSES = new Set([
  "paid",
  "confirmed",
  "completed",
  "assigned",
  "in_progress",
]);

const EXPIRED_OFFER_SCORE_PENALTY = 2.0;
const SCORE_PRIOR_WEIGHT = 3;
const SCORE_PRIOR_RATING = 4.2;
const SCORE_BASELINE = 100.0;
const SCORE_PER_STAR = 25.0;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS trip_reviews (
    id TEXT PRIMARY KEY,
    booking_id INTEGER NOT NULL UNIQUE REFERENCES bookings(id),
    booking_reference TEXT NOT NULL UNIQUE,
    driver_id TEXT REFERENCES drivers(id),
    route_slug TEXT,
    rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
    punctuality_rating INTEGER CHECK(punctuality_rating IS NULL OR (punctuality_rating >= 1 AND punctuality_rating <= 5)),
    vehicle_rating INTEGER CHECK(vehicle_rating IS NULL OR (vehicle_rating >= 1 AND vehicle_rating <= 5)),
    driver_rating INTEGER CHECK(driver_rating IS NULL OR (driver_rating >= 1 AND driver_rating <= 5)),
    comment TEXT NOT NULL DEFAULT '',
    reviewer_name TEXT NOT NULL,
    reviewer_country TEXT,
    verified INTEGER NOT NULL DEFAULT 1 CHECK(verified IN (0, 1)),
    published INTEGER NOT NULL DEFAULT 1 CHECK(published IN (0, 1)),
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_trip_reviews_published_created ON trip_reviews(published, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_trip_reviews_route_published ON trip_reviews(route_slug, published, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_trip_reviews_driver ON trip_reviews(driver_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS driver_tips (
    id TEXT PRIMARY KEY,
    booking_id INTEGER NOT NULL REFERENCES bookings(id),
    booking_reference TEXT NOT NULL,
    driver_id TEXT REFERENCES drivers(id),
    amount_minor INTEGER NOT NULL CHECK(amount_minor >= 5000 AND amount_minor <= 500000),
    currency TEXT NOT NULL DEFAULT 'THB' CHECK(currency = 'THB'),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'failed')),
    stripe_session_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_driver_tips_booking ON driver_tips(booking_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_driver_tips_driver_status ON driver_tips(driver_id, status, created_at DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uidx_driver_tips_stripe_session ON driver_tips(stripe_session_id) WHERE stripe_session_id IS NOT NULL`,
] as const;

let schemaReadyFor: SecurityDatabase | null = null;

/** Idempotent D1 schema bootstrap (Cloudflare Workers Builds does not auto-run migrations). */
export async function ensureReviewsTipsSchema(
  database: SecurityDatabase = defaultDb(),
): Promise<void> {
  if (schemaReadyFor === database) return;
  await database.batch(SCHEMA_STATEMENTS.map((sql) => database.prepare(sql)));
  schemaReadyFor = database;
}

/** Constant-time string equality powered by node:crypto timingSafeEqual. */
export function timingSafeStringEqual(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left, "utf8");
  const rightBuf = Buffer.from(right, "utf8");
  if (leftBuf.length !== rightBuf.length) return false;
  return timingSafeEqual(leftBuf, rightBuf);
}

function resolveReviewSecret(vars: Record<string, string | undefined>): string {
  const configured =
    vars.REVIEW_TOKEN_SECRET?.trim() ||
    vars.WAYDIDI_ADMIN_SESSION_SECRET?.trim() ||
    vars.RATE_LIMIT_SALT?.trim();
  if (configured && configured.length > 0) return configured;
  return "waydidi-review-hmac-dev-fallback-key";
}

/** Generates a deterministic HMAC-SHA256 review token scoped to a booking reference. */
export async function signReviewToken(
  bookingReference: string,
  deps: Pick<ReviewDeps, "envVars"> = {},
): Promise<string> {
  const normalizedRef = bookingReference.trim().toUpperCase();
  const secret = resolveReviewSecret(deps.envVars ?? defaultVars());
  return hmacSha256(secret, `waydidi:review:v1:${normalizedRef}`);
}

/** Constant-time verification of a signed booking review token. */
export async function verifyReviewToken(
  bookingReference: string,
  token: string,
  deps: Pick<ReviewDeps, "envVars"> = {},
): Promise<boolean> {
  const trimmed = token.trim();
  if (!/^[a-f0-9]{64}$/i.test(trimmed)) return false;
  const expected = await signReviewToken(bookingReference, deps);
  return timingSafeStringEqual(expected.toLowerCase(), trimmed.toLowerCase());
}

/**
 * Strictly sanitizes user-submitted review copy against XSS/HTML injection.
 * Strips script/style blocks, HTML tags, dangerous URI schemes, and control chars.
 */
export function sanitizeReviewText(raw: string, maxLength = 1500): string {
  let clean = String(raw ?? "");
  clean = clean.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, " ");
  clean = clean.replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, " ");
  clean = clean.replace(/<[^>]*>/g, " ");
  clean = clean.replace(/[<>]/g, "");
  clean = clean.replace(/(?:javascript|vbscript|data)\s*:/gi, "");
  clean = clean.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  clean = clean.replace(/\r\n?/g, "\n");
  clean = clean.replace(/[ \t]+/g, " ");
  clean = clean.replace(/\n{3,}/g, "\n\n");
  return clean.trim().slice(0, maxLength);
}

export function sanitizeReviewerName(
  raw: string | null | undefined,
  fallbackFirstName: string,
  fallbackSurname?: string | null,
): string {
  const cleaned = sanitizeReviewText(raw ?? "", 60).replace(/\n+/g, " ").trim();
  if (cleaned.length >= 2) return cleaned;
  const first = sanitizeReviewText(fallbackFirstName, 40).replace(/\n+/g, " ").trim();
  const surname = sanitizeReviewText(fallbackSurname ?? "", 40).replace(/\n+/g, " ").trim();
  if (first && surname) return `${first} ${surname[0].toUpperCase()}.`;
  if (first) return first;
  return "Verified Traveler";
}

export function sanitizeReviewerCountry(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = sanitizeReviewText(raw, 60).replace(/\n+/g, " ").trim();
  return cleaned.length >= 2 ? cleaned : null;
}

const PLACE_ALIASES: Array<{ slug: string; patterns: RegExp[] }> = [
  { slug: "bkk-airport", patterns: [/\bsuvarnabhumi\b/i, /\bbkk\b/i, /\bbangkok airport\b/i] },
  { slug: "dmk-airport", patterns: [/\bdon\s*mueang\b/i, /\bdon\s*muang\b/i, /\bdmk\b/i] },
  { slug: "phuket-airport", patterns: [/\bphuket\s*(international\s*)?airport\b/i, /\bhkt\b/i] },
  { slug: "krabi-airport", patterns: [/\bkrabi\s*(international\s*)?airport\b/i, /\bkbv\b/i] },
  { slug: "koh-chang-ferry-pier", patterns: [/\bao\s*thammachat\b/i, /\bkoh\s*chang\b/i, /\btrat\s*pier\b/i] },
  { slug: "laem-chabang", patterns: [/\blaem\s*chabang\b/i] },
  { slug: "pattaya", patterns: [/\bpattaya\b/i, /\bjomtien\b/i] },
  { slug: "hua-hin", patterns: [/\bhua\s*hin\b/i, /\bcha[\s-]*am\b/i] },
  { slug: "ayutthaya", patterns: [/\bayutthaya\b/i] },
  { slug: "kanchanaburi", patterns: [/\bkanchanaburi\b/i] },
  { slug: "sai-yok", patterns: [/\bsai\s*yok\b/i] },
  { slug: "patong", patterns: [/\bpatong\b/i] },
  { slug: "kata", patterns: [/\bkata\b/i, /\bkaron\b/i] },
  { slug: "khao-lak", patterns: [/\bkhao\s*lak\b/i] },
  { slug: "ao-nang", patterns: [/\bao\s*nang\b/i] },
  { slug: "krabi", patterns: [/\bkrabi\b/i] },
  { slug: "chiang-mai", patterns: [/\bchiang\s*mai\b/i, /\bcnx\b/i] },
  { slug: "chiang-rai", patterns: [/\bchiang\s*rai\b/i] },
  { slug: "pai", patterns: [/\bpai\b/i] },
  { slug: "sukhothai", patterns: [/\bsukhothai\b/i] },
  { slug: "khao-yai", patterns: [/\bkhao\s*yai\b/i, /\bpak\s*chong\b/i] },
  { slug: "rayong", patterns: [/\brayong\b/i, /\bban\s*phe\b/i] },
  { slug: "bangkok", patterns: [/\bbangkok\b/i, /\bsukhumvit\b/i, /\bsilom\b/i, /\bsiam\b/i, /\bsathorn\b/i] },
];

const ROUTE_SLUG_SET = new Set(TRANSFER_ROUTES.map((r) => r.slug));

function matchPlaceSlug(locationText: string): string | null {
  for (const entry of PLACE_ALIASES) {
    if (entry.patterns.some((pattern) => pattern.test(locationText))) {
      return entry.slug;
    }
  }
  return null;
}

/** Maps a booking's pickup & dropoff (or explicit hint) to a canonical Waydidi transfer route slug. */
export function inferRouteSlug(
  pickup: string,
  dropoff: string,
  hintSlug?: string | null,
): string | null {
  if (hintSlug && isValidRouteSlug(hintSlug.trim().toLowerCase())) {
    return hintSlug.trim().toLowerCase();
  }
  const fromSlug = matchPlaceSlug(pickup);
  const toSlug = matchPlaceSlug(dropoff);
  if (fromSlug && toSlug && fromSlug !== toSlug) {
    const candidate = `${fromSlug}-to-${toSlug}`;
    if (ROUTE_SLUG_SET.has(candidate)) return candidate;
  }
  return null;
}

type BookingRow = {
  id: number;
  reference: string;
  customer_name: string;
  customer_surname: string | null;
  customer_email: string;
  pickup: string;
  dropoff: string;
  pickup_date: string;
  pickup_time: string;
  vehicle: string;
  status: string;
  fulfillment_status: string;
  access_token_hash: string;
  cancelled_at: string | null;
};

export type VerifyBookingInput = {
  bookingReference: string;
  token?: string | null;
  accessToken?: string | null;
  email?: string | null;
};

export type VerifiedBookingResult =
  | {
      ok: true;
      booking: BookingRow;
      verificationMethod: "review_token" | "access_token" | "booking_email";
    }
  | {
      ok: false;
      status: number;
      code: "VERIFICATION_FAILED" | "BOOKING_NOT_ELIGIBLE";
      message: string;
    };

/**
 * Verifies that a caller legitimately owns a confirmed/completed booking before
 * allowing review submission or driver tipping. Fails closed with anti-enumeration
 * responses whenever credentials are missing, tampered, or mismatched.
 */
export async function verifyBookingAccess(
  input: VerifyBookingInput,
  deps: ReviewDeps = {},
): Promise<VerifiedBookingResult> {
  const database = deps.db ?? defaultDb();
  const vars = deps.envVars ?? defaultVars();
  const ref = input.bookingReference.trim().toUpperCase();
  const token = input.token?.trim() || "";
  const accessToken = input.accessToken?.trim() || "";
  const email = input.email?.trim().toLowerCase() || "";

  if (!ref || ref.length < 4 || ref.length > 64) {
    return {
      ok: false,
      status: 403,
      code: "VERIFICATION_FAILED",
      message: "We could not verify this booking. Please check your booking reference and email or review link.",
    };
  }

  if (!token && !accessToken && !email) {
    return {
      ok: false,
      status: 403,
      code: "VERIFICATION_FAILED",
      message: "Booking verification is required. Provide your review link token or booking email address.",
    };
  }

  const booking = await database
    .prepare(
      `SELECT id, reference, customer_name, customer_surname, customer_email,
              pickup, dropoff, pickup_date, pickup_time, vehicle, status,
              fulfillment_status, access_token_hash, cancelled_at
         FROM bookings
        WHERE UPPER(reference) = ?
        LIMIT 1`,
    )
    .bind(ref)
    .first<BookingRow>();

  if (!booking) {
    return {
      ok: false,
      status: 403,
      code: "VERIFICATION_FAILED",
      message: "We could not verify this booking. Please check your booking reference and email or review link.",
    };
  }

  let verificationMethod: "review_token" | "access_token" | "booking_email" | null = null;

  if (token && (await verifyReviewToken(booking.reference, token, { envVars: vars }))) {
    verificationMethod = "review_token";
  }

  if (!verificationMethod && accessToken && booking.access_token_hash) {
    const candidateHash = await sha256(accessToken);
    if (timingSafeStringEqual(candidateHash.toLowerCase(), booking.access_token_hash.toLowerCase())) {
      verificationMethod = "access_token";
    }
  }

  if (!verificationMethod && email && booking.customer_email) {
    const normalizedStored = booking.customer_email.trim().toLowerCase();
    if (normalizedStored && timingSafeStringEqual(email, normalizedStored)) {
      verificationMethod = "booking_email";
    }
  }

  if (!verificationMethod) {
    return {
      ok: false,
      status: 403,
      code: "VERIFICATION_FAILED",
      message: "We could not verify this booking. Please check your booking reference and email or review link.",
    };
  }

  const isEligible =
    !booking.cancelled_at &&
    (ELIGIBLE_BOOKING_STATUSES.has(booking.status.toLowerCase()) ||
      booking.fulfillment_status.toLowerCase() === "completed");

  if (!isEligible) {
    return {
      ok: false,
      status: 403,
      code: "BOOKING_NOT_ELIGIBLE",
      message: "Only confirmed or completed Waydidi bookings can leave a verified review or driver tip.",
    };
  }

  return { ok: true, booking, verificationMethod };
}

async function resolveAssignedDriver(
  bookingReference: string,
  database: SecurityDatabase,
): Promise<{ driverId: string; driverFirstName: string | null } | null> {
  const assignment = await database
    .prepare(
      `SELECT ba.driver_id, d.full_name
         FROM booking_assignments ba
         LEFT JOIN drivers d ON d.id = ba.driver_id
        WHERE UPPER(ba.booking_reference) = ?
          AND ba.revoked_at IS NULL
        ORDER BY CASE WHEN ba.leg = 'outbound' THEN 0 ELSE 1 END, ba.assigned_at DESC
        LIMIT 1`,
    )
    .bind(bookingReference.trim().toUpperCase())
    .first<{ driver_id: string; full_name: string | null }>()
    .catch(() => null);

  if (assignment?.driver_id) {
    const firstName = assignment.full_name?.trim().split(/\s+/)[0] || null;
    return { driverId: assignment.driver_id, driverFirstName: firstName };
  }

  const waterfall = await database
    .prepare(
      `SELECT dw.driver_id, d.full_name
         FROM dispatch_waterfalls dw
         LEFT JOIN drivers d ON d.id = dw.driver_id
        WHERE UPPER(dw.booking_reference) = ?
          AND dw.status = 'ACCEPTED'
        ORDER BY dw.responded_at DESC
        LIMIT 1`,
    )
    .bind(bookingReference.trim().toUpperCase())
    .first<{ driver_id: string; full_name: string | null }>()
    .catch(() => null);

  if (waterfall?.driver_id) {
    const firstName = waterfall.full_name?.trim().split(/\s+/)[0] || null;
    return { driverId: waterfall.driver_id, driverFirstName: firstName };
  }

  return null;
}

/** Verifies a booking and returns a privacy-safe preview for the /reviews/submit UI. */
export async function getVerifiedBookingPreview(
  input: VerifyBookingInput,
  deps: ReviewDeps = {},
): Promise<
  | { ok: true; preview: VerifiedBookingPreview }
  | { ok: false; status: number; code: string; message: string }
> {
  const database = deps.db ?? defaultDb();
  await ensureReviewsTipsSchema(database);

  const access = await verifyBookingAccess(input, deps);
  if (!access.ok) return access;

  const { booking } = access;
  const driver = await resolveAssignedDriver(booking.reference, database);
  const existing = await database
    .prepare(
      `SELECT id, rating, comment, created_at
         FROM trip_reviews
        WHERE booking_id = ? OR UPPER(booking_reference) = ?
        LIMIT 1`,
    )
    .bind(booking.id, booking.reference.toUpperCase())
    .first<{ id: string; rating: number; comment: string; created_at: string }>();

  const routeSlug = inferRouteSlug(booking.pickup, booking.dropoff);
  const vehicleSpec = VEHICLES[booking.vehicle as VehicleId];

  return {
    ok: true,
    preview: {
      reference: booking.reference,
      pickup: booking.pickup,
      dropoff: booking.dropoff,
      pickupDate: booking.pickup_date,
      routeSlug,
      routeLabel: routeLabelFromSlug(routeSlug) ?? `${booking.pickup} to ${booking.dropoff}`,
      vehicleName: vehicleSpec?.name ?? booking.vehicle,
      driverFirstName: driver?.driverFirstName ?? null,
      alreadyReviewed: Boolean(existing),
      existingReview: existing
        ? {
            id: existing.id,
            rating: existing.rating,
            comment: existing.comment,
            createdAt: existing.created_at,
          }
        : null,
    },
  };
}

export type DriverScoreUpdate = {
  driverId: string;
  reviewCount: number;
  averageRating: number;
  weightedRating: number;
  driverScore: number;
  updatedBindingRows: number;
};

function computeSingleReviewWeightedRating(row: {
  rating: number;
  punctuality_rating: number | null;
  vehicle_rating: number | null;
  driver_rating: number | null;
}): number {
  let weightedSum = row.rating * 0.4;
  let weightTotal = 0.4;
  if (row.punctuality_rating != null) {
    weightedSum += row.punctuality_rating * 0.25;
    weightTotal += 0.25;
  }
  if (row.driver_rating != null) {
    weightedSum += row.driver_rating * 0.2;
    weightTotal += 0.2;
  }
  if (row.vehicle_rating != null) {
    weightedSum += row.vehicle_rating * 0.15;
    weightTotal += 0.15;
  }
  return weightedSum / weightTotal;
}

/**
 * Recalculates a driver's weighted V2 Waterfall `driver_score` from verified trip reviews
 * (preserving V2 Waterfall expired-offer penalties) and persists it to `driver_line_bindings`
 * (and `drivers.driver_score` if present).
 */
export async function recalculateDriverScore(
  driverId: string,
  deps: ReviewDeps = {},
): Promise<DriverScoreUpdate | null> {
  const database = deps.db ?? defaultDb();
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();

  const { results: reviews } = await database
    .prepare(
      `SELECT rating, punctuality_rating, vehicle_rating, driver_rating
         FROM trip_reviews
        WHERE driver_id = ? AND verified = 1`,
    )
    .bind(driverId)
    .all<{
      rating: number;
      punctuality_rating: number | null;
      vehicle_rating: number | null;
      driver_rating: number | null;
    }>();

  if (!reviews.length) return null;

  let rawRatingSum = 0;
  let weightedRatingSum = 0;
  for (const row of reviews) {
    rawRatingSum += row.rating;
    weightedRatingSum += computeSingleReviewWeightedRating(row);
  }

  const count = reviews.length;
  const averageRating = Number((rawRatingSum / count).toFixed(2));
  const bayesianWeighted =
    (SCORE_PRIOR_WEIGHT * SCORE_PRIOR_RATING + weightedRatingSum) /
    (SCORE_PRIOR_WEIGHT + count);

  const expiredRow = await database
    .prepare(
      `SELECT COUNT(*) AS cnt
         FROM dispatch_waterfalls
        WHERE driver_id = ? AND status = 'EXPIRED'`,
    )
    .bind(driverId)
    .first<{ cnt: number }>()
    .catch(() => ({ cnt: 0 }));

  const expiredCount = Number(expiredRow?.cnt ?? 0);
  const rawScore =
    SCORE_BASELINE +
    (bayesianWeighted - SCORE_PRIOR_RATING) * SCORE_PER_STAR -
    expiredCount * EXPIRED_OFFER_SCORE_PENALTY;
  const driverScore = Math.max(0, Math.min(125, Number(rawScore.toFixed(2))));

  let updatedBindingRows = 0;
  try {
    const updateRes = await database
      .prepare(
        `UPDATE driver_line_bindings
            SET driver_score = ?, updated_at = ?
          WHERE driver_id = ?`,
      )
      .bind(driverScore, nowIso, driverId)
      .run();
    updatedBindingRows = Number(updateRes.meta?.changes ?? 0);
  } catch {
    // Table may not exist in legacy test fixtures that omit migration 0139.
  }

  // Also sync drivers.driver_score if a schema variant exposes that column.
  try {
    const driverCols = await database
      .prepare("PRAGMA table_info(drivers)")
      .all<{ name: string }>();
    if (driverCols.results.some((col) => col.name === "driver_score")) {
      await database
        .prepare("UPDATE drivers SET driver_score = ?, updated_at = ? WHERE id = ?")
        .bind(driverScore, nowIso, driverId)
        .run();
    }
  } catch {
    // Defensive no-op if PRAGMA or column update is unsupported.
  }

  return {
    driverId,
    reviewCount: count,
    averageRating,
    weightedRating: Number(bayesianWeighted.toFixed(2)),
    driverScore,
    updatedBindingRows,
  };
}

export type SubmitReviewInput = VerifyBookingInput & {
  rating: number;
  punctualityRating?: number | null;
  vehicleRating?: number | null;
  driverRating?: number | null;
  comment?: string | null;
  reviewerName?: string | null;
  reviewerCountry?: string | null;
  routeSlug?: string | null;
  ipHash?: string | null;
};

type TripReviewRow = {
  id: string;
  booking_id: number;
  booking_reference: string;
  driver_id: string | null;
  route_slug: string | null;
  rating: number;
  punctuality_rating: number | null;
  vehicle_rating: number | null;
  driver_rating: number | null;
  comment: string;
  reviewer_name: string;
  reviewer_country: string | null;
  verified: number;
  published: number;
  created_at: string;
};

function toPublicReview(row: TripReviewRow): PublicReviewItem {
  return {
    id: row.id,
    bookingReferenceMasked: maskBookingReference(row.booking_reference),
    routeSlug: row.route_slug,
    routeLabel: routeLabelFromSlug(row.route_slug),
    category: reviewCategoryForRoute(row.route_slug),
    rating: row.rating,
    punctualityRating: row.punctuality_rating,
    vehicleRating: row.vehicle_rating,
    driverRating: row.driver_rating,
    comment: row.comment,
    reviewerName: row.reviewer_name,
    reviewerCountry: row.reviewer_country,
    verified: row.verified === 1,
    createdAt: row.created_at,
  };
}

function isRatingInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;
}

/**
 * Verifies booking ownership, inserts one sanitized review per booking_id,
 * and recalculates the assigned driver's V2 Waterfall driver_score.
 */
export async function submitVerifiedReview(
  input: SubmitReviewInput,
  deps: ReviewDeps = {},
): Promise<
  | { ok: true; review: PublicReviewItem; driverScoreUpdate: DriverScoreUpdate | null }
  | { ok: false; status: number; code: string; message: string }
> {
  const database = deps.db ?? defaultDb();
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  await ensureReviewsTipsSchema(database);

  if (!isRatingInt(input.rating)) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Overall rating must be an integer between 1 and 5.",
    };
  }
  for (const [label, val] of [
    ["Punctuality", input.punctualityRating],
    ["Vehicle", input.vehicleRating],
    ["Driver", input.driverRating],
  ] as const) {
    if (val != null && !isRatingInt(val)) {
      return {
        ok: false,
        status: 400,
        code: "VALIDATION_ERROR",
        message: `${label} rating must be an integer between 1 and 5.`,
      };
    }
  }

  const access = await verifyBookingAccess(input, deps);
  if (!access.ok) return access;

  const { booking } = access;

  const existing = await database
    .prepare(
      `SELECT id FROM trip_reviews WHERE booking_id = ? OR UPPER(booking_reference) = ? LIMIT 1`,
    )
    .bind(booking.id, booking.reference.toUpperCase())
    .first<{ id: string }>();

  if (existing) {
    return {
      ok: false,
      status: 409,
      code: "DUPLICATE_REVIEW",
      message: "A verified review has already been submitted for this booking.",
    };
  }

  const assigned = await resolveAssignedDriver(booking.reference, database);
  const routeSlug = inferRouteSlug(booking.pickup, booking.dropoff, input.routeSlug);
  const comment = sanitizeReviewText(input.comment ?? "", 1500);
  const reviewerName = sanitizeReviewerName(
    input.reviewerName,
    booking.customer_name,
    booking.customer_surname,
  );
  const reviewerCountry = sanitizeReviewerCountry(input.reviewerCountry);

  const reviewId = `rev_${crypto.randomUUID().replace(/-/g, "")}`;
  try {
    await database
      .prepare(
        `INSERT INTO trip_reviews (
          id, booking_id, booking_reference, driver_id, route_slug,
          rating, punctuality_rating, vehicle_rating, driver_rating,
          comment, reviewer_name, reviewer_country, verified, published, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`,
      )
      .bind(
        reviewId,
        booking.id,
        booking.reference,
        assigned?.driverId ?? null,
        routeSlug,
        input.rating,
        input.punctualityRating ?? null,
        input.vehicleRating ?? null,
        input.driverRating ?? null,
        comment,
        reviewerName,
        reviewerCountry,
        nowIso,
      )
      .run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/UNIQUE constraint failed/i.test(msg)) {
      return {
        ok: false,
        status: 409,
        code: "DUPLICATE_REVIEW",
        message: "A verified review has already been submitted for this booking.",
      };
    }
    throw err;
  }

  const driverScoreUpdate = assigned?.driverId
    ? await recalculateDriverScore(assigned.driverId, deps)
    : null;

  await writeAuditLog(
    {
      actorType: "customer",
      actorId: booking.reference,
      action: "review.submitted",
      entityType: "trip_review",
      entityId: reviewId,
      after: {
        bookingReference: booking.reference,
        rating: input.rating,
        punctualityRating: input.punctualityRating ?? null,
        vehicleRating: input.vehicleRating ?? null,
        driverRating: input.driverRating ?? null,
        routeSlug,
        driverId: assigned?.driverId ?? null,
        newDriverScore: driverScoreUpdate?.driverScore ?? null,
        verificationMethod: access.verificationMethod,
      },
      ipHash: input.ipHash ?? null,
      now: nowIso,
    },
    database,
  ).catch(() => undefined);

  const row: TripReviewRow = {
    id: reviewId,
    booking_id: booking.id,
    booking_reference: booking.reference,
    driver_id: assigned?.driverId ?? null,
    route_slug: routeSlug,
    rating: input.rating,
    punctuality_rating: input.punctualityRating ?? null,
    vehicle_rating: input.vehicleRating ?? null,
    driver_rating: input.driverRating ?? null,
    comment,
    reviewer_name: reviewerName,
    reviewer_country: reviewerCountry,
    verified: 1,
    published: 1,
    created_at: nowIso,
  };

  return {
    ok: true,
    review: toPublicReview(row),
    driverScoreUpdate,
  };
}

/** Computes aggregate verified review statistics strictly from live D1 rows (zero fake numbers). */
export async function getReviewSummaryStats(
  deps: ReviewDeps = {},
): Promise<ReviewSummaryStats> {
  const database = deps.db ?? defaultDb();
  await ensureReviewsTipsSchema(database);

  const agg = await database
    .prepare(
      `SELECT COUNT(*) AS total_count,
              AVG(rating) AS avg_rating,
              AVG(punctuality_rating) AS avg_punctuality,
              AVG(vehicle_rating) AS avg_vehicle,
              AVG(driver_rating) AS avg_driver
         FROM trip_reviews
        WHERE published = 1 AND verified = 1`,
    )
    .first<{
      total_count: number;
      avg_rating: number | null;
      avg_punctuality: number | null;
      avg_vehicle: number | null;
      avg_driver: number | null;
    }>();

  const totalCount = Number(agg?.total_count ?? 0);

  const { results: starRows } = await database
    .prepare(
      `SELECT rating, COUNT(*) AS cnt
         FROM trip_reviews
        WHERE published = 1 AND verified = 1
        GROUP BY rating`,
    )
    .all<{ rating: number; cnt: number }>();

  const starCounts = new Map<number, number>();
  for (const row of starRows) {
    starCounts.set(Number(row.rating), Number(row.cnt));
  }

  const breakdown: RatingBreakdownRow[] = ([5, 4, 3, 2, 1] as const).map((stars) => {
    const count = starCounts.get(stars) ?? 0;
    const percentage = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
    return { stars, count, percentage };
  });

  const { results: routeRows } = await database
    .prepare(
      `SELECT route_slug, COUNT(*) AS cnt, AVG(rating) AS avg_rating
         FROM trip_reviews
        WHERE published = 1 AND verified = 1 AND route_slug IS NOT NULL
        GROUP BY route_slug
        ORDER BY cnt DESC, avg_rating DESC
        LIMIT 30`,
    )
    .all<{ route_slug: string; cnt: number; avg_rating: number }>();

  const routes: RouteReviewCount[] = routeRows.map((row) => ({
    routeSlug: row.route_slug,
    label: routeLabelFromSlug(row.route_slug) ?? row.route_slug,
    count: Number(row.cnt),
    averageRating: Number(Number(row.avg_rating).toFixed(1)),
  }));

  const roundOrNull = (val: number | null | undefined) =>
    val != null && Number.isFinite(Number(val)) ? Number(Number(val).toFixed(1)) : null;

  return {
    totalCount,
    averageRating: totalCount > 0 ? roundOrNull(agg?.avg_rating) : null,
    averagePunctuality: totalCount > 0 ? roundOrNull(agg?.avg_punctuality) : null,
    averageVehicle: totalCount > 0 ? roundOrNull(agg?.avg_vehicle) : null,
    averageDriver: totalCount > 0 ? roundOrNull(agg?.avg_driver) : null,
    breakdown,
    routes,
  };
}

export type ListReviewsFilter = {
  routeSlug?: string | null;
  category?: ReviewCategory | null;
  minRating?: number | null;
  limit?: number;
  offset?: number;
};

/** Lists published, verified traveler reviews from D1 with optional route/category/rating filters. */
export async function listPublishedReviews(
  filter: ListReviewsFilter = {},
  deps: ReviewDeps = {},
): Promise<{ items: PublicReviewItem[]; totalMatched: number }> {
  const database = deps.db ?? defaultDb();
  await ensureReviewsTipsSchema(database);

  const where: string[] = ["published = 1", "verified = 1"];
  const params: unknown[] = [];

  if (filter.routeSlug && filter.routeSlug.trim()) {
    where.push("route_slug = ?");
    params.push(filter.routeSlug.trim().toLowerCase());
  }

  if (filter.minRating && Number.isInteger(filter.minRating) && filter.minRating >= 1 && filter.minRating <= 5) {
    where.push("rating >= ?");
    params.push(filter.minRating);
  }

  const limit = Math.min(Math.max(filter.limit ?? 24, 1), 100);
  const offset = Math.max(filter.offset ?? 0, 0);

  const { results } = await database
    .prepare(
      `SELECT id, booking_id, booking_reference, driver_id, route_slug,
              rating, punctuality_rating, vehicle_rating, driver_rating,
              comment, reviewer_name, reviewer_country, verified, published, created_at
         FROM trip_reviews
        WHERE ${where.join(" AND ")}
        ORDER BY created_at DESC`,
    )
    .bind(...params)
    .all<TripReviewRow>();

  let mapped = results.map(toPublicReview);
  if (filter.category && filter.category !== "all") {
    mapped = mapped.filter((item) => item.category === filter.category);
  }

  return {
    totalMatched: mapped.length,
    items: mapped.slice(offset, offset + limit),
  };
}

/** Fetches verified reviews for a specific transfer route page (/transfers/[slug]). */
export async function getRouteReviews(
  routeSlug: string,
  limit = 4,
  deps: ReviewDeps = {},
): Promise<{ reviews: PublicReviewItem[]; totalCount: number; averageRating: number | null }> {
  const database = deps.db ?? defaultDb();
  await ensureReviewsTipsSchema(database);

  const cleanSlug = routeSlug.trim().toLowerCase();
  if (!cleanSlug) return { reviews: [], totalCount: 0, averageRating: null };

  const stats = await database
    .prepare(
      `SELECT COUNT(*) AS cnt, AVG(rating) AS avg_rating
         FROM trip_reviews
        WHERE route_slug = ? AND published = 1 AND verified = 1`,
    )
    .bind(cleanSlug)
    .first<{ cnt: number; avg_rating: number | null }>();

  const totalCount = Number(stats?.cnt ?? 0);
  if (totalCount === 0) {
    return { reviews: [], totalCount: 0, averageRating: null };
  }

  const { results } = await database
    .prepare(
      `SELECT id, booking_id, booking_reference, driver_id, route_slug,
              rating, punctuality_rating, vehicle_rating, driver_rating,
              comment, reviewer_name, reviewer_country, verified, published, created_at
         FROM trip_reviews
        WHERE route_slug = ? AND published = 1 AND verified = 1
        ORDER BY rating DESC, created_at DESC
        LIMIT ?`,
    )
    .bind(cleanSlug, Math.min(Math.max(limit, 1), 12))
    .all<TripReviewRow>();

  return {
    reviews: results.map(toPublicReview),
    totalCount,
    averageRating:
      stats?.avg_rating != null ? Number(Number(stats.avg_rating).toFixed(1)) : null,
  };
}

export type CreateDriverTipInput = VerifyBookingInput & {
  amountMinor: number;
  currency?: string | null;
  origin?: string | null;
  ipHash?: string | null;
};

export type CreateDriverTipResult =
  | {
      ok: true;
      status: 201;
      tipId: string;
      bookingReference: string;
      driverId: string | null;
      amountMinor: number;
      amountThb: number;
      currency: "THB";
      tipStatus: "pending";
      stripeSessionId: string;
      checkoutUrl: string;
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      details?: Record<string, unknown>;
    };

/**
 * Validates and creates a server-side cashless driver tip tied to a verified booking.
 * Enforces THB-only currency and ฿50–฿5,000 (5,000–500,000 satang) bounds.
 * Creates a Stripe Checkout Session when STRIPE_SECRET_KEY is configured, or records
 * a clean failed-closed intent (HTTP 503) when Stripe is unconfigured.
 */
export async function createDriverTip(
  input: CreateDriverTipInput,
  deps: ReviewDeps = {},
): Promise<CreateDriverTipResult> {
  const database = deps.db ?? defaultDb();
  const vars = deps.envVars ?? defaultVars();
  const fetchImpl = deps.fetchImpl ?? fetch;
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();
  await ensureReviewsTipsSchema(database);

  // Never trust client currency: reject non-THB explicitly.
  if (input.currency != null && input.currency.trim().toUpperCase() !== TIP_CURRENCY) {
    return {
      ok: false,
      status: 400,
      code: "UNSUPPORTED_CURRENCY",
      message: "Driver tips are processed exclusively in Thai Baht (THB).",
    };
  }

  // Strictly validate minor units (satang): ฿50 (5,000) to ฿5,000 (500,000).
  if (
    typeof input.amountMinor !== "number" ||
    !Number.isSafeInteger(input.amountMinor) ||
    input.amountMinor < MIN_TIP_MINOR ||
    input.amountMinor > MAX_TIP_MINOR
  ) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_TIP_AMOUNT",
      message: "Tip amount must be between ฿50 and ฿5,000.",
    };
  }

  const access = await verifyBookingAccess(input, deps);
  if (!access.ok) return access;

  const { booking } = access;
  const assigned = await resolveAssignedDriver(booking.reference, database);
  const tipId = `tip_${crypto.randomUUID().replace(/-/g, "")}`;
  const amountThb = Math.round(input.amountMinor / 100);
  const stripeKey = vars.STRIPE_SECRET_KEY?.trim() || "";

  if (!stripeKey) {
    // Record server-validated intent as failed-closed (never fake paid/checkout).
    await database
      .prepare(
        `INSERT INTO driver_tips (
          id, booking_id, booking_reference, driver_id, amount_minor,
          currency, status, stripe_session_id, created_at
        ) VALUES (?, ?, ?, ?, ?, 'THB', 'failed', NULL, ?)`,
      )
      .bind(tipId, booking.id, booking.reference, assigned?.driverId ?? null, input.amountMinor, nowIso)
      .run();

    await writeAuditLog(
      {
        actorType: "customer",
        actorId: booking.reference,
        action: "driver_tip.unconfigured",
        entityType: "driver_tip",
        entityId: tipId,
        after: {
          bookingReference: booking.reference,
          driverId: assigned?.driverId ?? null,
          amountMinor: input.amountMinor,
          currency: TIP_CURRENCY,
          status: "failed",
        },
        ipHash: input.ipHash ?? null,
        now: nowIso,
      },
      database,
    ).catch(() => undefined);

    return {
      ok: false,
      status: 503,
      code: "STRIPE_NOT_CONFIGURED",
      message: "Online card tipping is not enabled right now. You are welcome to tip your driver in cash instead.",
      details: {
        tipId,
        amountMinor: input.amountMinor,
        currency: TIP_CURRENCY,
        status: "failed",
      },
    };
  }

  await database
    .prepare(
      `INSERT INTO driver_tips (
        id, booking_id, booking_reference, driver_id, amount_minor,
        currency, status, stripe_session_id, created_at
      ) VALUES (?, ?, ?, ?, ?, 'THB', 'pending', NULL, ?)`,
    )
    .bind(tipId, booking.id, booking.reference, assigned?.driverId ?? null, input.amountMinor, nowIso)
    .run();

  const origin = input.origin?.trim() || publicSiteUrl(vars.WAYDIDI_PUBLIC_URL);
  const refPath = encodeURIComponent(booking.reference);
  const params = new URLSearchParams({
    mode: "payment",
    customer_email: booking.customer_email,
    success_url: `${origin}/reviews/submit/${refPath}?tip=success&tip_id=${encodeURIComponent(tipId)}`,
    cancel_url: `${origin}/reviews/submit/${refPath}?tip=cancelled`,
    "line_items[0][price_data][currency]": "thb",
    "line_items[0][price_data][unit_amount]": String(input.amountMinor),
    "line_items[0][price_data][product_data][name]": `Waydidi · Driver Tip (${booking.reference})`,
    "line_items[0][price_data][product_data][description]": assigned?.driverFirstName
      ? `100% goes to your Waydidi driver (${assigned.driverFirstName})`
      : "100% goes directly to your Waydidi driver",
    "line_items[0][quantity]": "1",
    "metadata[type]": "driver_tip",
    "metadata[tip_id]": tipId,
    "metadata[booking_reference]": booking.reference,
    "metadata[driver_id]": assigned?.driverId ?? "",
    "payment_intent_data[metadata][type]": "driver_tip",
    "payment_intent_data[metadata][tip_id]": tipId,
    "payment_intent_data[metadata][booking_reference]": booking.reference,
  });

  let stripeSessionId = "";
  let checkoutUrl = "";
  try {
    const response = await fetchImpl("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": `driver-tip-${tipId}`,
      },
      body: params,
      signal: AbortSignal.timeout(8000),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };
    if (!response.ok || !payload.id || !payload.url) {
      await database
        .prepare("UPDATE driver_tips SET status = 'failed' WHERE id = ?")
        .bind(tipId)
        .run();
      return {
        ok: false,
        status: 502,
        code: "STRIPE_UNAVAILABLE",
        message: "Payment checkout could not be started right now. Please try again shortly.",
      };
    }
    stripeSessionId = payload.id;
    checkoutUrl = payload.url;
  } catch {
    await database
      .prepare("UPDATE driver_tips SET status = 'failed' WHERE id = ?")
      .bind(tipId)
      .run();
    return {
      ok: false,
      status: 502,
      code: "STRIPE_UNAVAILABLE",
      message: "Payment checkout could not be started right now. Please try again shortly.",
    };
  }

  await database
    .prepare("UPDATE driver_tips SET stripe_session_id = ? WHERE id = ?")
    .bind(stripeSessionId, tipId)
    .run();

  await writeAuditLog(
    {
      actorType: "customer",
      actorId: booking.reference,
      action: "driver_tip.checkout_created",
      entityType: "driver_tip",
      entityId: tipId,
      after: {
        bookingReference: booking.reference,
        driverId: assigned?.driverId ?? null,
        amountMinor: input.amountMinor,
        currency: TIP_CURRENCY,
        status: "pending",
        stripeSessionId,
      },
      ipHash: input.ipHash ?? null,
      now: nowIso,
    },
    database,
  ).catch(() => undefined);

  return {
    ok: true,
    status: 201,
    tipId,
    bookingReference: booking.reference,
    driverId: assigned?.driverId ?? null,
    amountMinor: input.amountMinor,
    amountThb,
    currency: TIP_CURRENCY,
    tipStatus: "pending",
    stripeSessionId,
    checkoutUrl,
  };
}
