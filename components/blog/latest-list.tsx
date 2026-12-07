"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { categoryLabel, type BlogPost } from "@/lib/blog-posts";
import { BlogPostCard } from "./blog-post-card";

const FEATURED_KEY = "__featured__";
const PAGE_STEP = 6;

export function LatestList({
  posts,
  initial = 6,
  filters = false,
  initialQuery = "",
  showSearch = false,
  sectionHeading = "Latest Posts",
}: {
  posts: BlogPost[];
  initial?: number;
  /** When true (on /blog), renders the centered editorial hero header, category filter pills, and search bar. */
  filters?: boolean;
  /** Initial search query from URL `?q=...`. */
  initialQuery?: string;
  /** Shows a compact search bar on category archive pages without the full hero. */
  showSearch?: boolean;
  sectionHeading?: string;
}) {
  const [shown, setShown] = useState(initial);
  const [query, setQuery] = useState(initialQuery);
  const [selected, setSelected] = useState<string | null>(null);

  const hasFeatured = useMemo(() => posts.some((p) => p.featured), [posts]);
  const categories = useMemo(
    () => [...new Set(posts.flatMap((p) => p.categories.map(categoryLabel)))],
    [posts],
  );

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = useMemo(
    () =>
      posts.filter((post) => {
        if (selected === FEATURED_KEY && !post.featured) return false;
        if (
          selected &&
          selected !== FEATURED_KEY &&
          !post.categories.some((c) => categoryLabel(c) === selected)
        ) {
          return false;
        }
        if (!words.length) return true;
        const haystack = `${post.title} ${post.excerpt} ${post.categories
          .map(categoryLabel)
          .join(" ")}`.toLowerCase();
        return words.every((word) => haystack.includes(word));
      }),
    [posts, selected, words],
  );

  const isFiltering = Boolean(words.length || selected);
  const visible = isFiltering ? filtered : filtered.slice(0, shown);

  const activeHeading = words.length
    ? `Search results (${filtered.length})`
    : selected === FEATURED_KEY
      ? "Featured Guides"
      : selected
        ? selected
        : sectionHeading;

  const pillClass = (active: boolean) =>
    `inline-flex h-9 shrink-0 cursor-pointer items-center rounded-full border px-3.5 text-[13.5px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep sm:px-4 ${
      active
        ? "border-[#111827] bg-[#111827] font-semibold text-white"
        : "border-[#E5E7EB] bg-white font-medium text-[#374151] hover:border-[#D1D5DB] hover:bg-[#F9FAFB]"
    }`;

  function clearFilters() {
    setQuery("");
    setSelected(null);
    setShown(initial);
  }

  return (
    <>
      {filters && (
        <section
          aria-labelledby="blog-hero-heading"
          className="overflow-x-clip border-b border-[#F1F3F5] bg-gradient-to-b from-[#F8F9FB] via-[#F8F9FB]/70 to-white"
        >
          <div className="mx-auto max-w-[860px] px-4 pb-5 pt-6 text-center sm:px-6 sm:pb-12 sm:pt-14">
            <p className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-brand-deep sm:text-[12px]">
              Waydidi Journal
            </p>
            <h1
              id="blog-hero-heading"
              className="mt-1.5 text-[28px] font-bold leading-[1.15] tracking-[-0.025em] text-[#111827] sm:mt-2 sm:text-[44px] sm:leading-[1.1] sm:tracking-[-0.03em]"
            >
              Travel Guides &amp; Tips
            </h1>
            <p className="mx-auto mt-2 max-w-[580px] text-[14.5px] leading-[1.5] text-[#6B7280] sm:mt-3.5 sm:text-[16px] sm:leading-[1.6]">
              Practical airport arrival tips, private transfer comparisons, and Thailand route
              guides from the Waydidi team.
            </p>

            {/* Mobile: search above single-row horizontal pills. Desktop: centered pills above compact search. */}
            <div className="mt-4 flex flex-col-reverse gap-3 sm:mt-7 sm:flex-col sm:gap-4">
              <div
                role="group"
                aria-label="Filter travel guides by topic"
                className="scrollbar-none -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:justify-center sm:overflow-visible sm:px-0 sm:pb-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    setShown(initial);
                  }}
                  aria-pressed={selected === null}
                  className={pillClass(selected === null)}
                >
                  All
                </button>
                {hasFeatured && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelected((cur) => (cur === FEATURED_KEY ? null : FEATURED_KEY))
                    }
                    aria-pressed={selected === FEATURED_KEY}
                    className={pillClass(selected === FEATURED_KEY)}
                  >
                    Featured
                  </button>
                )}
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelected((cur) => (cur === cat ? null : cat))}
                    aria-pressed={selected === cat}
                    className={pillClass(selected === cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="mx-auto w-full max-w-[440px]">
                <label className="relative block">
                  <span className="sr-only">Search travel guides</span>
                  <Search
                    size={17}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]"
                    aria-hidden="true"
                  />
                  <input
                    id="blog-search-input"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search guides, e.g. Pattaya, airport, ferry"
                    className="h-11 w-full rounded-full border border-[#E5E7EB] bg-white pl-10 pr-10 text-[16px] text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.04)] outline-none transition placeholder:text-[#9CA3AF] focus:border-brand focus:ring-2 focus:ring-brand/20 sm:text-[14.5px]"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-[#6B7280] hover:bg-slate-100 hover:text-[#111827]"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  )}
                </label>
              </div>
            </div>
          </div>
        </section>
      )}

      <section
        aria-labelledby="latest-posts-heading"
        className={`mx-auto max-w-[1180px] px-4 sm:px-6 lg:px-8 ${
          filters ? "pb-12 pt-6 sm:pb-16 sm:pt-12" : "pb-12 pt-8 sm:pb-16 sm:pt-12"
        }`}
      >
        {!filters && showSearch && (
          <div className="mb-7 max-w-[440px]">
            <label className="relative block">
              <span className="sr-only">Search guides in this topic</span>
              <Search
                size={17}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter guides in this topic…"
                className="h-11 w-full rounded-full border border-[#E5E7EB] bg-white pl-10 pr-10 text-[16px] text-[#111827] shadow-[0_1px_2px_rgba(16,24,40,0.04)] outline-none transition placeholder:text-[#9CA3AF] focus:border-brand focus:ring-2 focus:ring-brand/20 sm:text-[14.5px]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-[#6B7280] hover:bg-slate-100"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="latest-posts-heading"
            className="text-[21px] font-bold tracking-[-0.02em] text-[#111827] sm:text-[24px]"
          >
            {activeHeading}
          </h2>
          <div className="flex items-center gap-3">
            {isFiltering && (
              <button
                type="button"
                onClick={clearFilters}
                className="cursor-pointer rounded-full px-3 py-1.5 text-[13.5px] font-semibold text-brand-deep transition hover:bg-[#FFF6EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
              >
                Clear filters
              </button>
            )}
            <span className="text-[13.5px] tabular-nums text-[#6B7280] sm:text-[14px]">
              {filtered.length} {filtered.length === 1 ? "guide" : "guides"}
            </span>
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-[#E5E7EB] bg-[#F8F9FB] px-6 py-10 text-center">
            <p className="text-[16px] font-semibold text-[#111827]">No guides match that yet</p>
            <p className="mt-1.5 text-[14.5px] text-[#6B7280]">
              Try another destination keyword or switch back to all topics.
            </p>
            {isFiltering && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-4 inline-flex h-10 cursor-pointer items-center rounded-full bg-brand px-5 text-[14px] font-bold text-ink transition hover:bg-brand-hover"
              >
                Show all guides
              </button>
            )}
          </div>
        ) : (
          <ul className="mt-5 grid grid-cols-1 gap-5 sm:mt-7 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
            {visible.map((post) => (
              <li key={post.slug}>
                <BlogPostCard post={post} />
              </li>
            ))}
          </ul>
        )}

        {!isFiltering && shown < filtered.length && (
          <div className="mt-8 flex justify-center sm:mt-10">
            <button
              type="button"
              onClick={() => setShown((count) => Math.min(filtered.length, count + PAGE_STEP))}
              className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[#D1D5DB] bg-white px-6 text-[14.5px] font-semibold text-[#111827] transition hover:border-[#111827] hover:bg-[#F9FAFB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep sm:h-11 sm:w-auto"
            >
              Load more guides
            </button>
          </div>
        )}
      </section>
    </>
  );
}
