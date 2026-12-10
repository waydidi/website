import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { bookingContacts, bookingEvents, bookings } from "@/db/schema";
import { getWaydidiAdmin } from "@/lib/admin";
import { bookingExtras } from "@/lib/booking-extras";
import { isCommittedStatus } from "@/lib/booking-status";
import { createConfirmationPdf, confirmationPdfName } from "@/lib/confirmation-pdf";
import { refreshStoredConfirmationPdf } from "@/lib/confirmation-refresh";
import { sendConfirmationEmail } from "@/lib/email";
import { loadBookingRouteStopsJson } from "@/lib/route-stops-db";
import { sameOrigin } from "@/lib/security";
import { SITE_URL } from "@/lib/site";
import { rideUrl } from "@/lib/trip-access";

async function load(reference: string) {
  const [booking] = await getDb().select().from(bookings).where(eq(bookings.reference, reference)).limit(1);
  return booking ? { ...booking, routeStopsJson: await loadBookingRouteStopsJson(reference) } : null;
}

// Admin: download any booking's confirmation PDF.
export async function GET(_request: Request, context: { params: Promise<{ reference: string }> }) {
  if (!(await getWaydidiAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { reference } = await context.params;
  const booking = await load(reference);
  if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  if (!isCommittedStatus(booking.status)) return NextResponse.json({ error: "Confirmation PDF is only available for confirmed or completed bookings." }, { status: 409 });
  const pdf = await createConfirmationPdf(booking, await bookingExtras(booking));
  return new Response(new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${confirmationPdfName(booking.reference, booking.pickupDate)}"`,
    "Cache-Control": "private, no-store",
  } });
}

// Admin: email the confirmation (with the PDF) to the customer again, plus any secondary copy contacts.
export async function POST(request: Request, context: { params: Promise<{ reference: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  if (!(await getWaydidiAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { reference } = await context.params;
  const booking = await load(reference);
  if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  if (!isCommittedStatus(booking.status)) return NextResponse.json({ error: "Confirmation PDF is only available for confirmed or completed bookings." }, { status: 409 });

  const extras = await bookingExtras(booking);
  const pdf = await createConfirmationPdf(booking, extras);
  const customerRideUrl = await rideUrl(SITE_URL, { reference: booking.reference, createdAt: booking.createdAt }).catch(() => undefined);

  const baseEmail = {
    name: booking.customerName,
    reference: booking.reference,
    pdf,
    pickup: booking.pickup,
    dropoff: booking.dropoff,
    pickupDate: booking.pickupDate,
    pickupTime: booking.pickupTime,
    vehicle: booking.vehicle,
    customerPhone: booking.customerPhone,
    passengers: booking.passengers,
    luggage: booking.luggage,
    total: booking.total,
    paymentMethod: booking.paymentMethod,
    paymentStatus: booking.paymentStatus,
    serviceType: booking.serviceType,
    bookedHours: booking.bookedHours,
    pricingArea: booking.pricingArea,
    returnPickup: booking.returnPickup,
    returnDropoff: booking.returnDropoff,
    returnDate: booking.returnDate,
    returnTime: booking.returnTime,
    outboundTotal: booking.outboundTotal,
    returnTotal: booking.returnTotal,
    routeStopsJson: booking.routeStopsJson,
    extras,
    surname: booking.customerSurname,
    flightNumber: booking.flightNumber,
    rideUrl: customerRideUrl,
  };

  const email = await sendConfirmationEmail({
    ...baseEmail,
    to: booking.customerEmail,
    retryId: crypto.randomUUID(),
  });
  const now = new Date().toISOString();
  const db = getDb();
  await db.update(bookings).set({ emailStatus: email.status, updatedAt: now }).where(eq(bookings.reference, reference));
  if (email.status !== "sent") {
    return NextResponse.json({ error: email.status === "pending_configuration" ? "Email isn't set up yet." : "The email could not be sent." }, { status: 502 });
  }

  // Send copies to distinct secondary contacts (excluding the primary customer email case-insensitively).
  const contactRows = await db.select({ email: bookingContacts.email })
    .from(bookingContacts)
    .where(eq(bookingContacts.bookingReference, booking.reference))
    .catch(() => []);
  const seen = new Set<string>([booking.customerEmail.trim().toLowerCase()]);
  const copyTo: string[] = [];
  let copyAttempts = 0;
  for (const row of contactRows) {
    if (copyAttempts >= 10) break;
    const addr = row.email.trim();
    const lower = addr.toLowerCase();
    if (!addr || !addr.includes("@") || seen.has(lower)) continue;
    seen.add(lower);
    copyAttempts += 1;
    try {
      const copyResult = await sendConfirmationEmail({
        ...baseEmail,
        to: addr,
        retryId: crypto.randomUUID(),
      });
      if (copyResult.status === "sent") copyTo.push(addr);
    } catch {
      // Best-effort per secondary recipient.
    }
  }

  await refreshStoredConfirmationPdf(reference).catch(() => false);
  await db.insert(bookingEvents).values({
    bookingReference: reference,
    eventType: "confirmation_email_resent",
    providerEventId: `admin-resend:${crypto.randomUUID()}`,
    createdAt: now,
  }).catch(() => undefined);

  return NextResponse.json(
    { ok: true, sentTo: booking.customerEmail, copyTo, sentAt: now },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
