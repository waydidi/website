import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import type { SecurityDatabase } from "@/lib/worker-db";

const promotionDb = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;

export type PromotionRedemptionRow = {
  id: string;
  booking_reference: string;
  display_id: string;
  discount: number;
  created_at: string;
  status: string;
  counts_as_used: number;
};

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getWaydidiAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (admin.role !== "owner") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const before = new URL(request.url).searchParams.get("before");
  if (!id || id.length > 64 || (before && before.length > 150)) {
    return NextResponse.json({ error: "Invalid page" }, { status: 400 });
  }
  const [at, cursorId] = (before ?? "").split("|");
  const values = before ? [id, at, at, cursorId ?? ""] : [id];
  const result = await promotionDb()
    .prepare(
      `SELECT r.id, r.booking_reference, r.booking_reference AS display_id, r.discount, r.created_at, b.status,
        CASE WHEN b.status NOT IN ('expired','cancelled','refunded','payment_failed') THEN 1 ELSE 0 END AS counts_as_used
       FROM promo_redemptions r
       JOIN bookings b ON b.reference = r.booking_reference
       WHERE r.promo_id = ?
       ${before ? "AND (r.created_at < ? OR (r.created_at = ? AND r.id < ?))" : ""}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT 26`,
    )
    .bind(...values)
    .all<PromotionRedemptionRow>();
  const rows = result.results.slice(0, 25);
  const last = rows.at(-1);
  return NextResponse.json(
    { rows, next: result.results.length > 25 && last ? `${last.created_at}|${last.id}` : null },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
