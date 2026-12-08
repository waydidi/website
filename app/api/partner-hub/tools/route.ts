import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { kitPrices } from "@/lib/affiliates";
import { requirePartnerSession } from "@/lib/partner-hub";
import { ensurePartnerHubTables } from "@/lib/partner-hub-db";
import { NO_STORE_HEADERS } from "@/lib/partner-hub-rules";

/** Locked Partner Hub Tools API: returns referral metadata, auto-synced content kit prices, and top 20 SubID breakdown. */
export async function GET(request: Request) {
  const auth = await requirePartnerSession(request);
  if (!auth.ok) return auth.response;

  await ensurePartnerHubTables().catch(() => undefined);
  const [prices, subIdQuery] = await Promise.all([
    kitPrices().catch(() => ({})),
    env.DB
      .prepare(
        `SELECT pb.sub_id AS subId,
                COUNT(*) AS bookings,
                COALESCE(SUM(pb.commission_minor), 0) AS commissionMinor
         FROM partner_bookings pb
         JOIN bookings b ON b.reference = pb.booking_reference
         WHERE pb.partner_id = ?
           AND pb.sub_id IS NOT NULL
           AND pb.sub_id <> ''
           AND b.status NOT IN ('pending_payment', 'cancelled', 'no_show', 'binned', 'expired', 'refunded', 'payment_failed')
         GROUP BY pb.sub_id
         ORDER BY commissionMinor DESC, bookings DESC, pb.sub_id ASC
         LIMIT 20`,
      )
      .bind(auth.partner.id)
      .all()
      .catch(() => ({ results: [] })),
  ]);

  const rawRows = (subIdQuery.results ?? []) as Array<{
    subId: string;
    bookings: number;
    commissionMinor: number;
  }>;

  return NextResponse.json(
    {
      ok: true,
      partner: {
        id: auth.partner.id,
        businessName: auth.partner.businessName,
        category: auth.partner.category,
        referralCode: auth.partner.referralCode,
        refSlug: auth.partner.referralCode.toLowerCase(),
        commissionPercent: auth.partner.commissionPercent,
        discountPercent: auth.partner.discountPercent,
      },
      kitPrices: prices,
      subIds: rawRows.map((r) => ({
        subId: r.subId,
        bookings: Number(r.bookings ?? 0),
        commissionMinor: Number(r.commissionMinor ?? 0),
      })),
    },
    { headers: NO_STORE_HEADERS },
  );
}
