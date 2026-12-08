import { PartnerToolsPanel } from "@/components/partner-hub/tools-panel";
import { requirePartnerForPage } from "@/lib/partner-hub";

export const dynamic = "force-dynamic";

export default async function PartnerHubToolsPage() {
  const { partner } = await requirePartnerForPage("/partner/hub/tools");
  if (!partner) return null;
  return <PartnerToolsPanel initialPartner={partner} />;
}
