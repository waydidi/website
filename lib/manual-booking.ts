import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { bookingSources, bookings, promoRedemptions } from "@/db/schema";
import { addonsTotal } from "@/lib/addons";
import { pastPickupProblem } from "@/lib/booking-time";
import { uniqueBookingReference } from "@/lib/booking-reference-server";
import { fulfillBooking } from "@/lib/booking-fulfillment";
import { secureToken, sha256 } from "@/lib/security";
import { VEHICLES } from "@/lib/vehicles";
import { HOURLY_MIN_HOURS, OVERTIME_RATES, type HourlyVehicle } from "@/lib/hourly-policy";
import { fullName } from "@/lib/person-name";
import { unpaidStatusFor } from "@/lib/payment-methods";

const POLICY_VERSION = "2026-09-07";
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^\d{2}:\d{2}$/);
const text = (max: number) => z.string().trim().max(max);

export const manualBookingSchema = z.object({
  serviceType: z.enum(["transfer", "hourly", "tour"]),
  pickup: text(300).min(2),
  dropoff: text(300).optional().default(""),
  bookedHours: z.number().int().min(1).max(24).optional(),
  pickupDate: date, pickupTime: time,
  returnDate: date.optional().or(z.literal("")), returnTime: time.optional().or(z.literal("")),
  /** The return trip's own pick-up and drop-off; empty = the outbound trip reversed (drop-off → pick-up). */
  returnPickup: text(300).optional().default(""), returnDropoff: text(300).optional().default(""),
  flightNumber: text(20).optional().default(""),
  customerName: text(100).min(1), customerSurname: text(100).optional().default(""),
  customerEmail: z.string().trim().toLowerCase().email().max(254),
  customerPhone: text(40).min(5),
  passengers: z.number().int().min(1).max(20), luggage: z.number().int().min(0).max(30),
  vehicle: z.enum(Object.keys(VEHICLES) as [string, ...string[]]),
  fare: z.number().int().min(0).max(1_000_000),
  childSeats: z.number().int().min(0).max(4).default(0),
  exchangeStop: z.boolean().default(false),
  ferryPeople: z.number().int().min(0).max(20).default(0),
  discount: z.number().int().min(0).max(1_000_000).default(0),
  /** paid = already paid; cash = driver collects at pickup; waiting = bank transfer before the trip. */
  payment: z.enum(["paid", "cash", "waiting"]).optional(),
  /** Older callers (customer booking forms) send paid: true/false instead of payment. */
  paid: z.boolean().optional(),
  pickupSign: text(80).optional().default(""),
  specialRequests: text(400).optional().default(""),
  sendEmail: z.boolean().default(false),
  agencyId: z.string().max(60).optional().default(""),
});

export type ManualBookingInput = z.infer<typeof manualBookingSchema>;
export type ManualPayment = "paid" | "cash" | "waiting";

/** How the booking is paid: the explicit choice, else the older paid flag (false = cash). */
export const manualPayment = (b: Pick<ManualBookingInput, "payment" | "paid">): ManualPayment => b.payment ?? (b.paid ? "paid" : "cash");

/** Payment method and status a new manual booking is saved with (lib/payment-methods.ts). */
export function manualPaymentFields(payment: ManualPayment, total: number) {
  if (payment === "paid" || total === 0) return { paymentMethod: "manual", paymentStatus: "paid" } as const;
  if (payment === "waiting") return { paymentMethod: "transfer", paymentStatus: unpaidStatusFor("transfer") } as const;
  return { paymentMethod: "cash", paymentStatus: unpaidStatusFor("cash") } as const;
}

/** Checks the rules a parsed manual booking must meet; returns an error message or null. */
export function manualBookingProblem(b: ManualBookingInput) {
  if (b.serviceType !== "hourly" && b.dropoff.length < 2) return b.serviceType === "tour" ? "Enter the tour name." : "Enter the drop-off.";
  if (b.serviceType === "hourly" && !b.bookedHours) return "Enter the number of hours.";
  if (b.serviceType === "hourly" && (b.vehicle === "comfort_bmw" || (b.bookedHours ?? 0) < HOURLY_MIN_HOURS)) return `By the Hour starts at ${HOURLY_MIN_HOURS} hours and does not offer BMW.`;
  // A pickup (or return) that has already passed can't be booked.
  return pastPickupProblem({ pickupDate: b.pickupDate, pickupTime: b.pickupTime, ...(b.serviceType === "transfer" ? { returnDate: b.returnDate, returnTime: b.returnTime } : {}) });
}

