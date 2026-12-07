import { toSatang } from "./money";
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { getDb } from "@/db";
import { bookingEvents, bookingPayments, bookings, operationsAlerts } from "@/db/schema";
import { reconcileStripeFinance } from "@/lib/stripe-finance";
import { fulfillBooking } from "@/lib/booking-fulfillment";
import { legacyPaymentProvider } from "@/lib/payment-model";
import { paymentProviderFor } from "@/lib/payments/provider";
import type { ProviderPaymentSession } from "@/lib/payments/types";
import { isOfflinePayment } from "@/lib/payment-methods";
import { env } from "cloudflare:workers";
import { paymentDiscrepancies, PAYMENT_DISCREPANCY_LABELS } from "./payment-discrepancies";
import { recordPaymentObservation } from "./payment-review-db";
import { syncStorefrontTransactionPayment } from "@/lib/storefront";

type Booking = typeof bookings.$inferSelect;
export type ReconciliationSource = "webhook" | "customer_return" | "admin" | "scheduled";

async function alert(booking: Booking, type: string, title: string, details: string) {
  const now = new Date().toISOString();
  await getDb().insert(operationsAlerts).values({
    id: crypto.randomUUID(), bookingReference: booking.reference, alertType: type, severity: "critical",
    title, details, dedupeKey: `${type}:${booking.reference}`, status: "open", detectedAt: now,
    createdAt: now, updatedAt: now,
  }).onConflictDoUpdate({ target: operationsAlerts.dedupeKey, set: { status: "open", details, detectedAt: now, updatedAt: now } });
}

async function record(reference: string, eventType: string, providerEventId: string) {
  await getDb().insert(bookingEvents).values({ bookingReference: reference, eventType, providerEventId, createdAt: new Date().toISOString() }).onConflictDoNothing();
}

export async function reconcilePaymentSession(booking: Booking, session: ProviderPaymentSession, source: ReconciliationSource, deliverConfirmation = true) {
  const [current] = await getDb().select().from(bookings).where(eq(bookings.reference, booking.reference)).limit(1);
  if (!current) return { status: "not_found" as const };
  booking = current;
  const now = new Date().toISOString();
  const attempts = booking.reconciliationAttempts + 1;
  const reasons = paymentDiscrepancies(booking, session);
  await recordPaymentObservation(env.DB, booking.reference, reasons, toSatang(booking.total), session.amountMinor, session.currency);
  if (reasons.length) {
    await getDb().update(bookings).set({ reconciliationStatus: "mismatch", reconciliationAttempts: attempts, lastPaymentCheckedAt: now, updatedAt: now }).where(eq(bookings.reference, booking.reference));
    await getDb().update(bookingPayments).set({ reconciliationStatus: "mismatch", reconciliationAttempts: attempts, lastCheckedAt: now, updatedAt: now }).where(eq(bookingPayments.id, `primary:${booking.reference}`));
    await alert(booking, "payment_mismatch", "Provider payment does not match booking", `Source: ${source}. ${reasons.map(reason => PAYMENT_DISCREPANCY_LABELS[reason]).join("; ")}.`);
    return { status: "mismatch" as const, bookingStatus: booking.status };
  }
  await getDb().update(operationsAlerts).set({ status: "resolved", resolvedAt: now, resolutionNote: "Provider identity, currency and amount match the booking.", updatedAt: now })
    .where(and(eq(operationsAlerts.bookingReference, booking.reference), inArray(operationsAlerts.alertType, ["payment_mismatch", "payment_session_missing"]), inArray(operationsAlerts.status, ["open", "acknowledged"])));
  const protectedStatuses = ["paid", "refunded", "partially_refunded", "disputed"];
  const classifiedStatus = session.status;
  if (protectedStatuses.includes(booking.paymentStatus) && classifiedStatus !== "paid") return { status: booking.paymentStatus, bookingStatus: booking.status };
  if (["refunded", "partially_refunded", "disputed"].includes(booking.paymentStatus) && classifiedStatus === "paid") return { status: booking.paymentStatus, bookingStatus: booking.status };
  if (classifiedStatus === "paid") {
    await getDb().update(bookings).set({
      paymentStatus: "paid", paymentStatusUpdatedAt: now, amountPaid: booking.total,
      paymentCurrency: "thb", paymentIntentId: session.transactionId ?? booking.paymentIntentId,
      paymentFailureCode: null, paymentFailureMessage: null, lastPaymentCheckedAt: now,
      reconciliationStatus: "matched", reconciliationAttempts: attempts, updatedAt: now,
    }).where(and(eq(bookings.reference, booking.reference), notInArray(bookings.paymentStatus, ["refunded", "partially_refunded", "disputed"])));
    await getDb().update(bookingPayments).set({ status: "paid", providerSessionId: session.sessionId, providerTransactionId: session.transactionId ?? booking.paymentIntentId, providerStatus: session.providerStatus ?? "paid", amountExpected: booking.total, amountExpectedMinor: toSatang(booking.total), amountPaid: booking.total, amountPaidMinor: session.amountMinor, currency: "thb", failureCode: null, failureMessage: null, lastCheckedAt: now, reconciliationStatus: "matched", reconciliationAttempts: attempts, updatedAt: now }).where(and(eq(bookingPayments.id, `primary:${booking.reference}`), notInArray(bookingPayments.status, ["refunded", "partially_refunded", "disputed"])));
    await record(booking.reference, `payment_reconciled_${source}`, `payment:${session.provider}:${session.sessionId}`);
    await syncStorefrontTransactionPayment(booking.reference, "paid", now).catch(() => undefined);
    const [fresh] = await getDb().select().from(bookings).where(eq(bookings.reference, booking.reference)).limit(1);
    if (deliverConfirmation && fresh.paymentStatus === "paid") await fulfillBooking(fresh, session.transactionId ?? null);
    const [after] = await getDb().select().from(bookings).where(eq(bookings.reference,booking.reference)).limit(1);
    return { status: after.paymentStatus, bookingStatus: after.status };
  }
  const paymentStatus = classifiedStatus;
  await getDb().update(bookings).set({
    paymentStatus, paymentStatusUpdatedAt: now, lastPaymentCheckedAt: now,
    reconciliationStatus: paymentStatus === "expired" ? "resolved" : "pending",
    reconciliationAttempts: attempts, updatedAt: now,
  }).where(and(eq(bookings.reference, booking.reference), notInArray(bookings.paymentStatus, protectedStatuses)));
  await getDb().update(bookingPayments).set({ status: paymentStatus, providerSessionId: session.sessionId, providerStatus: session.providerStatus ?? paymentStatus, amountExpected: booking.total, amountExpectedMinor: toSatang(booking.total), lastCheckedAt: now, reconciliationStatus: paymentStatus === "expired" ? "resolved" : "pending", reconciliationAttempts: attempts, updatedAt: now }).where(and(eq(bookingPayments.id, `primary:${booking.reference}`), notInArray(bookingPayments.status, protectedStatuses)));
  await record(booking.reference, `payment_${paymentStatus}`, `payment-status:${session.provider}:${session.sessionId}:${paymentStatus}`);
  if (paymentStatus === "expired") {
    await syncStorefrontTransactionPayment(booking.reference, "cancelled").catch(() => undefined);
  }
  return { status: paymentStatus, bookingStatus: booking.status };
}

