import { NextResponse } from "next/server";

/**
 * Static prototype/demo pricing has been retired so prices are always fetched
 * live from D1 via `/api/fare-quote` and `/api/hourly-quote`.
 */
export async function POST() {
  return NextResponse.json(
    {
      code: "DEMO_PRICING_RETIRED",
      error: "Static demo pricing is disabled. Request a live quote via /api/fare-quote.",
    },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
