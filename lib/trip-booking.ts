import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingEvents, bookingPayments, bookings, bookingSources, smartTrips } from "@/db/schema";
import { uniqueBookingReference } from "@/lib/booking-reference-server";
import { toSatang } from "@/lib/money";
import { fulfillBooking } from "@/lib/booking-fulfillment";
import { paymentProviderFor } from "@/lib/payments/provider";
import { secureToken, sha256 } from "@/lib/security";
import { groupDays, type TripRow, type TripSnapshot } from "@/lib/smart-trips";
import { notifyTripReply } from "@/lib/trip-notify";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";
import { buildWhatsAppCheckoutUrl } from "@/lib/whatsapp-checkout";

const POLICY_VERSION = "2026-09-07";

export const TRIP_PAYMENT_RAILS = ["payso", "transfer", "wise", "revolut", "cash"] as const;
export type TripPaymentRail = (typeof TRIP_PAYMENT_RAILS)[number];

export type StartTripCheckoutOptions = {
  paymentMethod?: TripPaymentRail;
  noteSuffix?: string | null;
};

export type TripCheckoutAlreadyPaid = {
  ok: true;
  alreadyPaid: true;
  reference: string;
};

export type TripCheckoutSuccess = {
  ok: true;
  alreadyPaid: false;
  checkoutUrl: string;
  whatsappUrl: string | null;
  reference: string;
  paymentMethod: TripPaymentRail;
  paymentStatus: "pending" | "cash_due";
  bookingStatus: "pending_payment" | "confirmed";
};

export type TripCheckoutUnavailable = {
  ok: false;
  alreadyPaid: false;
  status: 503;
  error: string;
};

export type TripCheckoutResult =
  | TripCheckoutAlreadyPaid
  | TripCheckoutSuccess
  | TripCheckoutUnavailable;

function bankTransferRailNote(rail: TripPaymentRail): string | null {
  if (rail === "wise") return "Preferred bank transfer: Wise.";
  if (rail === "revolut") return "Preferred bank transfer: Revolut.";
  if (rail === "transfer") return "Preferred bank transfer: Thai bank / PromptPay.";
  return null;
}

/**
 * Creates a "Tour" booking for the whole trip (all days of a multi-day trip) at the frozen price
 * using real Waydidi payment rails. Unpaid online / bank transfer / Wise / Revolut bookings stay
 * `pending_payment` and never prematurely close the trip via `markTripPaid()`.
 */
