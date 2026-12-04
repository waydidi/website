import { PartnerSettingsPanel } from "@/components/partner-hub/settings-panel";
import { requirePartnerForPage } from "@/lib/partner-hub";

export const dynamic = "force-dynamic";

export default async function PartnerHubSettingsPage() {
  const { partner } = await requirePartnerForPage("/partner/hub/settings");
  if (!partner) return null;
  return <PartnerSettingsPanel initialPartner={partner} />;
}
