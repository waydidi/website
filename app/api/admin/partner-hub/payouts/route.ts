import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import { executePartnerHubPayout, listAdminPartnerHubPayouts } from "@/lib/partner-hub";
import {
  adminPartnerHubPayoutSchema,
  formatZodError,
  partnerHubPayoutMonthSchema,
} from "@/lib/partner-hub-rules";
import { isJsonRequest, sameOrigin, sha256 } from "@/lib/security";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const replyError = (error: string, status = 400, code?: string) =>
  NextResponse.json(code ? { error, code } : { error }, { status, headers: NO_STORE_HEADERS });

/**
 * Owner-only Admin Partner Hub payout sheet.
 * GET /api/admin/partner-hub/payouts?month=YYYY-MM
 */
export async function GET(request: Request) {
  const staff = await getWaydidiAdmin();
  if (!staff) return replyError("Staff access required.", 403);
  if (staff.role !== "owner") return replyError("Owner access required.", 403);

  const rawMonth = new URL(request.url).searchParams.get("month");
  let month: string | undefined;
  if (rawMonth !== null && rawMonth !== "") {
    const parsedMonth = partnerHubPayoutMonthSchema.safeParse(rawMonth);
    if (!parsedMonth.success) {
      return replyError("Invalid month format. Use YYYY-MM.", 400);
    }
    month = parsedMonth.data;
  }

  const data = await listAdminPartnerHubPayouts(month);
  return NextResponse.json(
    {
      ok: true,
      month: data.month,
      holdCutoff: data.holdCutoff,
      partners: data.partners,
    },
    { headers: NO_STORE_HEADERS },
  );
}

/**
 * Owner-only Admin Partner Hub payout settlement.
 * POST /api/admin/partner-hub/payouts
 */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return replyError("Request blocked.", 403);
  }

  const staff = await getWaydidiAdmin();
  if (!staff) return replyError("Staff access required.", 403);
  if (staff.role !== "owner") return replyError("Owner access required.", 403);

  const rawBody = await request.json().catch(() => null);
  const parsed = adminPartnerHubPayoutSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(formatZodError(parsed.error), { status: 400, headers: NO_STORE_HEADERS });
  }

  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-real-ip");
  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  const ipHash = ip ? await sha256(`admin-partner-hub-payout:${salt}:${ip}`) : null;

  const result = await executePartnerHubPayout({
    partnerId: parsed.data.partnerId,
    ownerId: staff.id,
    month: parsed.data.month,
    whtBps: parsed.data.whtBps,
    transferReference: parsed.data.transferReference ?? null,
    includeHeld: parsed.data.includeHeld,
    ipHash,
    idempotencyKey: parsed.data.idempotencyKey || undefined,
  });

  if (!result.ok) {
    return replyError(result.error, result.status, result.code);
  }

  return NextResponse.json(
    {
      ok: true,
      paid: result.paid,
      payoutId: result.payoutId,
      grossMinor: result.grossMinor,
      whtMinor: result.whtMinor,
      netMinor: result.netMinor,
      duplicate: result.duplicate,
      emailSent: result.emailSent,
    },
    { headers: NO_STORE_HEADERS },
  );
}
