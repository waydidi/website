import { env } from "cloudflare:workers";
import { getBookingWithLegs, projectTruthfulBooking, transitionBookingStatus } from "@/lib/modules/bookings";
import { apiError, apiOk, checkMutationGuards, parseJsonBody, requireOwnerV1, resolveCustomerV1 } from "@/lib/modules/shared/api";
import type { SecurityDatabase } from "@/lib/worker-db";
import { z } from "zod";

async function customerOwnsBooking(customer: { id: string; email: string }, reference: string) {
  const db = env.DB as SecurityDatabase;
  const linked = await db
    .prepare("SELECT customer_id FROM customer_booking_links WHERE booking_reference = ?")
    .bind(reference)
    .first<{ customer_id: string }>();
  if (linked) return linked.customer_id === customer.id;
  const booking = await db
    .prepare("SELECT customer_email FROM bookings WHERE reference = ?")
    .bind(reference)
    .first<{ customer_email: string }>();
  return Boolean(booking && booking.customer_email.toLowerCase() === customer.email.toLowerCase());
}

export async function GET(request: Request, context: { params: Promise<{ reference: string }> }) {
  const { reference } = await context.params;
  const ref = reference.trim().toUpperCase();
  const ownerCheck = await requireOwnerV1(request);
  if (!ownerCheck.ok) {
    const customer = await resolveCustomerV1(request);
    if (!customer) return apiError("UNAUTHENTICATED", "Sign-in required.", 401, { request });
    if (!(await customerOwnsBooking(customer, ref))) {
      return apiError("FORBIDDEN", "You do not have access to this booking.", 403, { request });
    }
  }
  const found = await getBookingWithLegs(ref);
  if (!found) return apiError("NOT_FOUND", "Booking not found.", 404, { request });
  return apiOk(
    {
      booking: projectTruthfulBooking(found.booking, found.legs),
      passengers: found.passengers,
    },
    { request },
  );
}

const patchSchema = z.object({
  status: z.enum(["pending_payment", "confirmed", "completed", "cancelled", "expired", "no_show"]),
  reason: z.string().trim().max(300).optional(),
}).strict();

export async function PATCH(request: Request, context: { params: Promise<{ reference: string }> }) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;
  const parsed = await parseJsonBody(request, patchSchema);
  if (!parsed.ok) return parsed.response;
  const { reference } = await context.params;
  const res = await transitionBookingStatus(reference.trim().toUpperCase(), parsed.data.status, {
    actorType: "owner",
    actorId: auth.owner.id,
    reason: parsed.data.reason,
  });
  if (!res.ok) return apiError(res.code, res.message, res.code === "NOT_FOUND" ? 404 : 409, { request });
  return apiOk(res, { request });
}
