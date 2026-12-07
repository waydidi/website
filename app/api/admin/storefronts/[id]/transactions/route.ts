import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { storefronts } from "@/db/schema";
import { getWaydidiAdmin } from "@/lib/admin";
import {
  ensureStorefrontCobrandTables,
  storefrontScanCounts,
  storefrontTransactions,
} from "@/lib/storefront";
import type { SecurityDatabase } from "@/lib/worker-db";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await getWaydidiAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (admin.role !== "owner") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  if (!id || id.length > 80) {
    return NextResponse.json({ error: "Storefront not found." }, { status: 404 });
  }

  await ensureStorefrontCobrandTables();
  const [store] = await getDb()
    .select()
    .from(storefronts)
    .where(eq(storefronts.id, id))
    .limit(1);
  if (!store) {
    return NextResponse.json({ error: "Storefront not found." }, { status: 404 });
  }

  const rawLimit = Number(new URL(request.url).searchParams.get("limit") ?? "200");
  const limit = Number.isInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, 500) : 200;

  const [transactions, scanMap, agg] = await Promise.all([
    storefrontTransactions(store.id, limit),
    storefrontScanCounts(30),
    (env.DB as unknown as SecurityDatabase)
      .prepare(
        `SELECT COUNT(*) AS total_transactions,
                COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN 1 ELSE 0 END), 0) AS paid_transactions,
                COALESCE(SUM(CASE WHEN payment_status NOT IN ('cancelled', 'refunded') THEN total_paid ELSE 0 END), 0) AS total_revenue,
                COALESCE(SUM(CASE WHEN payment_status NOT IN ('cancelled', 'refunded') THEN discount ELSE 0 END), 0) AS total_discount,
                COALESCE(SUM(CASE WHEN payment_status NOT IN ('cancelled', 'refunded') THEN commission ELSE 0 END), 0) AS total_commission
         FROM storefront_transactions
         WHERE storefront_id = ?`,
      )
      .bind(store.id)
      .first<{
        total_transactions: number;
        paid_transactions: number;
        total_revenue: number;
        total_discount: number;
        total_commission: number;
      }>(),
  ]);

  return NextResponse.json(
    {
      store: {
        id: store.id,
        slug: store.slug,
        name: store.name,
        logoUrl: store.logoUrl ?? null,
        discountPercent: store.discountPercent,
        commissionPercent: store.commissionPercent,
        active: store.active,
      },
      summary: {
        scans30: scanMap.get(store.id) ?? 0,
        totalTransactions: Number(agg?.total_transactions ?? 0),
        paidTransactions: Number(agg?.paid_transactions ?? 0),
        totalRevenue: Number(agg?.total_revenue ?? 0),
        totalDiscount: Number(agg?.total_discount ?? 0),
        totalCommission: Number(agg?.total_commission ?? 0),
      },
      transactions,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
