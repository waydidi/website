import { env } from "cloudflare:workers";
import { writeAuditLog } from "@/lib/modules/audit";
import { secureToken, sha256 } from "@/lib/security";
import type { SecurityDatabase } from "@/lib/worker-db";

export type LegType = "transfer" | "return" | "hourly" | "tour_day" | "multi_stop";
export type CostApprovalStatus = "unapproved" | "pending" | "approved" | "rejected" | "superseded";
export type SupplierAcceptanceStatus = "unassigned" | "offered" | "accepted" | "rejected" | "cancelled";
export type LegOperationalStatus =
  | "scheduled"
  | "going_to_standby"
  | "standby"
  | "passenger_verified"
  | "trip_started"
  | "completed"
  | "cancelled"
  | "no_show";

export type BookingLegInput = {
  legType: LegType;
  serviceDate: string;
  serviceTime: string;
  pickupLabel: string;
  pickupPlaceId?: string | null;
  pickupLat?: number | null;
  pickupLng?: number | null;
  dropoffLabel: string;
  dropoffPlaceId?: string | null;
  dropoffLat?: number | null;
  dropoffLng?: number | null;
  vehicleClass: string;
  customerPriceMinor: number;
  notes?: string | null;
};

export type BookingPassengerInput = {
  fullName: string;
  phone?: string | null;
  nationality?: string | null;
  isLead?: boolean;
  childSeatType?: string | null;
  notes?: string | null;
};

