import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { overRateLimit } from "@/lib/customer-auth";
import { toPartnerMeDto } from "@/lib/partner-hub";
import { authenticatePartnerCredentials, createPartnerSession } from "@/lib/partner-hub-auth";
import {
  PARTNER_SESSION_COOKIE,
  partnerCookieOptions,
  partnerSignInSchema,
  safePartnerNextPath,
} from "@/lib/partner-hub-auth-rules";
import { NO_STORE_HEADERS, formatZodError } from "@/lib/partner-hub-rules";
import { isJsonRequest, sameOrigin } from "@/lib/security";

/**
 * Business Partner Hub sign-in endpoint (account + password).
 */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  if (await overRateLimit(request, "partner-hub-sign-in", 15, 15, salt)) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait 15 minutes and try again." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = partnerSignInSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  const auth = await authenticatePartnerCredentials(parsed.data.account, parsed.data.password);
  if (!auth.ok) {
    if (auth.reason === "invalid_credentials") {
      return NextResponse.json(
        { error: "The partner account or password is incorrect." },
        { status: 401, headers: NO_STORE_HEADERS },
      );
    }

    const message =
      auth.status === "pending"
        ? "Your partner application is still under review. We'll notify you as soon as it's approved."
        : auth.status === "paused"
          ? "Your Partner Hub account is currently paused. Please contact Waydidi support."
          : "This partner account is not active.";

    return NextResponse.json(
      { error: message, partnerStatus: auth.status },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const session = await createPartnerSession(
    auth.partner.id,
    request.headers.get("user-agent"),
    parsed.data.remember,
  );
  const redirectTo = safePartnerNextPath(parsed.data.next);

  const response = NextResponse.json(
    {
      ok: true,
      redirectTo,
      partner: toPartnerMeDto(auth.partner, auth.username),
    },
    { headers: NO_STORE_HEADERS },
  );
  response.cookies.set(PARTNER_SESSION_COOKIE, session.token, partnerCookieOptions(session.maxAgeSeconds));
  return response;
}
