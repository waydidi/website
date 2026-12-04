import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { overRateLimit } from "@/lib/customer-auth";
import { createPartnerApplication } from "@/lib/partner-hub";
import {
  NO_STORE_HEADERS,
  formatZodError,
  partnerApplySchema,
} from "@/lib/partner-hub-rules";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { sendCard, telegramConfigured } from "@/lib/telegram/client";
import { TURNSTILE_FAILED, verifyTurnstile } from "@/lib/turnstile";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Public "Become our partner" application endpoint.
 * Always inserts with status = 'pending'; never auto-approves.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked" }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  if (await overRateLimit(request, "partner-hub-apply", 5, 60, salt)) {
    return NextResponse.json(
      { error: "Too many attempts. Please wait and try again." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const rawBody = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!(await verifyTurnstile(request, rawBody?.turnstileToken))) {
    return NextResponse.json(TURNSTILE_FAILED, { status: 403, headers: NO_STORE_HEADERS });
  }

  const parsed = partnerApplySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  const result = await createPartnerApplication(parsed.data);
  if (!result.ok) {
    return NextResponse.json({ error: result.reason }, { status: result.status, headers: NO_STORE_HEADERS });
  }

  if (telegramConfigured()) {
    const a = parsed.data;
    await sendCard(
      [
        "New Partner Hub application",
        "",
        `Business: ${esc(a.businessName)}`,
        `Category: ${a.category === "hotel" ? "Hotel" : "Store"}`,
        `Contact: ${esc(a.contactName)}`,
        `Email: ${esc(a.email)}`,
        `Phone: ${esc(a.phone)}`,
        `Address: ${esc(a.address)}`,
        "",
        "Review and approve in Admin before granting Partner Hub access.",
      ].join("\n"),
    ).catch(() => undefined);
  }

  return NextResponse.json(
    { ok: true, applicationId: result.applicationId },
    { status: 201, headers: NO_STORE_HEADERS },
  );
}
