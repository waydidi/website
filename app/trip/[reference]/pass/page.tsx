import { env } from "cloudflare:workers";
import {
  ArrowLeft,
  Briefcase,
  CarFront,
  CheckCircle2,
  Clock,
  Globe,
  Headphones,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  Plane,
  ShieldCheck,
  Signpost,
  Star,
  Users,
  WifiOff,
  Zap,
} from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import QRCode from "qrcode";
import { TripPassActions } from "@/components/trip/driver-profile-card";
import { WaydidiLogo } from "@/components/waydidi-logo";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { customerStage, shareLinkActive } from "@/lib/customer-trip-rules";
import { evaluateExpressSla } from "@/lib/express-dispatch";
import { journeyFor, parseLeg } from "@/lib/journey-legs";
import { buildFlightTrackingSnapshot } from "@/lib/modules/flight-tracking/aerodatabox";
import { SITE_URL } from "@/lib/site";
import { activeAssignment, resolveTripAccess } from "@/lib/trip-access";
import {
  DEMO_TRIP_REFERENCE,
  deriveFourDigitPin,
  formatBangkokTime,
  formatPassDate,
  getDemoTripPassData,
  resolveAirportMeetingGuide,
  type DriverProfileSummary,
  type TripPassData,
} from "@/lib/trip-calendar-pass";
import { tripSecretHmacHex } from "@/lib/trip-secret";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";
import type { SecurityDatabase } from "@/lib/worker-db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Mobile Trip Pass · Waydidi",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type PassSearchParams = {
  token?: string;
  key?: string;
  share?: string;
  ride?: string;
  leg?: string;
  demo?: string;
};

type DriverRow = {
  id: string;
  full_name: string;
  phone: string;
  vehicle: string;
  vehicle_type: string | null;
  car_plate: string | null;
  status: string;
};

async function buildQrSvgDataUri(content: string): Promise<string | null> {
  try {
    const svg = await QRCode.toString(content, {
      type: "svg",
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#15161C", light: "#FFFFFF" },
    });
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  } catch {
    return null;
  }
}

function buildAuthQueryString(search: PassSearchParams): string {
  const qs = new URLSearchParams();
  for (const key of ["token", "key", "share", "ride", "leg", "demo"] as const) {
    const val = search[key];
    if (val) qs.set(key, val);
  }
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : "";
}

