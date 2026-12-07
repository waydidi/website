import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { managedBooking } from "@/lib/booking-management";
import {
  applySafeEditAtomic,
  emailsMatchConstantTime,
  evaluateSafeEdit,
  listBookingSelfEdits,
  normalizeReference,
  safeEditPayloadSchema,
  type SafeEditBookingSnapshot,
} from "@/lib/modules/self-edit";
import { isJsonRequest, sameOrigin, sha256 } from "@/lib/security";
import type { SecurityDatabase } from "@/lib/worker-db";

type BookingRow = {
  reference: string;
  status: string;
  customer_email: string;
  pickup: string;
  dropoff: string;
  pickup_date: string;
  pickup_time: string;
  return_date: string | null;
  vehicle: string;
  passengers: number;
  luggage: number;
  flight_number: string | null;
  pickup_instructions: string | null;
  special_requests: string | null;
  booking_version: number;
};

const STARTED_DRIVER_STATUSES = new Set([
  "going_to_standby",
  "standby",
  "passenger_verified",
  "trip_started",
  "passenger_picked_up",
  "completed",
  "no_show",
]);

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

function rowToSnapshot(row: BookingRow): SafeEditBookingSnapshot {
  return {
    reference: row.reference,
    status: row.status,
    pickup: row.pickup,
    dropoff: row.dropoff,
    pickupDate: row.pickup_date,
    pickupTime: row.pickup_time,
    returnDate: row.return_date,
    vehicle: row.vehicle,
    passengers: row.passengers,
    luggage: row.luggage,
    flightNumber: row.flight_number,
    pickupInstructions: row.pickup_instructions,
    specialRequests: row.special_requests,
    bookingVersion: row.booking_version,
  };
}

async function fetchBookingRow(db: SecurityDatabase, reference: string): Promise<BookingRow | null> {
  return db
    .prepare(
      `SELECT reference, status, customer_email, pickup, dropoff, pickup_date, pickup_time,
              return_date, vehicle, passengers, luggage, flight_number,
              pickup_instructions, special_requests, booking_version
       FROM bookings
       WHERE reference = ?
       LIMIT 1`,
    )
    .bind(reference)
    .first<BookingRow>();
}

async function hasStartedAssignment(db: SecurityDatabase, reference: string): Promise<boolean> {
  try {
    const { results } = await db
      .prepare(
        `SELECT current_status AS currentStatus
         FROM booking_assignments
         WHERE booking_reference = ? AND revoked_at IS NULL`,
      )
      .bind(reference)
      .all<{ currentStatus: string }>();
    return results.some((item) => STARTED_DRIVER_STATUSES.has(item.currentStatus));
  } catch {
    return false;
  }
}

async function checkEmailAuthRateLimit(db: SecurityDatabase, request: Request): Promise<boolean> {
  const address =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown";
  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  const fingerprint = await sha256(`safe-edit:${salt}:${address}`);
  const nowIso = new Date().toISOString();
  const sinceIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  try {
    const claimed = await db
      .prepare(
        `INSERT INTO checkout_attempts(fingerprint_hash, created_at)
         SELECT ?, ?
         WHERE (SELECT COUNT(*) FROM checkout_attempts WHERE fingerprint_hash = ? AND created_at > ?) < 20
         RETURNING id`,
      )
      .bind(fingerprint, nowIso, fingerprint, sinceIso)
      .first();
    return Boolean(claimed);
  } catch {
    return true;
  }
}

