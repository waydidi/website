import Link from "next/link";
import { WaydidiMark } from "@/components/waydidi-logo";
import { categoryLabel, readingMinutes, type BlogPost } from "@/lib/blog-posts";
import { BlogCover, formatBlogDate } from "./blog-cover";

function authorInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "W";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function AuthorChip({
  author,
  role,
  size = "sm",
  showRoleOnMobile = false,
}: {
  author?: string;
  role?: string;
  size?: "sm" | "md" | "lg";
  showRoleOnMobile?: boolean;
}) {
  const displayName = author?.trim() || "Waydidi team";
  const isWaydidiTeam = /^waydidi(\s+team|\s+editorial|\s+travel\s+desk)?$/i.test(displayName);

  const avatarSize =
    size === "lg" ? "size-10 text-[13px]" : size === "md" ? "size-8 text-[12px]" : "size-7 text-[11px]";
  const markSize = size === "lg" ? "size-5" : size === "md" ? "size-4" : "size-3.5";

  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <span
        aria-hidden="true"
        className={`grid shrink-0 place-items-center rounded-full border border-[#FFD8AE] bg-[#FFF2E2] font-bold text-brand-deep ${avatarSize}`}
      >
        {isWaydidiTeam ? <WaydidiMark className={markSize} /> : authorInitials(displayName)}
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] leading-snug">
        <span className="truncate font-semibold text-[#111827]">{displayName}</span>
        {role && (
          <span
            className={`truncate text-[12.5px] text-[#6B7280] ${
              showRoleOnMobile ? "inline" : "hidden sm:inline"
            }`}
          >
            · {role}
          </span>
        )}
      </span>
    </span>
  );
}

export function BlogPostCard({
  post,
  showFeaturedBadge = true,
}: {
  post: BlogPost;
  showFeaturedBadge?: boolean;
}) {
  const primaryCategory = post.categories[0] ? categoryLabel(post.categories[0]) : "Travel guide";
  const minutes = readingMinutes(post);

  return (
    <Link
      href={`/blog/${post.slug}`}
      className="group flex h-full flex-col rounded-2xl border border-[#E5E7EB] bg-white p-3 transition duration-200 hover:-translate-y-0.5 hover:border-[#FFD8AE] hover:shadow-[0_10px_28px_-12px_rgba(17,24,39,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep sm:p-3.5"
    >
      <div className="relative">
        <BlogCover
          post={post}
          variant="card"
          showArrow
          hideEyebrow={Boolean(showFeaturedBadge && post.featured)}
        />
        {showFeaturedBadge && post.featured && (
          <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#111827] shadow-xs backdrop-blur-sm">
            Featured
          </span>
        )}
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2 text-[12.5px] sm:mt-4">
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          <span className="truncate font-semibold text-brand-deep">{primaryCategory}</span>
          {post.date && (
            <>
              <span aria-hidden="true" className="text-[#9CA3AF]">
                ·
              </span>
              <span className="shrink-0 text-[#6B7280]">{formatBlogDate(post.date)}</span>
            </>
          )}
        </span>
        <span className="hidden shrink-0 tabular-nums text-[#6B7280] sm:inline">
          {minutes} min read
        </span>
      </div>

      <h3 className="mt-1.5 line-clamp-2 text-[18px] font-bold leading-[1.3] tracking-[-0.015em] text-[#111827] transition-colors group-hover:text-brand-deep sm:mt-2">
        {post.title}
      </h3>

      <p className="mt-1.5 line-clamp-2 flex-1 text-[14px] leading-[1.55] text-[#4B5563] sm:mt-2 sm:leading-[1.6]">
        {post.excerpt}
      </p>

      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#F3F4F6] pt-3 sm:mt-4">
        <AuthorChip author={post.author} role="Travel Desk" size="sm" />
        <span className="shrink-0 text-[12.5px] tabular-nums text-[#6B7280] sm:hidden">
          {minutes} min read
        </span>
      </div>
    </Link>
  );
}
