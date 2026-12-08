import { NextResponse } from "next/server";
import { affiliateForDashboard } from "@/lib/affiliates";
import { getAffiliateAnalytics } from "@/lib/affiliate-analytics";
import { parseAnalyticsRange } from "@/lib/affiliate-rules";

const HEADERS = { "Cache-Control": "no-store, private" } as const;

export async function GET(request: Request, context: { params: Promise<{ id: string; key: string }> }) {
  const { id, key } = await context.params;
  const affiliate = await affiliateForDashboard(id, key);
  if (!affiliate) {
    return NextResponse.json({ error: "Partner link not found or expired." }, { status: 404, headers: HEADERS });
  }
  const range = parseAnalyticsRange(new URL(request.url).searchParams.get("range"));
  const payload = await getAffiliateAnalytics(affiliate.id, range);
  return NextResponse.json(payload, { headers: HEADERS });
}
