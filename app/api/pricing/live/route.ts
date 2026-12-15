import { NextResponse } from "next/server";
import { fetchLivePricingCatalog } from "@/lib/live-pricing-catalog";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Live D1-only pricing catalog for published transfer areas and active hourly areas.
 * Returns starting fares computed solely from database rows (no static fallback tables).
 */
export async function GET() {
  try {
    const catalog = await fetchLivePricingCatalog();
    return NextResponse.json(catalog, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Live pricing is temporarily unavailable." },
      { status: 503, headers: NO_STORE },
    );
  }
}