export async function startTripCheckout(
  days: { trip: TripRow; snap: TripSnapshot }[],
  contact: { name: string; email: string; phone: string },
  origin: string,
): Promise<TripCheckoutAlreadyPaid | TripCheckoutSuccess>;
export async function startTripCheckout(
  days: { trip: TripRow; snap: TripSnapshot }[],
  contact: { name: string; email: string; phone: string },
  origin: string,
  opts: StartTripCheckoutOptions,
): Promise<TripCheckoutResult>;
export async function startTripCheckout(
  days: { trip: TripRow; snap: TripSnapshot }[],
  contact: { name: string; email: string; phone: string },
  origin: string,
  opts?: StartTripCheckoutOptions,
): Promise<TripCheckoutResult> {
  const requestedRail: TripPaymentRail = opts?.paymentMethod ?? "transfer";
  const { trip, snap } = days[0];
  const last = days.at(-1)!.snap;

  // Re-use or expire an earlier attempt rather than creating duplicate active bookings.
  if (trip.bookingReference) {
    const [existing] = await getDb().select().from(bookings).where(eq(bookings.reference, trip.bookingReference)).limit(1);
    if (
      existing &&
      (existing.status === "confirmed" ||
        existing.paymentStatus === "paid" ||
        existing.paymentStatus === "partially_refunded")
    ) {
      return { ok: true, alreadyPaid: true, reference: existing.reference };
    }
    if (existing && existing.status === "pending_payment") {
      await getDb()
        .update(bookings)
        .set({ status: "expired", updatedAt: new Date().toISOString() })
        .where(eq(bookings.reference, existing.reference));
    }
  }

  // Fail closed for Pay Solutions before inserting any booking when online payment is disabled.
  if (requestedRail === "payso" && !paymentProviderFor("payso").enabled) {
    return {
      ok: false,
      alreadyPaid: false,
      status: 503,
      error: "Online payment is currently unavailable. Please choose bank transfer or cash.",
    };
  }

  const total = days.reduce((sum, d) => sum + d.snap.total, 0);
  const reference = await uniqueBookingReference();
  const accessToken = secureToken();
  const now = new Date().toISOString();
  const vehicle = VEHICLES[trip.vehicle as VehicleId];
  const vehicleId: VehicleId = trip.vehicle in VEHICLES ? (trip.vehicle as VehicleId) : "economy_sedan";
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const summary = days
    .map(({ snap: d }) => `${days.length > 1 ? `${d.tripDate}: ` : ""}${d.stops.map((x) => `${hhmm(x.start)} ${x.name}`).join(" · ")}`)
    .join(" | ");
  const railNote = bankTransferRailNote(requestedRail);
  const noteSuffix = opts?.noteSuffix?.trim() || null;
  const specialRequests = [railNote, `Smart trip ${snap.ref} v${snap.version}: ${summary}`, noteSuffix]
    .filter(Boolean)
    .join(" ")
    .slice(0, 500);
  const dropoff = `${snap.title}${days.length > 1 ? `, ${days.length} days` : ""} (trip ${snap.ref})`;
  const bookedHours = days.reduce((h, d) => h + d.snap.durationHours, 0);
  const scheduledEndAt = new Date(
    new Date(`${last.tripDate}T${last.startTime}:00+07:00`).getTime() + last.durationHours * 3600_000,
  ).toISOString();
  const confirmationUrl = `${origin}/booking/confirmation/${reference}?token=${accessToken}`;

  const dbPaymentMethod =
    requestedRail === "payso" ? "payso" : requestedRail === "cash" ? "cash" : "transfer";
  const bookingStatus: "pending_payment" | "confirmed" =
    requestedRail === "cash" ? "confirmed" : "pending_payment";
  const paymentStatus: "pending" | "cash_due" =
    requestedRail === "cash" ? "cash_due" : "pending";
  const reconciliationStatus = requestedRail === "cash" ? "not_required" : "pending";
  const paymentProvider = requestedRail === "payso" ? "payso" : "cash";

  await getDb().insert(bookings).values({
    reference,
    customerName: contact.name,
    customerEmail: contact.email,
    customerPhone: contact.phone,
    pickup: snap.pickupText,
    dropoff,
    pickupDate: snap.tripDate!,
    pickupTime: snap.startTime,
    passengers: snap.adults + snap.children,
    luggage: trip.bags,
    childSeats: 0,
    specialRequests,
    vehicle: vehicle?.name ?? trip.vehicle,
    paymentMethod: dbPaymentMethod,
    total,
    status: bookingStatus,
    paymentStatus,
    paymentStatusUpdatedAt: now,
    reconciliationStatus,
    termsAcceptedAt: now,
    policyVersion: POLICY_VERSION,
    accessTokenHash: await sha256(accessToken),
    createdAt: now,
    updatedAt: now,
    serviceType: "tour",
    bookedHours,
    scheduledEndAt,
  });

  await getDb()
    .insert(bookingPayments)
    .values({
      id: `primary:${reference}`,
      bookingReference: reference,
      provider: paymentProvider,
      status: "pending",
      providerStatus: "pending",
      amountExpected: total,
      amountExpectedMinor: toSatang(total),
      amountPaidMinor: 0,
      reconciliationStatus,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  await getDb()
    .insert(bookingSources)
    .values({
      bookingReference: reference,
      source: trip.agencyId ? `agency:${trip.agencyId}` : "trip-planner",
      createdAt: now,
    })
    .onConflictDoNothing()
    .catch(() => undefined);

  for (const d of days) {
    await getDb()
      .update(smartTrips)
      .set({
        bookingReference: reference,
        customerName: contact.name,
        customerEmail: contact.email,
        customerPhone: contact.phone,
        updatedAt: now,
      })
      .where(eq(smartTrips.id, d.trip.id));
  }

  if (requestedRail === "payso") {
    let session;
    try {
      session = await paymentProviderFor("payso").createPayment({
        reference,
        accessToken,
        customerEmail: contact.email,
        vehicle: vehicleId,
        origin,
        total,
        idempotencyKey: `trip:${trip.id}:${reference}`,
      });
      if (!session?.sessionId || !session?.checkoutUrl) {
        throw new Error("PROVIDER_SESSION_INVALID");
      }
    } catch (error) {
      const failedAt = new Date().toISOString();
      const failureCode =
        error instanceof Error && error.message === "PROVIDER_SESSION_INVALID"
          ? "PROVIDER_SESSION_INVALID"
          : "CHECKOUT_CREATE_FAILED";
      await getDb()
        .update(bookings)
        .set({
          status: "expired",
          paymentStatus: "failed",
          paymentStatusUpdatedAt: failedAt,
          paymentFailureCode: failureCode,
          reconciliationStatus: "resolved",
          updatedAt: failedAt,
        })
        .where(eq(bookings.reference, reference))
        .catch(() => undefined);
      await getDb()
        .update(bookingPayments)
        .set({
          status: "failed",
          providerStatus: "failed",
          failureCode,
          reconciliationStatus: "resolved",
          updatedAt: failedAt,
        })
        .where(eq(bookingPayments.id, `primary:${reference}`))
        .catch(() => undefined);
      throw error;
    }
    await getDb()
      .update(bookings)
      .set({ checkoutSessionId: session.sessionId, updatedAt: new Date().toISOString() })
      .where(eq(bookings.reference, reference));
    await getDb()
      .update(bookingPayments)
      .set({ providerSessionId: session.sessionId, updatedAt: new Date().toISOString() })
      .where(eq(bookingPayments.id, `primary:${reference}`));
    await getDb()
      .insert(bookingEvents)
      .values({
        bookingReference: reference,
        eventType: "checkout_created",
        providerEventId: `checkout:${session.sessionId}`,
        createdAt: new Date().toISOString(),
      })
      .onConflictDoNothing();
    return {
      ok: true,
      alreadyPaid: false,
      checkoutUrl: session.checkoutUrl,
      whatsappUrl: null,
      reference,
      paymentMethod: "payso",
      paymentStatus: "pending",
      bookingStatus: "pending_payment",
    };
  }

  if (requestedRail === "cash") {
    await getDb()
      .insert(bookingEvents)
      .values({
        bookingReference: reference,
        eventType: "cash_booking_created",
        providerEventId: `cash:${reference}`,
        createdAt: now,
      })
      .onConflictDoNothing();
    const [created] = await getDb().select().from(bookings).where(eq(bookings.reference, reference)).limit(1);
    if (created) await fulfillBooking(created).catch(() => undefined);
    return {
      ok: true,
      alreadyPaid: false,
      checkoutUrl: confirmationUrl,
      whatsappUrl: null,
      reference,
      paymentMethod: "cash",
      paymentStatus: "cash_due",
      bookingStatus: "confirmed",
    };
  }

  // transfer / wise / revolut: stay pending_payment until payment is verified via slip/webhook.
  await getDb()
    .insert(bookingEvents)
    .values({
      bookingReference: reference,
      eventType: "transfer_booking_created",
      providerEventId: `transfer:${reference}`,
      createdAt: now,
    })
    .onConflictDoNothing();

  const whatsappUrl =
    requestedRail === "wise" || requestedRail === "revolut"
      ? buildWhatsAppCheckoutUrl({
          reference,
          paymentRail: requestedRail,
          serviceType: "tour",
          bookedHours,
          pickup: snap.pickupText,
          dropoff,
          pickupDate: snap.tripDate!,
          pickupTime: snap.startTime,
          vehicle: vehicle?.name ?? trip.vehicle,
          passengers: snap.adults + snap.children,
          luggage: trip.bags,
          customerName: contact.name,
          customerPhone: contact.phone,
          customerEmail: contact.email,
          specialRequests,
          totalThb: total,
        })
      : null;

  return {
    ok: true,
    alreadyPaid: false,
    checkoutUrl: confirmationUrl,
    whatsappUrl,
    reference,
    paymentMethod: requestedRail,
    paymentStatus: "pending",
    bookingStatus: "pending_payment",
  };
}

/**
 * Called when a booking payment is verified (webhook / slip approval / cash collection):
 * closes the smart trip it came from, if any. Never closes a trip whose booking is still unpaid.
 */
export async function markTripPaid(reference: string, origin?: string) {
  const [booking] = await getDb()
    .select({
      dropoff: bookings.dropoff,
      serviceType: bookings.serviceType,
      paymentStatus: bookings.paymentStatus,
    })
    .from(bookings)
    .where(eq(bookings.reference, reference))
    .limit(1);
  if (
    booking &&
    booking.paymentStatus !== "paid" &&
    booking.paymentStatus !== "partially_refunded"
  ) {
    return;
  }

  let [trip] = await getDb().select().from(smartTrips).where(eq(smartTrips.bookingReference, reference)).limit(1);
  if (!trip && booking) {
    // An older checkout attempt was paid after a newer one started: find the trip from the booking's "(trip TP-…)" label.
    const ref = booking.serviceType === "tour" ? /\(trip (TP-[A-Z0-9-]+)\)$/.exec(booking.dropoff)?.[1] : undefined;
    if (ref) [trip] = await getDb().select().from(smartTrips).where(eq(smartTrips.ref, ref)).limit(1);
  }
  if (!trip || trip.status === "accepted") return;
  const now = new Date().toISOString();
  // Every day of a multi-day trip is paid by the one booking.
  for (const d of await groupDays(trip)) {
    await getDb()
      .update(smartTrips)
      .set({ status: "accepted", acceptedAt: now, bookingReference: reference, changeRequest: null, updatedAt: now })
      .where(eq(smartTrips.id, d.id));
  }
  if (origin) await notifyTripReply(trip, "accepted", "", origin);
}
