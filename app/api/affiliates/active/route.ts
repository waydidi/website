import { NextResponse } from "next/server";
import { affiliateBySlug, normalizeRefParam, refFromRequest } from "@/lib/affiliates";
import { approvedPartnerByRef } from "@/lib/partner-hub";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/**
 * Public active-partner banner lookup from `wd_ref` cookie (or optional validated `?ref=` fallback).
 * Strictly returns public partner branding + discount info only — ZERO PII or internal fields.
 */
export async function GET(request: Request) {
  const ref = refFromRequest(request) ?? normalizeRefParam(new URL(request.url).searchParams.get("ref"));
  if (!ref) {
    return NextResponse.json({ active: false, partner: null }, { headers: NO_STORE });
  }

  const aff = await affiliateBySlug(ref).catch(() => null);
  if (aff) {
    return NextResponse.json(
      {
        active: true,
        partner: {
          kind: "affiliate" as const,
          slug: aff.slug,
          name: aff.name,
          code: aff.code,
          discountPercent: Number(aff.discount_percent ?? 0),
          autoApplyDiscount: Boolean(aff.auto_apply_discount),
        },
      },
      { headers: NO_STORE },
    );
  }

  const hub = await approvedPartnerByRef(ref).catch(() => null);
  if (hub) {
    return NextResponse.json(
      {
        active: true,
        partner: {
          kind: "partner_hub" as const,
          slug: hub.referralCode.toLowerCase(),
          name: hub.businessName,
          code: hub.referralCode,
          discountPercent: Number(hub.discountPercent ?? 0),
          autoApplyDiscount: Boolean(hub.autoApplyDiscount),
        },
      },
      { headers: NO_STORE },
    );
  }

  return NextResponse.json({ active: false, partner: null }, { headers: NO_STORE });
}
