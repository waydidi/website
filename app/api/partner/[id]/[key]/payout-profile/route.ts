import { NextResponse } from "next/server";
import { affiliateForDashboard } from "@/lib/affiliates";
import { getPayoutProfile, upsertPayoutProfile } from "@/lib/payout-profiles";
import { isJsonRequest, sameOrigin } from "@/lib/security";

const HEADERS = { "Cache-Control": "no-store" } as const;

export async function GET(_request: Request, context: { params: Promise<{ id: string; key: string }> }) {
  const { id, key } = await context.params;
  const affiliate = await affiliateForDashboard(id, key);
  if (!affiliate) {
    return NextResponse.json({ error: "Partner link not found or expired." }, { status: 404, headers: HEADERS });
  }
  const profile = await getPayoutProfile("affiliate", affiliate.id);
  return NextResponse.json({ ok: true, profile }, { headers: HEADERS });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string; key: string }> }) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403, headers: HEADERS });
  }
  const { id, key } = await context.params;
  const affiliate = await affiliateForDashboard(id, key);
  if (!affiliate) {
    return NextResponse.json({ error: "Partner link not found or expired." }, { status: 404, headers: HEADERS });
  }
  const body = await request.json().catch(() => null);
  const result = await upsertPayoutProfile("affiliate", affiliate.id, body);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status, headers: HEADERS });
  }
  return NextResponse.json({ ok: true, profile: result.profile }, { headers: HEADERS });
}
