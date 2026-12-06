import type { MetadataRoute } from "next";
import { env } from "cloudflare:workers";
import { publishedTransferRoutes } from "@/lib/transfer-routes-server";
import { destinations, publicPages, SITE_URL } from "@/lib/public-content";
import { publishedPosts } from "@/lib/blog-store";
import { categorySlug } from "@/lib/blog-posts";
import { listPackages } from "@/lib/packages";
import { sitemapEntries } from "@/lib/sitemap-entries";
import { transferHubs } from "@/lib/transfer-routes";
import { publishedPromotionPages } from "@/lib/promotion-pages";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, packages, promotions] = await Promise.all([
    publishedPosts(),
    // A package or promotion problem must not take the whole sitemap down.
    listPackages({ publishedOnly: true }).catch(() => []),
    publishedPromotionPages().catch(() => []),
  ]);
  const transfers = await publishedTransferRoutes();
  return [
    ...sitemapEntries({
      siteUrl: SITE_URL,
      transferSlugs: transfers.map((r) => r.slug),
      transferCitySlugs: transferHubs(transfers).map((c) => c.slug),
      languageUrls: (env as unknown as Record<string, unknown>).PUBLIC_LANGUAGE_URLS === "1",
      pageSlugs: publicPages.map((p) => p.slug),
      destinationSlugs: destinations.map((d) => d.slug),
      posts,
      packages,
      categorySlug,
    }),
    { url: `${SITE_URL}/promotions`, changeFrequency: "weekly", priority: 0.7 },
    ...promotions.map((p) => ({
      url: `${SITE_URL}/promotions/${p.slug}`,
      lastModified: p.updated_at,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
