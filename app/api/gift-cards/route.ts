import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { overRateLimit } from "@/lib/customer-auth";
import { createGiftCard, giftCardCreateSchema } from "@/lib/modules/gift-cards";
import { NO_STORE_HEADERS, formatZodError } from "@/lib/partner-hub-rules";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { sendCard, telegramConfigured } from "@/lib/telegram/client";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Public Waydidi Ride Gift Card order creation endpoint.
 * Prices are derived exclusively from server-side fixed denominations (`GIFT_CARD_DENOMINATIONS`).
 * Every newly created gift card starts in `pending_payment` until payment confirmation.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked" }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  if (await overRateLimit(request, "gift-card-create", 10, 60, salt)) {
    return NextResponse.json(
      { error: "Too many gift card requests. Please wait a few minutes and try again." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = giftCardCreateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  try {
    const giftCard = await createGiftCard(parsed.data);

    if (telegramConfigured()) {
      await sendCard(
        [
          "New Ride Gift Card order (pending payment)",
          "",
          `Code: ${esc(giftCard.code)}`,
          `Value: ฿${giftCard.amountThb.toLocaleString("en-US")} (${giftCard.currency})`,
          `Purchaser: ${esc(parsed.data.purchaserName)} <${esc(parsed.data.purchaserEmail)}>`,
          `Recipient: ${esc(parsed.data.recipientName)} <${esc(parsed.data.recipientEmail)}>`,
          `Expires: ${giftCard.expiresAt.slice(0, 10)}`,
        ].join("\n"),
      ).catch(() => undefined);
    }

    return NextResponse.json(
      {
        ok: true,
        giftCard,
      },
      { status: 201, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("gift_card.create_failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json(
      { error: "We could not reserve your gift card right now. Please try again." },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