export async function reconcileBooking(reference: string, source: ReconciliationSource) {
  const [booking] = await getDb().select().from(bookings).where(eq(bookings.reference, reference)).limit(1);
  if (!booking) return { status: "not_found" as const };
  // Cash and bank transfer have no provider to ask; staff or an approved slip record them.
  if (isOfflinePayment(booking.paymentMethod)) return { status: "cash_due" as const, bookingStatus: booking.status };
  if (!booking.checkoutSessionId) {
    await alert(booking, "payment_session_missing", "Payment session is missing", "A card booking has no Stripe Checkout Session ID.");
    return { status: "missing_session" as const, bookingStatus: booking.status };
  }
  const provider = legacyPaymentProvider(booking.paymentMethod);
  const session = await paymentProviderFor(provider).retrievePayment(booking.checkoutSessionId);
  const result = await reconcilePaymentSession(booking, session, source, provider !== "stripe");
  if (session.status === "paid" && session.transactionId && provider === "stripe" && result.status !== "mismatch") {
    await reconcileStripeFinance(reference,session.transactionId);
    const [fresh] = await getDb().select().from(bookings).where(eq(bookings.reference,reference)).limit(1);
    if (["paid","partially_refunded"].includes(fresh.paymentStatus)) await fulfillBooking(fresh,session.transactionId);
    const [confirmed] = await getDb().select().from(bookings).where(eq(bookings.reference,reference)).limit(1);
    return {status:confirmed.paymentStatus,bookingStatus:confirmed.status};
  }
  return result;
}

export const reconcileCheckoutSession = reconcilePaymentSession;

export async function markProviderFailure(reference: string, code: string, message: string, providerEventId: string) {
  const [booking] = await getDb().select().from(bookings).where(eq(bookings.reference, reference)).limit(1);
  if (!booking) return;
  const now = new Date().toISOString();
  await getDb().update(bookings).set({ paymentStatus: "failed", paymentStatusUpdatedAt: now, paymentFailureCode: code.slice(0, 100), paymentFailureMessage: message.slice(0, 300), reconciliationStatus: "resolved", lastPaymentCheckedAt: now, updatedAt: now }).where(and(eq(bookings.reference, reference), inArray(bookings.paymentStatus, ["pending","processing","failed"])));
  await getDb().update(bookingPayments).set({ status: "failed", providerStatus: "failed", failureCode: code.slice(0, 100), failureMessage: message.slice(0, 300), reconciliationStatus: "resolved", lastCheckedAt: now, updatedAt: now }).where(and(eq(bookingPayments.id, `primary:${reference}`), inArray(bookingPayments.status, ["pending","processing","failed"])));
  await record(reference, "payment_failed", providerEventId);
}
