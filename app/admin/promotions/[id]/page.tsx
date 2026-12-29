import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { AdminKeyLogin } from "@/components/admin-key-login";
import { PromotionEditor } from "@/components/promotions/promotion-editor";
import { getDb } from "@/db";
import { promoCodes } from "@/db/schema";
import { requireWaydidiAdmin } from "@/lib/admin";
import { promoInputSchema, stripRetiredPromoVehicles } from "@/lib/promo-admin";
import { promotionContent } from "@/lib/promotion-pages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Edit Promotion | Waydidi",
  robots: { index: false, follow: false },
};

const parseList = (value: string | null): unknown => {
  try {
    return JSON.parse(value || "[]");
  } catch {
    return [];
  }
};

export default async function EditPromotionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const access = await requireWaydidiAdmin("/admin/promotions");
  if (!access.authorized) return <AdminKeyLogin configured={access.configured} />;
  if (access.user.role !== "owner") return <p className="p-8">Promotion access required.</p>;
  const { id } = await params;
  const [row] = await getDb().select().from(promoCodes).where(eq(promoCodes.id, id)).limit(1);
  if (!row) notFound();
  const { vehiclesJson, offerTermsJson, createdAt, updatedAt, ...values } = row;
  void createdAt;
  void updatedAt;
  const cleaned = stripRetiredPromoVehicles(parseList(vehiclesJson));
  const parsed = promoInputSchema.safeParse({
    ...values,
    vehicles: cleaned.vehicles,
    offerTerms: parseList(offerTermsJson),
  });
  if (!parsed.success) {
    return (
      <p className="p-8">
        This promotion contains unsupported settings. Ask the owner to review the saved rules.
      </p>
    );
  }
  return (
    <>
      {cleaned.emptiedByStrip ? (
        <p className="mx-auto mt-6 max-w-3xl rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          This promotion was only for the Comfort BMW, which is no longer offered. It now has no cars selected, and saving it that way applies it to all cars. Pause it or choose cars before saving.
        </p>
      ) : null}
      <PromotionEditor initial={parsed.data} content={await promotionContent(id)} />
    </>
  );
}
