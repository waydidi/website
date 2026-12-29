import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd, SHARE_IMAGE, blogIndexSchemas } from "@/components/seo";
import { PublicFooter } from "@/components/public-footer";
import { BlogHeader } from "@/components/blog/blog-header";
import { LatestList } from "@/components/blog/latest-list";
import { BlogCtaBand } from "@/components/blog/blog-cta-band";
import {
  categoryLabel,
  categorySlug,
  POPULAR_PLACES,
  readingMinutes,
} from "@/lib/blog-posts";
import { publishedPosts } from "@/lib/blog-store";
import { SITE_URL } from "@/lib/public-content";

export const metadata: Metadata = {
  title: "Travel guides for Thailand | Waydidi blog",
  description:
    "Getting there, airport tips, day trips and itineraries across Thailand, from the Waydidi private transfer team.",
  alternates: { canonical: `${SITE_URL}/blog` },
  openGraph: {
    title: "Waydidi travel guides",
    description: "Tips and inspiration for travelling around Thailand by private car.",
    url: `${SITE_URL}/blog`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

export const dynamic = "force-dynamic";

export default async function BlogHome({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const initialQuery = (await searchParams).q?.trim() ?? "";
  const posts = await publishedPosts();
  const byDate = [...posts].sort((a, b) => b.date.localeCompare(a.date));
  const popular = posts
    .filter((p) => p.popular)
    .sort((a, b) => a.popular! - b.popular!)
    .slice(0, 6);

  const topicCounts = [...new Set(posts.flatMap((p) => p.categories.map(categoryLabel)))].map(
    (label) => ({
      label,
      slug: categorySlug(label),
      count: posts.filter((p) => p.categories.some((c) => categoryLabel(c) === label)).length,
    }),
  );

  return (
    <main className="font-home min-h-screen bg-white text-[#111827]">
      <JsonLd data={blogIndexSchemas(byDate)} />
      <BlogHeader isIndex />

      <LatestList posts={byDate} initial={6} filters initialQuery={initialQuery} />

      {/* Compact discovery strip: Most-Read Guides + Browse Topics + Popular Destinations */}
      <section
        aria-label="Explore Thailand travel guides and destinations"
        className="border-t border-[#ECEEF2] bg-[#F8F9FB] py-10 sm:py-14"
      >
        <div className="mx-auto grid max-w-[1180px] gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
          {popular.length > 0 && (
            <div className="lg:col-span-7">
              <h2 className="text-[20px] font-bold tracking-[-0.02em] text-[#111827] sm:text-[22px]">
                Most-Read Guides
              </h2>
              <ol className="mt-4 grid gap-x-8 sm:grid-cols-2">
                {popular.map((post, index) => (
                  <li
                    key={post.slug}
                    className="border-b border-[#E5E7EB]/90 py-3.5 last:border-b-0 sm:last:border-b"
                  >
                    <Link
                      href={`/blog/${post.slug}`}
                      className="group flex items-start gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                    >
                      <span className="mt-0.5 w-6 shrink-0 text-[13px] font-semibold tabular-nums text-brand-deep">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="min-w-0">
                        <span className="line-clamp-2 block text-[15px] font-semibold leading-snug text-[#111827] transition-colors group-hover:text-brand-deep">
                          {post.title}
                        </span>
                        <span className="mt-1 block text-[12.5px] text-[#6B7280]">
                          {post.categories[0] ? categoryLabel(post.categories[0]) : "Guide"} ·{" "}
                          {readingMinutes(post)} min read
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className={popular.length > 0 ? "space-y-8 lg:col-span-5" : "space-y-8 lg:col-span-12"}>
            {topicCounts.length > 0 && (
              <div>
                <h2 className="text-[18px] font-bold tracking-[-0.015em] text-[#111827]">
                  Browse Topics
                </h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {topicCounts.map((topic) => (
                    <li key={topic.slug}>
                      <Link
                        href={`/blog/category/${topic.slug}`}
                        className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-[13.5px] font-medium text-[#374151] transition hover:border-brand hover:bg-[#FFF6EB] hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                      >
                        <span>{topic.label}</span>
                        <span className="text-[12px] tabular-nums text-[#6B7280]">
                          {topic.count}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <h2 className="text-[18px] font-bold tracking-[-0.015em] text-[#111827]">
                Popular Destinations in Thailand
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {POPULAR_PLACES.map((place) => (
                  <li key={place.href}>
                    <Link
                      href={place.href}
                      className="inline-flex min-h-10 items-center rounded-full border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-[13.5px] font-medium text-[#374151] transition hover:border-brand hover:bg-[#FFF6EB] hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                    >
                      {place.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <BlogCtaBand />
      <PublicFooter />
    </main>
  );
}
