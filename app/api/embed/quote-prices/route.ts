import { NextResponse } from "next/server";
import { resolveEmbedQuotePrices } from "@/lib/embed-quote-prices";

const PUBLIC_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=60, s-maxage=300",
} as const;

/** Public live pricing feed for the partner embed quote widget (zero cookies, zero Google Maps API calls). */
export async function GET(request: Request) {
  const origin = new URL(request.url).searchParams.get("origin");
  const payload = await resolveEmbedQuotePrices(origin);
  return NextResponse.json(payload, { headers: PUBLIC_CACHE_HEADERS });
}
