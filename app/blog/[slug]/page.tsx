import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ArrowRight, Check, ChevronDown, ChevronRight, Lightbulb, List } from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { BlogHeader } from "@/components/blog/blog-header";
import { BlogCover, formatBlogDate } from "@/components/blog/blog-cover";
import { AuthorChip, BlogPostCard } from "@/components/blog/blog-post-card";
import { BlogCtaBand } from "@/components/blog/blog-cta-band";
import {
  categoryLabel,
  categorySlug,
  isSafeBlogImageUrl,
  postBlocks,
  postHeadings,
  readingMinutes,
  routeHref,
  safeJsonLd,
  selectRelatedPosts,
  type BlogPost,
} from "@/lib/blog-posts";
import { publishedPost, publishedPosts, renamedSlug } from "@/lib/blog-store";
import { plainText, RichText } from "@/components/blog/rich-text";
import { ShareButtons } from "@/components/blog/share-buttons";
import { ArticleBar } from "@/components/blog/article-bar";
import { getWaydidiAdmin } from "@/lib/admin";
import { SITE_URL } from "@/lib/public-content";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";

export const dynamic = "force-dynamic";

const absolute = (src: string) =>
  /^https?:\/\//.test(src) ? src : `${SITE_URL}${src.startsWith("/") ? "" : "/"}${src}`;

const CATEGORY_PILL_TONES = [
  "border-[#F5C28B] bg-[#FFF6EB] text-brand-deep",
  "border-[#BAE6FD] bg-[#F0F9FF] text-[#0369A1]",
  "border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]",
  "border-[#E5E7EB] bg-[#F9FAFB] text-[#374151]",
] as const;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const post = await publishedPost((await params).slug);
  if (!post) return { title: "Guide not found | Waydidi" };
  const safePhoto = isSafeBlogImageUrl(post.cover.photo) ? post.cover.photo : null;
  const ogImage = absolute(safePhoto || "/waydidi-logo.png");
  return {
    title: `${post.seoTitle || post.title} | Waydidi`,
    description: post.seoDescription || post.excerpt,
    alternates: { canonical: `${SITE_URL}/blog/${post.slug}` },
    openGraph: {
      title: post.title,
      description: post.excerpt,
      url: `${SITE_URL}/blog/${post.slug}`,
      type: "article",
      publishedTime: post.date,
      modifiedTime: post.updated,
      images: [ogImage],
    },
    twitter: {
      card: safePhoto ? "summary_large_image" : "summary",
      title: post.title,
      description: post.excerpt,
      images: [ogImage],
    },
  };
}

