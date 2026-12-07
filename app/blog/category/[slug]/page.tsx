import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { SHARE_IMAGE } from "@/components/seo";
import { PublicFooter } from "@/components/public-footer";
import { BlogHeader } from "@/components/blog/blog-header";
import { LatestList } from "@/components/blog/latest-list";
import { BlogCtaBand } from "@/components/blog/blog-cta-band";
import { categoryLabel, categorySlug, safeJsonLd, type BlogPost } from "@/lib/blog-posts";
import { publishedPosts } from "@/lib/blog-store";
import { SITE_URL } from "@/lib/public-content";

export const dynamic = "force-dynamic";

type CategoryData = {
  label: string;
  posts: BlogPost[];
  siblings: { slug: string; label: string }[];
};

async function load(slug: string): Promise<CategoryData | null> {
  const all = (await publishedPosts()).sort((a, b) => b.date.localeCompare(a.date));
  const posts = all.filter((p) => p.categories.some((c) => categorySlug(c) === slug));
  if (!posts.length) return null;

  const label = categoryLabel(posts[0].categories.find((c) => categorySlug(c) === slug)!);
  const seen = new Set<string>();
  const siblings: { slug: string; label: string }[] = [];
  for (const post of all) {
    for (const c of post.categories) {
      const s = categorySlug(c);
      if (seen.has(s)) continue;
      seen.add(s);
      siblings.push({ slug: s, label: categoryLabel(c) });
    }
  }

  return { label, posts, siblings };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const slug = (await params).slug;
  const data = await load(slug);
  if (!data) return { title: "Topic not found | Waydidi" };
  const url = `${SITE_URL}/blog/category/${slug}`;
  return {
    title: `${data.label}: Thailand travel guides | Waydidi`,
    description: `${data.posts.length} Waydidi guide${data.posts.length === 1 ? "" : "s"} on ${data.label.toLowerCase()} in Thailand, with practical tips for travelling by private car.`,
    alternates: { canonical: url },
    openGraph: {
      title: `${data.label} | Waydidi travel guides`,
      url,
      type: "website",
      images: [SHARE_IMAGE],
    },
  };
}

export default async function BlogCategory({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const slug = (await params).slug;
  const data = await load(slug);
  if (!data) notFound();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Travel guides", item: `${SITE_URL}/blog` },
      { "@type": "ListItem", position: 3, name: data.label, item: `${SITE_URL}/blog/category/${slug}` },
    ],
  };

  return (
    <main className="font-home min-h-screen bg-white text-[#111827]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <BlogHeader />

      {/* Centered Editorial Category Header */}
      <section className="overflow-x-clip border-b border-[#F1F3F5] bg-gradient-to-b from-[#F8F9FB] to-white">
        <div className="mx-auto max-w-[860px] px-4 pb-5 pt-5 text-center sm:px-6 sm:pb-11 sm:pt-10">
          <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center justify-center gap-1 text-[13px] text-[#6B7280] sm:text-[13.5px]">
              <li>
                <Link href="/" className="transition hover:text-[#111827]">
                  Home
                </Link>
              </li>
              <li aria-hidden="true">
                <ChevronRight size={14} />
              </li>
              <li>
                <Link href="/blog" className="transition hover:text-[#111827]">
                  Travel guides
                </Link>
              </li>
              <li aria-hidden="true">
                <ChevronRight size={14} />
              </li>
              <li aria-current="page" className="font-medium text-[#111827]">
                {data.label}
              </li>
            </ol>
          </nav>

          <h1 className="mt-2.5 text-[28px] font-bold leading-[1.12] tracking-[-0.03em] text-[#111827] sm:mt-3 sm:text-[40px]">
            {data.label}
          </h1>
          <p className="mx-auto mt-2 max-w-[540px] text-[14px] text-[#6B7280] sm:mt-2.5 sm:text-[15.5px]">
            {data.posts.length} practical Waydidi guide{data.posts.length === 1 ? "" : "s"} for
            travelling around Thailand by private car.
          </p>

          {/* Sibling category switcher pills */}
          <nav
            aria-label="Browse guide topics"
            className="scrollbar-none -mx-4 mt-5 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:mt-6 sm:flex-wrap sm:justify-center sm:overflow-visible sm:px-0 sm:pb-0"
          >
            <Link
              href="/blog"
              className="inline-flex h-9 shrink-0 items-center rounded-full border border-[#E5E7EB] bg-white px-4 text-[13.5px] font-medium text-[#374151] transition hover:border-[#D1D5DB] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
            >
              All guides
            </Link>
            {data.siblings.map((item) => {
              const active = item.slug === slug;
              return (
                <Link
                  key={item.slug}
                  href={`/blog/category/${item.slug}`}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex h-9 shrink-0 items-center rounded-full border px-4 text-[13.5px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                    active
                      ? "border-[#111827] bg-[#111827] font-semibold text-white"
                      : "border-[#E5E7EB] bg-white font-medium text-[#374151] hover:border-[#D1D5DB] hover:bg-[#F9FAFB]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </section>

      <LatestList
        posts={data.posts}
        initial={9}
        showSearch={data.posts.length > 6}
        sectionHeading={`${data.label} guides`}
      />

      {data.posts.length <= 3 && (
        <div className="mx-auto max-w-[1180px] px-4 pb-14 text-center sm:px-6 lg:px-8">
          <Link
            href="/blog"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-[#E5E7EB] bg-white px-5 text-[14px] font-semibold text-[#111827] transition hover:border-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to all travel guides</span>
          </Link>
        </div>
      )}

      <BlogCtaBand />
      <PublicFooter />
    </main>
  );
}
