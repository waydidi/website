import { SHARE_IMAGE } from "@/components/seo";
import type { Metadata } from "next";
import { getMessages, localeInfo, type Locale } from "@/lib/i18n";
import { SITE_URL } from "@/lib/public-content";
import type { PublicStorefrontBranding } from "@/lib/storefront";
import { HomeContent } from "./home-content";

export function homeMetadata(locale: Locale): Metadata {
  const messages = getMessages(locale);
  const url = (code: Locale) => `${SITE_URL}${localeInfo[code].path === "/" ? "" : localeInfo[code].path}`;
  return {
    title: messages["meta.title"],
    description: messages["meta.description"],
    alternates: {
      canonical: url(locale),
    },
    openGraph: {
      title: messages["meta.title"],
      description: messages["meta.description"],
      url: url(locale),
      type: "website",
      locale: locale === "th" ? "th_TH" : locale === "zh" ? "zh_CN" : "en_TH",
      images: [SHARE_IMAGE],
    },
  };
}

export function HomePage({
  locale,
  storefront,
}: {
  locale: Locale;
  storefront?: PublicStorefrontBranding | null;
}) {
  return <HomeContent locale={locale} storefront={storefront} />;
}
