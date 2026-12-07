import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { customerStage, shareLinkActive } from "@/lib/customer-trip-rules";
import { evaluateExpressSla } from "@/lib/express-dispatch";
import { journeyFor, parseLeg } from "@/lib/journey-legs";
import { buildFlightTrackingSnapshot } from "@/lib/modules/flight-tracking/aerodatabox";
import { activeAssignment, resolveTripAccess } from "@/lib/trip-access";
import {
  buildTripIcs,
  DEMO_TRIP_REFERENCE,
  deriveFourDigitPin,
  getDemoTripPassData,
  resolveAirportMeetingGuide,
  type DriverProfileSummary,
  type TripPassData,
} from "@/lib/trip-calendar-pass";
import { tripSecretHmacHex } from "@/lib/trip-secret";
import type { SecurityDatabase } from "@/lib/worker-db";

type DriverRow = {
  full_name: string;
  phone: string;
  vehicle: string;
  vehicle_type: string | null;
  car_plate: string | null;
};

export async function GET(request: Request, context: { params: Promise<{ reference: string }> }) {
  const reference = (await context.params).reference.toUpperCase();
  const url = new URL(request.url);

  // Static synthetic demo pass calendar download (never touches D1 or real bookings).
  if (reference === DEMO_TRIP_REFERENCE && url.searchParams.get("demo") === "1") {
    const ics = buildTripIcs(getDemoTripPassData());
    return new Response(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="waydidi-trip-${DEMO_TRIP_REFERENCE}.ics"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const resolved = await resolveTripAccess(request, reference);
  if (!resolved) {
    return NextResponse.json(
      { error: "We could not find this trip. Check the link in your email." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  const leg = parseLeg(url.searchParams.get("leg"));
  const journey = await journeyFor(resolved.booking, leg);
  if (!journey) {
    return NextResponse.json({ error: "Journey not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  const assignment = await activeAssignment(reference, leg);
  const stage = customerStage(journey.status, assignment?.currentStatus);
  const now = Date.now();
  if (resolved.access === "shared" && !shareLinkActive({ booking: journey, stage, completedAt: assignment?.completedAt, now })) {
    return NextResponse.json(
      { error: "This shared trip link has expired." },
      { status: 410, headers: { "Cache-Control": "no-store" } },
    );
  }

  const owner = resolved.access === "owner";
  const db = env.DB as unknown as SecurityDatabase;
  let driver: DriverProfileSummary | null = null;
  if (owner && assignment?.driverId) {
    const row = await db
      .prepare("SELECT full_name, phone, vehicle, vehicle_type, car_plate FROM drivers WHERE id = ? LIMIT 1")
      .bind(assignment.driverId)
      .first<DriverRow>()
      .catch(() => null);
    if (row) {
      driver = {
        name: row.full_name,
        phone: row.phone,
        vehicle: row.vehicle || journey.vehicle,
        vehicleType: row.vehicle_type,
        vehicleColor: null,
        carPlate: row.car_plate,
        completedTrips: 0,
        rating: 4.9,
        spokenLanguages: ["Thai (Native)", "English (Conversational)"],
        safetyVetted: true,
        assignedAt: assignment.assignedAt ?? null,
      };
    }
  }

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

  const pickupSign = owner ? journey.pickupSign || resolved.booking.customerName : null;
  const meetingGuide = resolveAirportMeetingGuide({
    pickup: journey.pickup,
    arrivalAirport: flight?.arrivalAirport,
    meetingPoint: journey.pickupInstructions,
    pickupSign,
  });

  let tripPinDisplay: string | null = null;
  if (owner) {
    const pinHmac = await tripSecretHmacHex(`trip-pass-pin:${reference}:${resolved.booking.createdAt}`).catch(() => null);
    tripPinDisplay = pinHmac ? deriveFourDigitPin(pinHmac) : null;
  }

  const passData: TripPassData = {
    reference,
    leg,
    status: journey.status,
    passengerName: owner ? resolved.booking.customerName : "Waydidi Traveller",
    pickupSign,
    pickup: journey.pickup,
    dropoff: journey.dropoff,
    pickupDate: journey.pickupDate,
    pickupTime: journey.pickupTime,
    passengers: resolved.booking.passengers,
    luggage: resolved.booking.luggage,
    vehicle: journey.vehicle,
    serviceType: journey.serviceType,
    bookedHours: journey.bookedHours,
    routeDurationSeconds: journey.routeDurationSeconds,
    meetingPoint: journey.pickupInstructions,
    tripPinDisplay,
    flight,
    driver,
    meetingGuide,
    expressSla: evaluateExpressSla({
      pickup: journey.pickup,
      pickupDate: journey.pickupDate,
      pickupTime: journey.pickupTime,
      pickupPoint:
        journey.pickupLatitude != null && journey.pickupLongitude != null
          ? { latitude: journey.pickupLatitude, longitude: journey.pickupLongitude }
          : null,
      now,
    }),
    emergencyWhatsApp: WHATSAPP,
    emergencyWhatsAppUrl: WHATSAPP_URL,
    supportEmail: SUPPORT_EMAIL,
  };

  const ics = buildTripIcs(passData, now);
  return new Response(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="waydidi-trip-${reference}.ics"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