export async function GET(request: Request) {
  const sessionBooking = await managedBooking(request);
  if (!sessionBooking) {
    if (new URL(request.url).searchParams.get("probe") === "1") {
      return NextResponse.json({ booking: null, edits: [] }, { headers: NO_STORE_HEADERS });
    }
    return NextResponse.json(
      { ok: false, error: "Sign in to Manage Booking to view your safe-edit details." },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  const db = env.DB as SecurityDatabase;
  const edits = await listBookingSelfEdits(db, sessionBooking.reference);
  return NextResponse.json(
    {
      ok: true,
      booking: {
        reference: sessionBooking.reference,
        status: sessionBooking.status,
        pickup: sessionBooking.pickup,
        dropoff: sessionBooking.dropoff,
        pickupDate: sessionBooking.pickupDate,
        pickupTime: sessionBooking.pickupTime,
        flightNumber: sessionBooking.flightNumber,
        pickupNotes: sessionBooking.pickupInstructions,
        specialRequests: sessionBooking.specialRequests,
        bookingVersion: sessionBooking.bookingVersion,
      },
      edits,
    },
    { headers: NO_STORE_HEADERS },
  );
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json(
      { ok: false, error: "Cross-origin request blocked." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  if (!isJsonRequest(request)) {
    return NextResponse.json(
      { ok: false, error: "JSON content type is required." },
      { status: 415, headers: NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = safeEditPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Please check your booking update fields and try again." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const input = parsed.data;
  const db = env.DB as SecurityDatabase;

  // 1. Authenticate booking ownership (verified manage session OR reference + constant-time customer email match).
  let snapshot: SafeEditBookingSnapshot | null = null;
  const sessionBooking = await managedBooking(request);

  if (sessionBooking) {
    if (input.reference && normalizeReference(input.reference) !== sessionBooking.reference) {
      return NextResponse.json(
        { ok: false, error: "This booking reference does not match your active management session." },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
    const row = await fetchBookingRow(db, sessionBooking.reference);
    if (!row || row.status === "binned") {
      return NextResponse.json(
        { ok: false, error: "Booking not found." },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }
    snapshot = rowToSnapshot(row);
  } else {
    const providedRef = input.reference ? normalizeReference(input.reference) : "";
    const providedEmail = input.email?.trim() ?? "";

    if (!providedRef || !providedEmail) {
      return NextResponse.json(
        {
          ok: false,
          error: "Enter both your booking reference and booking email, or sign in to Manage Booking.",
        },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }

    const allowedByRateLimit = await checkEmailAuthRateLimit(db, request);
    if (!allowedByRateLimit) {
      return NextResponse.json(
        { ok: false, error: "Too many verification attempts. Please wait 15 minutes and try again." },
        { status: 429, headers: NO_STORE_HEADERS },
      );
    }

    const validRefFormat = /^[A-Z0-9-]{4,24}$/.test(providedRef);
    const row = validRefFormat ? await fetchBookingRow(db, providedRef) : null;
    // Always execute constant-time digest comparison even when reference does not exist.
    const emailMatches = await emailsMatchConstantTime(
      providedEmail,
      row?.customer_email ?? "unmatched-sentinel@waydidi.invalid",
    );

    if (!row || row.status === "binned" || !emailMatches) {
      return NextResponse.json(
        { ok: false, error: "Booking reference and email address do not match our records." },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
    snapshot = rowToSnapshot(row);
  }

  // 2. Prevent self-edits once driver dispatch has actively started the journey.
  if (await hasStartedAssignment(db, snapshot.reference)) {
    return NextResponse.json(
      {
        ok: false,
        code: "JOURNEY_ALREADY_STARTED",
        error: "Your driver is already underway for this trip. Please contact Waydidi operations directly on WhatsApp.",
        redirectToStaffChangeRequest: true,
      },
      { status: 422, headers: NO_STORE_HEADERS },
    );
  }

  // 3. Evaluate safe-edit policy (zero fare change; strict whitelist & 24h/±120m guard).
  const evaluation = evaluateSafeEdit(
    snapshot,
    {
      flightNumber: input.flightNumber,
      pickupNotes: input.pickupNotes,
      specialRequests: input.specialRequests,
      pickupTime: input.pickupTime,
      pickup: input.pickup,
      dropoff: input.dropoff,
      vehicle: input.vehicle,
      pickupDate: input.pickupDate,
      returnDate: input.returnDate,
      passengers: input.passengers,
      luggage: input.luggage,
    },
    new Date(),
  );

  if (!evaluation.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: evaluation.code,
        error: evaluation.message,
        redirectToStaffChangeRequest: evaluation.redirectToStaffChangeRequest,
      },
      { status: evaluation.status, headers: NO_STORE_HEADERS },
    );
  }

  // 4. Atomically update `bookings` and write audit rows to `booking_self_edits`.
  const nowIso = new Date().toISOString();
  const applied = await applySafeEditAtomic(db, snapshot, evaluation, nowIso);
  if (!applied.applied) {
    return NextResponse.json(
      {
        ok: false,
        code: "CONFLICT",
        error: "This booking was updated in another session. Refresh and try again.",
        redirectToStaffChangeRequest: false,
      },
      { status: 409, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      applied: true,
      fareChangeThb: 0,
      timeShiftMinutes: evaluation.timeShiftMinutes,
      booking: {
        reference: snapshot.reference,
        pickupDate: snapshot.pickupDate,
        pickupTime: evaluation.nextValues.pickupTime,
        flightNumber: evaluation.nextValues.flightNumber,
        pickupNotes: evaluation.nextValues.pickupInstructions,
        specialRequests: evaluation.nextValues.specialRequests,
        bookingVersion: applied.nextVersion,
      },
      edits: applied.auditRows,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