export type BookingLegRow = {
  id: string;
  booking_reference: string;
  leg_index: number;
  leg_type: LegType;
  service_date: string;
  service_time: string;
  pickup_label: string;
  dropoff_label: string;
  vehicle_class: string;
  assigned_supplier_id: string | null;
  assigned_driver_id: string | null;
  assigned_vehicle_id: string | null;
  customer_price_minor: number;
  cost_approval_status: CostApprovalStatus;
  supplier_acceptance_status: SupplierAcceptanceStatus;
  operational_status: LegOperationalStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

const db = () => env.DB as SecurityDatabase;

export async function ensureMultiLegTables(database: SecurityDatabase = db()) {
  await database.batch([
    database.prepare(
      `CREATE TABLE IF NOT EXISTS booking_legs (
        id TEXT PRIMARY KEY,
        booking_reference TEXT NOT NULL REFERENCES bookings(reference),
        leg_index INTEGER NOT NULL CHECK(leg_index >= 1 AND leg_index <= 30),
        leg_type TEXT NOT NULL CHECK(leg_type IN ('transfer','return','hourly','tour_day','multi_stop')),
        service_date TEXT NOT NULL,
        service_time TEXT NOT NULL,
        pickup_label TEXT NOT NULL,
        pickup_place_id TEXT,
        pickup_lat REAL,
        pickup_lng REAL,
        dropoff_label TEXT NOT NULL,
        dropoff_place_id TEXT,
        dropoff_lat REAL,
        dropoff_lng REAL,
        route_polyline TEXT,
        distance_meters INTEGER,
        duration_seconds INTEGER,
        vehicle_class TEXT NOT NULL,
        assigned_supplier_id TEXT,
        assigned_driver_id TEXT,
        assigned_vehicle_id TEXT,
        customer_price_minor INTEGER NOT NULL CHECK(customer_price_minor >= 0),
        cost_approval_status TEXT NOT NULL DEFAULT 'unapproved' CHECK(cost_approval_status IN ('unapproved','pending','approved','rejected','superseded')),
        supplier_acceptance_status TEXT NOT NULL DEFAULT 'unassigned' CHECK(supplier_acceptance_status IN ('unassigned','offered','accepted','rejected','cancelled')),
        operational_status TEXT NOT NULL DEFAULT 'scheduled' CHECK(operational_status IN ('scheduled','going_to_standby','standby','passenger_verified','trip_started','completed','cancelled','no_show')),
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(booking_reference, leg_index)
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS booking_passengers (
        id TEXT PRIMARY KEY,
        booking_reference TEXT NOT NULL REFERENCES bookings(reference),
        booking_leg_id TEXT REFERENCES booking_legs(id),
        full_name TEXT NOT NULL,
        phone TEXT,
        nationality TEXT,
        is_lead INTEGER NOT NULL DEFAULT 0,
        child_seat_type TEXT,
        notes TEXT,
        created_at TEXT NOT NULL
      )`,
    ),
  ]);
}

const ALLOWED_BOOKING_TRANSITIONS: Record<string, string[]> = {
  pending_payment: ["confirmed", "cancelled", "expired"],
  confirmed: ["completed", "cancelled", "no_show"],
  completed: [],
  cancelled: [], // Hard rule: a cancelled booking can NEVER silently return to confirmed.
  expired: ["cancelled"],
  no_show: [],
};

/** Pure state machine guard: cancelled bookings can NEVER silently transition back to confirmed. */
export function canTransitionBookingStatus(from: string, to: string): boolean {
  if (from === to) return true;
  return (ALLOWED_BOOKING_TRANSITIONS[from] ?? []).includes(to);
}

/**
 * Truthful customer-facing booking & leg projection:
 * - Booking only shows `customerConfirmed: true` when status is confirmed/completed AND
 *   (paid / partially_refunded OR cash_due). Pending bank transfers or unpaid online checkouts stay false!
 * - A leg only shows `driverConfirmed: true` and reveals assigned driver/vehicle when
 *   `supplier_acceptance_status === 'accepted'`.
 */
export function projectTruthfulBooking(
  booking: {
    reference: string;
    status: string;
    payment_method: string;
    payment_status: string;
    total: number;
    amount_paid: number;
    pickup: string;
    dropoff: string;
    pickup_date: string;
    pickup_time: string;
    vehicle: string;
  },
  legs: BookingLegRow[],
) {
  const paymentSatisfied =
    booking.payment_status === "paid" ||
    booking.payment_status === "partially_refunded" ||
    (booking.payment_method === "cash" && booking.payment_status === "cash_due");
  const customerConfirmed = (booking.status === "confirmed" || booking.status === "completed") && paymentSatisfied;
  return {
    reference: booking.reference,
    status: booking.status,
    customerConfirmed,
    paymentMethod: booking.payment_method,
    paymentStatus: booking.payment_status,
    totalMinor: Math.round(booking.total * 100),
    amountPaidMinor: Math.round(booking.amount_paid * 100),
    legs: legs.map((leg) => {
      const driverConfirmed = leg.supplier_acceptance_status === "accepted" && Boolean(leg.assigned_driver_id);
      return {
        id: leg.id,
        legIndex: leg.leg_index,
        legType: leg.leg_type,
        serviceDate: leg.service_date,
        serviceTime: leg.service_time,
        pickupLabel: leg.pickup_label,
        dropoffLabel: leg.dropoff_label,
        vehicleClass: leg.vehicle_class,
        customerPriceMinor: leg.customer_price_minor,
        driverConfirmed,
        supplierAcceptanceStatus: leg.supplier_acceptance_status,
        operationalStatus: leg.operational_status,
        assignedDriverId: driverConfirmed ? leg.assigned_driver_id : null,
        assignedVehicleId: driverConfirmed ? leg.assigned_vehicle_id : null,
      };
    }),
  };
}

function makeRef() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

/** Atomically creates a multi-leg booking (1..15 legs) with passenger manifests and optional customer link. */
export async function createMultiLegBooking(
  input: {
    customerId?: string | null;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    paymentMethod: "stripe" | "cash" | "transfer";
    legs: BookingLegInput[];
    passengers?: BookingPassengerInput[];
    actorType?: "owner" | "customer" | "system";
    actorId?: string | null;
    ipHash?: string | null;
  },
  database: SecurityDatabase = db(),
) {
  await ensureMultiLegTables(database);
  if (!input.legs.length || input.legs.length > 15) {
    throw new Error("A booking must contain between 1 and 15 legs.");
  }
  for (const leg of input.legs) {
    if (!Number.isSafeInteger(leg.customerPriceMinor) || leg.customerPriceMinor < 0) {
      throw new Error("Leg prices must be non-negative integer satang.");
    }
  }
  const totalMinor = input.legs.reduce((sum, l) => sum + l.customerPriceMinor, 0);
  const totalThb = Math.round(totalMinor / 100);
  const first = input.legs[0];
  const reference = makeRef();
  const now = new Date().toISOString();
  const accessToken = secureToken();
  const tokenHash = await sha256(accessToken);
  const paymentStatus = input.paymentMethod === "cash" ? "cash_due" : "pending";
  const bookingStatus = "pending_payment";

  const stmts = [
    database
      .prepare(
        `INSERT INTO bookings(reference,customer_name,customer_email,customer_phone,pickup,dropoff,pickup_date,pickup_time,passengers,luggage,vehicle,payment_method,total,status,payment_status,amount_paid,access_token_hash,fulfillment_status,service_type,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,'pending',?,?,?)`,
      )
      .bind(
        reference,
        input.customerName,
        input.customerEmail.toLowerCase(),
        input.customerPhone,
        first.pickupLabel,
        first.dropoffLabel,
        first.serviceDate,
        first.serviceTime,
        Math.max(1, input.passengers?.length ?? 1),
        1,
        first.vehicleClass,
        input.paymentMethod,
        totalThb,
        bookingStatus,
        paymentStatus,
        tokenHash,
        first.legType === "hourly" ? "hourly" : first.legType === "tour_day" ? "tour" : "transfer",
        now,
        now,
      ),
    database
      .prepare(
        `INSERT INTO booking_payments(id,booking_reference,provider,status,amount_expected,amount_paid,amount_expected_minor,amount_paid_minor,created_at,updated_at)
         VALUES(?,?,?,?,?,0,?,0,?,?)`,
      )
      .bind(
        `primary:${reference}`,
        reference,
        input.paymentMethod === "stripe" ? "stripe" : "cash",
        paymentStatus,
        totalThb,
        totalMinor,
        now,
        now,
      ),
  ];

  const legIds: string[] = [];
  for (let i = 0; i < input.legs.length; i++) {
    const leg = input.legs[i];
    const legId = crypto.randomUUID();
    legIds.push(legId);
    stmts.push(
      database
        .prepare(
          `INSERT INTO booking_legs(id,booking_reference,leg_index,leg_type,service_date,service_time,pickup_label,pickup_place_id,pickup_lat,pickup_lng,dropoff_label,dropoff_place_id,dropoff_lat,dropoff_lng,vehicle_class,customer_price_minor,cost_approval_status,supplier_acceptance_status,operational_status,notes,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'unapproved','unassigned','scheduled',?,?,?)`,
        )
        .bind(
          legId,
          reference,
          i + 1,
          leg.legType,
          leg.serviceDate,
          leg.serviceTime,
          leg.pickupLabel,
          leg.pickupPlaceId ?? null,
          leg.pickupLat ?? null,
          leg.pickupLng ?? null,
          leg.dropoffLabel,
          leg.dropoffPlaceId ?? null,
          leg.dropoffLat ?? null,
          leg.dropoffLng ?? null,
          leg.vehicleClass,
          leg.customerPriceMinor,
          leg.notes ?? null,
          now,
          now,
        ),
    );
  }

  for (const p of input.passengers ?? []) {
    stmts.push(
      database
        .prepare(
          `INSERT INTO booking_passengers(id,booking_reference,booking_leg_id,full_name,phone,nationality,is_lead,child_seat_type,notes,created_at)
           VALUES(?,?,NULL,?,?,?,?,?,?,?)`,
        )
        .bind(
          crypto.randomUUID(),
          reference,
          p.fullName,
          p.phone ?? null,
          p.nationality ?? null,
          p.isLead ? 1 : 0,
          p.childSeatType ?? null,
          p.notes ?? null,
          now,
        ),
    );
  }

  if (input.customerId) {
    stmts.push(
      database
        .prepare("INSERT OR IGNORE INTO customer_booking_links(booking_reference,customer_id,created_at) VALUES(?,?,?)")
        .bind(reference, input.customerId, now),
    );
  }

  await database.batch(stmts);
  await writeAuditLog(
    {
      actorType: input.actorType ?? "system",
      actorId: input.actorId ?? input.customerId ?? null,
      action: "booking.created",
      entityType: "booking",
      entityId: reference,
      after: { legCount: legIds.length, totalMinor, paymentMethod: input.paymentMethod },
      ipHash: input.ipHash,
      now,
    },
    database,
  ).catch(() => undefined);

  return { reference, legIds, totalMinor, accessToken };
}

export async function transitionBookingStatus(
  reference: string,
  nextStatus: string,
  actor: { actorType: "owner" | "system" | "webhook"; actorId?: string | null; reason?: string },
  database: SecurityDatabase = db(),
): Promise<{ ok: true; status: string } | { ok: false; code: string; message: string }> {
  const row = await database
    .prepare("SELECT status FROM bookings WHERE reference = ?")
    .bind(reference)
    .first<{ status: string }>();
  if (!row) return { ok: false, code: "NOT_FOUND", message: "Booking not found." };
  if (!canTransitionBookingStatus(row.status, nextStatus)) {
    return {
      ok: false,
      code: "INVALID_STATE_TRANSITION",
      message: `Booking cannot transition from '${row.status}' to '${nextStatus}'.`,
    };
  }
  const now = new Date().toISOString();
  const res = await database
    .prepare("UPDATE bookings SET status = ?, cancelled_at = CASE WHEN ? = 'cancelled' THEN COALESCE(cancelled_at, ?) ELSE cancelled_at END, updated_at = ? WHERE reference = ? AND status = ?")
    .bind(nextStatus, nextStatus, now, now, reference, row.status)
    .run();
  if (!res.meta?.changes) {
    return { ok: false, code: "CONFLICT", message: "Booking status changed concurrently." };
  }
  await writeAuditLog(
    {
      actorType: actor.actorType,
      actorId: actor.actorId ?? null,
      action: "booking.status_changed",
      entityType: "booking",
      entityId: reference,
      before: { status: row.status },
      after: { status: nextStatus, reason: actor.reason ?? null },
      now,
    },
    database,
  ).catch(() => undefined);
  return { ok: true, status: nextStatus };
}

export async function getBookingWithLegs(reference: string, database: SecurityDatabase = db()) {
  await ensureMultiLegTables(database);
  const [booking, legsRes, passengersRes] = await Promise.all([
    database
      .prepare("SELECT reference,status,payment_method,payment_status,total,amount_paid,pickup,dropoff,pickup_date,pickup_time,vehicle,customer_name,customer_email,customer_phone FROM bookings WHERE reference = ?")
      .bind(reference)
      .first<{
        reference: string;
        status: string;
        payment_method: string;
        payment_status: string;
        total: number;
        amount_paid: number;
        pickup: string;
        dropoff: string;
        pickup_date: string;
        pickup_time: string;
        vehicle: string;
        customer_name: string;
        customer_email: string;
        customer_phone: string | null;
      }>(),
    database.prepare("SELECT * FROM booking_legs WHERE booking_reference = ? ORDER BY leg_index ASC").bind(reference).all<BookingLegRow>(),
    database.prepare("SELECT * FROM booking_passengers WHERE booking_reference = ? ORDER BY is_lead DESC, created_at ASC").bind(reference).all(),
  ]);
  if (!booking) return null;
  return { booking, legs: legsRes.results, passengers: passengersRes.results };
}