function BookingCard({ post }: { post: BlogPost }) {
  if (!post.route) return null;
  const hourly = post.route.service === "hourly";
  return (
    <aside
      className="my-8 rounded-2xl border border-[#FFD8AE] bg-[#FFF6EB] p-5 sm:my-9 sm:p-7"
      aria-label="Book this ride"
    >
      <p className="text-[12px] font-bold uppercase tracking-[0.09em] text-brand-deep">
        {hourly ? "Private driver by the hour" : "Private transfer"}
      </p>
      <p className="mt-1.5 text-[20px] font-bold tracking-[-0.015em] text-[#111827] sm:text-[22px]">
        {post.route.label}
      </p>
      <ul className="mt-3.5 grid gap-2 text-[15px] text-[#374151]">
        {[
          "Fixed price, agreed before you book",
          `Free cancellation up to ${FULL_REFUND_HOURS} hours before pickup`,
          "Meet & Greet with your name sign",
        ].map((line) => (
          <li key={line} className="flex items-start gap-2.5">
            <Check size={17} className="mt-0.5 shrink-0 text-[#047857]" aria-hidden="true" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
      <Link
        href={routeHref(post.route, post.slug)}
        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand px-7 text-[15.5px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 sm:w-auto"
      >
        <span>See prices</span>
        <ArrowRight size={18} aria-hidden="true" />
      </Link>
    </aside>
  );
}

export default async function BlogArticle({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  // Drafts and scheduled posts are visible to signed-in admins with ?preview=1.
  const preview =
    (await searchParams).preview === "1" && Boolean(await getWaydidiAdmin().catch(() => null));
  const slug = (await params).slug;
  const post = await publishedPost(slug, preview);
  if (!post) {
    const moved = await renamedSlug(slug);
    if (moved) permanentRedirect(`/blog/${moved}`);
    notFound();
  }

  const allPosts = await publishedPosts();
  const related = selectRelatedPosts(post, allPosts, 3);
  const blocks = postBlocks(post);
  const url = `${SITE_URL}/blog/${post.slug}`;
  const headings = postHeadings(blocks);
  const headingIds = new Map(headings.map((h) => [h.index, h.id]));
  const firstCategory = post.categories[0];
  const minutes = readingMinutes(post);
  const safeCoverPhoto = isSafeBlogImageUrl(post.cover.photo) ? post.cover.photo : null;
  const hasArticleBar = Boolean(headings.length || post.route);

  const publisher = {
    "@type": "Organization",
    name: "Waydidi",
    url: SITE_URL,
    logo: { "@type": "ImageObject", url: absolute("/waydidi-logo.png") },
  };
  const faqs = blocks.flatMap((b) => (b.type === "faq" ? b.items : []));
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: post.title,
      description: post.excerpt,
      image: [absolute(safeCoverPhoto || "/waydidi-logo.png")],
      datePublished: post.date,
      dateModified: post.updated && post.updated > post.date ? post.updated : post.date,
      author: {
        "@type": "Organization",
        name: post.author || "Waydidi team",
        url: `${SITE_URL}/blog`,
      },
      publisher,
      mainEntityOfPage: url,
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Travel guides", item: `${SITE_URL}/blog` },
        { "@type": "ListItem", position: 3, name: post.title, item: url },
      ],
    },
    ...(faqs.length
      ? [
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faqs.map((f) => ({
              "@type": "Question",
              name: f.q,
              acceptedAnswer: { "@type": "Answer", text: plainText(f.a) },
            })),
          },
        ]
      : []),
  ];

  return (
    <main className="font-home min-h-screen bg-white text-[#111827]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />
      <BlogHeader />

      {preview && (
        <p className="bg-sky-600 px-5 py-2 text-center text-sm font-semibold text-white">
          Preview — only admins can see this until it&apos;s published.
        </p>
      )}

      {/* Centered Editorial Article Header */}
      <header className="bg-gradient-to-b from-[#F8F9FB] to-white pb-5 pt-5 sm:pb-8 sm:pt-8">
        <div className="mx-auto max-w-[780px] px-4 text-center sm:px-6">
          <nav aria-label="Breadcrumb">
            <ol className="flex flex-wrap items-center justify-center gap-1 text-[13px] text-[#6B7280]">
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
              {firstCategory && (
                <>
                  <li aria-hidden="true">
                    <ChevronRight size={14} />
                  </li>
                  <li className="truncate">
                    <Link
                      href={`/blog/category/${categorySlug(firstCategory)}`}
                      className="transition hover:text-[#111827]"
                    >
                      {categoryLabel(firstCategory)}
                    </Link>
                  </li>
                </>
              )}
            </ol>
          </nav>

          <p className="mt-3 text-[13px] font-semibold text-brand-deep sm:mt-6 sm:text-[13.5px]">
            {post.date ? `Published ${formatBlogDate(post.date)}` : "Draft"} · {minutes} min read
            {post.updated && post.date && post.updated > post.date
              ? ` · Updated ${formatBlogDate(post.updated)}`
              : ""}
          </p>

          <h1 className="mt-2 text-[27px] font-bold leading-[1.18] tracking-[-0.025em] text-[#111827] sm:mt-3 sm:text-[42px] sm:leading-[1.14] sm:tracking-[-0.03em]">
            {post.title}
          </h1>

          {post.excerpt && (
            <p className="mx-auto mt-3 max-w-[660px] text-[15.5px] leading-[1.6] text-[#4B5563] sm:mt-4 sm:text-[18px] sm:leading-[1.65]">
              {post.excerpt}
            </p>
          )}

          {post.categories.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 sm:mt-5 sm:gap-2">
              {post.categories.map((c, index) => (
                <Link
                  key={c}
                  href={`/blog/category/${categorySlug(c)}`}
                  className={`rounded-full border px-3.5 py-1 text-[12.5px] font-semibold transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                    CATEGORY_PILL_TONES[Math.min(index, CATEGORY_PILL_TONES.length - 1)]
                  }`}
                >
                  {categoryLabel(c)}
                </Link>
              ))}
            </div>
          )}

          <div className="mt-4 flex justify-center sm:mt-5">
            <AuthorChip
              author={post.author}
              role="Thailand Private Transfers"
              size="md"
              showRoleOnMobile
            />
          </div>
        </div>
      </header>

      {/* Wide Rounded Hero Cover */}
      <div className="mx-auto mt-1 max-w-[960px] px-4 sm:mt-2 sm:px-6">
        <div className="overflow-hidden rounded-[20px] border border-[#E5E7EB]/80 shadow-[0_12px_36px_-18px_rgba(17,24,39,0.18)] sm:rounded-[24px]">
          <BlogCover post={post} variant="hero" priority />
        </div>
      </div>

      {/* Focused Single-Column Reading Canvas */}
      <article className="mx-auto max-w-[740px] px-4 pb-10 pt-6 sm:px-6 sm:pb-14 sm:pt-10">
        {headings.length >= 3 && (
          <>
            {/* Mobile collapsible TOC (closed by default so body content starts immediately) */}
            <details className="mb-7 rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3.5 lg:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-bold text-[#111827] [&::-webkit-details-marker]:hidden">
                <span className="inline-flex items-center gap-2">
                  <List size={16} className="text-brand-deep" aria-hidden="true" />
                  <span>In this guide ({headings.length} sections)</span>
                </span>
                <ChevronDown size={17} className="shrink-0 text-[#6B7280]" aria-hidden="true" />
              </summary>
              <ol className="mt-3 grid gap-2 border-t border-[#E5E7EB] pt-3 text-[14.5px]">
                {headings.map((h, n) => (
                  <li key={h.id} className="flex gap-2">
                    <span className="w-5 shrink-0 tabular-nums text-[#9CA3AF]">{n + 1}.</span>
                    <a
                      href={`#${h.id}`}
                      className="font-medium text-[#111827] hover:text-brand-deep hover:underline"
                    >
                      {h.text}
                    </a>
                  </li>
                ))}
              </ol>
            </details>

            {/* Desktop expanded TOC */}
            <nav
              aria-labelledby="toc-heading"
              className="mb-9 hidden rounded-2xl border border-[#E5E7EB] bg-[#F9FAFB] px-6 py-5 lg:block"
            >
              <p
                id="toc-heading"
                className="text-[13px] font-bold uppercase tracking-[0.08em] text-[#6B7280]"
              >
                In this guide
              </p>
              <ol className="mt-3 grid gap-2 text-[15px]">
                {headings.map((h, n) => (
                  <li key={h.id} className="flex gap-2.5">
                    <span className="w-5 shrink-0 tabular-nums text-[#9CA3AF]">{n + 1}.</span>
                    <a
                      href={`#${h.id}`}
                      className="font-medium text-[#111827] transition hover:text-brand-deep hover:underline"
                    >
                      {h.text}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </>
        )}

        {blocks.map((block, i) => {
          switch (block.type) {
            case "heading":
              return (
                <h2
                  key={i}
                  id={headingIds.get(i)}
                  className="mb-3 mt-8 scroll-mt-20 text-[21px] font-bold leading-[1.28] tracking-[-0.02em] text-[#111827] sm:mb-3.5 sm:mt-11 sm:scroll-mt-24 sm:text-[26px] sm:leading-[1.25]"
                >
                  {block.text}
                </h2>
              );
            case "paragraph":
              return (
                <p
                  key={i}
                  className="mt-4 whitespace-pre-line text-[16px] leading-[1.75] text-[#374151] sm:text-[17px] sm:leading-[1.82]"
                >
                  <RichText text={block.text} />
                </p>
              );
            case "list":
              return (
                <ul key={i} className="mt-4 grid gap-2.5 pl-0.5">
                  {block.items.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-3 text-[15.5px] leading-[1.7] text-[#374151] sm:text-[16.5px]"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-1 grid size-5 shrink-0 place-items-center rounded-full bg-[#FFF2E2] text-brand-deep"
                      >
                        <Check size={13} strokeWidth={2.8} />
                      </span>
                      <span>
                        <RichText text={item} />
                      </span>
                    </li>
                  ))}
                </ul>
              );
            case "quote":
              return (
                <blockquote
                  key={i}
                  className="my-8 border-l-[3px] border-brand py-1 pl-5 sm:my-9 sm:pl-6"
                >
                  <p className="text-[18.5px] font-semibold leading-[1.55] tracking-[-0.01em] text-[#111827] sm:text-[20px]">
                    &ldquo;<RichText text={block.text} />&rdquo;
                  </p>
                  {block.attribution && (
                    <footer className="mt-3">
                      <AuthorChip author={block.attribution} size="sm" />
                    </footer>
                  )}
                </blockquote>
              );
            case "tip":
              return (
                <aside
                  key={i}
                  aria-label="Local tip"
                  className="my-6 flex items-start gap-3.5 rounded-2xl border border-[#D1FAE5] bg-[#F0FDF6] p-4 sm:my-7 sm:p-6"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-8 shrink-0 place-items-center rounded-xl bg-[#DCFCE7] text-[#047857]"
                  >
                    <Lightbulb size={17} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#047857]">
                      Local tip
                    </p>
                    <p className="mt-1 text-[15px] leading-[1.7] text-[#14532D] sm:text-[15.5px]">
                      <RichText text={block.text} />
                    </p>
                  </div>
                </aside>
              );
            case "image":
              return isSafeBlogImageUrl(block.src) ? (
                <figure key={i} className="my-7 sm:my-8">
                  {/* eslint-disable-next-line @next/next/no-img-element -- arbitrary verified editorial photo dimensions */}
                  <img
                    src={block.src}
                    alt={block.alt}
                    loading="lazy"
                    className="w-full rounded-2xl border border-[#E5E7EB] object-cover"
                  />
                  {block.caption && (
                    <figcaption className="mt-2.5 text-center text-[13.5px] text-[#6B7280]">
                      {block.caption}
                    </figcaption>
                  )}
                </figure>
              ) : null;
            case "faq":
              return (
                <section key={i} className="mt-10 sm:mt-11" aria-label="Frequently asked questions">
                  <h2 className="mb-4 text-[21px] font-bold tracking-[-0.02em] text-[#111827] sm:text-[24px]">
                    Frequently asked questions
                  </h2>
                  <div className="divide-y divide-[#E5E7EB] overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white">
                    {block.items.map((f) => (
                      <details key={f.q} className="group px-4 py-3.5 sm:px-5 sm:py-4">
                        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-[15.5px] font-semibold text-[#111827] [&::-webkit-details-marker]:hidden sm:text-[16px]">
                          <span>{f.q}</span>
                          <ChevronDown
                            size={18}
                            className="shrink-0 text-[#6B7280] transition group-open:rotate-180"
                            aria-hidden="true"
                          />
                        </summary>
                        <p className="mt-2 whitespace-pre-line pb-1 text-[15px] leading-[1.7] text-[#4B5563] sm:text-[15.5px]">
                          <RichText text={f.a} />
                        </p>
                      </details>
                    ))}
                  </div>
                </section>
              );
            case "booking":
              return <BookingCard key={i} post={post} />;
          }
        })}

        {/* Article End Author & Share Card */}
        <div className="mt-10 border-t border-[#E5E7EB] pt-7 sm:mt-12 sm:pt-8">
          <div className="flex flex-col gap-4 rounded-2xl border border-[#E5E7EB] bg-[#F8F9FB] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="min-w-0">
              <p className="mb-1.5 text-[11.5px] font-bold uppercase tracking-[0.08em] text-[#6B7280]">
                Written by
              </p>
              <AuthorChip author={post.author} size="lg" />
              <p className="mt-0.5 pl-[50px] text-[12.5px] text-[#6B7280]">
                Private transfers &amp; Thailand travel guides
              </p>
            </div>
            <ShareButtons url={url} title={post.title} />
          </div>
        </div>
      </article>

      <ArticleBar
        headings={headings.map(({ id, text }) => ({ id, text }))}
        bookHref={post.route ? routeHref(post.route, post.slug) : undefined}
      />

      {/* Bottom 3-Column Latest Articles */}
      {related.length > 0 && (
        <section
          aria-labelledby="related-heading"
          className="border-t border-[#E5E7EB] bg-[#F8F9FB]/70 py-12 sm:py-16"
        >
          <div className="mx-auto max-w-[1180px] px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <span className="inline-block rounded-full bg-[#FFF2E2] px-3 py-1 text-[12px] font-semibold text-brand-deep">
                  Keep reading
                </span>
                <h2
                  id="related-heading"
                  className="mt-2.5 text-[24px] font-bold tracking-[-0.02em] text-[#111827] sm:text-[28px]"
                >
                  Latest Articles
                </h2>
                <p className="mt-1 text-[14.5px] text-[#6B7280] sm:text-[15.5px]">
                  More practical route guides and airport tips for Thailand.
                </p>
              </div>
              <Link
                href="/blog"
                className="hidden h-11 shrink-0 items-center gap-2 rounded-full bg-brand px-5 text-[14.5px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 sm:inline-flex"
              >
                <span>View All Posts</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>

            <ul className="mt-6 grid grid-cols-1 gap-5 sm:mt-8 sm:gap-6 md:grid-cols-3">
              {related.map((p) => (
                <li key={p.slug}>
                  <BlogPostCard post={p} showFeaturedBadge={false} />
                </li>
              ))}
            </ul>

            <Link
              href="/blog"
              className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand text-[15px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep sm:hidden"
            >
              <span>View All Posts</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section>
      )}

      <BlogCtaBand />

      <div className={hasArticleBar ? "pb-24 lg:pb-0" : undefined}>
        <PublicFooter />
      </div>
    </main>
  );
}
