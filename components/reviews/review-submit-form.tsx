"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CarFront,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  ExternalLink,
  Gift,
  HeartHandshake,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Share2,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { StarRatingDisplay, StarRatingInput } from "@/components/reviews/star-rating";
import { WAYDIDI_TRIPADVISOR_URL } from "@/components/home/tripadvisor-reviews";
import { WHATSAPP_URL } from "@/lib/contact";
import {
  MAX_TIP_THB,
  MIN_TIP_THB,
  TIP_PRESETS_THB,
  type PostReviewRewardPayload,
  type PublicReviewItem,
  type VerifiedBookingPreview,
} from "@/lib/modules/reviews/shared";

type TipSelection = "none" | number | "custom";

function safeHttpsUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return /^https:\/\//i.test(trimmed) ? trimmed : null;
}

function formatExpiryDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  });
}

export function ReviewSubmitForm({
  bookingReference,
  initialToken = "",
  initialAccessToken = "",
  initialBooking = null,
  initialTipState = null,
}: {
  bookingReference: string;
  initialToken?: string;
  initialAccessToken?: string;
  initialBooking?: VerifiedBookingPreview | null;
  initialTipState?: "success" | "cancelled" | null;
}) {
  const [booking, setBooking] = useState<VerifiedBookingPreview | null>(initialBooking);
  const [email, setEmail] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [rating, setRating] = useState<number>(5);
  const [punctualityRating, setPunctualityRating] = useState<number>(5);
  const [vehicleRating, setVehicleRating] = useState<number>(5);
  const [driverRating, setDriverRating] = useState<number>(5);
  const [comment, setComment] = useState("");
  const [reviewerName, setReviewerName] = useState("");
  const [reviewerCountry, setReviewerCountry] = useState("");

  const [tipSelection, setTipSelection] = useState<TipSelection>("none");
  const [customTipThb, setCustomTipThb] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedReview, setSubmittedReview] = useState<PublicReviewItem | null>(null);
  const [driverScoreUpdated, setDriverScoreUpdated] = useState<boolean>(false);
  const [postReview, setPostReview] = useState<PostReviewRewardPayload | null>(
    initialBooking?.postReview ?? null,
  );
  const [copiedCode, setCopiedCode] = useState(false);

  const [tipping, setTipping] = useState(false);
  const [tipFeedback, setTipFeedback] = useState<{
    tone: "info" | "error" | "success";
    text: string;
  } | null>(
    initialTipState === "success"
      ? {
          tone: "success",
          text: "Thank you! Your cashless driver tip was received—100% goes to your Waydidi driver.",
        }
      : initialTipState === "cancelled"
        ? {
            tone: "info",
            text: "Tip checkout was cancelled. You can retry anytime below if you wish.",
          }
        : null,
  );

  function resolvedTipThb(): number | null {
    if (tipSelection === "none") return null;
    if (tipSelection === "custom") {
      const parsed = Number(customTipThb.trim());
      if (!Number.isInteger(parsed)) return NaN;
      return parsed;
    }
    return tipSelection;
  }

  function authPayload() {
    return {
      bookingReference,
      ...(initialToken ? { token: initialToken } : {}),
      ...(initialAccessToken ? { accessToken: initialAccessToken } : {}),
      ...(email.trim() ? { email: email.trim() } : {}),
    };
  }

  async function handleVerifyBooking() {
    if (!email.trim() && !initialToken && !initialAccessToken) {
      setVerifyError("Enter the email address used when booking your transfer.");
      return;
    }
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await fetch("/api/reviews/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(authPayload()),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { booking?: VerifiedBookingPreview };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data?.booking) {
        setVerifyError(
          json.error?.message ??
            "We could not verify that booking reference and email combination.",
        );
        return;
      }
      setBooking(json.data.booking);
      if (json.data.booking.postReview) {
        setPostReview(json.data.booking.postReview);
      }
    } catch {
      setVerifyError("Network error while verifying booking. Please try again.");
    } finally {
      setVerifying(false);
    }
  }

  async function startTipCheckout(amountThb: number) {
    if (!Number.isInteger(amountThb) || amountThb < MIN_TIP_THB || amountThb > MAX_TIP_THB) {
      setTipFeedback({
        tone: "error",
        text: `Please enter a whole Baht amount between ฿${MIN_TIP_THB} and ฿${MAX_TIP_THB.toLocaleString("en-US")}.`,
      });
      return;
    }

    setTipping(true);
    setTipFeedback(null);
    try {
      const res = await fetch("/api/tips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...authPayload(),
          amountMinor: amountThb * 100,
          currency: "THB",
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { checkoutUrl?: string };
        error?: { code?: string; message?: string };
      };
      if (res.ok && json.ok && json.data?.checkoutUrl) {
        window.location.assign(json.data.checkoutUrl);
        return;
      }
      setTipFeedback({
        tone: json.error?.code === "TIPS_UNAVAILABLE" ? "info" : "error",
        text:
          json.error?.message ??
          "Online driver tipping is unavailable right now. You are welcome to tip in cash instead.",
      });
    } catch {
      setTipFeedback({
        tone: "error",
        text: "Could not reach tip checkout. Please try again shortly.",
      });
    } finally {
      setTipping(false);
    }
  }

  async function handleSubmitReview(event: React.FormEvent) {
    event.preventDefault();
    setSubmitError(null);
    setTipFeedback(null);

    if (!initialToken && !initialAccessToken && !email.trim()) {
      setSubmitError("Enter your booking email above to verify your trip before publishing.");
      return;
    }

    const tipThb = resolvedTipThb();
    if (
      tipThb !== null &&
      (Number.isNaN(tipThb) || tipThb < MIN_TIP_THB || tipThb > MAX_TIP_THB)
    ) {
      setSubmitError(
        `Custom tip must be a whole Baht amount between ฿${MIN_TIP_THB} and ฿${MAX_TIP_THB.toLocaleString("en-US")}.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...authPayload(),
          rating,
          punctualityRating,
          vehicleRating,
          driverRating,
          comment,
          reviewerName: reviewerName.trim() || null,
          reviewerCountry: reviewerCountry.trim() || null,
          routeSlug: booking?.routeSlug ?? null,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: {
          review?: PublicReviewItem;
          driverScoreUpdate?: { driverScore: number } | null;
          postReview?: PostReviewRewardPayload | null;
        };
        error?: { message?: string };
      };

      if (!res.ok || !json.ok || !json.data?.review) {
        setSubmitError(
          json.error?.message ?? "We could not submit your review. Please check your details.",
        );
        return;
      }

      setSubmittedReview(json.data.review);
      setDriverScoreUpdated(Boolean(json.data.driverScoreUpdate));
      if (json.data.postReview) {
        setPostReview(json.data.postReview);
      }

      if (tipThb !== null && json.data.review.rating >= 4) {
        await startTipCheckout(tipThb);
      }
    } catch {
      setSubmitError("Network error while submitting your review. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const activeTipThb = resolvedTipThb();
  const validActiveTip =
    activeTipThb !== null &&
    !Number.isNaN(activeTipThb) &&
    activeTipThb >= MIN_TIP_THB &&
    activeTipThb <= MAX_TIP_THB
      ? activeTipThb
      : null;

  const isAlreadyReviewed = Boolean(booking?.alreadyReviewed || submittedReview);
  const confirmedRating =
    submittedReview?.rating ?? booking?.existingReview?.rating ?? null;
  const isLowRating = confirmedRating !== null && confirmedRating <= 3;
  const isHighRating = confirmedRating !== null && confirmedRating >= 4;
  const activePostReview = postReview ?? booking?.postReview ?? null;

  const googleReviewHref = isHighRating
    ? safeHttpsUrl(activePostReview?.googleReviewUrl)
    : null;
  const tripadvisorHref =
    safeHttpsUrl(activePostReview?.tripadvisorUrl) ?? WAYDIDI_TRIPADVISOR_URL;
  const whatsappSupportBase =
    safeHttpsUrl(activePostReview?.whatsappSupportUrl) ?? WHATSAPP_URL;
  const referralCode =
    isHighRating && activePostReview?.referralCode?.trim()
      ? activePostReview.referralCode.trim()
      : null;
  const referralKind = activePostReview?.referralKind ?? null;
  const discountThb = activePostReview?.discountThb ?? 100;
  const minFareThb = activePostReview?.minFareThb ?? 500;
  const formattedExpiry = formatExpiryDate(activePostReview?.expiresAt);

  const shareText = referralCode
    ? referralKind === "member_friend"
      ? `I just had a great private transfer in Thailand with Waydidi! Use my code ${referralCode} for ฿${discountThb} off your first ride (min ฿${minFareThb}): https://waydidi.com`
      : `I just had a great private transfer in Thailand with Waydidi! Use code ${referralCode} for ฿${discountThb} off a ride from ฿${minFareThb}: https://waydidi.com`
    : "";
  const whatsappShareHref = referralCode
    ? `https://wa.me/?text=${encodeURIComponent(shareText)}`
    : null;
  const whatsappRecoveryHref = `${whatsappSupportBase}?text=${encodeURIComponent(
    `Hi Waydidi, I just left feedback for booking ${bookingReference} and would like help.`,
  )}`;

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      // Clipboard may be unavailable; the monospace code remains selectable.
    }
  }

  return (
    <main className="font-home bg-[#FAF9F7] pb-16 text-ink">
      {/* Header Band */}
      <section className="border-b border-[#EFE6DA] bg-cream">
        <div className="mx-auto max-w-[740px] px-4 pt-5 pb-8 sm:px-6 sm:pt-7 sm:pb-10">
          <Link
            href="/reviews"
            className="inline-flex min-h-tap items-center gap-1.5 text-[13.5px] font-semibold text-brand-deep transition hover:underline"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to Verified Reviews</span>
          </Link>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/25 bg-brand-soft px-3 py-1 text-[12px] font-semibold text-brand-deep">
              <ShieldCheck size={14} aria-hidden="true" />
              Verified Post-Ride Feedback
            </span>
            <span className="inline-flex items-center rounded-full border border-[#E5E7EB] bg-white px-3 py-1 font-mono text-[12.5px] font-semibold text-ink">
              {bookingReference}
            </span>
          </div>

          <h1 className="mt-3 text-[28px] font-bold leading-[1.16] tracking-[-.025em] text-ink sm:text-[34px]">
            How was your Waydidi ride?
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-slate-700">
            Share an honest review of your trip. Your rating helps future travelers and directly updates your driver&apos;s Waydidi dispatch priority.
          </p>
        </div>
      </section>

      {/* Main Centered Form Column */}
      <div className="mx-auto max-w-[740px] space-y-5 px-4 pt-7 sm:px-6">
        {/* Tip Status Banner (after tip checkout redirect or inline tip attempt) */}
        {tipFeedback && (
          <div
            role="status"
            className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-[14px] leading-5 ${
              tipFeedback.tone === "success"
                ? "border-success/25 bg-success-soft text-success"
                : tipFeedback.tone === "error"
                  ? "border-danger/25 bg-danger-soft text-danger"
                  : "border-brand/25 bg-brand-wash text-ink"
            }`}
          >
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p className="font-medium">{tipFeedback.text}</p>
          </div>
        )}

        {/* Booking Verification Card */}
        <section
          aria-label="Booking verification"
          className="rounded-[22px] border border-[#E5E7EB] bg-white p-5 shadow-ds-card sm:p-6"
        >
          {booking ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-[12.5px] font-semibold text-success">
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Booking verified
                </span>
                <span className="text-[13px] font-medium tabular-nums text-slate-600">
                  Pickup date: {booking.pickupDate}
                </span>
              </div>

              <div className="rounded-xl border border-[#EFE6DA] bg-cream/60 p-4">
                <p className="flex items-start gap-2 text-[15px] font-bold text-ink">
                  <MapPin size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>{booking.routeLabel}</span>
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2 text-[12.5px] font-medium text-slate-700">
                  <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-[#E5E7EB]">
                    {booking.vehicleName}
                  </span>
                  {booking.driverFirstName && (
                    <span className="rounded-md bg-white px-2.5 py-1 ring-1 ring-[#E5E7EB]">
                      Driver: {booking.driverFirstName}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-full bg-brand-soft text-brand-deep">
                  <Lock size={15} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[16px] font-bold text-ink">Verify your booking</h2>
                  <p className="text-[13px] text-slate-600">
                    Confirm the email address from your booking confirmation so only real passengers can review this trip.
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Mail
                    size={16}
                    className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <label htmlFor="verify-booking-email" className="sr-only">
                    Booking email address
                  </label>
                  <input
                    id="verify-booking-email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (verifyError) setVerifyError(null);
                    }}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="min-h-tap w-full rounded-xl border border-[#D5DAE1] bg-[#F9FAFB] pr-3.5 pl-10 text-[14.5px] text-ink placeholder:text-slate-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/25"
                  />
                </div>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={handleVerifyBooking}
                  className="inline-flex min-h-tap shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#D5DAE1] bg-white px-5 text-[14px] font-semibold text-ink transition hover:border-brand hover:bg-brand-wash/50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {verifying ? "Verifying…" : "Verify booking"}
                </button>
              </div>
              {verifyError && (
                <p className="mt-2 text-[13px] font-medium text-danger" role="alert">
                  {verifyError}
                </p>
              )}
              <p className="mt-2 text-[12px] text-slate-500">
                Your email is used strictly for booking verification and is never published publicly.
              </p>
            </div>
          )}
        </section>

        {/* Already Reviewed / Just Submitted Confirmation (Rating-Branched) */}
        {isAlreadyReviewed ? (
          isLowRating ? (
            /* Branch B: 1–3★ Service Recovery (Zero Public Review / Referral / Tip Push) */
            <section
              data-post-review-branch="recovery"
              className="rounded-[22px] border border-amber-200 bg-white p-6 shadow-ds-card sm:p-7"
            >
              <div className="flex items-start gap-3.5">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-amber-50 text-amber-700">
                  <MessageCircle size={22} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[20px] font-bold leading-snug text-ink">
                    Thank you for telling us — we&apos;re sorry your ride fell short.
                  </h2>
                  <p className="mt-1.5 text-[14.5px] leading-6 text-slate-600">
                    Your feedback has been sent directly to our founder and operations team so we can make this right.
                  </p>

                  <div className="mt-4 rounded-xl border border-[#EAECEF] bg-[#FAF9F7] p-4">
                    <StarRatingDisplay rating={confirmedRating ?? 1} size="md" />
                    <p className="mt-2 text-[14.5px] leading-6 text-ink">
                      {submittedReview?.comment ||
                        booking?.existingReview?.comment ||
                        "Verified Waydidi trip feedback recorded."}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <a
                      href={whatsappRecoveryHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-[14.5px] font-bold text-white shadow-xs transition hover:bg-[#15803D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A] focus-visible:ring-offset-2"
                    >
                      <MessageCircle size={17} aria-hidden="true" />
                      <span>Message Waydidi Support on WhatsApp</span>
                      <ExternalLink size={14} aria-hidden="true" />
                    </a>
                    <Link
                      href="/reviews"
                      className="inline-flex min-h-tap items-center justify-center gap-1.5 rounded-xl border border-[#D5DAE1] bg-white px-4 text-[14px] font-semibold text-ink transition hover:border-brand"
                    >
                      <span>Back to Verified Reviews</span>
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            /* Branch A: 4–5★ Advocacy + Public Review Amplification + Share & Save */
            <div data-post-review-branch="advocacy" className="space-y-5">
              <section className="rounded-[22px] border border-success/25 bg-white p-6 shadow-ds-card sm:p-7">
                <div className="flex items-start gap-3.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-success-soft text-success">
                    <CheckCircle2 size={24} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[20px] font-bold text-ink">
                      {submittedReview
                        ? "Thank you — your verified review is live!"
                        : "You have already reviewed this booking"}
                    </h2>
                    <p className="mt-1 text-[14px] leading-5 text-slate-600">
                      {driverScoreUpdated
                        ? "Your driver's Waydidi dispatch priority score has been updated automatically."
                        : "Waydidi enforces one verified review per booking to keep traveler feedback authentic."}
                    </p>

                    <div className="mt-4 rounded-xl border border-[#EAECEF] bg-[#FAF9F7] p-4">
                      <StarRatingDisplay
                        rating={confirmedRating ?? 5}
                        size="md"
                      />
                      <p className="mt-2 text-[14.5px] leading-6 text-ink">
                        {submittedReview?.comment ||
                          booking?.existingReview?.comment ||
                          "Verified Waydidi trip rating recorded."}
                      </p>
                    </div>

                    {/* Public Review Amplification Row */}
                    <div className="mt-5 rounded-2xl border border-[#EFE6DA] bg-cream/60 p-4">
                      <p className="text-[13.5px] font-bold text-ink">
                        Loved your transfer? Share a quick public rating
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-slate-600">
                        Public reviews help other Thailand travelers book with confidence.
                      </p>
                      <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                        {googleReviewHref && (
                          <a
                            href={googleReviewHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-tap items-center justify-center gap-2 rounded-xl border border-[#D5DAE1] bg-white px-4 text-[14px] font-bold text-ink shadow-2xs transition hover:border-brand hover:bg-brand-wash/40"
                          >
                            <span>Review us on Google</span>
                            <ExternalLink size={14} className="text-slate-500" aria-hidden="true" />
                          </a>
                        )}
                        <a
                          href={tripadvisorHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-tap items-center justify-center gap-2 rounded-xl border border-[#00852F]/30 bg-[#00852F]/8 px-4 text-[14px] font-bold text-[#002B11] transition hover:border-[#00852F] hover:bg-[#00852F]/14"
                        >
                          <span>Review us on TripAdvisor</span>
                          <ExternalLink size={14} className="text-[#00852F]" aria-hidden="true" />
                        </a>
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <Link
                        href="/reviews"
                        className="inline-flex min-h-tap items-center gap-2 rounded-xl bg-brand px-5 text-[14px] font-bold text-ink transition hover:bg-brand-hover"
                      >
                        <span>See Verified Reviews Hub</span>
                        <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </div>
              </section>

              {/* Share & Save Card (only when a referral or guest share code is present) */}
              {referralCode && (
                <section
                  aria-label="Share and save referral code"
                  className="rounded-[22px] border border-brand/30 bg-white p-5 shadow-ds-card sm:p-7"
                >
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-deep">
                      <Gift size={20} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-[18px] font-bold text-ink">
                        Share &amp; Save ฿{discountThb.toLocaleString("en-US")}
                      </h2>
                      <p className="mt-1 text-[13.5px] leading-5 text-slate-600">
                        {referralKind === "member_friend"
                          ? `Share with friends for ฿${discountThb.toLocaleString("en-US")} off their first ride (min ฿${minFareThb.toLocaleString("en-US")}). You earn a ฿${discountThb.toLocaleString("en-US")} thank-you coupon after they ride.`
                          : `Use for ฿${discountThb.toLocaleString("en-US")} off your next Waydidi ride or share with up to 4 friends (min ฿${minFareThb.toLocaleString("en-US")}${formattedExpiry ? `, valid until ${formattedExpiry}` : ""}).`}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <div className="flex min-h-[48px] flex-1 items-center justify-between gap-3 rounded-xl border border-dashed border-brand/45 bg-cream/70 px-4">
                      <span
                        data-referral-code={referralCode}
                        className="select-all font-mono text-[17px] font-bold tracking-[0.08em] text-ink"
                      >
                        {referralCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(referralCode)}
                        className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#D5DAE1] bg-white px-3 text-[13px] font-semibold text-ink transition hover:border-brand hover:bg-brand-wash/50"
                      >
                        {copiedCode ? (
                          <>
                            <Check size={14} className="text-success" aria-hidden="true" />
                            <span className="text-success">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={14} aria-hidden="true" />
                            <span>Copy code</span>
                          </>
                        )}
                      </button>
                    </div>

                    {whatsappShareHref && (
                      <a
                        href={whatsappShareHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 text-[14px] font-bold text-white transition hover:bg-[#15803D]"
                      >
                        <Share2 size={16} aria-hidden="true" />
                        <span>Share on WhatsApp</span>
                      </a>
                    )}
                  </div>
                </section>
              )}
            </div>
          )
        ) : (
          /* Post-Ride Review + Cashless Tip Form */
          <form onSubmit={handleSubmitReview} className="space-y-5" noValidate>
            {/* Card 2: Ratings & Written Review */}
            <section className="rounded-[22px] border border-[#E5E7EB] bg-white p-5 shadow-ds-card sm:p-7">
              <h2 className="text-[19px] font-bold tracking-[-.015em] text-ink">
                1. Rate your transfer
              </h2>
              <p className="mt-1 text-[13.5px] text-slate-600">
                Select stars for your overall ride and key service moments.
              </p>

              {/* Overall Star Rating */}
              <div className="mt-5 rounded-2xl border border-[#EFE6DA] bg-cream/65 p-4 sm:p-5">
                <label
                  htmlFor="rating-overall"
                  className="block text-[14.5px] font-bold text-ink"
                >
                  Overall experience <span className="text-brand-deep">*</span>
                </label>
                <div className="mt-2">
                  <StarRatingInput
                    id="rating-overall"
                    label="Overall trip rating"
                    value={rating}
                    onChange={setRating}
                    size="lg"
                  />
                </div>
              </div>

              {/* Sub-Ratings: Punctuality, Vehicle, Driver */}
              <div className="mt-5 divide-y divide-[#F0F1F4] rounded-2xl border border-[#EAECEF] bg-white px-4 sm:px-5">
                <div className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2.5">
                    <Clock3 size={17} className="shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <p className="text-[14px] font-semibold text-ink">Punctuality</p>
                      <p className="text-[12px] text-slate-500">On-time pickup &amp; smooth arrival</p>
                    </div>
                  </div>
                  <StarRatingInput
                    label="Punctuality rating"
                    value={punctualityRating}
                    onChange={setPunctualityRating}
                    size="sm"
                  />
                </div>

                <div className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2.5">
                    <CarFront size={17} className="shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <p className="text-[14px] font-semibold text-ink">Vehicle</p>
                      <p className="text-[12px] text-slate-500">Cleanliness, air-conditioning &amp; space</p>
                    </div>
                  </div>
                  <StarRatingInput
                    label="Vehicle rating"
                    value={vehicleRating}
                    onChange={setVehicleRating}
                    size="sm"
                  />
                </div>

                <div className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2.5">
                    <UserCheck size={17} className="shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <p className="text-[14px] font-semibold text-ink">Driver</p>
                      <p className="text-[12px] text-slate-500">Safe driving, courtesy &amp; communication</p>
                    </div>
                  </div>
                  <StarRatingInput
                    label="Driver rating"
                    value={driverRating}
                    onChange={setDriverRating}
                    size="sm"
                  />
                </div>
              </div>

              {/* Comment Box */}
              <div className="mt-5">
                <div className="flex items-baseline justify-between">
                  <label
                    htmlFor="review-comment"
                    className="text-[14px] font-semibold text-ink"
                  >
                    Share your experience <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <span className="text-[12px] tabular-nums text-slate-500">
                    {comment.length} / 1500
                  </span>
                </div>
                <textarea
                  id="review-comment"
                  rows={4}
                  maxLength={1500}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="How was meeting your driver, the car comfort, and the route?"
                  className="mt-1.5 w-full rounded-xl border border-[#D5DAE1] bg-[#F9FAFB] px-3.5 py-3 text-[14.5px] leading-6 text-ink placeholder:text-slate-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/25"
                />
              </div>

              {/* Optional Display Name + Country */}
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reviewer-name"
                    className="block text-[13.5px] font-semibold text-ink"
                  >
                    Display name <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <input
                    id="reviewer-name"
                    type="text"
                    maxLength={60}
                    value={reviewerName}
                    onChange={(e) => setReviewerName(e.target.value)}
                    placeholder="e.g. Sarah M."
                    className="mt-1.5 min-h-tap w-full rounded-xl border border-[#D5DAE1] bg-[#F9FAFB] px-3.5 text-[14.5px] text-ink placeholder:text-slate-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/25"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reviewer-country"
                    className="block text-[13.5px] font-semibold text-ink"
                  >
                    Country <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <input
                    id="reviewer-country"
                    type="text"
                    maxLength={60}
                    value={reviewerCountry}
                    onChange={(e) => setReviewerCountry(e.target.value)}
                    placeholder="e.g. United Kingdom"
                    className="mt-1.5 min-h-tap w-full rounded-xl border border-[#D5DAE1] bg-[#F9FAFB] px-3.5 text-[14.5px] text-ink placeholder:text-slate-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/25"
                  />
                </div>
              </div>

              <p className="mt-4 flex items-center gap-2 text-[12.5px] text-slate-600">
                <Award size={15} className="shrink-0 text-brand-deep" aria-hidden="true" />
                <span>
                  Verified reviews feed directly into Waydidi&apos;s driver quality score so great drivers get priority trips.
                </span>
              </p>
            </section>

            {/* Card 3: Optional Cashless Driver Tip */}
            <section className="rounded-[22px] border border-brand/25 bg-white p-5 shadow-ds-card sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-deep">
                    <HeartHandshake size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-[19px] font-bold tracking-[-.015em] text-ink">
                      2. Add a cashless driver tip{" "}
                      <span className="text-[14px] font-medium text-slate-500">(optional)</span>
                    </h2>
                    <p className="mt-0.5 text-[13.5px] text-slate-600">
                      Say thank you without digging for Baht notes—100% goes to your driver.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[11.5px] font-semibold text-success">
                  <Sparkles size={12} aria-hidden="true" />
                  100% to driver
                </span>
              </div>

              <div
                className="mt-5 grid grid-cols-3 gap-2.5 sm:grid-cols-6"
                role="group"
                aria-label="Select cashless driver tip amount in Thai Baht"
              >
                <button
                  type="button"
                  onClick={() => setTipSelection("none")}
                  className={`min-h-[48px] cursor-pointer rounded-xl border px-3 text-[14px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                    tipSelection === "none"
                      ? "border-ink bg-ink text-white"
                      : "border-[#D5DAE1] bg-white text-slate-700 hover:border-brand/60"
                  }`}
                >
                  No tip
                </button>

                {TIP_PRESETS_THB.map((amount) => {
                  const selected = tipSelection === amount;
                  return (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => setTipSelection(amount)}
                      className={`min-h-[48px] cursor-pointer rounded-xl border px-3 text-[15px] font-bold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                        selected
                          ? "border-brand bg-brand-soft text-brand-deep shadow-xs ring-1 ring-brand/40"
                          : "border-[#D5DAE1] bg-white text-ink hover:border-brand/60 hover:bg-brand-wash/40"
                      }`}
                    >
                      ฿{amount}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setTipSelection("custom")}
                  className={`min-h-[48px] cursor-pointer rounded-xl border px-3 text-[14px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${
                    tipSelection === "custom"
                      ? "border-brand bg-brand-soft text-brand-deep ring-1 ring-brand/40"
                      : "border-[#D5DAE1] bg-white text-ink hover:border-brand/60 hover:bg-brand-wash/40"
                  }`}
                >
                  Custom
                </button>
              </div>

              {tipSelection === "custom" && (
                <div className="mt-4 max-w-[260px]">
                  <label
                    htmlFor="custom-tip-thb"
                    className="block text-[13px] font-semibold text-ink"
                  >
                    Custom tip amount (฿{MIN_TIP_THB} – ฿{MAX_TIP_THB.toLocaleString("en-US")})
                  </label>
                  <div className="relative mt-1.5">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] font-bold text-slate-500"
                    >
                      ฿
                    </span>
                    <input
                      id="custom-tip-thb"
                      type="number"
                      inputMode="numeric"
                      min={MIN_TIP_THB}
                      max={MAX_TIP_THB}
                      step={10}
                      value={customTipThb}
                      onChange={(e) => setCustomTipThb(e.target.value)}
                      placeholder="250"
                      className="min-h-tap w-full rounded-xl border border-[#D5DAE1] bg-[#F9FAFB] pr-3.5 pl-8 text-[15px] font-semibold tabular-nums text-ink focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/25"
                    />
                  </div>
                </div>
              )}

              <p className="mt-4 text-[12.5px] text-slate-500">
                Processed securely in Thai Baht (THB) after your review is saved. If online tipping is unavailable right now, you are always welcome to tip your driver in cash.
              </p>
            </section>

            {/* Error Alert */}
            {submitError && (
              <div
                role="alert"
                className="rounded-2xl border border-danger/25 bg-danger-soft px-4 py-3 text-[14px] font-medium text-danger"
              >
                {submitError}
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={submitting || tipping}
              className="inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand px-6 text-[16px] font-bold text-ink shadow-sm transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>
                {submitting
                  ? "Publishing verified review…"
                  : tipping
                    ? "Opening secure tip checkout…"
                    : validActiveTip
                      ? `Submit Verified Review & Tip ฿${validActiveTip.toLocaleString("en-US")}`
                      : "Submit Verified Review"}
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </form>
        )}

        {/* Standalone Cashless Driver Tip Card — 4–5★ Verified Reviews Only */}
        {isAlreadyReviewed && isHighRating && (
          <section className="rounded-[22px] border border-brand/25 bg-white p-5 shadow-ds-card sm:p-7">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-deep">
                <HeartHandshake size={20} aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-[18px] font-bold text-ink">
                  Send a cashless tip to your driver
                </h2>
                <p className="mt-0.5 text-[13.5px] text-slate-600">
                  100% of your Thai Baht tip goes directly to your driver via secure online checkout, or you can tip in cash.
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {TIP_PRESETS_THB.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  disabled={tipping}
                  onClick={() => {
                    setTipSelection(amount);
                    void startTipCheckout(amount);
                  }}
                  className="min-h-[48px] cursor-pointer rounded-xl border border-brand/35 bg-brand-wash/60 px-3 text-[15px] font-bold tabular-nums text-brand-deep transition hover:border-brand hover:bg-brand-soft disabled:opacity-60"
                >
                  Tip ฿{amount}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setTipSelection("custom")}
                className="min-h-[48px] cursor-pointer rounded-xl border border-[#D5DAE1] bg-white px-3 text-[14px] font-semibold text-ink transition hover:border-brand"
              >
                Custom ฿
              </button>
            </div>

            {tipSelection === "custom" && (
              <div className="mt-4 flex flex-wrap items-end gap-2.5">
                <div className="w-[200px]">
                  <label
                    htmlFor="standalone-custom-tip"
                    className="block text-[12.5px] font-semibold text-ink"
                  >
                    Amount (฿{MIN_TIP_THB}–฿{MAX_TIP_THB.toLocaleString("en-US")})
                  </label>
                  <input
                    id="standalone-custom-tip"
                    type="number"
                    inputMode="numeric"
                    min={MIN_TIP_THB}
                    max={MAX_TIP_THB}
                    step={10}
                    value={customTipThb}
                    onChange={(e) => setCustomTipThb(e.target.value)}
                    placeholder="250"
                    className="mt-1 min-h-tap w-full rounded-xl border border-[#D5DAE1] bg-[#F9FAFB] px-3.5 text-[15px] font-semibold tabular-nums text-ink focus:border-brand focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={tipping}
                  onClick={() => void startTipCheckout(Number(customTipThb.trim()))}
                  className="inline-flex min-h-tap cursor-pointer items-center justify-center rounded-xl bg-brand px-5 text-[14px] font-bold text-ink transition hover:bg-brand-hover disabled:opacity-60"
                >
                  {tipping ? "Starting…" : "Send tip"}
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
