// Server-side HTML sitemap data builder for /sitemap.
// Pure builder (`buildHtmlSitemapSections`) is kept free of Cloudflare/D1 imports so it is
// unit tested directly (tests/html-sitemap.test.mjs). `loadHtmlSitemapSections()` dynamically
// loads live D1 data with fail-soft `.catch(() => [])` guards mirroring `app/sitemap.ts`.
import { categorySlug } from "@/lib/blog-posts";
import { destinations } from "@/lib/public-content";
import { AIRPORT_GUIDES } from "@/lib/seo-landing-data";
import { CURATED_SIGHTSEEING_STOPS } from "@/lib/sightseeing-stops-public";
import { transferHubs, type TransferRoute } from "@/lib/transfer-routes";

export type HtmlSitemapLink = {
  label: string;
  href: string;
};

export type HtmlSitemapSection = {
  id: string;
  title: string;
  description: string;
  links: HtmlSitemapLink[];
};

export type HtmlSitemapTransfer = Pick<TransferRoute, "slug"> & {
  from: Pick<TransferRoute["from"], "name" | "destination">;
  to: Pick<TransferRoute["to"], "name" | "destination">;
};

export type HtmlSitemapPackage = {
  slug: string;
  name: string;
};

export type HtmlSitemapPost = {
  slug: string;
  title: string;
  categories: readonly string[];
};

export type HtmlSitemapPromotion = {
  slug: string;
  title: string;
};

export type HtmlSitemapInput = {
  transfers?: readonly HtmlSitemapTransfer[];
  packages?: readonly HtmlSitemapPackage[];
  posts?: readonly HtmlSitemapPost[];
  promotions?: readonly HtmlSitemapPromotion[];
};

const FORBIDDEN_PATH_PREFIXES = [
  "/embed",
  "/admin",
  "/admin-setup",
  "/account",
  "/agency",
  "/partner",
  "/driver",
  "/trip",
  "/pay",
  "/chat-pay",
  "/quote",
  "/itinerary",
  "/f",
  "/s",
  "/liff",
  "/marketing",
  "/reviews/submit",
  "/booking/confirmation",
  "/booking/check",
  "/reservation",
  "/maintenance",
  "/agencies/register",
  "/api",
] as const;

const SERVICES_LINKS: readonly HtmlSitemapLink[] = [
  { label: "Private transfers", href: "/" },
  { label: "Airport transfer", href: "/airport-transfer" },
  { label: "City-to-city transfer", href: "/a-to-b-transfer" },
  { label: "Multi-city transfer", href: "/long-journeys" },
  { label: "Hourly driver", href: "/hourly-driver" },
  { label: "Meet & Greet (BKK & DMK)", href: "/meet-and-greet" },
  { label: "Airport pickup guide", href: "/airport-pickup-instructions" },
  { label: "Our fleet", href: "/fleet" },
  { label: "Airport VIP Fast Track", href: "/airport-vip-fast-track" },
  { label: "Cruise port transfers", href: "/cruise-port-transfers" },
  { label: "Island ferry piers", href: "/island-ferry-transfers" },
  { label: "Golf transfers", href: "/golf-transfers" },
  { label: "Family & car seat transfers", href: "/family-car-seat-transfers" },
  { label: "Group minivan transfers", href: "/group-van-transfers" },
  { label: "Gift cards", href: "/gift-cards" },
];

const BUSINESS_AND_PARTNERS_LINKS: readonly HtmlSitemapLink[] = [
  { label: "Become our partner", href: "/partners" },
  { label: "Travel agencies", href: "/agencies" },
  { label: "Corporate travel", href: "/corporate" },
  { label: "Events & groups", href: "/events" },
  { label: "For hotels", href: "/hotels" },
  { label: "Villas & Airbnb", href: "/vacation-rentals" },
  { label: "Travel creators", href: "/creators" },
  { label: "B2B API & widget", href: "/developers" },
  { label: "Drive with Waydidi", href: "/drivers" },
];

const COMPANY_AND_POLICIES_LINKS: readonly HtmlSitemapLink[] = [
  { label: "About us", href: "/about" },
  { label: "Contact", href: "/contact" },
  { label: "Help centre", href: "/help" },
  { label: "Frequently asked questions", href: "/faq" },
  { label: "Manage booking", href: "/booking/manage" },
  { label: "Verified reviews", href: "/reviews" },
  { label: "Green fleet & sustainability", href: "/sustainability" },
  { label: "Press", href: "/press" },
  { label: "Careers", href: "/careers" },
  { label: "Luggage policy", href: "/luggage-policy" },
  { label: "Safety & driver standards", href: "/safety-driver-standards" },
  { label: "Refund & Cancellation policy", href: "/refund-policy" },
  { label: "Terms of Use", href: "/terms" },
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Data deletion", href: "/data-deletion" },
];

