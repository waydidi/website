import { NextResponse } from "next/server";
import { requirePartnerSession, toPartnerMeDto } from "@/lib/partner-hub";
import { NO_STORE_HEADERS } from "@/lib/partner-hub-rules";

/**
 * Authenticated Partner Hub profile endpoint.
 * Partner identity is resolved strictly from the server session.
 */
export async function GET(request: Request) {
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;

  return NextResponse.json(
    { partner: toPartnerMeDto(auth.partner, auth.username) },
    { headers: NO_STORE_HEADERS },
  );
}