// Saves a booking taken by phone, LINE or an agency as a normal confirmed booking
// (source "manual"), so it shows everywhere and gets the same PDF and email.
export async function createManualBooking(b: ManualBookingInput, origin: string) {
  const hasReturn = Boolean(b.returnDate && b.returnTime) && b.serviceType === "transfer";

  const addons = addonsTotal(b.childSeats, b.exchangeStop, undefined, b.ferryPeople);
  const discount = Math.min(b.discount, b.fare);
  const total = Math.max(0, b.fare - discount) + addons;
  const reference = await uniqueBookingReference();
  const now = new Date().toISOString();
  const requests = [
    b.exchangeStop ? "Currency exchange stop requested." : "",
    b.ferryPeople > 0 ? `Ferry & hotel transfer requested for ${b.ferryPeople}.` : "",
    b.specialRequests,
  ].filter(Boolean).join(" ").slice(0, 500);
  const vehicle = VEHICLES[b.vehicle as keyof typeof VEHICLES];
  const pay = manualPaymentFields(manualPayment(b), total);
  // Same private confirmation link a website booking gets.
  const accessToken = secureToken();
  const confirmationUrl = `${origin}/booking/confirmation/${reference}?token=${accessToken}`;

  await getDb().insert(bookings).values({
    reference,
    customerName: fullName(b.customerName, b.customerSurname),
    customerSurname: b.customerSurname || null,
    customerEmail: b.customerEmail,
    customerPhone: b.customerPhone,
    pickup: b.pickup,
    dropoff: b.serviceType === "hourly" ? "Flexible itinerary — hourly service" : b.dropoff,
    pickupDate: b.pickupDate, pickupTime: b.pickupTime,
    passengers: b.passengers, luggage: b.luggage,
    flightNumber: b.flightNumber || null,
    pickupSign: b.pickupSign || null,
    childSeats: b.childSeats,
    specialRequests: requests || null,
    vehicle: vehicle.name,
    paymentMethod: pay.paymentMethod,
    total,
    status: "confirmed",
    paymentStatus: pay.paymentStatus,
    paymentStatusUpdatedAt: now,
    reconciliationStatus: "not_required",
    termsAcceptedAt: now,
    policyVersion: POLICY_VERSION,
    accessTokenHash: await sha256(accessToken),
    emailStatus: "pending",
    fulfillmentStatus: "pending",
    createdAt: now, updatedAt: now,
    serviceType: b.serviceType,
    bookedHours: b.serviceType === "hourly" ? b.bookedHours : null,
    extraHourRate: b.serviceType === "hourly" ? OVERTIME_RATES[b.vehicle as HourlyVehicle] : null,
    extraDistanceRate: b.serviceType === "hourly" ? 0 : null,
    pricingVersion: b.serviceType === "hourly" ? 2 : null,
    scheduledEndAt: b.serviceType === "hourly" && b.bookedHours ? new Date(new Date(`${b.pickupDate}T${b.pickupTime}:00+07:00`).getTime() + b.bookedHours * 3600_000).toISOString() : null,
    returnPickup: hasReturn ? b.returnPickup || b.dropoff : null,
    returnDropoff: hasReturn ? b.returnDropoff || b.pickup : null,
    returnDate: hasReturn ? b.returnDate : null,
    returnTime: hasReturn ? b.returnTime : null,
  });
  await getDb().insert(bookingSources).values({ bookingReference: reference, source: b.agencyId ? `agency:${b.agencyId}` : "manual", createdAt: now }).catch(() => undefined);
  if (discount > 0) await getDb().insert(promoRedemptions).values({
    id: crypto.randomUUID(), promoId: "manual", code: "Exclusive discount", bookingReference: reference,
    customerEmail: b.customerEmail, customerPhone: b.customerPhone,
    originalTotal: b.fare, discount, finalTotal: b.fare - discount, createdAt: now,
  }).catch(() => undefined);

  let emailStatus = "not_sent";
  if (b.sendEmail) {
    const [row] = await getDb().select().from(bookings).where(eq(bookings.reference, reference)).limit(1);
    emailStatus = (await fulfillBooking(row)).emailStatus;
  } else {
    await getDb().update(bookings).set({ emailStatus: "not_sent", fulfillmentStatus: "complete", updatedAt: now }).where(eq(bookings.reference, reference));
  }
  // The team's Telegram card (with Assign → Set cost) is posted whether or not the customer is emailed.
  await import("@/lib/telegram/bookings").then((m) => m.notifyBookingTelegram(reference)).catch((error) => console.error("telegram booking card failed", error instanceof Error ? error.message : "unknown"));
  return { reference, total, emailStatus, confirmationUrl };
}
