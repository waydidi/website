import type { Metadata } from "next";
import { WaydidiFooter } from "@/components/home/footer";
import { JsonLd, SHARE_IMAGE, breadcrumbSchema } from "@/components/seo";
import { SiteHeader } from "@/components/site-header";
import { TripsLandingView } from "@/components/trips/trips-landing-view";
import { SITE_URL } from "@/lib/public-content";
import { loadTripsLandingData } from "@/lib/trips-landing-server";
import en from "@/messages/en.json";

export const dynamic = "force-dynamic";

const url = `${SITE_URL}/trips`;

export const metadata: Metadata = {
  title: `${en["trips.title"]} | Waydidi`,
  description: en["trips.description"],
  alternates: { canonical: url },
  openGraph: {
    title: `${en["trips.title"]} | Waydidi`,
    description: en["trips.description"],
    url,
    type: "website",
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: `${en["trips.title"]} | Waydidi`,
    description: en["trips.description"],
  },
};

export default async function TripsPage() {
  const data = await loadTripsLandingData();
  const crumbs = [
    { name: "Home", path: "/" },
    { name: en["trips.title"], path: "/trips" },
  ];

  const featuredItems = [...data.guidebookTrips, ...data.adventureTrips].slice(0, 16);
  const itemListSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: en["trips.title"],
    url,
    numberOfItems: featuredItems.length,
    itemListElement: featuredItems.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.title,
      url: `${SITE_URL}${item.href}`,
    })),
  };

  return (
    <main className="font-home bg-white text-plum">
      <SiteHeader overlay />
      <JsonLd data={[breadcrumbSchema(crumbs), itemListSchema]} />
      <TripsLandingView data={data} />
      <WaydidiFooter locale="en" />
    </main>
  );
}
