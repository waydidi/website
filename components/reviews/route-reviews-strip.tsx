import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StarRatingDisplay } from "@/components/reviews/star-rating";
import type { PublicReviewItem } from "@/lib/modules/reviews/shared";

function formatShortDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * Route-filtered Verified Reviews Strip rendered on `/transfers/[slug]`.
 * Gracefully hides itself (returns null) when 0 verified reviews exist for the route—
 * zero placeholder or fabricated reviews.
 */
export function RouteReviewsStrip({
  routeSlug,
  routeTitle,
  reviews,
  totalCount,
  averageRating,
}: {
  routeSlug: string;
  routeTitle: string;
  reviews: PublicReviewItem[];
  totalCount: number;
  averageRating: number | null;
}) {
  if (reviews.length === 0 || totalCount === 0) {
    return null;
  }

  return (
    <div aria-label={`Verified traveler reviews for ${routeTitle}`}>
      <div className="text-center">
        <h2 className="font-home text-[24px] font-medium leading-[1.1] tracking-[-0.25px] text-[#171D21] lg:text-[28px]">
          Verified traveler reviews
        </h2>
        <p className="mt-2 text-[14px] leading-[18.6px] tabular-nums text-[#4C5258]">
          {averageRating !== null ? `${averageRating.toFixed(1)} · ` : ""}
          {totalCount} verified {totalCount === 1 ? "review" : "reviews"} for {routeTitle}
        </p>
        <div className="mt-3 flex justify-center">
          <Link
            href={`/reviews?route=${encodeURIComponent(routeSlug)}`}
            className="inline-flex items-center gap-1 text-[14px] font-medium text-brand-deep transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
          >
            <span>All verified reviews</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="scrollbar-thin mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2">
        {reviews.slice(0, 3).map((review) => (
          <article
            key={review.id}
            className="flex h-[338px] w-[300px] shrink-0 snap-start flex-col justify-between rounded-[16px] border border-[#DDE1E6] bg-white p-6"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <StarRatingDisplay rating={review.rating} size="sm" />
                <span className="text-[13px] tabular-nums text-[#697077]">
                  {formatShortDate(review.createdAt)}
                </span>
              </div>
              <p className="mt-4 line-clamp-7 text-[15px] leading-[1.45] text-[#171D21]">
                &ldquo;{review.comment || "Verified Waydidi transfer rating."}&rdquo;
              </p>
            </div>

            <footer className="mt-4">
              <p className="text-[15px] font-medium text-[#171D21]">{review.reviewerName}</p>
              {review.reviewerCountry && (
                <p className="mt-0.5 text-[13px] text-[#697077]">{review.reviewerCountry}</p>
              )}
            </footer>
          </article>
        ))}
      </div>
    </div>
  );
}
