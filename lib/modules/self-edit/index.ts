import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { sha256 } from "@/lib/security";
import type { SecurityDatabase } from "@/lib/worker-db";

export const SAFE_EDIT_MIN_LEAD_HOURS = 24;
export const SAFE_EDIT_MAX_TIME_SHIFT_MINUTES = 120;

export const SAFE_EDIT_FIELDS = [
  "flight_number",
  "pickup_notes",
  "special_requests",
  "pickup_time",
] as const;

export type SafeEditField = (typeof SAFE_EDIT_FIELDS)[number];

export type SafeEditBookingSnapshot = {
  reference: string;
  status: string;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  pickupTime: string;
  vehicle: string;
  passengers: number;
  luggage: number;
  flightNumber: string | null;
  pickupInstructions: string | null;
  specialRequests: string | null;
  returnDate?: string | null;
  bookingVersion: number;
};

export type SafeEditRequestInput = {
  flightNumber?: string | null;
  pickupNotes?: string | null;
  specialRequests?: string | null;
  pickupTime?: string | null;
  // Restricted structural fields — accepted at parse boundary so evaluateSafeEdit rejects them cleanly with 422.
  pickup?: string | null;
  dropoff?: string | null;
  vehicle?: string | null;
  pickupDate?: string | null;
  returnDate?: string | null;
  passengers?: number | null;
  luggage?: number | null;
};

export type SafeEditChange = {
  fieldChanged: SafeEditField;
  oldValue: string | null;
  newValue: string | null;
};

export type SafeEditErrorCode =
  | "BOOKING_NOT_EDITABLE"
  | "REQUIRES_STAFF_REVIEW"
  | "PICKUP_TOO_SOON"
  | "TIME_SHIFT_EXCEEDS_LIMIT"
  | "INVALID_FLIGHT_NUMBER"
  | "INVALID_PICKUP_TIME"
  | "INVALID_NOTES"
  | "NO_CHANGES";

export type SafeEditEvaluation =
  | {
      ok: true;
      changes: SafeEditChange[];
      nextValues: {
        flightNumber: string | null;
        pickupInstructions: string | null;
        specialRequests: string | null;
        pickupTime: string;
      };
      timeShiftMinutes: number | null;
    }
  | {
      ok: false;
      status: 400 | 409 | 422;
      code: SafeEditErrorCode;
      message: string;
      redirectToStaffChangeRequest: boolean;
    };

export const safeEditPayloadSchema = z
  .object({
    reference: z.string().trim().min(4).max(24).optional(),
    email: z.string().trim().max(254).optional(),
    flightNumber: z.string().max(32).nullable().optional(),
    pickupNotes: z.string().max(500).nullable().optional(),
    specialRequests: z.string().max(600).nullable().optional(),
    pickupTime: z.string().max(16).nullable().optional(),
    // Optional restricted fields intercepted for explicit 422 staff-review redirection.
    pickup: z.string().max(300).nullable().optional(),
    dropoff: z.string().max(300).nullable().optional(),
    vehicle: z.string().max(80).nullable().optional(),
    pickupDate: z.string().max(32).nullable().optional(),
    returnDate: z.string().max(32).nullable().optional(),
    passengers: z.number().nullable().optional(),
    luggage: z.number().nullable().optional(),
  })
  .strict();

export type SafeEditPayload = z.infer<typeof safeEditPayloadSchema>;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const FLIGHT_RE = /^[A-Z0-9]{2,4}\d{1,5}[A-Z]?$/;
const HOUR_MS = 3_600_000;

export function normalizeEmail(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase();
}

export function normalizeReference(value: string): string {
  return value.normalize("NFKC").trim().toUpperCase();
}

/**
 * Constant-time equality over SHA-256 digests using Node/Workers `crypto.timingSafeEqual`.
 * Always compares equal-length 32-byte buffers so neither content nor length leaks via timing.
 */
export async function constantTimeHashEqual(left: string, right: string): Promise<boolean> {
  const [leftHex, rightHex] = await Promise.all([sha256(left), sha256(right)]);
  const leftBuf = Buffer.from(leftHex, "hex");
  const rightBuf = Buffer.from(rightHex, "hex");
  if (leftBuf.length !== rightBuf.length) return false;
  return timingSafeEqual(leftBuf, rightBuf);
}

/** Constant-time customer email check for booking ownership verification. */
export async function emailsMatchConstantTime(providedEmail: string, bookingEmail: string): Promise<boolean> {
  const normalizedProvided = normalizeEmail(providedEmail);
  const normalizedBooking = normalizeEmail(bookingEmail);
  const matched = await constantTimeHashEqual(normalizedProvided, normalizedBooking);
  return Boolean(normalizedProvided) && Boolean(normalizedBooking) && matched;
}

