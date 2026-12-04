import { NextResponse } from "next/server";
import { listPartnerBookings, requirePartnerSession } from "@/lib/partner-hub";
import {
  NO_STORE_HEADERS,
  formatZodError,
  partnerBookingsQuerySchema,
} from "@/lib/partner-hub-rules";

/**
 * Partner Hub "My bookings" endpoint.
 * Strictly scoped to the authenticated partner's own bookings.
 */
export async function GET(request: Request) {
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const parsed = partnerBookingsQuerySchema.safeParse({
    status: url.searchParams.get("status") ?? undefined,
    q: url.searchParams.get("q") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  const data = await listPartnerBookings(auth.partner, parsed.data);
  return NextResponse.json(data, { headers: NO_STORE_HEADERS });
}
