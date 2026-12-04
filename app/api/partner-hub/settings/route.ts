import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { overRateLimit } from "@/lib/customer-auth";
import {
  requirePartnerSession,
  toPartnerSettingsDto,
  updatePartnerSettings,
} from "@/lib/partner-hub";
import {
  NO_STORE_HEADERS,
  formatZodError,
  partnerSettingsPatchSchema,
} from "@/lib/partner-hub-rules";
import { isJsonRequest, sameOrigin } from "@/lib/security";

/**
 * Partner Hub "Setting" read endpoint.
 */
export async function GET(request: Request) {
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;

  return NextResponse.json(toPartnerSettingsDto(auth.partner), { headers: NO_STORE_HEADERS });
}

/**
 * Partner Hub "Setting" update endpoint.
 * Strict allowlist: ONLY address, phone, and category ('hotel' | 'store').
 * Any extra or immutable field (status, commissionPercent, partnerId, etc.) is rejected with 400.
 */
export async function PATCH(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked" }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;

  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  if (await overRateLimit(request, `partner-hub-settings:${auth.partner.id}`, 20, 15, salt)) {
    return NextResponse.json(
      { error: "Too many updates. Please wait a few minutes and try again." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = partnerSettingsPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  const updated = await updatePartnerSettings(auth.partner, auth.customer.id, parsed.data);
  return NextResponse.json(updated, { headers: NO_STORE_HEADERS });
}
