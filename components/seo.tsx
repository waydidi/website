import { SITE_URL } from "@/lib/public-content";
import { SUPPORT_EMAIL, WHATSAPP_E164 } from "@/lib/contact";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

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

function minPositivePriceThb(pricesMinor: Record<string, number> | null | undefined): number | null {
  const validPrices = Object.values(pricesMinor ?? {}).filter(
    (minor) => typeof minor === "number" && Number.isFinite(minor) && minor > 0,
  );
  return validPrices.length > 0 ? Math.round(Math.min(...validPrices) / 100) : null;
}

function compactTransferPlaceName(name: string): string {
  const airportMatch = name.match(/\(([A-Z]{3})\)$/);
  if (airportMatch && /\bairport\b/i.test(name)) {
    return `${airportMatch[1]} Airport`;
  }
  return name
    .replace(/\s*\(mainland\)$/i, "")
    .replace(/\s*\(Pak Chong\)$/i, "")
    .replace(/\s+city centre$/i, "")
    .trim();
}

function fitWithSuffix(prefix: string, suffix: string, maxLen: number): string {
  const full = `${prefix}${suffix}`;
  if (full.length <= maxLen) return full;
  const budget = Math.max(1, maxLen - suffix.length - 1);
  return `${prefix.slice(0, budget).trimEnd()}…${suffix}`;
}

/** Concise, CTR-focused meta title (`<= 65` chars) for `/transfers/[slug]` pages. Includes real "From ฿X" only when live prices exist. */
export function transferRouteMetaTitle(input: {
  fromName: string;
  toName: string;
  pricesMinor: Record<string, number> | null;
}): string {
  const MAX_LEN = 65;
  const minPriceThb = minPositivePriceThb(input.pricesMinor);
  const compactFrom = compactTransferPlaceName(input.fromName);
  const compactTo = compactTransferPlaceName(input.toName);

  if (minPriceThb !== null) {
    const pricePart = `From ฿${minPriceThb.toLocaleString("en-US")}`;
    const candidates = [
      `${input.fromName} to ${input.toName} Transfer · ${pricePart} | Waydidi`,
      `${input.fromName} to ${input.toName} · ${pricePart} | Waydidi`,
      `${compactFrom} to ${compactTo} Transfer · ${pricePart} | Waydidi`,
      `${compactFrom} to ${compactTo} · ${pricePart} | Waydidi`,
    ];
    const hit = candidates.find((c) => c.length <= MAX_LEN);
    return hit ?? fitWithSuffix(`${compactFrom} to ${compactTo}`, ` · ${pricePart} | Waydidi`, MAX_LEN);
  }

  const candidates = [
    `${input.fromName} to ${input.toName} Private Transfer | Waydidi`,
    `${input.fromName} to ${input.toName} Transfer | Waydidi`,
    `${compactFrom} to ${compactTo} Transfer | Waydidi`,
    `${compactFrom} to ${compactTo} | Waydidi`,
  ];
  const hit = candidates.find((c) => c.length <= MAX_LEN);
  return hit ?? fitWithSuffix(`${compactFrom} to ${compactTo}`, " | Waydidi", MAX_LEN);
}

/** Route-specific meta description (`<= 160` chars) for `/transfers/[slug]` pages. */
export function transferRouteMetaDescription(input: {
  fromName: string;
  toName: string;
  durationText: string;
  pricesMinor: Record<string, number> | null;
}): string {
  const MAX_LEN = 160;
  const minPriceThb = minPositivePriceThb(input.pricesMinor);
  const compactFrom = compactTransferPlaceName(input.fromName);
  const compactTo = compactTransferPlaceName(input.toName);

  if (minPriceThb !== null) {
    const price = `฿${minPriceThb.toLocaleString("en-US")}`;
    const candidates = [
      `Book a private car transfer from ${input.fromName} to ${input.toName} (${input.durationText}) from ${price}. Door-to-door service with fixed upfront THB fares.`,
      `Private transfer from ${input.fromName} to ${input.toName} (${input.durationText}) from ${price}. Door-to-door service with fixed upfront THB fares.`,
      `Private transfer from ${compactFrom} to ${compactTo} (${input.durationText}) from ${price}. Door-to-door service with fixed upfront THB fares.`,
      `Private transfer from ${compactFrom} to ${compactTo} (${input.durationText}) from ${price}. Fixed upfront THB fares.`,
    ];
    const hit = candidates.find((c) => c.length <= MAX_LEN);
    return hit ?? fitWithSuffix(`Private transfer from ${compactFrom} to ${compactTo}`, ` (${input.durationText}) from ${price}.`, MAX_LEN);
  }

  const candidates = [
    `Book a private car transfer from ${input.fromName} to ${input.toName} (${input.durationText}). Door-to-door private service across Thailand with fixed upfront THB fares.`,
    `Private transfer from ${input.fromName} to ${input.toName} (${input.durationText}). Door-to-door private service across Thailand with fixed upfront THB fares.`,
    `Private transfer from ${compactFrom} to ${compactTo} (${input.durationText}). Door-to-door private service in Thailand with fixed upfront THB fares.`,
    `Private transfer from ${compactFrom} to ${compactTo} (${input.durationText}). Door-to-door private service with fixed upfront THB fares.`,
  ];
  const hit = candidates.find((c) => c.length <= MAX_LEN);
  return hit ?? fitWithSuffix(`Private transfer from ${compactFrom} to ${compactTo}`, ` (${input.durationText}). Fixed upfront THB fares.`, MAX_LEN);
}

