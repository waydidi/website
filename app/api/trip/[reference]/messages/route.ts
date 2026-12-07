import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { customerStage, shareLinkActive } from "@/lib/customer-trip-rules";
import { evaluateExpressSla } from "@/lib/express-dispatch";
import { journeyFor, parseLeg } from "@/lib/journey-legs";
import { buildFlightTrackingSnapshot } from "@/lib/modules/flight-tracking/aerodatabox";
import {
  ARRIVAL_QUICK_CHIPS,
  countRecentTripChatMessages,
  createTripChatMessage,
  listTripChatMessages,
  MAX_CHAT_BURST_PER_MINUTE,
  sanitizeChatText,
  TripChatPostSchema,
} from "@/lib/modules/trip-chat";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { activeAssignment, resolveTripAccess } from "@/lib/trip-access";
import type { DriverProfileSummary } from "@/lib/trip-calendar-pass";
import type { SecurityDatabase } from "@/lib/worker-db";

type DriverDetailRow = {
  id: string;
  full_name: string;
  phone: string;
  vehicle: string;
  vehicle_type: string | null;
  car_plate: string | null;
  status: string;
};

async function loadDriverProfile(
  db: SecurityDatabase,
  driverId: string,
  fallbackVehicle: string,
  assignedAt: string | null,
): Promise<DriverProfileSummary | null> {
  const row = await db
    .prepare(
      `SELECT id, full_name, phone, vehicle, vehicle_type, car_plate, status
       FROM drivers
       WHERE id = ?
       LIMIT 1`,
    )
    .bind(driverId)
    .first<DriverDetailRow>()
    .catch(() => null);
  if (!row) return null;

  const tripCountRow = await db
    .prepare(
      `SELECT COUNT(*) AS completed
       FROM booking_assignments
       WHERE driver_id = ? AND current_status = 'completed'`,
    )
    .bind(driverId)
    .first<{ completed: number }>()
    .catch(() => null);

  const completedTrips = Math.max(0, Number(tripCountRow?.completed ?? 0));
  return {
    name: row.full_name,
    phone: row.phone,
    vehicle: row.vehicle?.trim() || fallbackVehicle,
    vehicleType: row.vehicle_type,
    vehicleColor: null,
    carPlate: row.car_plate,
    completedTrips,
    rating: 4.9,
    spokenLanguages: ["Thai (Native)", "English (Conversational)"],
    safetyVetted: row.status === "active",
    assignedAt,
  };
}

export async function GET(request: Request, context: { params: Promise<{ reference: string }> }) {
  const reference = (await context.params).reference.toUpperCase();
  const resolved = await resolveTripAccess(request, reference);
  if (!resolved) {
    return NextResponse.json(
      { error: "We could not find this trip. Check the link in your email." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const now = Date.now();
  const leg = parseLeg(new URL(request.url).searchParams.get("leg"));
  const journey = await journeyFor(resolved.booking, leg);
  if (!journey) {
    return NextResponse.json({ error: "Journey not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const assignment = await activeAssignment(reference, leg);
  const stage = customerStage(journey.status, assignment?.currentStatus);
  if (
    resolved.access === "shared" &&
    !shareLinkActive({ booking: journey, stage, completedAt: assignment?.completedAt, now })
  ) {
    return NextResponse.json(
      { error: "This shared trip link has expired." },
      { status: 410, headers: { "Cache-Control": "no-store" } },
    );
  }

  const owner = resolved.access === "owner";
  const db = env.DB as unknown as SecurityDatabase;

  const [messages, driverProfile, pushRow] = await Promise.all([
    owner ? listTripChatMessages(reference, { db }) : Promise.resolve([]),
    owner && assignment?.driverId
      ? loadDriverProfile(db, assignment.driverId, journey.vehicle, assignment.assignedAt ?? null)
      : Promise.resolve(null),
    owner
      ? db
          .prepare("SELECT 1 AS ok FROM trip_push_subscriptions WHERE booking_reference = ? LIMIT 1")
          .bind(reference)
          .first<{ ok: number }>()
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const flight = buildFlightTrackingSnapshot({
    flightNumber: journey.flightNumber,
    pickup: journey.pickup,
    pickupDate: journey.pickupDate,
    pickupTime: journey.pickupTime,
    flightStatus: resolved.booking.flightStatus,
    flightAirline: resolved.booking.flightAirline,
    flightDepartureAirport: resolved.booking.flightDepartureAirport,
    flightArrivalAirport: resolved.booking.flightArrivalAirport,
    flightScheduledArrival: resolved.booking.flightScheduledArrival,
    flightEstimatedArrival: resolved.booking.flightEstimatedArrival,
    flightLastCheckedAt: resolved.booking.flightLastCheckedAt,
  });

  const expressSla = evaluateExpressSla({
    pickup: journey.pickup,
    pickupDate: journey.pickupDate,
    pickupTime: journey.pickupTime,
    pickupPoint:
      journey.pickupLatitude != null && journey.pickupLongitude != null
        ? { latitude: journey.pickupLatitude, longitude: journey.pickupLongitude }
        : null,
    now,
  });

  return NextResponse.json(
    {
      ok: true,
      reference,
      canChat: owner && !["cancelled", "no_show"].includes(stage),
      messages,
      quickChips: ARRIVAL_QUICK_CHIPS,
      flight,
      driverProfile,
      expressSla,
      pushSubscribed: Boolean(pushRow?.ok),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request, context: { params: Promise<{ reference: string }> }) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  const reference = (await context.params).reference.toUpperCase();
  const resolved = await resolveTripAccess(request, reference);
  if (!resolved) {
    return NextResponse.json({ error: "Trip not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (resolved.access !== "owner") {
    return NextResponse.json(
      { error: "Only the booking owner can message the driver." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const leg = parseLeg(new URL(request.url).searchParams.get("leg"));
  const journey = await journeyFor(resolved.booking, leg);
  if (!journey) {
    return NextResponse.json({ error: "Journey not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const assignment = await activeAssignment(reference, leg);
  const stage = customerStage(journey.status, assignment?.currentStatus);
  if (stage === "cancelled" || stage === "no_show") {
    return NextResponse.json(
      { error: "Chat is closed for this booking." },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = TripChatPostSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid chat message." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const cleanText = sanitizeChatText(parsed.data.text);
  if (!cleanText) {
    return NextResponse.json(
      { error: "Message cannot be empty." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const db = env.DB as unknown as SecurityDatabase;
  const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const recentCount = await countRecentTripChatMessages(reference, oneMinuteAgo, { db });
  if (recentCount >= MAX_CHAT_BURST_PER_MINUTE) {
    return NextResponse.json(
      { error: "Too many messages sent. Please wait a moment." },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Always enforce senderRole = "customer" server-side so callers cannot spoof driver/ops messages.
  const message = await createTripChatMessage(
    {
      bookingReference: reference,
      senderRole: "customer",
      text: cleanText,
      langHint: parsed.data.lang,
    },
    { db },
  );

  return NextResponse.json(
    { ok: true, message },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
