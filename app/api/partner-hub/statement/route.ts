import { NextResponse } from "next/server";
import { requirePartnerSession } from "@/lib/partner-hub";
import { getPartnerHubStatementCsv } from "@/lib/affiliate-analytics";
import { parseStatementMonth } from "@/lib/affiliate-rules";

const NO_STORE = { "Cache-Control": "no-store, private" } as const;

export async function GET(request: Request) {
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;
  const month = parseStatementMonth(new URL(request.url).searchParams.get("month"));
  if (!month) {
    return NextResponse.json({ error: "Invalid month format. Use YYYY-MM." }, { status: 400, headers: NO_STORE });
  }
  const csv = await getPartnerHubStatementCsv(auth.partner.id, auth.partner.commissionPercent, month);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="waydidi-statement-${month}.csv"`,
      "Cache-Control": "no-store, private",
    },
  });
}