async function loadTripPassData(
  reference: string,
  search: PassSearchParams,
): Promise<{ status: "ok"; pass: TripPassData; access: "owner" | "shared" } | { status: "not_found" | "expired" }> {
  if (reference === DEMO_TRIP_REFERENCE && search.demo === "1") {
    return { status: "ok", pass: getDemoTripPassData(), access: "owner" };
  }

  const incomingHeaders = await headers();
  const reqUrl = new URL(`/api/trip/${encodeURIComponent(reference)}`, SITE_URL);
  for (const key of ["token", "key", "share", "ride", "leg"] as const) {
    const value = search[key];
    if (value) reqUrl.searchParams.set(key, value);
  }
  const cookieHeader = incomingHeaders.get("cookie");
  const syntheticReq = new Request(reqUrl.toString(), {
    headers: cookieHeader ? { cookie: cookieHeader } : undefined,
  });

  const resolved = await resolveTripAccess(syntheticReq, reference);
  if (!resolved) return { status: "not_found" };

  const leg = parseLeg(search.leg ?? null);
  const journey = await journeyFor(resolved.booking, leg);
  if (!journey) return { status: "not_found" };

  const assignment = await activeAssignment(reference, leg);
  const stage = customerStage(journey.status, assignment?.currentStatus);
  const now = Date.now();
  if (
    resolved.access === "shared" &&
    !shareLinkActive({ booking: journey, stage, completedAt: assignment?.completedAt, now })
  ) {
    return { status: "expired" };
  }

  const owner = resolved.access === "owner";
  const db = env.DB as unknown as SecurityDatabase;
  let driver: DriverProfileSummary | null = null;
  if (owner && assignment?.driverId) {
    const row = await db
      .prepare("SELECT id, full_name, phone, vehicle, vehicle_type, car_plate, status FROM drivers WHERE id = ? LIMIT 1")
      .bind(assignment.driverId)
      .first<DriverRow>()
      .catch(() => null);
    if (row) {
      const tripsRow = await db
        .prepare("SELECT COUNT(*) AS completed FROM booking_assignments WHERE driver_id = ? AND current_status = 'completed'")
        .bind(row.id)
        .first<{ completed: number }>()
        .catch(() => null);
      driver = {
        name: row.full_name,
        phone: row.phone,
        vehicle: row.vehicle?.trim() || journey.vehicle,
        vehicleType: row.vehicle_type,
        vehicleColor: null,
        carPlate: row.car_plate,
        completedTrips: Math.max(0, Number(tripsRow?.completed ?? 0)),
        rating: 4.9,
        spokenLanguages: ["Thai (Native)", "English (Conversational)"],
        safetyVetted: row.status === "active",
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
    const hmac = await tripSecretHmacHex(`trip-pass-pin:${reference}:${resolved.booking.createdAt}`).catch(() => null);
    tripPinDisplay = hmac ? deriveFourDigitPin(hmac) : null;
  }

  const pass: TripPassData = {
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

  return { status: "ok", pass, access: resolved.access };
}

export default async function TripPassPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<PassSearchParams>;
}) {
  const [{ reference: rawRef }, search] = await Promise.all([params, searchParams]);
  const reference = rawRef.toUpperCase();
  const result = await loadTripPassData(reference, search);

  if (result.status !== "ok") {
    return (
      <main className="font-home grid min-h-screen place-items-center bg-[#0C0E14] px-4 py-10 text-stone-100">
        <div className="w-full max-w-md rounded-[28px] border border-amber-400/25 bg-[#151822] p-8 text-center shadow-2xl">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-amber-500/15 text-amber-300">
            <Lock size={26} aria-hidden="true" />
          </span>
          <h1 className="mt-5 text-2xl font-black text-white">
            {result.status === "expired" ? "Shared Trip Pass Expired" : "Trip Pass Unavailable"}
          </h1>
          <p className="mt-2.5 text-sm leading-6 text-stone-300">
            {result.status === "expired"
              ? "This shared view-only pass has expired after trip completion."
              : "Open this pass directly from your Waydidi booking confirmation email or manage your booking below."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/booking/manage"
              className="inline-flex min-h-11 items-center rounded-full bg-[#FF8A05] px-6 text-sm font-extrabold text-[#1E1308] hover:bg-[#F08000]"
            >
              Find My Booking
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-5 text-sm font-bold text-stone-200 hover:bg-white/10"
            >
              Waydidi Home
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const { pass } = result;
  const authQs = buildAuthQueryString(search);
  const liveTripHref = `/trip/${encodeURIComponent(pass.reference)}${authQs}`;
  const calendarHref = `/api/trip/${encodeURIComponent(pass.reference)}/calendar${authQs}`;

  const qrPayload = `${SITE_URL}/trip/${encodeURIComponent(pass.reference)}`;
  const qrDataUri = await buildQrSvgDataUri(qrPayload);

  const scheduledLocal = formatBangkokTime(pass.flight?.scheduledArrival) ?? pass.pickupTime;
  const estimatedLocal = formatBangkokTime(pass.flight?.estimatedArrival) ?? scheduledLocal;
  const freeWaitLocal = formatBangkokTime(pass.flight?.freeWaitingUntil);
  const spacedPin = pass.tripPinDisplay ? pass.tripPinDisplay.split("").join(" ") : "— — — —";

  return (
    <main className="font-home min-h-screen bg-[#0C0E14] bg-[radial-gradient(ellipse_at_top,rgba(255,138,5,0.16),transparent_58%)] pb-16 text-stone-100">
      {/* Top Bar */}
      <header className="no-print border-b border-white/10 bg-[#0C0E14]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" aria-label="Waydidi Home" className="inline-flex text-white">
              <WaydidiLogo className="h-[38px] w-auto" />
            </Link>
            <span className="hidden items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-amber-200 sm:inline-flex">
              <WifiOff size={12} aria-hidden="true" />
              Offline Mobile Trip Pass
            </span>
          </div>
          <Link
            href={liveTripHref}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-white/10"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Live Trip &amp; Chat
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 lg:pt-10">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* LEFT: Dark-Gold Boarding Pass Ticket */}
          <article
            aria-label="Waydidi Mobile Trip Pass"
            className="booking-confirmation overflow-hidden rounded-[28px] border border-amber-400/30 bg-[#141722] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)] lg:col-span-7"
          >
            {/* Metallic Gold Boarding Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-[#FF8A05] via-[#F2A63B] to-[#E6C36B] px-5 py-3.5 text-[#1B1208]">
              <div className="flex items-center gap-2">
                <Plane size={17} strokeWidth={2.5} aria-hidden="true" />
                <span className="text-xs font-black uppercase tracking-[0.16em]">
                  Waydidi · Priority Arrival Pass
                </span>
              </div>
              <span className="rounded-full bg-[#1B1208]/15 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider">
                {pass.meetingGuide.airportCode ? `${pass.meetingGuide.airportCode} Airport` : "Private Transfer"}
              </span>
            </div>

            {/* Pass Header: Booking Ref + Giant 4-Digit Trip PIN */}
            <div className="p-5 sm:p-6">
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-[#0E111A] p-4">
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-stone-400">
                    Booking Reference
                  </p>
                  <p
                    translate="no"
                    className="mt-1 whitespace-nowrap font-mono text-xl font-black tracking-[0.1em] text-white sm:text-3xl sm:tracking-[0.12em]"
                  >
                    {pass.reference}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-amber-200/90">
                    {formatPassDate(pass.pickupDate)}
                  </p>
                </div>

                <div className="min-w-0 rounded-xl border border-amber-400/35 bg-gradient-to-b from-amber-400/15 to-amber-500/5 px-2.5 py-2.5 text-right sm:px-3">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
                    Trip PIN
                  </p>
                  <p
                    translate="no"
                    className="mt-1 whitespace-nowrap font-mono text-xl font-black tracking-[0.08em] text-amber-100 sm:text-3xl sm:tracking-[0.14em]"
                  >
                    {spacedPin}
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold text-stone-300">Show chauffeur to start ride</p>
                </div>
              </div>

              {/* Route & Passenger Summary */}
              <div className="mt-5 space-y-3.5">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-[#FF8A05]/20 text-[#FFA43B]">
                    <MapPin size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-stone-400">
                      Pickup · {pass.pickupTime} BKK
                    </p>
                    <p translate="no" className="mt-0.5 text-base font-bold leading-snug text-white">
                      {pass.pickup}
                    </p>
                  </div>
                </div>

                <div className="ml-4 h-4 border-l-2 border-dashed border-amber-400/40" aria-hidden="true" />

                <div className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-emerald-500/20 text-emerald-300">
                    <CheckCircle2 size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-stone-400">
                      Destination
                    </p>
                    <p translate="no" className="mt-0.5 text-base font-bold leading-snug text-white">
                      {pass.dropoff}
                    </p>
                  </div>
                </div>
              </div>

              {/* Passenger / Vehicle Chips */}
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold text-stone-200">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                  <Users size={13} className="text-amber-300" aria-hidden="true" />
                  {pass.passengers} Passenger{pass.passengers === 1 ? "" : "s"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                  <Briefcase size={13} className="text-amber-300" aria-hidden="true" />
                  {pass.luggage} Bag{pass.luggage === 1 ? "" : "s"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5">
                  <CarFront size={13} className="text-amber-300" aria-hidden="true" />
                  <span translate="no">{pass.vehicle}</span>
                </span>
              </div>

              {/* Live Flight Tracking Strip inside Boarding Pass */}
              {pass.flight && (
                <div className="mt-5 rounded-2xl border border-amber-400/25 bg-[#1B1F2E] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-amber-300/90">
                        Live Flight Tracking
                      </p>
                      <p translate="no" className="mt-0.5 text-base font-black text-white">
                        {pass.flight.flightNumber}
                        {pass.flight.departureAirport && pass.flight.arrivalAirport
                          ? ` · ${pass.flight.departureAirport} → ${pass.flight.arrivalAirport}`
                          : ""}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                        pass.flight.status === "delayed"
                          ? "bg-amber-400 text-[#1E1308]"
                          : pass.flight.status === "landed"
                            ? "bg-sky-400 text-[#0B1B2B]"
                            : "bg-emerald-400 text-[#072216]"
                      }`}
                    >
                      {pass.flight.statusLabel}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-[#0F121B] px-2 py-2.5">
                      <p className="text-[10px] font-bold uppercase text-stone-400">Scheduled</p>
                      <p className="mt-0.5 font-mono text-sm font-black text-stone-200">{scheduledLocal}</p>
                    </div>
                    <div className="rounded-xl border border-amber-400/30 bg-[#251E15] px-2 py-2.5">
                      <p className="text-[10px] font-bold uppercase text-amber-300">Estimated</p>
                      <p className="mt-0.5 font-mono text-sm font-black text-amber-100">{estimatedLocal}</p>
                    </div>
                    <div className="rounded-xl border border-emerald-400/25 bg-emerald-950/50 px-2 py-2.5">
                      <p className="text-[10px] font-bold uppercase text-emerald-300">Free Wait</p>
                      <p className="mt-0.5 font-mono text-sm font-black text-emerald-200">
                        {freeWaitLocal ? `→ ${freeWaitLocal}` : `${pass.flight.freeWaitingMinutes} min`}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Boarding Pass Perforated Ticket Notch */}
            <div className="relative flex items-center" aria-hidden="true">
              <span className="-ml-3 size-6 rounded-full bg-[#0C0E14] ring-1 ring-amber-400/25" />
              <div className="mx-2 flex-1 border-t-2 border-dashed border-amber-400/25" />
              <span className="-mr-3 size-6 rounded-full bg-[#0C0E14] ring-1 ring-amber-400/25" />
            </div>

            {/* Ticket Stub: Driver Details + Scannable QR Code */}
            <div className="p-5 sm:p-6">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1 space-y-2.5">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
                    Verified Chauffeur &amp; Vehicle
                  </p>
                  {pass.driver ? (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <p translate="no" className="text-lg font-black text-white">
                          {pass.driver.name}
                        </p>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                          <ShieldCheck size={12} aria-hidden="true" />
                          Safety-Vetted
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-300">
                        <span className="inline-flex items-center gap-1 font-bold text-amber-200">
                          <Star size={12} className="fill-amber-400 text-amber-400" aria-hidden="true" />
                          {pass.driver.rating.toFixed(1)}
                          {pass.driver.completedTrips > 0 ? ` · ${pass.driver.completedTrips} trips` : ""}
                        </span>
                        <span className="text-stone-500">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Globe size={12} className="text-stone-400" aria-hidden="true" />
                          {pass.driver.spokenLanguages.join(" / ")}
                        </span>
                      </div>
                      <p translate="no" className="text-sm font-bold text-stone-200">
                        {pass.driver.vehicle}
                        {pass.driver.vehicleColor ? ` · ${pass.driver.vehicleColor}` : ""}
                      </p>
                      {pass.driver.carPlate && (
                        <span
                          translate="no"
                          className="inline-block rounded-lg border-2 border-amber-300/60 bg-white px-3 py-1 font-mono text-sm font-black tracking-wide text-slate-950"
                        >
                          {pass.driver.carPlate}
                        </span>
                      )}
                    </>
                  ) : (
                    <p className="text-sm leading-6 text-stone-300">
                      Safety-vetted chauffeur assignment in progress. Vehicle plate and direct phone sync here
                      automatically before pickup.
                    </p>
                  )}
                </div>

                {qrDataUri && (
                  <div className="flex shrink-0 flex-col items-center rounded-2xl border border-amber-300/40 bg-white p-3 text-center shadow-lg">
                    {/* eslint-disable-next-line @next/next/no-img-element -- inline data URI SVG QR code works 100% offline */}
                    <img
                      src={qrDataUri}
                      alt={`Waydidi Trip Pass QR code for ${pass.reference}`}
                      width={116}
                      height={116}
                      className="size-[116px]"
                    />
                    <p className="mt-1.5 font-mono text-[10px] font-black uppercase tracking-[0.14em] text-slate-800">
                      Scan · {pass.reference}
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-6 border-t border-white/10 pt-5">
                <TripPassActions reference={pass.reference} calendarHref={calendarHref} dark />
              </div>
            </div>
          </article>

          {/* RIGHT: High-Contrast Airport Exit Gate Instructions + SLA + 24/7 Emergency Support */}
          <aside className="space-y-4 lg:col-span-5">
            {/* High-Contrast Airport Meeting Point Card */}
            <section
              aria-labelledby="exit-gate-heading"
              className="rounded-[26px] border border-amber-300/35 bg-gradient-to-b from-[#1E1A14] to-[#141722] p-5 shadow-xl sm:p-6"
            >
              <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#FFA336]">
                Airport Exit Gate Instructions
              </p>
              <h1 id="exit-gate-heading" className="mt-1.5 text-xl font-black leading-snug text-white">
                {pass.meetingGuide.exitGateHeadline}
              </h1>
              {pass.meetingGuide.airportName && (
                <p className="mt-1 text-xs font-semibold text-stone-400">{pass.meetingGuide.airportName}</p>
              )}

              {pass.pickupSign && (
                <div className="mt-4 flex items-start gap-3 rounded-2xl border border-[#FF8A05]/40 bg-[#FF8A05]/15 p-3.5">
                  <Signpost size={20} className="mt-0.5 shrink-0 text-[#FFA336]" aria-hidden="true" />
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.16em] text-amber-200">
                      Look For This Welcome Sign
                    </p>
                    <p translate="no" className="mt-0.5 text-base font-black tracking-wide text-white">
                      {pass.pickupSign}
                    </p>
                  </div>
                </div>
              )}

              <p className="mt-4 text-sm leading-6 text-stone-200">{pass.meetingGuide.instructions}</p>

              <ol className="mt-4 space-y-2.5">
                {pass.meetingGuide.steps.map((step, idx) => (
                  <li key={step} className="flex items-start gap-2.5 text-xs leading-5 text-stone-300">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-amber-400/20 font-black text-amber-200">
                      {idx + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </section>

            {/* Free Waiting + Express SLA Protection */}
            <section className="rounded-[24px] border border-white/10 bg-[#141722] p-5">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-500/20 text-emerald-300">
                  <Clock size={17} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-sm font-black text-white">
                    {pass.flight?.freeWaitingMinutes ?? AIRPORT_FREE_WAIT_MINUTES}-Min Auto-Adjusted Free Waiting
                  </h2>
                  <p className="mt-1 text-xs leading-5 text-stone-300">
                    Your pickup window adjusts automatically with AeroDataBox touchdown updates.
                    {freeWaitLocal ? ` Current free waiting holds until ${freeWaitLocal} BKK.` : ""}
                  </p>
                </div>
              </div>

              {pass.expressSla.eligible && (
                <div className="mt-4 flex items-start gap-3 border-t border-white/10 pt-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#FF8A05]/20 text-[#FFA336]">
                    <Zap size={17} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-sm font-black text-white">2-Hour Express Dispatch Protection</h2>
                    <p className="mt-1 text-xs leading-5 text-stone-300">{pass.expressSla.guaranteeCopy}</p>
                  </div>
                </div>
              )}
            </section>

            {/* 24/7 Emergency Support & Offline Tip */}
            <section className="rounded-[24px] border border-white/10 bg-[#141722] p-5">
              <div className="flex items-center gap-2 text-amber-300">
                <Headphones size={16} aria-hidden="true" />
                <h2 className="text-xs font-black uppercase tracking-[0.16em]">24/7 Arrival Support</h2>
              </div>
              <p className="mt-2 text-xs leading-5 text-stone-300">
                Screenshot this pass before takeoff so your Trip PIN, exit gate, and driver plate stay available even
                without airport Wi-Fi.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
                <a
                  href={pass.emergencyWhatsAppUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-emerald-600 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-emerald-500"
                >
                  <MessageCircle size={16} aria-hidden="true" />
                  WhatsApp {pass.emergencyWhatsApp}
                </a>
                {pass.driver?.phone && (
                  <a
                    href={`tel:${pass.driver.phone.replace(/\s+/g, "")}`}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/10"
                  >
                    <Phone size={16} aria-hidden="true" />
                    Call Chauffeur · {pass.driver.phone}
                  </a>
                )}
              </div>

              <p className="mt-3 text-center text-[11px] text-stone-400">
                Support email:{" "}
                <a href={`mailto:${pass.supportEmail}`} className="font-semibold text-stone-200 underline">
                  {pass.supportEmail}
                </a>
              </p>
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}