/** Concise meta title (`<= 60` chars) for `/airports/[slug]` pages. */
export function airportMetaTitle(input: { name: string; iata: string }): string {
  const MAX_LEN = 60;
  const candidates = [
    `${input.name} (${input.iata}) Private Transfers | Waydidi`,
    `${input.name} (${input.iata}) Transfers | Waydidi`,
  ];
  const hit = candidates.find((c) => c.length <= MAX_LEN);
  return hit ?? fitWithSuffix(input.name, ` (${input.iata}) Transfers | Waydidi`, MAX_LEN);
}

/** Concise meta description (`<= 155` chars) for `/airports/[slug]` pages. */
export function airportMetaDescription(input: {
  name: string;
  iata: string;
  meetingGateBadge: string;
  freeWaitMinutes?: number;
}): string {
  const MAX_LEN = 155;
  const wait = input.freeWaitMinutes ?? AIRPORT_FREE_WAIT_MINUTES;
  const candidates = [
    `${input.name} (${input.iata}) transfers: meet at ${input.meetingGateBadge}. Taxi vs. Grab guide & ${wait}-min free wait.`,
    `${input.name} (${input.iata}) private transfers at ${input.meetingGateBadge}. Taxi vs. Grab guide & ${wait}-min free wait.`,
  ];
  const hit = candidates.find((c) => c.length <= MAX_LEN);
  return hit ?? fitWithSuffix(`${input.name} (${input.iata}) transfers: ${input.meetingGateBadge}`, `. Taxi vs. Grab & ${wait}-min free wait.`, MAX_LEN);
}

/** Concise meta title (`<= 60` chars) for `/stops/[slug]` pages preserving `+฿...`. */
export function sightseeingStopMetaTitle(input: {
  name: string;
  extraStopFeeThb: number;
}): string {
  const MAX_LEN = 60;
  const fee = `+฿${input.extraStopFeeThb.toLocaleString("en-US")}`;
  const candidates = [
    `${input.name} Transfer Stop (${fee}) | Waydidi`,
    `${input.name} Stop (${fee}) | Waydidi`,
    `${input.name} (${fee}) | Waydidi`,
  ];
  const hit = candidates.find((c) => c.length <= MAX_LEN);
  return hit ?? fitWithSuffix(input.name, ` (${fee}) | Waydidi`, MAX_LEN);
}

/** Concise meta description (`<= 155` chars) for `/stops/[slug]` pages preserving `+฿...`. */
export function sightseeingStopMetaDescription(input: {
  name: string;
  tagline: string;
  recommendedDurationLabel: string;
  extraStopFeeThb: number;
}): string {
  const MAX_LEN = 155;
  const fee = `+฿${input.extraStopFeeThb.toLocaleString("en-US")}`;
  const candidates = [
    `${input.tagline} Add this ${input.recommendedDurationLabel} private transfer stop (${fee}/car).`,
    `${input.tagline} ${input.recommendedDurationLabel} private stop (${fee}/car).`,
    `Add ${input.name} (${input.recommendedDurationLabel}) as an en-route private transfer stop (${fee}/car).`,
  ];
  const hit = candidates.find((c) => c.length <= MAX_LEN);
  return hit ?? fitWithSuffix(`Add ${input.name}`, ` (${input.recommendedDurationLabel}) private transfer stop (${fee}/car).`, MAX_LEN);
}

