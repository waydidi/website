import { NextResponse } from "next/server";
import { listPartnerCustomerHistory, requirePartnerSession } from "@/lib/partner-hub";
import {
  NO_STORE_HEADERS,
  formatZodError,
  partnerHistoryQuerySchema,
} from "@/lib/partner-hub-rules";

/**
 * Partner Hub "History" endpoint: customer-grouped summary + recent rides,
 * strictly scoped to the authenticated partner with PDPA-safe contact masking.
 */
export async function GET(request: Request) {
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const parsed = partnerHistoryQuerySchema.safeParse({
    q: url.searchParams.get("q") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  const data = await listPartnerCustomerHistory(auth.partner, parsed.data);
  return NextResponse.json(data, { headers: NO_STORE_HEADERS });
}
