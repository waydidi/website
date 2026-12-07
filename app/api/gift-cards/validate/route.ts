import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { overRateLimit } from "@/lib/customer-auth";
import { giftCardValidateSchema, validateGiftCard } from "@/lib/modules/gift-cards";
import { NO_STORE_HEADERS, formatZodError } from "@/lib/partner-hub-rules";
import { isJsonRequest, sameOrigin } from "@/lib/security";

/**
 * Public gift card balance & status lookup.
 * Fail-closed and PII-free: never exposes purchaser/recipient names, emails, or personal messages.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked" }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  if (await overRateLimit(request, "gift-card-validate", 20, 15, salt)) {
    return NextResponse.json(
      { error: "Too many balance checks. Please wait a few minutes and try again." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = giftCardValidateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  try {
    const result = await validateGiftCard(parsed.data.code);
    return NextResponse.json(
      {
        ok: true,
        ...result,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("gift_card.validate_failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json(
      {
        ok: false,
        valid: false,
        redeemable: false,
        status: "invalid",
        error: "Unable to verify gift card right now. Please try again shortly.",
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
