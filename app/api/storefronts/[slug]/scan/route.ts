import { NextResponse } from "next/server";
import { sameOrigin } from "@/lib/security";
import {
  STORE_SLUG_RE,
  recordStorefrontScan,
  storefrontCookieHeader,
  toPublicStorefrontBranding,
} from "@/lib/storefront";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  }
  const { slug } = await params;
  const clean = slug.trim().toLowerCase();
  if (!STORE_SLUG_RE.test(clean)) {
    return NextResponse.json({ error: "Storefront not found." }, { status: 404 });
  }

  const store = await recordStorefrontScan(clean);
  if (!store) {
    return NextResponse.json({ error: "Storefront not found." }, { status: 404 });
  }

  const isHttps = new URL(request.url).protocol === "https:";
  const response = NextResponse.json(
    { ok: true, store: toPublicStorefrontBranding(store) },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.headers.append("Set-Cookie", storefrontCookieHeader(store.slug, isHttps));
  return response;
}
