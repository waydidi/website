import { NextResponse } from "next/server";
import { requirePartnerSession } from "@/lib/partner-hub";
import { NO_STORE_HEADERS } from "@/lib/partner-hub-rules";
import { getPayoutProfile, upsertPayoutProfile } from "@/lib/payout-profiles";
import { isJsonRequest, sameOrigin } from "@/lib/security";

export async function GET(request: Request) {
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;
  const profile = await getPayoutProfile("partner_hub", auth.partner.id);
  return NextResponse.json({ ok: true, profile }, { headers: NO_STORE_HEADERS });
}

export async function PUT(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403, headers: NO_STORE_HEADERS });
  }
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;
  const body = await request.json().catch(() => null);
  const result = await upsertPayoutProfile("partner_hub", auth.partner.id, body);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status, headers: NO_STORE_HEADERS });
  }
  return NextResponse.json({ ok: true, profile: result.profile }, { headers: NO_STORE_HEADERS });
}
