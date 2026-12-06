import type { Metadata } from "next";
import Link from "next/link";
import { AdminKeyLogin } from "@/components/admin-key-login";
import { PromotionsAdmin } from "@/components/promotions-admin";
import { requireWaydidiAdmin } from "@/lib/admin";
import { listPromotions } from "@/lib/promo-admin";
import GiftsAdminPage from "../gifts/page";
import MysteryGiftsPage from "../gifts/mystery/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Promotions · Waydidi operations",
  robots: { index: false, follow: false },
};

export default async function PromotionsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const access = await requireWaydidiAdmin("/admin/promotions");
  if (!access.authorized) return <AdminKeyLogin configured={access.configured} />;
  if (access.user.role !== "owner") return <p className="p-8">Promotion access required.</p>;
  const tab = (await searchParams).tab;
  const promotions = !tab || tab === "campaigns" ? await listPromotions().catch(() => null) : [];

  return (
    <main data-admin-workspace className="min-h-screen bg-slate-50 px-4 py-8 text-plum sm:px-8">
      <div className="mx-auto max-w-[1200px]">
        <h1 className="text-2xl font-semibold">Promotions</h1>
        <nav aria-label="Promotion workspace" className="mt-5 flex flex-wrap gap-2">
          {(
            [
              ["campaigns", "Campaigns"],
              ["giveaways", "Giveaways"],
              ["mystery", "Mystery gifts"],
            ] as const
          ).map(([id, label]) => (
            <Link
              key={id}
              href={`/admin/promotions${id === "campaigns" ? "" : `?tab=${id}`}`}
              aria-current={(tab || "campaigns") === id ? "page" : undefined}
              className={`rounded-lg border px-4 py-2 text-sm ${
                (tab || "campaigns") === id
                  ? "border-orange-200 bg-orange-50 font-semibold text-orange-700"
                  : "border-slate-200 bg-white"
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>

        {tab === "giveaways" ? (
          <GiftsAdminPage />
        ) : tab === "mystery" ? (
          <MysteryGiftsPage />
        ) : promotions ? (
          <PromotionsAdmin promotions={promotions} />
        ) : (
          <p className="mt-6 rounded-2xl bg-amber-50 p-5 text-amber-900">
            Promotions aren&apos;t set up in the database yet. Apply migration 0032
            (promo_codes and promo_redemptions tables), then reload.
          </p>
        )}
      </div>
    </main>
  );
}