/** Constant-time check comparing a raw token against a stored SHA-256 hex hash. */
export async function tokenMatchesStoredHash(rawToken: string, storedSha256Hex: string): Promise<boolean> {
  const computedHex = await sha256(rawToken);
  const leftBuf = Buffer.from(computedHex, "hex");
  const rightBuf = /^[0-9a-f]{64}$/i.test(storedSha256Hex)
    ? Buffer.from(storedSha256Hex, "hex")
    : Buffer.alloc(32);
  const matched = timingSafeEqual(leftBuf, rightBuf);
  return Boolean(rawToken) && /^[0-9a-f]{64}$/i.test(storedSha256Hex) && matched;
}

function parseMinutesOfDay(time: string): number | null {
  const match = TIME_RE.exec(time.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function bangkokPickupMs(date: string, time: string): number {
  if (!DATE_RE.test(date) || !TIME_RE.test(time)) return Number.NaN;
  return Date.parse(`${date}T${time}:00+07:00`);
}

function toTimestampMs(now: Date | number | string): number {
  if (now instanceof Date) return now.getTime();
  if (typeof now === "number") return now;
  return Date.parse(now);
}

function cleanText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim().replace(/\r\n/g, "\n");
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeFlight(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const compact = value.trim().toUpperCase().replace(/[\s-]+/g, "");
  return compact.length > 0 ? compact : null;
}

function hasRestrictedStructuralChange(
  booking: SafeEditBookingSnapshot,
  edit: SafeEditRequestInput,
): boolean {
  if (edit.pickup !== undefined && edit.pickup !== null && edit.pickup.trim() !== "" && edit.pickup.trim() !== booking.pickup.trim()) {
    return true;
  }
  if (edit.dropoff !== undefined && edit.dropoff !== null && edit.dropoff.trim() !== "" && edit.dropoff.trim() !== booking.dropoff.trim()) {
    return true;
  }
  if (edit.vehicle !== undefined && edit.vehicle !== null && edit.vehicle.trim() !== "" && edit.vehicle.trim() !== booking.vehicle.trim()) {
    return true;
  }
  if (edit.pickupDate !== undefined && edit.pickupDate !== null && edit.pickupDate.trim() !== "" && edit.pickupDate.trim() !== booking.pickupDate.trim()) {
    return true;
  }
  if (edit.returnDate !== undefined && edit.returnDate !== null && edit.returnDate.trim() !== "" && edit.returnDate.trim() !== (booking.returnDate ?? "").trim()) {
    return true;
  }
  if (edit.passengers !== undefined && edit.passengers !== null && edit.passengers !== booking.passengers) {
    return true;
  }
  if (edit.luggage !== undefined && edit.luggage !== null && edit.luggage !== booking.luggage) {
    return true;
  }
  return false;
}

/**
 * Pure domain validator for zero-fare Instant Self-Service Safe Edits.
 * Permits immediate auto-application ONLY for:
 *  (a) adding/updating flightNumber
 *  (b) updating pickupNotes / specialRequests
 *  (c) shifting pickupTime within ±120 minutes when current pickup is >= 24 hours away
 * Rejects route/vehicle/date/party changes or <24h / >±120m shifts with HTTP 422 directing to staff change-request.
 */
export function evaluateSafeEdit(
  booking: SafeEditBookingSnapshot,
  edit: SafeEditRequestInput,
  now: Date | number | string = new Date(),
): SafeEditEvaluation {
  if (booking.status !== "confirmed") {
    return {
      ok: false,
      status: 409,
      code: "BOOKING_NOT_EDITABLE",
      message: "Only confirmed bookings can be updated via instant self-service.",
      redirectToStaffChangeRequest: false,
    };
  }

  if (hasRestrictedStructuralChange(booking, edit)) {
    return {
      ok: false,
      status: 422,
      code: "REQUIRES_STAFF_REVIEW",
      message:
        "Route, date, vehicle, and passenger changes may affect pricing and cannot be auto-applied. Please submit a Journey Change Request for Waydidi staff review.",
      redirectToStaffChangeRequest: true,
    };
  }

  let nextFlight = booking.flightNumber ?? null;
  let nextPickupNotes = booking.pickupInstructions ?? null;
  let nextSpecialRequests = booking.specialRequests ?? null;
  let nextPickupTime = booking.pickupTime;
  let timeShiftMinutes: number | null = null;
  const changes: SafeEditChange[] = [];

  if (edit.flightNumber !== undefined) {
    const normalized = normalizeFlight(edit.flightNumber);
    if (normalized !== null && (normalized.length > 12 || !FLIGHT_RE.test(normalized))) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_FLIGHT_NUMBER",
        message: "Enter a valid airline flight code such as TG917, SQ706, or EK384.",
        redirectToStaffChangeRequest: false,
      };
    }
    nextFlight = normalized;
    const prevFlight = normalizeFlight(booking.flightNumber);
    if (nextFlight !== prevFlight) {
      changes.push({
        fieldChanged: "flight_number",
        oldValue: prevFlight,
        newValue: nextFlight,
      });
    }
  }

  if (edit.pickupNotes !== undefined) {
    const cleaned = cleanText(edit.pickupNotes);
    if (cleaned !== null && cleaned.length > 400) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_NOTES",
        message: "Pickup notes can be up to 400 characters.",
        redirectToStaffChangeRequest: false,
      };
    }
    nextPickupNotes = cleaned;
    const prevNotes = cleanText(booking.pickupInstructions);
    if (nextPickupNotes !== prevNotes) {
      changes.push({
        fieldChanged: "pickup_notes",
        oldValue: prevNotes,
        newValue: nextPickupNotes,
      });
    }
  }

  if (edit.specialRequests !== undefined) {
    const cleaned = cleanText(edit.specialRequests);
    if (cleaned !== null && cleaned.length > 500) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_NOTES",
        message: "Special requests can be up to 500 characters.",
        redirectToStaffChangeRequest: false,
      };
    }
    nextSpecialRequests = cleaned;
    const prevSpecial = cleanText(booking.specialRequests);
    if (nextSpecialRequests !== prevSpecial) {
      changes.push({
        fieldChanged: "special_requests",
        oldValue: prevSpecial,
        newValue: nextSpecialRequests,
      });
    }
  }

  if (edit.pickupTime !== undefined && edit.pickupTime !== null && edit.pickupTime.trim() !== "") {
    const candidate = edit.pickupTime.trim();
    const newMins = parseMinutesOfDay(candidate);
    const currentMins = parseMinutesOfDay(booking.pickupTime);
    if (newMins === null) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_PICKUP_TIME",
        message: "Enter a valid 24-hour pickup time in HH:MM format (for example, 14:30).",
        redirectToStaffChangeRequest: false,
      };
    }
    if (candidate !== booking.pickupTime) {
      const nowMs = toTimestampMs(now);
      const currentPickupMs = bangkokPickupMs(booking.pickupDate, booking.pickupTime);
      if (!Number.isFinite(nowMs) || !Number.isFinite(currentPickupMs) || currentMins === null) {
        return {
          ok: false,
          status: 422,
          code: "REQUIRES_STAFF_REVIEW",
          message: "Pickup time could not be verified automatically. Please submit a Journey Change Request for staff review.",
          redirectToStaffChangeRequest: true,
        };
      }
      const leadHours = (currentPickupMs - nowMs) / HOUR_MS;
      if (leadHours < SAFE_EDIT_MIN_LEAD_HOURS) {
        return {
          ok: false,
          status: 422,
          code: "PICKUP_TOO_SOON",
          message:
            "Instant pickup time shifts require at least 24 hours before your scheduled pickup. Please submit a staff change request or message Waydidi operations on WhatsApp.",
          redirectToStaffChangeRequest: true,
        };
      }
      const deltaMinutes = newMins - currentMins;
      if (Math.abs(deltaMinutes) > SAFE_EDIT_MAX_TIME_SHIFT_MINUTES) {
        return {
          ok: false,
          status: 422,
          code: "TIME_SHIFT_EXCEEDS_LIMIT",
          message:
            "Instant self-service time shifts are limited to within ±120 minutes (±2 hours) on the same date. For larger schedule changes, please submit a Journey Change Request for staff approval.",
          redirectToStaffChangeRequest: true,
        };
      }
      timeShiftMinutes = deltaMinutes;
      nextPickupTime = candidate;
      changes.push({
        fieldChanged: "pickup_time",
        oldValue: booking.pickupTime,
        newValue: nextPickupTime,
      });
    }
  }

  if (changes.length === 0) {
    return {
      ok: false,
      status: 400,
      code: "NO_CHANGES",
      message: "No changes were detected. Update your flight number, pickup time, or pickup notes before saving.",
      redirectToStaffChangeRequest: false,
    };
  }

  return {
    ok: true,
    changes,
    nextValues: {
      flightNumber: nextFlight,
      pickupInstructions: nextPickupNotes,
      specialRequests: nextSpecialRequests,
      pickupTime: nextPickupTime,
    },
    timeShiftMinutes,
  };
}

