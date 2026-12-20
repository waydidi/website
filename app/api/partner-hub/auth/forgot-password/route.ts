import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { overRateLimit } from "@/lib/customer-auth";
import { requestPartnerPasswordReset } from "@/lib/partner-hub-auth";
import { partnerForgotPasswordSchema } from "@/lib/partner-hub-auth-rules";
import { NO_STORE_HEADERS, formatZodError } from "@/lib/partner-hub-rules";
import { isJsonRequest, sameOrigin, sha256 } from "@/lib/security";
import { TURNSTILE_FAILED, verifyTurnstile } from "@/lib/turnstile";

const GENERIC_FORGOT_MESSAGE =
  "If an approved Partner Hub account matches those details, we've sent a password reset link.";

/**
 * Self-service Partner Hub forgot-password endpoint.
 * Anti-enumeration: always returns 200 with a generic message regardless of account existence or status.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  if (await overRateLimit(request, "partner-hub-forgot", 5, 15, salt)) {
    return NextResponse.json(
      { error: "Too many reset requests. Please wait and try again." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const rawBody = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!(await verifyTurnstile(request, rawBody?.turnstileToken))) {
    return NextResponse.json(TURNSTILE_FAILED, { status: 403, headers: NO_STORE_HEADERS });
  }

  const parsed = partnerForgotPasswordSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip") ?? "unknown";
  const ipHash = await sha256(`partner-hub-forgot:${salt}:${ip}`);

  await requestPartnerPasswordReset(parsed.data.account, ipHash);

  return NextResponse.json(
    { ok: true, message: GENERIC_FORGOT_MESSAGE },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