/** Structured data for public marketing/info pages (`BreadcrumbList` + optional `FAQPage`). */
export function marketingPageSchemas(page: {
  slug: string;
  eyebrow: string;
  faq?: { q: string; a: string }[];
}): object[] {
  const crumbs: Crumb[] = [
    { name: "Home", path: "/" },
    { name: page.eyebrow, path: `/${page.slug}` },
  ];
  return [
    breadcrumbSchema(crumbs),
    ...(page.faq?.length ? [faqSchema(page.faq)] : []),
  ];
}

/** Structured data for `/destinations/[slug]` pages (`BreadcrumbList`, `TaxiService` linked to `ORGANIZATION_ID`, + optional `FAQPage`). */
export function destinationSchemas(d: {
  slug: string;
  name: string;
  intro: string;
  seoDescription?: string;
  faq?: { q: string; a: string }[];
}): object[] {
  const crumbs: Crumb[] = [
    { name: "Home", path: "/" },
    { name: "Destinations", path: "/destinations" },
    { name: d.name, path: `/destinations/${d.slug}` },
  ];
  return [
    breadcrumbSchema(crumbs),
    {
      "@context": "https://schema.org",
      "@type": "TaxiService",
      name: `Waydidi private transfers in ${d.name}`,
      description: d.seoDescription ?? d.intro,
      url: `${SITE_URL}/destinations/${d.slug}`,
      provider: { "@id": ORGANIZATION_ID },
      areaServed: {
        "@type": "City",
        name: d.name,
        containedInPlace: { "@type": "Country", name: "Thailand" },
      },
    },
    ...(d.faq?.length ? [faqSchema(d.faq)] : []),
  ];
}

/**
 * Schema.org `Service` JSON-LD for `/reviews`, linked to `ORGANIZATION_ID`.
 * Strictly fail-closed: omits `aggregateRating` when there are 0 verified reviews or no positive average.
 */
export function reviewsHubServiceSchema(stats: {
  totalCount: number;
  averageRating: number | null;
}) {
  const hasVerifiedRating =
    typeof stats.totalCount === "number" &&
    Number.isFinite(stats.totalCount) &&
    stats.totalCount > 0 &&
    typeof stats.averageRating === "number" &&
    Number.isFinite(stats.averageRating) &&
    stats.averageRating > 0;

  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Waydidi Private Transfers",
    serviceType: "Private passenger transfer",
    provider: { "@id": ORGANIZATION_ID },
    areaServed: { "@type": "Country", name: "Thailand" },
    url: `${SITE_URL}/reviews`,
    ...(hasVerifiedRating
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Math.round(stats.averageRating! * 100) / 100,
            reviewCount: stats.totalCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}

/** `ItemList` of the route pages on `/transfers`, so the index states which pages it links to. */
export function transferIndexSchema(routes: { slug: string; from: { name: string }; to: { name: string } }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Waydidi private transfer routes in Thailand",
    url: `${SITE_URL}/transfers`,
    numberOfItems: routes.length,
    itemListElement: routes.map((route, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: `${route.from.name} to ${route.to.name}`,
      url: `${SITE_URL}/transfers/${route.slug}`,
    })),
  };
}

/** `/blog` index: `BreadcrumbList`, `Blog` and an `ItemList` of the posts. Never a `Service` (the blog does not sell). */
export function blogIndexSchemas(posts: { slug: string; title: string; excerpt?: string; date?: string }[]): object[] {
  const blogUrl = `${SITE_URL}/blog`;
  return [
    breadcrumbSchema([
      { name: "Home", path: "/" },
      { name: "Blog", path: "/blog" },
    ]),
    {
      "@context": "https://schema.org",
      "@type": "Blog",
      "@id": `${blogUrl}#blog`,
      name: "Waydidi Thailand travel guides",
      url: blogUrl,
      publisher: { "@id": ORGANIZATION_ID },
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Waydidi Thailand travel guides",
      url: blogUrl,
      numberOfItems: posts.length,
      itemListElement: posts.map((post, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: post.title,
        url: `${blogUrl}/${post.slug}`,
      })),
    },
  ];
}

/** `Service` for `/agencies`: the transfer service offered to travel agencies, linked to `ORGANIZATION_ID`. */
export function agenciesServiceSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Waydidi Private Transfers for Travel Agencies",
    serviceType: "Private passenger transfer for travel agencies",
    provider: { "@id": ORGANIZATION_ID },
    areaServed: { "@type": "Country", name: "Thailand" },
    audience: { "@type": "BusinessAudience", audienceType: "Travel agencies and tour operators" },
    url: `${SITE_URL}/agencies`,
  };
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
