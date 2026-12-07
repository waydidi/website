"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  CarFront,
  CheckCircle2,
  ChevronRight,
  Clock3,
  ExternalLink,
  Filter,
  MapPin,
  ShieldCheck,
  Sparkles,
  Star,
  UserCheck,
} from "lucide-react";
import { WAYDIDI_TRIPADVISOR_URL } from "@/components/home/tripadvisor-reviews";
import { StarRatingDisplay } from "@/components/reviews/star-rating";
import {
  REVIEW_CATEGORIES,
  popularRouteOptions,
  type PublicReviewItem,
  type ReviewCategory,
  type ReviewSummaryStats,
} from "@/lib/modules/reviews/shared";

function formatReviewDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function reviewerInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "WT";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ReviewsHubClient({
  initialStats,
  initialReviews,
  initialCategory = "all",
  initialRouteSlug = "",
  initialMinRating = null,
}: {
  initialStats: ReviewSummaryStats;
  initialReviews: PublicReviewItem[];
  initialCategory?: ReviewCategory;
  initialRouteSlug?: string;
  initialMinRating?: number | null;
}) {
  const router = useRouter();
  const refInputRef = useRef<HTMLInputElement>(null);

  const [reviews, setReviews] = useState<PublicReviewItem[]>(initialReviews);
  const [stats, setStats] = useState<ReviewSummaryStats>(initialStats);
  const [category, setCategory] = useState<ReviewCategory>(initialCategory);
  const [routeSlug, setRouteSlug] = useState<string>(initialRouteSlug);
  const [minRating, setMinRating] = useState<number | null>(initialMinRating);
  const [loading, setLoading] = useState(false);

  const [bookingRefInput, setBookingRefInput] = useState("");
  const [bookingRefError, setBookingRefError] = useState<string | null>(null);

  const routeOptions = popularRouteOptions();
  const routeOptionSlugs = new Set(routeOptions.map((r) => r.slug));
  const extraReviewedRoutes = stats.routes.filter((r) => !routeOptionSlugs.has(r.routeSlug));

  async function applyFilters(next: {
    category: ReviewCategory;
    routeSlug: string;
    minRating: number | null;
  }) {
    setCategory(next.category);
    setRouteSlug(next.routeSlug);
    setMinRating(next.minRating);
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (next.category !== "all") query.set("category", next.category);
      if (next.routeSlug) query.set("routeSlug", next.routeSlug);
      if (next.minRating) query.set("rating", String(next.minRating));
      const res = await fetch(`/api/reviews?${query.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as {
          ok?: boolean;
          data?: { reviews?: PublicReviewItem[]; stats?: ReviewSummaryStats };
        };
        if (json.ok && json.data) {
          setReviews(json.data.reviews ?? []);
          if (json.data.stats) setStats(json.data.stats);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  function handleBookingSubmit(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = bookingRefInput.trim().toUpperCase();
    if (cleaned.length < 4 || !/^[A-Z0-9-]+$/.test(cleaned)) {
      setBookingRefError("Enter a valid booking reference (for example, WD-260412-AB12).");
      return;
    }
    setBookingRefError(null);
    router.push(`/reviews/submit/${encodeURIComponent(cleaned)}`);
  }

  const hasActiveFilters = category !== "all" || Boolean(routeSlug) || minRating !== null;

  return (
    <main className="font-home bg-white text-ink">
      {/* Hero Banner on Warm Waydidi Cream Surface */}
      <section className="border-b border-[#EFE6DA] bg-cream">
        <div className="mx-auto max-w-[1160px] px-4 pt-5 pb-10 sm:px-6 sm:pt-7 sm:pb-14">
          {/* Breadcrumb */}
          <nav aria-label="Breadcrumb" className="mb-5 text-[13px] text-slate-600">
            <ol className="flex items-center gap-1.5">
              <li>
                <Link
                  href="/"
                  className="underline decoration-slate-300 underline-offset-2 transition hover:text-brand-deep hover:decoration-brand-deep"
                >
                  Home
                </Link>
              </li>
              <li aria-hidden="true">
                <ChevronRight size={14} className="text-slate-400" />
              </li>
              <li aria-current="page" className="font-medium text-ink">
                Verified Reviews
              </li>
            </ol>
          </nav>

          {/* Header Copy */}
          <div className="max-w-[720px]">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/25 bg-brand-soft px-3.5 py-1 text-[12.5px] font-semibold text-brand-deep">
              <ShieldCheck size={15} aria-hidden="true" />
              100% Booking-Verified Traveler Feedback
            </span>
            <h1 className="mt-3 text-[30px] font-bold leading-[1.15] tracking-[-.025em] text-ink sm:text-[40px]">
              Verified Traveler Reviews
            </h1>
            <p className="mt-3 text-[15.5px] leading-relaxed text-slate-700 sm:text-[16.5px]">
              Every review on Waydidi is cryptographically tied to a confirmed private transfer booking.
              No anonymous submissions, no placeholder scores—and every rating directly updates our drivers&apos; dispatch priority.
            </p>
          </div>

          {/* 2-Column Summary + Quick Submit Hub */}
          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_370px] lg:items-stretch">
            {/* Left Card: Overall Rating & Breakdown */}
            <div className="flex flex-col justify-between rounded-[24px] border border-[#EFE6DA] bg-white p-6 shadow-ds-card sm:p-7">
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-[210px_minmax(0,1fr)] sm:items-center">
                {/* Score Block */}
                <div className="flex flex-col items-start border-b border-[#F0F1F4] pb-5 sm:border-r sm:border-b-0 sm:pr-6 sm:pb-0">
                  {stats.totalCount > 0 && stats.averageRating !== null ? (
                    <>
                      <span className="text-[12px] font-semibold tracking-wide text-brand-deep uppercase">
                        Overall rating
                      </span>
                      <div className="mt-1 flex items-baseline gap-1.5">
                        <span className="text-[48px] font-bold leading-none tabular-nums tracking-[-.03em] text-ink">
                          {stats.averageRating.toFixed(1)}
                        </span>
                        <span className="text-[16px] font-medium text-slate-500">/ 5</span>
                      </div>
                      <StarRatingDisplay rating={stats.averageRating} size="md" className="mt-2.5" />
                      <p className="mt-2 text-[13.5px] font-medium text-slate-600">
                        Based on{" "}
                        <strong className="font-semibold text-ink tabular-nums">
                          {stats.totalCount.toLocaleString("en-US")}
                        </strong>{" "}
                        verified {stats.totalCount === 1 ? "trip" : "trips"}
                      </p>
                    </>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-success">
                        <CheckCircle2 size={13} aria-hidden="true" />
                        Verified Hub Live
                      </span>
                      <div className="mt-2.5 flex items-baseline gap-1.5">
                        <span className="text-[40px] font-bold leading-none tabular-nums tracking-[-.03em] text-ink">
                          0
                        </span>
                        <span className="text-[15px] font-medium text-slate-500">
                          on-site reviews yet
                        </span>
                      </div>
                      <p className="mt-2 text-[13px] leading-5 text-slate-600">
                        We never show fake scores. Our average rating appears automatically after our first verified trip review.
                      </p>
                    </>
                  )}
                </div>

                {/* 5-to-1 Breakdown Bars */}
                <div className="space-y-2.5" aria-label="Rating breakdown">
                  {stats.breakdown.map((row) => (
                    <button
                      key={row.stars}
                      type="button"
                      onClick={() =>
                        applyFilters({
                          category,
                          routeSlug,
                          minRating: minRating === row.stars ? null : row.stars,
                        })
                      }
                      className={`group flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-1 text-left transition hover:bg-brand-wash/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                        minRating === row.stars ? "bg-brand-soft/80" : ""
                      }`}
                    >
                      <span className="inline-flex w-[44px] shrink-0 items-center gap-1 text-[13.5px] font-semibold tabular-nums text-ink">
                        {row.stars}
                        <Star size={13} className="fill-brand text-brand" aria-hidden="true" />
                      </span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#EEF0F4]">
                        <div
                          className="h-full rounded-full bg-brand transition-all duration-300"
                          style={{ width: `${row.percentage}%` }}
                        />
                      </div>
                      <span className="w-[46px] shrink-0 text-right text-[12.5px] font-medium tabular-nums text-slate-600">
                        {row.percentage}%
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Sub-Category Averages OR TripAdvisor Trust Bar */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#F0F1F4] pt-4">
                {stats.totalCount > 0 ? (
                  <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
                    {stats.averagePunctuality !== null && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F6F8] px-3 py-1 font-medium text-ink tabular-nums">
                        <Clock3 size={14} className="text-brand-deep" aria-hidden="true" />
                        Punctuality {stats.averagePunctuality.toFixed(1)}
                      </span>
                    )}
                    {stats.averageVehicle !== null && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F6F8] px-3 py-1 font-medium text-ink tabular-nums">
                        <CarFront size={14} className="text-brand-deep" aria-hidden="true" />
                        Vehicle {stats.averageVehicle.toFixed(1)}
                      </span>
                    )}
                    {stats.averageDriver !== null && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F6F8] px-3 py-1 font-medium text-ink tabular-nums">
                        <UserCheck size={14} className="text-brand-deep" aria-hidden="true" />
                        Driver {stats.averageDriver.toFixed(1)}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-[13px] font-medium text-slate-600">
                    Looking for independent traveler reviews today?
                  </p>
                )}

                <a
                  href={WAYDIDI_TRIPADVISOR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-tap items-center gap-2 rounded-full border border-[#DDE2E8] bg-white px-4 py-1.5 text-[13.5px] font-semibold text-[#002B11] transition hover:border-brand/50 hover:bg-brand-wash/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                >
                  <Image
                    src="/tripadvisor-owl.webp"
                    alt=""
                    width={256}
                    height={165}
                    unoptimized
                    aria-hidden="true"
                    className="h-[18px] w-auto shrink-0"
                  />
                  <span>Read Waydidi on TripAdvisor</span>
                  <ExternalLink size={13} className="text-slate-400" aria-hidden="true" />
                </a>
              </div>
            </div>

            {/* Right Card: Booking-Verified Review Entry */}
            <div className="flex flex-col justify-between rounded-[24px] border border-brand/25 bg-white p-6 shadow-ds-card sm:p-7">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[12px] font-semibold text-brand-deep">
                  <Sparkles size={14} aria-hidden="true" />
                  Recently rode with us?
                </span>
                <h2 className="mt-3 text-[20px] font-bold tracking-[-.02em] text-ink">
                  Leave a verified review
                </h2>
                <p className="mt-1.5 text-[13.5px] leading-5 text-slate-600">
                  Enter your Waydidi booking reference to rate your driver and optionally send a cashless tip.
                </p>

                <form onSubmit={handleBookingSubmit} className="mt-4 space-y-3" noValidate>
                  <div>
                    <label
                      htmlFor="hub-booking-ref"
                      className="block text-[12.5px] font-semibold text-ink"
                    >
                      Booking reference
                    </label>
                    <input
                      ref={refInputRef}
                      id="hub-booking-ref"
                      type="text"
                      value={bookingRefInput}
                      onChange={(e) => {
                        setBookingRefInput(e.target.value);
                        if (bookingRefError) setBookingRefError(null);
                      }}
                      placeholder="e.g. WD-260412-AB12"
                      autoComplete="off"
                      className="mt-1.5 min-h-tap w-full rounded-xl border border-[#D5DAE1] bg-[#F9FAFB] px-3.5 text-[14.5px] font-medium uppercase tracking-wide text-ink placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/25"
                    />
                    {bookingRefError && (
                      <p className="mt-1.5 text-[12.5px] font-medium text-danger" role="alert">
                        {bookingRefError}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="inline-flex min-h-tap w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 text-[14.5px] font-bold text-ink shadow-xs transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
                  >
                    <span>Rate my trip</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </form>
              </div>

              <p className="mt-4 border-t border-[#F0F1F4] pt-3.5 text-[12px] leading-4.5 text-slate-500">
                Verified via your signed confirmation link or booking email · One review per completed trip.
              </p>
            </div>
          </div>

          {/* 3-Pillar Verified Review Guarantee */}
          <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="flex items-start gap-3 rounded-2xl border border-[#EFE6DA] bg-white/85 px-4 py-3.5">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-success-soft text-success">
                <ShieldCheck size={16} aria-hidden="true" />
              </span>
              <div>
                <p className="text-[13.5px] font-bold text-ink">Verified bookings only</p>
                <p className="mt-0.5 text-[12.5px] leading-4.5 text-slate-600">
                  Every submission checks a signed booking token or confirmed reservation email.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-2xl border border-[#EFE6DA] bg-white/85 px-4 py-3.5">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-deep">
                <Award size={16} aria-hidden="true" />
              </span>
              <div>
                <p className="text-[13.5px] font-bold text-ink">Powers driver priority</p>
                <p className="mt-0.5 text-[12.5px] leading-4.5 text-slate-600">
                  Top-rated drivers automatically climb Waydidi&apos;s live dispatch queue for future trips.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-2xl border border-[#EFE6DA] bg-white/85 px-4 py-3.5">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-deep">
                <CheckCircle2 size={16} aria-hidden="true" />
              </span>
              <div>
                <p className="text-[13.5px] font-bold text-ink">Zero fake reviews</p>
                <p className="mt-0.5 text-[12.5px] leading-4.5 text-slate-600">
                  We never fabricate scores or copy anonymous testimonials into our review feed.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Filter Bar & Verified Reviews Feed */}
      <section className="mx-auto max-w-[1160px] px-4 py-10 sm:px-6 sm:py-12" aria-label="Traveler reviews feed">
        <div className="flex flex-col gap-4 border-b border-[#EAECEF] pb-6 lg:flex-row lg:items-center lg:justify-between">
          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by trip category">
            {REVIEW_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    applyFilters({ category: cat.id, routeSlug, minRating })
                  }
                  className={`min-h-tap cursor-pointer rounded-full px-4 text-[13.5px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                    active
                      ? "bg-ink text-white shadow-xs"
                      : "border border-[#D5DAE1] bg-white text-ink hover:border-brand/60 hover:bg-brand-wash/50"
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Route Select & Star Filter */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex items-center">
              <Filter
                size={14}
                className="pointer-events-none absolute left-3 text-slate-500"
                aria-hidden="true"
              />
              <label htmlFor="review-route-filter" className="sr-only">
                Filter by route
              </label>
              <select
                id="review-route-filter"
                value={routeSlug}
                onChange={(e) =>
                  applyFilters({ category, routeSlug: e.target.value, minRating })
                }
                className="min-h-tap max-w-[260px] cursor-pointer rounded-xl border border-[#D5DAE1] bg-white py-2 pr-8 pl-8 text-[13.5px] font-medium text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
              >
                <option value="">All Thailand routes</option>
                {stats.routes.length > 0 && (
                  <optgroup label="Routes with verified reviews">
                    {stats.routes.map((r) => (
                      <option key={r.routeSlug} value={r.routeSlug}>
                        {r.label} ({r.count})
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Popular Waydidi routes">
                  {routeOptions.map((r) => (
                    <option key={r.slug} value={r.slug}>
                      {r.label}
                    </option>
                  ))}
                  {extraReviewedRoutes.map((r) => (
                    <option key={r.routeSlug} value={r.routeSlug}>
                      {r.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div className="flex items-center gap-1.5" role="group" aria-label="Filter by minimum star rating">
              {[
                { label: "All ★", val: null },
                { label: "5 ★", val: 5 },
                { label: "4+ ★", val: 4 },
              ].map((opt) => {
                const active = minRating === opt.val;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() =>
                      applyFilters({ category, routeSlug, minRating: opt.val })
                    }
                    className={`min-h-tap cursor-pointer rounded-xl px-3 text-[13px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                      active
                        ? "border border-brand bg-brand-soft text-brand-deep"
                        : "border border-[#D5DAE1] bg-white text-slate-700 hover:border-brand/50"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Feed Content */}
        <div className={`mt-7 transition-opacity ${loading ? "opacity-60" : "opacity-100"}`}>
          {reviews.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {reviews.map((review) => (
                <article
                  key={review.id}
                  className="flex flex-col justify-between rounded-[22px] border border-[#E5E7EB] bg-white p-6 shadow-ds-card transition hover:border-brand/35"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StarRatingDisplay rating={review.rating} size="md" />
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-success">
                          <CheckCircle2 size={12} aria-hidden="true" />
                          Verified trip
                        </span>
                        <time
                          dateTime={review.createdAt}
                          className="text-[12.5px] text-slate-500"
                        >
                          {formatReviewDate(review.createdAt)}
                        </time>
                      </div>
                    </div>

                    {review.routeLabel && (
                      <div className="mt-3">
                        {review.routeSlug ? (
                          <Link
                            href={`/transfers/${review.routeSlug}`}
                            className="inline-flex items-center gap-1.5 rounded-full bg-brand-wash px-3 py-1 text-[12.5px] font-semibold text-brand-deep transition hover:bg-brand-soft"
                          >
                            <MapPin size={13} aria-hidden="true" />
                            <span>{review.routeLabel}</span>
                          </Link>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F6F8] px-3 py-1 text-[12.5px] font-medium text-slate-700">
                            <MapPin size={13} aria-hidden="true" />
                            <span>{review.routeLabel}</span>
                          </span>
                        )}
                      </div>
                    )}

                    <p className="mt-3.5 text-[15px] leading-6 text-ink">
                      {review.comment || "Rated this verified private transfer with Waydidi."}
                    </p>

                    {(review.punctualityRating || review.vehicleRating || review.driverRating) && (
                      <div className="mt-4 flex flex-wrap gap-2 text-[12px] text-slate-600">
                        {review.punctualityRating != null && (
                          <span className="rounded-md bg-[#F4F5F7] px-2.5 py-1 font-medium tabular-nums">
                            Punctuality {review.punctualityRating}/5
                          </span>
                        )}
                        {review.vehicleRating != null && (
                          <span className="rounded-md bg-[#F4F5F7] px-2.5 py-1 font-medium tabular-nums">
                            Vehicle {review.vehicleRating}/5
                          </span>
                        )}
                        {review.driverRating != null && (
                          <span className="rounded-md bg-[#F4F5F7] px-2.5 py-1 font-medium tabular-nums">
                            Driver {review.driverRating}/5
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <footer className="mt-5 flex items-center justify-between gap-3 border-t border-[#F0F1F4] pt-4">
                    <div className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-[12.5px] font-bold text-brand-deep"
                      >
                        {reviewerInitials(review.reviewerName)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-semibold text-ink">
                          {review.reviewerName}
                        </p>
                        <p className="truncate text-[12px] text-slate-500">
                          {review.reviewerCountry ? `${review.reviewerCountry} · ` : ""}
                          Ref {review.bookingReferenceMasked}
                        </p>
                      </div>
                    </div>
                  </footer>
                </article>
              ))}
            </div>
          ) : (
            /* Honest Empty State (Zero Hardcoded / Fake Reviews) */
            <div className="rounded-[24px] border border-[#EFE6DA] bg-cream/70 px-6 py-12 text-center sm:px-10">
              <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white text-brand-deep shadow-xs ring-1 ring-brand/15">
                <ShieldCheck size={28} aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-[22px] font-bold tracking-[-.02em] text-ink">
                {hasActiveFilters
                  ? "No verified reviews match these filters"
                  : "Our verified review hub is ready for your ride"}
              </h2>
              <p className="mx-auto mt-2 max-w-[560px] text-[14.5px] leading-6 text-slate-600">
                {hasActiveFilters
                  ? "Try clearing your route or star-rating filter to see all verified Waydidi feedback."
                  : "Every review published here is verified against a confirmed Waydidi booking—we never pad this page with synthetic or unverified testimonials. Read independent traveler reviews on TripAdvisor or rate your completed Waydidi trip."}
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={() =>
                      applyFilters({ category: "all", routeSlug: "", minRating: null })
                    }
                    className="inline-flex min-h-tap cursor-pointer items-center justify-center rounded-xl bg-brand px-5 text-[14px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                  >
                    Clear filters
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      refInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                      refInputRef.current?.focus();
                    }}
                    className="inline-flex min-h-tap cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-5 text-[14px] font-bold text-ink transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                  >
                    <span>Rate a completed booking</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                )}

                <a
                  href={WAYDIDI_TRIPADVISOR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-xl border border-[#D5DAE1] bg-white px-5 text-[14px] font-semibold text-[#002B11] transition hover:border-brand/50 hover:bg-brand-wash/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                >
                  <Image
                    src="/tripadvisor-owl.webp"
                    alt=""
                    width={256}
                    height={165}
                    unoptimized
                    aria-hidden="true"
                    className="h-[18px] w-auto shrink-0"
                  />
                  <span>Read reviews on TripAdvisor</span>
                  <ExternalLink size={14} className="text-slate-400" aria-hidden="true" />
                </a>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
