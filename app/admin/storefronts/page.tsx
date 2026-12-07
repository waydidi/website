import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { desc } from "drizzle-orm";
import { AdminKeyLogin } from "@/components/admin-key-login";
import { StorefrontsWorkspace } from "@/components/storefronts-admin/storefronts-workspace";
import { getDb } from "@/db";
import { storefronts } from "@/db/schema";
import { requireWaydidiAdmin } from "@/lib/admin";
import {
  ensureStorefrontCobrandTables,
  storeBalance,
  storefrontBookings,
  storefrontScanCounts,
} from "@/lib/storefront";
import type { SecurityDatabase } from "@/lib/worker-db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Storefronts · Waydidi operations",
  robots: { index: false, follow: false },
};

// Co-branded QR storefront partners: logo upload, 30d scans, collected transactions, and settlement.
export default async function StorefrontsPage() {
  const access = await requireWaydidiAdmin("/admin/storefronts");
  if (!access.authorized) return <AdminKeyLogin configured={access.configured} />;

  await ensureStorefrontCobrandTables().catch(() => undefined);
  const stores = await getDb()
    .select()
    .from(storefronts)
    .orderBy(desc(storefronts.createdAt))
    .catch(() => null);
  if (!stores) {
    return (
      <p className="m-8 rounded-2xl bg-amber-50 p-5 text-amber-900">
        The storefronts table isn&apos;t in the database yet.
      </p>
    );
  }

  const [allBookings, scanMap, txAgg] = await Promise.all([
    storefrontBookings(),
    storefrontScanCounts(30).catch(() => new Map<string, number>()),
    (env.DB as unknown as SecurityDatabase)
      .prepare(
        `SELECT storefront_id,
                COUNT(*) AS tx_count,
                COALESCE(SUM(CASE WHEN payment_status NOT IN ('cancelled', 'refunded') THEN total_paid ELSE 0 END), 0) AS revenue
         FROM storefront_transactions
         GROUP BY storefront_id`,
      )
      .all<{ storefront_id: string; tx_count: number; revenue: number }>()
      .catch(() => ({ results: [] })),
  ]);

  const txMap = new Map(
    txAgg.results.map((r) => [
      r.storefront_id,
      {
        transactionCount: Number(r.tx_count ?? 0),
        revenue: Number(r.revenue ?? 0),
      },
    ]),
  );

  const rows = stores.map((s) => {
    const bookings = allBookings.filter((b) => b.storefrontId === s.id);
    const tx = txMap.get(s.id) ?? { transactionCount: 0, revenue: 0 };
    const bookingRevenue = bookings
      .filter((b) => b.state !== "cancelled")
      .reduce((n, b) => n + b.total, 0);
    return {
      ...s,
      logoUrl: s.logoUrl ?? null,
      scans30: scanMap.get(s.id) ?? 0,
      transactionCount: tx.transactionCount,
      bookings,
      stats: storeBalance(bookings),
      revenue: tx.transactionCount > 0 ? tx.revenue : bookingRevenue,
    };
  });

  return <StorefrontsWorkspace stores={rows} />;
}
