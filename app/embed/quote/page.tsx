import type { Metadata } from "next";
import { EmbedQuoteWidget } from "@/components/ecosystem/embed-quote-widget";
import {
  normalizeWidgetLang,
  normalizeWidgetTheme,
  sanitizePartnerSlug,
  sanitizeWidgetText,
} from "@/components/ecosystem/widget-config";
import { SITE_URL } from "@/lib/public-content";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Private Transfer Quote Widget | Waydidi",
  description: "White-label Thailand private transfer instant quote widget powered by Waydidi.",
  robots: { index: false, follow: false },
};

function defaultPickupDateBangkok(): string {
  const twoDaysMs = 2 * 86_400_000;
  const bangkokOffsetMs = 7 * 3_600_000;
  return new Date(Date.now() + twoDaysMs + bangkokOffsetMs).toISOString().slice(0, 10);
}

export default async function EmbedQuotePage({
  searchParams,
}: {
  searchParams: Promise<{ partner?: string; origin?: string; theme?: string; lang?: string }>;
}) {
  const params = await searchParams;
  const partner = sanitizePartnerSlug(params.partner);
  const origin = sanitizeWidgetText(params.origin, 120);
  const theme = normalizeWidgetTheme(params.theme);
  const lang = normalizeWidgetLang(params.lang);

  return (
    <EmbedQuoteWidget
      partner={partner}
      origin={origin}
      theme={theme}
      lang={lang}
      standalone
      defaultDate={defaultPickupDateBangkok()}
      siteUrl={SITE_URL}
    />
  );
}
