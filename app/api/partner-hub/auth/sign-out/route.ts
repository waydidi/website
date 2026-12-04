import { NextResponse } from "next/server";
import { cookieValue } from "@/lib/booking-management";
import { revokePartnerSessionByToken } from "@/lib/partner-hub-auth";
import { PARTNER_SESSION_COOKIE, partnerCookieOptions } from "@/lib/partner-hub-auth-rules";
import { NO_STORE_HEADERS } from "@/lib/partner-hub-rules";
import { sameOrigin } from "@/lib/security";

/**
 * Business Partner Hub sign-out endpoint.
 * Revokes the server session token and clears the partner session cookie.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const token = cookieValue(request, PARTNER_SESSION_COOKIE);
  if (token) {
    await revokePartnerSessionByToken(token).catch(() => undefined);
  }

  const response = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  response.cookies.set(PARTNER_SESSION_COOKIE, "", partnerCookieOptions(0));
  return response;
}
