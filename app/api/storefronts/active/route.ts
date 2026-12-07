import { NextResponse } from "next/server";
import {
  STORE_SLUG_RE,
  storeFromRequest,
  storefrontBySlug,
  toPublicStorefrontBranding,
} from "@/lib/storefront";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const querySlug = url.searchParams.get("slug")?.trim().toLowerCase() ?? "";
  const candidateSlug =
    querySlug && STORE_SLUG_RE.test(querySlug) ? querySlug : storeFromRequest(request);

  if (!candidateSlug) {
    return NextResponse.json(
      { active: false, store: null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const store = await storefrontBySlug(candidateSlug, true);
  if (!store) {
    return NextResponse.json(
      { active: false, store: null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { active: true, store: toPublicStorefrontBranding(store) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
