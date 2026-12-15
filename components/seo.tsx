import { SITE_URL } from "@/lib/public-content";
import { SUPPORT_EMAIL, WHATSAPP_E164 } from "@/lib/contact";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";

export type Crumb = { name: string; path: string };

/**
 * Public profiles of Waydidi on other sites (Facebook page, Instagram, LINE Official Account,
 * TripAdvisor…), shown to Google as `sameAs`. Add only accounts Waydidi owns.
 */
export const SOCIAL_PROFILES: string[] = [
  "https://www.tripadvisor.com/Attraction_Review-g293916-d34547135-Reviews-Waydidi_Travel_Thailand-Bangkok.html",
];

/**
 * Merge verified built-in social profiles with optional comma-separated `https://` URLs
 * from `env.PUBLIC_SOCIAL_PROFILES`. Rejects non-https, credentialed, or malformed URLs
 * and deduplicates normalized entries.
 */
export function resolveSocialProfiles(envRaw?: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  const add = (candidate: string) => {
    const trimmed = candidate.trim();
    if (!trimmed || /\s/.test(trimmed)) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) return;
      if (seen.has(parsed.href)) return;
      seen.add(parsed.href);
      out.push(trimmed);
    } catch {
      // Ignore malformed URL entries.
    }
  };

  for (const url of SOCIAL_PROFILES) add(url);
  if (typeof envRaw === "string" && envRaw.trim()) {
    for (const part of envRaw.split(",")) add(part);
  }
  return out;
}

/** Link-preview image (LINE, Facebook, WhatsApp, X): 1200×630 JPEG. */
export const SHARE_IMAGE = { url: `${SITE_URL}/og/waydidi.jpg`, width: 1200, height: 630, alt: "A Waydidi driver taking a passenger through Bangkok" };

/** Each destination's photo cropped for link previews (public/og/destinations). */
export const destinationShareImage = (slug: string, name: string) => ({ url: `${SITE_URL}/og/destinations/${slug}.jpg`, width: 1200, height: 630, alt: `Waydidi private transfer in ${name}` });

export const ORGANIZATION_ID = `${SITE_URL}/#organization`;

/** Who Waydidi is, on every page: name, logo and how customers reach support. */
export function organizationSchema(extraSocialRaw?: string) {
  const sameAs = resolveSocialProfiles(extraSocialRaw);
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: "Waydidi Travel",
    alternateName: "Waydidi",
    url: SITE_URL,
    logo: { "@type": "ImageObject", url: `${SITE_URL}/waydidi-logo.png`, width: 810, height: 308 },
    email: SUPPORT_EMAIL,
    areaServed: { "@type": "Country", name: "Thailand" },
    identifier: {
      "@type": "PropertyValue",
      propertyID: "DBD Registration No.",
      value: "16912020130",
    },
    contactPoint: [{ "@type": "ContactPoint", contactType: "customer service", email: SUPPORT_EMAIL, telephone: WHATSAPP_E164, areaServed: "TH", availableLanguage: ["English", "Thai"] }],
    ...(sameAs.length ? { sameAs } : {}),
  };
}

export function websiteSchema() {
  return { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: "Waydidi Travel", url: SITE_URL, publisher: { "@id": ORGANIZATION_ID } };
}

/** The private-transfer service; only on pages that sell it (home), not on the blog or legal pages. */
export function transferServiceSchema() {
  return { "@context": "https://schema.org", "@type": "Service", name: "Waydidi Private Transfers", serviceType: "Private passenger transfer", provider: { "@id": ORGANIZATION_ID }, areaServed: { "@type": "Country", name: "Thailand" }, url: SITE_URL };
}

export type TransferRouteSchemaInput = {
  slug: string;
  fromName: string;
  toName: string;
  distanceKm: number;
  durationText: string;
  pricesMinor: Record<string, number> | null;
  reviewCount?: number;
  averageRating?: number | null;
};

