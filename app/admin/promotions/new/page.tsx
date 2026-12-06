import type { Metadata } from "next";
import { AdminKeyLogin } from "@/components/admin-key-login";
import { PromotionEditor } from "@/components/promotions/promotion-editor";
import { requireWaydidiAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Add Promotion | Waydidi",
  robots: { index: false, follow: false },
};

export default async function NewPromotionPage() {
  const access = await requireWaydidiAdmin("/admin/promotions/new");
  if (!access.authorized) return <AdminKeyLogin configured={access.configured} />;
  if (access.user.role !== "owner") return <p className="p-8">Promotion access required.</p>;
  return <PromotionEditor />;
}
