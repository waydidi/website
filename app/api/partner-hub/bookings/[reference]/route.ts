import { NextResponse } from "next/server";
import { getPartnerBookingByReference, requirePartnerSession } from "@/lib/partner-hub";
import { NO_STORE_HEADERS } from "@/lib/partner-hub-rules";

/**
 * Single booking detail for the authenticated partner.
 * Returns 404 when the booking does not exist OR does not belong to this partner
 * (opaque response prevents booking reference enumeration).
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ reference: string }> },
) {
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;

  const { reference } = await context.params;
  const cleaned = reference.trim();
  if (!cleaned || cleaned.length > 64) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404, headers: NO_STORE_HEADERS });
  }

  const booking = await getPartnerBookingByReference(auth.partner, cleaned);
  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404, headers: NO_STORE_HEADERS });
  }

  return NextResponse.json({ booking }, { headers: NO_STORE_HEADERS });
}
