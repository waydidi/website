import type { MetadataRoute } from "next";
import { env } from "cloudflare:workers";
import { publishedTransferRoutes } from "@/lib/transfer-routes-server";
import { destinations, publicPages, SITE_URL } from "@/lib/public-content";
import { publishedPostSummaries } from "@/lib/blog-store";
import { categorySlug } from "@/lib/blog-posts";
import { listPackages } from "@/lib/packages";
import { sitemapEntries } from "@/lib/sitemap-entries";
import { activePublicLanguages, languageAlternates, languagePath } from "@/lib/language-urls";
import { transferHubs } from "@/lib/transfer-routes";
import { publishedPromotionPages } from "@/lib/promotion-pages";
import { AIRPORT_SLUGS } from "@/lib/seo-landing-data";
import { CURATED_SIGHTSEEING_STOPS } from "@/lib/sightseeing-stops-public";

type SitemapEntry = MetadataRoute.Sitemap[number];

const PUBLIC_LANDING_ENTRIES: readonly {
  path: string;
  changeFrequency: SitemapEntry["changeFrequency"];
  priority: number;
}[] = [
  // Track 1: Verified Reviews Hub
  { path: "/reviews", changeFrequency: "weekly", priority: 0.8 },
  // Track 3: Fleet, Airports, Ports, Island Ferries & Golf
  { path: "/fleet", changeFrequency: "monthly", priority: 0.8 },
  { path: "/airports", changeFrequency: "monthly", priority: 0.85 },
  { path: "/cruise-port-transfers", changeFrequency: "monthly", priority: 0.8 },
  { path: "/island-ferry-transfers", changeFrequency: "monthly", priority: 0.8 },
  { path: "/golf-transfers", changeFrequency: "monthly", priority: 0.8 },
  { path: "/family-car-seat-transfers", changeFrequency: "monthly", priority: 0.8 },
  { path: "/group-van-transfers", changeFrequency: "monthly", priority: 0.8 },
  // Track 4: Corporate & Event Fleets
  { path: "/corporate", changeFrequency: "monthly", priority: 0.75 },
  { path: "/events", changeFrequency: "monthly", priority: 0.75 },
  // Track 5: Airport VIP Fast Track & Sightseeing Stops
  { path: "/airport-vip-fast-track", changeFrequency: "monthly", priority: 0.8 },
  { path: "/stops", changeFrequency: "weekly", priority: 0.8 },
  // Track 6: Partner Ecosystem, Gift Cards & Brand Trust
  { path: "/hotels", changeFrequency: "monthly", priority: 0.7 },
  { path: "/vacation-rentals", changeFrequency: "monthly", priority: 0.7 },
  { path: "/creators", changeFrequency: "monthly", priority: 0.65 },
  { path: "/developers", changeFrequency: "monthly", priority: 0.65 },
  { path: "/gift-cards", changeFrequency: "monthly", priority: 0.7 },
  { path: "/sustainability", changeFrequency: "monthly", priority: 0.6 },
  { path: "/press", changeFrequency: "monthly", priority: 0.5 },
  { path: "/careers", changeFrequency: "monthly", priority: 0.5 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, packages, promotions] = await Promise.all([
    publishedPostSummaries(),
    // A package or promotion problem must not take the whole sitemap down.
    listPackages({ publishedOnly: true }).catch(() => []),
    publishedPromotionPages().catch(() => []),
  ]);
  const transfers = await publishedTransferRoutes();
  const envRecord = env as unknown as Record<string, unknown>;
  const languageUrls = envRecord.PUBLIC_LANGUAGE_URLS === "1";
  const activeLangs = activePublicLanguages(String(envRecord.PUBLIC_LANGUAGE_CODES ?? ""));
  const transferUpdatedBySlug = Object.fromEntries(
    transfers.flatMap((r) => (r.updatedAt ? [[r.slug, r.updatedAt]] : [])),
  );

  const extraEntries: MetadataRoute.Sitemap = [
    ...PUBLIC_LANDING_ENTRIES.map((item) => ({
      url: `${SITE_URL}${item.path}`,
      changeFrequency: item.changeFrequency,
      priority: item.priority,
    })),
    ...AIRPORT_SLUGS.map((slug) => ({
      url: `${SITE_URL}/airports/${slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    ...CURATED_SIGHTSEEING_STOPS.map((stop) => ({
      url: `${SITE_URL}/stops/${stop.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.75,
    })),
    { url: `${SITE_URL}/promotions`, changeFrequency: "weekly", priority: 0.7 },
    ...promotions.map((p) => ({
      url: `${SITE_URL}/promotions/${p.slug}`,
      lastModified: p.updated_at,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];

  const localizedExtraEntries: MetadataRoute.Sitemap = languageUrls
    ? extraEntries.flatMap((entry) => {
        const path = new URL(entry.url).pathname;
        const alternates = { languages: languageAlternates(path, SITE_URL, activeLangs) };
        return activeLangs.map((code) => ({
          ...entry,
          url: SITE_URL + languagePath(path, code),
          alternates,
        }));
      })
    : extraEntries;

  const rawEntries: MetadataRoute.Sitemap = [
    ...sitemapEntries({
      siteUrl: SITE_URL,
      transferSlugs: transfers.map((r) => r.slug),
      transferUpdatedBySlug,
      transferCitySlugs: transferHubs(transfers).map((c) => c.slug),
      languageUrls,
      activeLangs,
      pageSlugs: publicPages.map((p) => p.slug),
      destinationSlugs: destinations.map((d) => d.slug),
      posts,
      packages,
      categorySlug,
    }),
    ...localizedExtraEntries,
  ];

  // Deduplicate cleanly by URL (preserving first occurrence).
  const seen = new Set<string>();
  return rawEntries.filter((entry) => {
    if (seen.has(entry.url)) return false;
    seen.add(entry.url);
    return true;
  });
}