/** Route-specific meta description for `/transfers/[slug]` pages. */
export function transferRouteMetaDescription(input: {
  fromName: string;
  toName: string;
  durationText: string;
  pricesMinor: Record<string, number> | null;
}): string {
  const validPrices = Object.values(input.pricesMinor ?? {}).filter(
    (minor) => typeof minor === "number" && Number.isFinite(minor) && minor > 0,
  );
  if (validPrices.length > 0) {
    const minPriceThb = Math.round(Math.min(...validPrices) / 100);
    return `Book a private car transfer from ${input.fromName} to ${input.toName} (${input.durationText}) from ฿${minPriceThb.toLocaleString("en-US")}. Door-to-door service with fixed upfront THB fares.`;
  }
  return `Book a private car transfer from ${input.fromName} to ${input.toName} (${input.durationText}). Door-to-door private service across Thailand with fixed upfront THB fares.`;
}

/** Schema.org `Service` JSON-LD for a curated transfer route page. */
export function transferRouteSchema(input: TransferRouteSchemaInput) {
  const url = `${SITE_URL}/transfers/${input.slug}`;
  const routeTitle = `${input.fromName} to ${input.toName}`;
  const vehicleOffers = Object.entries(input.pricesMinor ?? {})
    .filter(([, minor]) => typeof minor === "number" && Number.isFinite(minor) && minor > 0)
    .map(([id, minor]) => {
      const spec = VEHICLES[id as VehicleId];
      const price = Math.round(minor) / 100;
      return {
        "@type": "Offer",
        name: spec?.name ?? id,
        description: spec
          ? `Up to ${spec.passengers} passengers and ${spec.bags} large suitcases`
          : "Private transfer vehicle",
        priceCurrency: "THB",
        price,
        availability: "https://schema.org/InStock",
        url,
        seller: { "@id": ORGANIZATION_ID },
      };
    });

  const prices = vehicleOffers.map((offer) => offer.price);
  const lowPrice = prices.length ? Math.min(...prices) : null;
  const highPrice = prices.length ? Math.max(...prices) : null;
  const description =
    lowPrice !== null
      ? `Private door-to-door car transfer from ${input.fromName} to ${input.toName} (${input.distanceKm} km, approx. ${input.durationText}) with fixed upfront THB pricing from ฿${lowPrice.toLocaleString("en-US")}.`
      : `Private door-to-door car transfer from ${input.fromName} to ${input.toName} (${input.distanceKm} km, approx. ${input.durationText}) with fixed upfront THB pricing.`;

  const hasVerifiedRating =
    typeof input.reviewCount === "number" &&
    input.reviewCount > 0 &&
    typeof input.averageRating === "number" &&
    Number.isFinite(input.averageRating) &&
    input.averageRating > 0;

  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: routeTitle,
    serviceType: "Private passenger transfer",
    description,
    url,
    provider: { "@id": ORGANIZATION_ID },
    areaServed: [
      { "@type": "Place", name: input.fromName },
      { "@type": "Place", name: input.toName },
    ],
    ...(vehicleOffers.length && lowPrice !== null && highPrice !== null
      ? {
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "THB",
            lowPrice,
            highPrice,
            offerCount: vehicleOffers.length,
            url,
            offers: vehicleOffers,
          },
        }
      : {}),
    ...(hasVerifiedRating
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Math.round(input.averageRating! * 100) / 100,
            reviewCount: input.reviewCount!,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}

export function JsonLd({ data }: { data: object | object[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export function breadcrumbSchema(crumbs: Crumb[]) {
  return { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: `${SITE_URL}${c.path}` })) };
}

export function faqSchema(faq: { q: string; a: string }[]) {
  return { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
}

export function Breadcrumbs({ crumbs, className = "" }: { crumbs: Crumb[]; className?: string }) {
  return <nav aria-label="Breadcrumb" className={`text-sm font-semibold ${className}`}>
    <ol className="flex flex-wrap items-center gap-2">
      {crumbs.map((c, i) => <li key={c.path} className="flex items-center gap-2">
        {i > 0 && <span aria-hidden className="opacity-50">/</span>}
        {i === crumbs.length - 1 ? <span aria-current="page">{c.name}</span> : <a href={c.path} className="opacity-70 hover:opacity-100">{c.name}</a>}
      </li>)}
    </ol>
  </nav>;
}
