import { NextResponse } from "next/server";
import { listPartnerCommissions, requirePartnerSession } from "@/lib/partner-hub";
import {
  NO_STORE_HEADERS,
  formatZodError,
  partnerCommissionQuerySchema,
} from "@/lib/partner-hub-rules";

/**
 * Partner Hub "Commission" endpoint: commission summary totals (earned,
 * awaiting payout, paid out, pending) + filterable commission ledger,
 * strictly scoped to the authenticated partner with PDPA-safe contact masking.
 */
export async function GET(request: Request) {
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const parsed = partnerCommissionQuerySchema.safeParse({
    status: url.searchParams.get("status") ?? undefined,
    q: url.searchParams.get("q") ?? undefined,
    limit: url.searchParams.get("limit") ?? undefined,
    offset: url.searchParams.get("offset") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  const data = await listPartnerCommissions(auth.partner, parsed.data);
  return NextResponse.json(data, { headers: NO_STORE_HEADERS });
}