const CREATE_SELF_EDITS_SQL = `CREATE TABLE IF NOT EXISTS booking_self_edits (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL REFERENCES bookings(reference),
  field_changed TEXT NOT NULL CHECK(field_changed IN ('flight_number', 'pickup_notes', 'special_requests', 'pickup_time')),
  old_value TEXT,
  new_value TEXT,
  auto_applied INTEGER NOT NULL DEFAULT 1 CHECK(auto_applied IN (0, 1)),
  created_at TEXT NOT NULL
)`;

const CREATE_SELF_EDITS_IDX_SQL =
  "CREATE INDEX IF NOT EXISTS idx_booking_self_edits_ref_created ON booking_self_edits(booking_reference, created_at DESC)";

export async function ensureSelfEditTable(db: SecurityDatabase): Promise<void> {
  await db.batch([db.prepare(CREATE_SELF_EDITS_SQL), db.prepare(CREATE_SELF_EDITS_IDX_SQL)]);
}

export type AppliedSafeEditAuditRow = {
  id: string;
  bookingReference: string;
  fieldChanged: SafeEditField;
  oldValue: string | null;
  newValue: string | null;
  autoApplied: 1;
  createdAt: string;
};

/**
 * Atomically updates `bookings` (with optimistic `booking_version` guard and zero fare change)
 * and inserts one audit row per changed field into `booking_self_edits` in a single D1 batch.
 */