/** Returns true only for safe, relative, non-private public sitemap paths. */
export function isAllowedPublicSitemapHref(href: string): boolean {
  if (typeof href !== "string") return false;
  const trimmed = href.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return false;
  if (/[\s\\?#]/.test(trimmed) || trimmed.includes("..")) return false;
  const normalized = trimmed.length > 1 ? trimmed.replace(/\/+$/, "") : trimmed;
  const lower = normalized.toLowerCase();
  for (const prefix of FORBIDDEN_PATH_PREFIXES) {
    if (lower === prefix || lower.startsWith(`${prefix}/`)) return false;
  }
  return true;
}

function safeSlug(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes("/") || trimmed.includes("\\") || trimmed.includes("..") || /[\s?#]/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function buildDynamicHref(basePath: string, rawSlug: string | null | undefined): string | null {
  const slug = safeSlug(rawSlug);
  if (!slug) return null;
  const href = `${basePath}/${slug}`;
  return isAllowedPublicSitemapHref(href) ? href : null;
}

/**
 * Pure builder producing Waydidi's HTML sitemap sections from already-loaded data.
 * Deduplicates by `href` across all sections, enforces private-route exclusions, and fails closed
 * on conditional sections (`transfer-routes`, `day-trips`) when their backing lists are empty.
 */
export function buildHtmlSitemapSections(input: HtmlSitemapInput = {}): HtmlSitemapSection[] {
  const seenHrefs = new Set<string>();

  const filterLinks = (candidates: readonly HtmlSitemapLink[]): HtmlSitemapLink[] => {
    const out: HtmlSitemapLink[] = [];
    for (const item of candidates) {
      const label = item.label.trim();
      const href = item.href.trim();
      if (!label || !isAllowedPublicSitemapHref(href) || seenHrefs.has(href)) continue;
      seenHrefs.add(href);
      out.push({ label, href });
    }
    return out;
  };

  const sections: HtmlSitemapSection[] = [];
  const pushSection = (id: string, title: string, description: string, candidates: readonly HtmlSitemapLink[]) => {
    const links = filterLinks(candidates);
    if (links.length > 0) sections.push({ id, title, description, links });
  };

  // 1. Services
  pushSection(
    "services",
    "Services",
    "Private door-to-door transfers, airport pickups, and flexible chauffeur services across Thailand.",
    SERVICES_LINKS,
  );

  // 2. Thailand Destinations
  pushSection(
    "destinations",
    "Thailand Destinations",
    "Explore major cities, beaches, islands, and heritage regions served by verified local drivers.",
    [
      { label: "All destinations", href: "/destinations" },
      ...destinations.flatMap((d) => {
        const href = buildDynamicHref("/destinations", d.slug);
        return href ? [{ label: d.name, href }] : [];
      }),
    ],
  );

  // 3. Thailand Airports
  pushSection(
    "airports",
    "Thailand Airports",
    "Terminal meeting guides, live flight tracking, and fixed-fare airport pickups.",
    [
      { label: "All Thailand airports", href: "/airports" },
      ...AIRPORT_GUIDES.flatMap((a) => {
        const href = buildDynamicHref("/airports", a.slug);
        return href ? [{ label: `${a.name} (${a.iata})`, href }] : [];
      }),
    ],
  );

  // 4. Transfer Routes & City Hubs (conditional — fail-closed)
  const validTransfers = (input.transfers ?? []).filter(
    (r) => Boolean(buildDynamicHref("/transfers", r.slug)) && Boolean(r.from?.name?.trim()) && Boolean(r.to?.name?.trim()),
  );
  if (validTransfers.length > 0) {
    const hubs = transferHubs(validTransfers as TransferRoute[]);
    pushSection(
      "transfer-routes",
      "Transfer Routes & City Hubs",
      "Direct intercity and airport private transfers with confirmed local pricing.",
      [
        { label: "All transfer routes", href: "/transfers" },
        ...hubs.flatMap((city) => {
          const href = buildDynamicHref("/transfers/city", city.slug);
          return href ? [{ label: `${city.name} transfers`, href }] : [];
        }),
        ...validTransfers.flatMap((r) => {
          const href = buildDynamicHref("/transfers", r.slug);
          return href ? [{ label: `${r.from.name.trim()} to ${r.to.name.trim()}`, href }] : [];
        }),
      ],
    );
  }

  // 5. Sightseeing Stops
  pushSection(
    "sightseeing-stops",
    "Sightseeing Stops",
    "Turn your private transfer into a curated journey with optional en-route stops.",
    [
      { label: "All sightseeing stops", href: "/stops" },
      ...CURATED_SIGHTSEEING_STOPS.flatMap((stop) => {
        const href = buildDynamicHref("/stops", stop.slug);
        return href ? [{ label: stop.name, href }] : [];
      }),
    ],
  );

  // 6. Private Day Trips (conditional — fail-closed)
  const validPackages = (input.packages ?? []).filter(
    (pkg) => Boolean(buildDynamicHref("/trips", pkg.slug)) && Boolean(pkg.name?.trim()),
  );
  if (validPackages.length > 0) {
    pushSection(
      "day-trips",
      "Private Day Trips",
      "Full-day, half-day, and multi-day private itineraries planned around your schedule.",
      [
        { label: "All private day trips", href: "/trips" },
        ...validPackages.flatMap((pkg) => {
          const href = buildDynamicHref("/trips", pkg.slug);
          return href ? [{ label: pkg.name.trim(), href }] : [];
        }),
      ],
    );
  }

  // 7. Travel Guides & Promotions
  const categoryLinks: HtmlSitemapLink[] = [];
  const seenCategories = new Set<string>();
  const postLinks: HtmlSitemapLink[] = [];
  for (const post of input.posts ?? []) {
    const href = buildDynamicHref("/blog", post.slug);
    const title = post.title?.trim();
    if (!href || !title) continue;
    postLinks.push({ label: title, href });
    for (const rawCategory of post.categories ?? []) {
      const catLabel = rawCategory.trim();
      const catSlug = categorySlug(catLabel);
      const catHref = buildDynamicHref("/blog/category", catSlug);
      if (!catLabel || !catHref || seenCategories.has(catHref)) continue;
      seenCategories.add(catHref);
      categoryLinks.push({ label: catLabel, href: catHref });
    }
  }
  const promotionLinks: HtmlSitemapLink[] = [];
  for (const promo of input.promotions ?? []) {
    const href = buildDynamicHref("/promotions", promo.slug);
    const title = promo.title?.trim();
    if (!href || !title) continue;
    promotionLinks.push({ label: title, href });
  }
  pushSection(
    "guides-and-promotions",
    "Travel Guides & Promotions",
    "Local Thailand transport guides, route tips, and active seasonal offers.",
    [
      { label: "All travel guides", href: "/blog" },
      ...categoryLinks,
      ...postLinks,
      { label: "Promotions & deals", href: "/promotions" },
      ...promotionLinks,
    ],
  );

  // 8. Business & Partners
  pushSection(
    "business-and-partners",
    "Business & Partners",
    "Dedicated transfer programs for hotels, agencies, corporate teams, creators, and drivers.",
    BUSINESS_AND_PARTNERS_LINKS,
  );

  // 9. Company, Help & Policies
  pushSection(
    "company-and-policies",
    "Company, Help & Policies",
    "Customer support, verified traveler reviews, company information, and legal policies.",
    COMPANY_AND_POLICIES_LINKS,
  );

  return sections;
}

/**
 * Loads live published data from D1 and builds the HTML sitemap sections.
 * Wraps every D1 read in `.catch(() => [])` so a database error never crashes `/sitemap`.
 */
export async function loadHtmlSitemapSections(): Promise<HtmlSitemapSection[]> {
  const [
    { publishedTransferRoutes },
    { listPackages },
    { publishedPostSummaries },
    { publishedPromotionPages },
  ] = await Promise.all([
    import("@/lib/transfer-routes-server"),
    import("@/lib/packages"),
    import("@/lib/blog-store"),
    import("@/lib/promotion-pages"),
  ]);

  const [transfers, packages, posts, promotions] = await Promise.all([
    publishedTransferRoutes().catch(() => []),
    listPackages({ publishedOnly: true }).catch(() => []),
    publishedPostSummaries().catch(() => []),
    publishedPromotionPages().catch(() => []),
  ]);

  return buildHtmlSitemapSections({ transfers, packages, posts, promotions });
}
