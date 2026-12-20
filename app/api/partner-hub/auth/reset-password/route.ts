import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { overRateLimit } from "@/lib/customer-auth";
import { completePartnerPasswordReset } from "@/lib/partner-hub-auth";
import { partnerResetPasswordSchema } from "@/lib/partner-hub-auth-rules";
import { NO_STORE_HEADERS, formatZodError } from "@/lib/partner-hub-rules";
import { isJsonRequest, sameOrigin } from "@/lib/security";

/**
 * Self-service Partner Hub reset-password endpoint.
 * Consumes a single-use SHA-256 hashed reset token, updates password, and revokes all active sessions.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  if (await overRateLimit(request, "partner-hub-reset", 10, 15, salt)) {
    return NextResponse.json(
      { error: "Too many reset attempts. Please wait and try again." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = partnerResetPasswordSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  const result = await completePartnerPasswordReset(parsed.data.token, parsed.data.newPassword);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400, headers: NO_STORE_HEADERS });
  }

  return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
}
