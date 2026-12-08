import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { currentCustomer, overRateLimit } from "@/lib/customer-auth";
import { isCodeShape, normalizeCode } from "@/lib/promo";
import { checkPromo } from "@/lib/promo-db";
import { affiliateByCode, affiliateDiscount, isSelfReferral } from "@/lib/affiliates";
import { approvedPartnerByReferralCode, isPartnerSelfReferral } from "@/lib/partner-hub";
import { isJsonRequest, sameOrigin } from "@/lib/security";

const input = z.object({
  code: z.string().max(40),
  // Legacy whole-baht callers stay valid; new previews send integer satang.
  total: z.number().int().min(1).max(10_000_000).optional(),
  totalMinor: z.number().int().min(100).max(1_000_000_000).optional(),
  serviceType: z.enum(["transfer", "hourly"]),
  returnTrip: z.boolean().optional(),
  airportTrip: z.boolean().optional(),
  vehicle: z.string().max(40),
  email: z.string().max(254).optional(),
  phone: z.string().max(40).optional(),
  source: z.string().max(80).optional(),
}).strict().refine(data => (data.total === undefined) !== (data.totalMinor === undefined), { message: "Provide exactly one amount" })
  .transform(({ totalMinor, ...data }) => ({ ...data, total: totalMinor === undefined ? data.total! : totalMinor / 100 }));

// Preview a code at the Payment step. Checkout re-checks it against the real
// quote price, so the total sent here only affects what is shown.
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  const vars = env as unknown as Record<string, string | undefined>;
  if (await overRateLimit(request, "promo-check", 20, 10, vars.RATE_LIMIT_SALT ?? "waydidi")) {
    return NextResponse.json({ ok: false, reason: "Too many tries. Please wait a few minutes." }, { status: 429 });
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, reason: "Enter a promo code." }, { status: 400 });
  if (parsed.data.source?.startsWith("store:")) {
    return NextResponse.json(
      { ok: false, reason: "Promo codes can't be combined with a partner storefront special price." },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const code = normalizeCode(parsed.data.code);
  if (!isCodeShape(code)) return NextResponse.json({ ok: false, reason: "This promo code isn't valid." });
  const customer = await currentCustomer().catch(() => null);
  // A partner's code (affiliate or approved Partner Hub): their discount (checked again at checkout).
  const partner = await affiliateByCode(code);
  if (partner) {
    if (isSelfReferral(partner, parsed.data.email, parsed.data.phone, customer?.email ?? null)) {
      return NextResponse.json({ ok: false, reason: "Partner codes can't be used on your own bookings." }, { headers: { "Cache-Control": "no-store" } });
    }
    const discount = affiliateDiscount(parsed.data.total, partner.discount_percent);
    return NextResponse.json({ ok: true, code, title: `${partner.name} · ${partner.discount_percent}% off`, discount, finalTotal: parsed.data.total - discount }, { headers: { "Cache-Control": "no-store" } });
  }
  const hubPartner = await approvedPartnerByReferralCode(code);
  if (hubPartner) {
    if (isPartnerSelfReferral(hubPartner, parsed.data.email, parsed.data.phone, customer?.email ?? null)) {
      return NextResponse.json({ ok: false, reason: "Partner codes can't be used on your own bookings." }, { headers: { "Cache-Control": "no-store" } });
    }
    const discount = affiliateDiscount(parsed.data.total, hubPartner.discountPercent);
    return NextResponse.json(
      { ok: true, code: hubPartner.referralCode, title: `${hubPartner.businessName} · ${hubPartner.discountPercent}% off`, discount, finalTotal: parsed.data.total - discount },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const result = await checkPromo({ ...parsed.data, code, customerId: customer?.id ?? null }).catch(() => ({ ok: false as const, reason: "Promo codes are unavailable right now." }));
  if (!result.ok) return NextResponse.json({ ok: false, reason: result.reason }, { headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ ok: true, code, title: result.promo?.title ?? code, discount: result.discount, finalTotal: result.finalTotal }, { headers: { "Cache-Control": "no-store" } });
}
