import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { overRateLimit } from "@/lib/customer-auth";
import { requirePartnerSession } from "@/lib/partner-hub";
import { changePartnerPassword } from "@/lib/partner-hub-auth";
import { partnerPasswordChangeSchema } from "@/lib/partner-hub-auth-rules";
import { NO_STORE_HEADERS, formatZodError } from "@/lib/partner-hub-rules";
import { isJsonRequest, sameOrigin } from "@/lib/security";

/**
 * Authenticated Business Partner password change endpoint.
 * Revokes all other active sessions on success.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;

  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  if (await overRateLimit(request, `partner-hub-password:${auth.partner.id}`, 10, 15, salt)) {
    return NextResponse.json(
      { error: "Too many password update attempts. Please wait 15 minutes and try again." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = partnerPasswordChangeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  const result = await changePartnerPassword(
    auth.partner.id,
    auth.sessionId,
    parsed.data.currentPassword,
    parsed.data.newPassword,
  );
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status, headers: NO_STORE_HEADERS });
  }

  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}