export async function applySafeEditAtomic(
  db: SecurityDatabase,
  booking: SafeEditBookingSnapshot,
  evaluation: Extract<SafeEditEvaluation, { ok: true }>,
  nowIso: string = new Date().toISOString(),
): Promise<{ applied: true; nextVersion: number; auditRows: AppliedSafeEditAuditRow[] } | { applied: false; conflict: true }> {
  await ensureSelfEditTable(db);
  const nextVersion = booking.bookingVersion + 1;
  const auditRows: AppliedSafeEditAuditRow[] = evaluation.changes.map((change) => ({
    id: crypto.randomUUID(),
    bookingReference: booking.reference,
    fieldChanged: change.fieldChanged,
    oldValue: change.oldValue,
    newValue: change.newValue,
    autoApplied: 1,
    createdAt: nowIso,
  }));

  const updateStmt = db
    .prepare(
      `UPDATE bookings
       SET flight_number = ?, pickup_instructions = ?, special_requests = ?, pickup_time = ?,
           booking_version = ?, updated_at = ?
       WHERE reference = ? AND status = 'confirmed' AND booking_version = ?`,
    )
    .bind(
      evaluation.nextValues.flightNumber,
      evaluation.nextValues.pickupInstructions,
      evaluation.nextValues.specialRequests,
      evaluation.nextValues.pickupTime,
      nextVersion,
      nowIso,
      booking.reference,
      booking.bookingVersion,
    );

  // Each audit INSERT is guarded by EXISTS on the exact updated booking_version + updated_at
  // so a version race leaves zero orphan audit rows inside the atomic D1 batch.
  const insertStmts = auditRows.map((row) =>
    db
      .prepare(
        `INSERT INTO booking_self_edits
           (id, booking_reference, field_changed, old_value, new_value, auto_applied, created_at)
         SELECT ?, ?, ?, ?, ?, 1, ?
         WHERE EXISTS (
           SELECT 1 FROM bookings
           WHERE reference = ? AND status = 'confirmed' AND booking_version = ? AND updated_at = ?
         )`,
      )
      .bind(
        row.id,
        row.bookingReference,
        row.fieldChanged,
        row.oldValue,
        row.newValue,
        row.createdAt,
        booking.reference,
        nextVersion,
        nowIso,
      ),
  );

  const results = await db.batch([updateStmt, ...insertStmts]);
  const updatedCount = results[0]?.meta?.changes ?? 0;
  if (updatedCount !== 1) {
    return { applied: false, conflict: true };
  }
  return { applied: true, nextVersion, auditRows };
}

export async function listBookingSelfEdits(
  db: SecurityDatabase,
  bookingReference: string,
  limit = 15,
): Promise<AppliedSafeEditAuditRow[]> {
  await ensureSelfEditTable(db);
  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const { results } = await db
    .prepare(
      `SELECT id, booking_reference AS bookingReference, field_changed AS fieldChanged,
              old_value AS oldValue, new_value AS newValue, auto_applied AS autoApplied,
              created_at AS createdAt
       FROM booking_self_edits
       WHERE booking_reference = ?
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .bind(bookingReference, safeLimit)
    .all<AppliedSafeEditAuditRow>();
  return results;
}
