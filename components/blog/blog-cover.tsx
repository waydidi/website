import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import { categoryLabel, isSafeBlogImageUrl, type BlogPost } from "@/lib/blog-posts";

const TONES: Record<BlogPost["cover"]["tone"], string> = {
  orange: "from-[#24180F] via-[#3A220F] to-[#B85E00]",
  navy: "from-[#0F1E36] via-[#173056] to-[#264E86]",
  green: "from-[#0D2B22] via-[#134636] to-[#1D6B51]",
  plum: "from-[#211726] via-[#362244] to-[#5B3573]",
};

export type BlogCoverProps = {
  post: BlogPost;
  /** Preserved for PostEditor compatibility ("large" | "medium" | "thumb"). */
  size?: "large" | "medium" | "thumb";
  /** Optional legacy category pills overlay (off by default on editorial cards). */
  chips?: boolean;
  /** Editorial layout context: card grid, article hero, or admin preview. */
  variant?: "card" | "hero" | "preview";
  /** Renders translucent circular ↗ corner affordance on clickable cards. */
  showArrow?: boolean;
  /** True for LCP article hero photography. */
  priority?: boolean;
  /** Hides the top-left eyebrow on no-photo fallback cards when an external top-left badge (e.g. Featured) is shown. */
  hideEyebrow?: boolean;
};

// Full-bleed editorial photography when a safe cover photo exists, or a refined
// tonal typographic card fallback when no photo has been uploaded yet.
export function BlogCover({
  post,
  size = "large",
  chips = false,
  variant = "card",
  showArrow = false,
  priority = false,
  hideEyebrow = false,
}: BlogCoverProps) {
  const safePhoto = isSafeBlogImageUrl(post.cover.photo) ? post.cover.photo : null;
  const isHero = variant === "hero";
  const isThumb = size === "thumb";
  const isMedium = size === "medium" || variant === "preview";

  const frameClass = isHero
    ? "aspect-[16/10] rounded-[20px] sm:aspect-[16/9] sm:rounded-[24px]"
    : isThumb
      ? "aspect-[4/3] rounded-xl"
      : "aspect-[16/10] rounded-xl";

  const eyebrow = post.categories[0] ? categoryLabel(post.categories[0]) : "Waydidi Guide";

  return (
    <div
      className={`relative overflow-hidden ${frameClass} ${
        safePhoto ? "bg-[#F3F4F6]" : `bg-gradient-to-br ${TONES[post.cover.tone]}`
      }`}
    >
      {safePhoto ? (
        <>
          <Image
            src={safePhoto}
            alt={isHero ? post.title : ""}
            fill
            unoptimized
            priority={priority}
            sizes={
              isHero
                ? "(max-width: 1024px) 100vw, 960px"
                : "(max-width: 768px) 100vw, 380px"
            }
            className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          />
          {showArrow && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent"
            />
          )}
        </>
      ) : (
        <>
          {post.cover.tone === "orange" && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 88% 14%, rgba(255, 138, 5, 0.28), transparent 52%)",
              }}
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full border border-white/15 opacity-60 sm:size-56"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -top-4 size-24 rounded-full border border-white/15 opacity-50 sm:size-32"
          />
          <div
            className={`relative flex h-full flex-col p-4 sm:p-5 ${
              hideEyebrow ? "justify-end" : "justify-between"
            }`}
          >
            {!hideEyebrow && (
              <span className="inline-flex w-fit items-center rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/85 backdrop-blur-xs">
                {eyebrow}
              </span>
            )}
            <p
              className={`whitespace-pre-line font-bold leading-[1.12] tracking-[-0.02em] text-white ${
                isHero
                  ? "max-w-[85%] text-[26px] sm:text-[36px]"
                  : isThumb
                    ? "max-w-[92%] text-[14px]"
                    : isMedium
                      ? "max-w-[85%] text-[18px]"
                      : "max-w-[82%] text-[20px]"
              }`}
            >
              {post.cover.headline || post.title}
            </p>
          </div>
        </>
      )}

      {chips && !isThumb && post.categories.length > 0 && (
        <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
          {post.categories.map((c) => (
            <span
              key={c}
              className="rounded-full bg-white/95 px-2.5 py-0.5 text-[12px] font-semibold text-brand-deep shadow-xs"
            >
              {categoryLabel(c)}
            </span>
          ))}
        </div>
      )}

      {showArrow && (
        <span
          aria-hidden="true"
          className="absolute bottom-3 right-3 grid size-9 place-items-center rounded-full border border-white/30 bg-black/35 text-white backdrop-blur-md transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
        >
          <ArrowUpRight size={17} strokeWidth={2.2} />
        </span>
      )}
    </div>
  );
}

export const formatBlogDate = (iso: string) =>
  new Date(`${iso}T00:00:00+07:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  });
