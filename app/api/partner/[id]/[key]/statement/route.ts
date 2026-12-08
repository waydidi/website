import { NextResponse } from "next/server";
import { affiliateForDashboard } from "@/lib/affiliates";
import { getAffiliateStatementCsv } from "@/lib/affiliate-analytics";
import { parseStatementMonth } from "@/lib/affiliate-rules";

const NO_STORE = { "Cache-Control": "no-store, private" } as const;

export async function GET(request: Request, context: { params: Promise<{ id: string; key: string }> }) {
  const { id, key } = await context.params;
  const affiliate = await affiliateForDashboard(id, key);
  if (!affiliate) {
    return NextResponse.json({ error: "Partner link not found or expired." }, { status: 404, headers: NO_STORE });
  }
  const month = parseStatementMonth(new URL(request.url).searchParams.get("month"));
  if (!month) {
    return NextResponse.json({ error: "Invalid month format. Use YYYY-MM." }, { status: 400, headers: NO_STORE });
  }
  const csv = await getAffiliateStatementCsv(affiliate.id, month);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="waydidi-statement-${month}.csv"`,
      "Cache-Control": "no-store, private",
    },
  });
}
