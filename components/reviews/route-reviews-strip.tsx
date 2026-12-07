import Link from "next/link";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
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
    <div
      aria-label={`Verified traveler reviews for ${routeTitle}`}
      className="mb-6 rounded-[24px] border border-[#E5E7EB] bg-white p-6 shadow-ds-card sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F0F1F4] pb-5">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-[12px] font-semibold text-success">
            <ShieldCheck size={13} aria-hidden="true" />
            Verified route reviews
          </span>
          <h3 className="mt-2 font-home text-[20px] font-semibold tracking-[-.02em] text-ink sm:text-[22px]">
            Traveler reviews for {routeTitle}
          </h3>
          {averageRating !== null && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[14px]">
              <StarRatingDisplay rating={averageRating} size="sm" />
              <strong className="font-bold tabular-nums text-ink">
                {averageRating.toFixed(1)}
              </strong>
              <span className="text-slate-600 tabular-nums">
                ({totalCount} verified {totalCount === 1 ? "ride" : "rides"})
              </span>
            </div>
          )}
        </div>

        <Link
          href={`/reviews?route=${encodeURIComponent(routeSlug)}`}
          className="inline-flex min-h-tap items-center gap-1.5 rounded-full border border-[#D5DAE1] bg-white px-4 text-[13.5px] font-semibold text-ink transition hover:border-brand hover:bg-brand-wash/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
        >
          <span>All verified reviews</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {reviews.slice(0, 3).map((review) => (
          <article
            key={review.id}
            className="flex flex-col justify-between rounded-2xl border border-[#EAECEF] bg-[#FAF9F7] p-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <StarRatingDisplay rating={review.rating} size="sm" />
                <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-success">
                  <CheckCircle2 size={12} aria-hidden="true" />
                  Verified
                </span>
              </div>
              <p className="mt-2.5 line-clamp-4 text-[13.5px] leading-5 text-ink">
                {review.comment || "Verified Waydidi transfer rating."}
              </p>
            </div>

            <footer className="mt-3.5 border-t border-[#EAECEF] pt-2.5 text-[12px] text-slate-600">
              <p className="font-semibold text-ink">{review.reviewerName}</p>
              <p>
                {review.reviewerCountry ? `${review.reviewerCountry} · ` : ""}
                {formatShortDate(review.createdAt)}
              </p>
            </footer>
          </article>
        ))}
      </div>
    </div>
  );
}
