import { NextResponse } from "next/server";
import { requirePartnerSession } from "@/lib/partner-hub";
import { getPartnerHubAnalytics } from "@/lib/affiliate-analytics";
import { parseAnalyticsRange } from "@/lib/affiliate-rules";

const HEADERS = { "Cache-Control": "no-store, private" } as const;

export async function GET(request: Request) {
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;
  const range = parseAnalyticsRange(new URL(request.url).searchParams.get("range"));
  const payload = await getPartnerHubAnalytics(auth.partner.id, range);
  return NextResponse.json(payload, { headers: HEADERS });
}
