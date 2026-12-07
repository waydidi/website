import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { WaydidiFooter } from "@/components/home/footer";
import { PromotionsBoardClient } from "@/components/promotions/promotions-board-client";
import { PromotionsHeader } from "@/components/promotions/promotions-header";
import { promotionDate } from "@/lib/promotion-content";
import {
  publicMonthlyPromotions,
  publishedPromotionPages,
} from "@/lib/promotion-pages";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Private transfer promotions and offers | Waydidi",
  description:
    "Discover current Waydidi promotion codes for private transfers and hourly drivers in Thailand. Copy active monthly discount codes and view offer terms before booking.",
  alternates: { canonical: `${SITE_URL}/promotions` },
  openGraph: {
    title: "Private transfer promotions and offers | Waydidi",
    description:
      "Copy active monthly Waydidi promo codes for private transfers, airport pickups, and hourly private drivers in Thailand.",
    type: "website",
    url: `${SITE_URL}/promotions`,
  },
};

const HOW_TO_STEPS = [
  "Choose your pickup, drop-off, date, and private vehicle on waydidi.com.",
  "Check the promo code's minimum fare, eligible service (transfer, hourly driver, or round trip), and validity dates.",
  "Paste or tap your copied promo code in the promotion field during checkout before payment.",
  "Verify the discounted THB total is applied cleanly before confirming your booking.",
] as const;

const PROMO_FAQS = [
  {
    q: "Can existing Waydidi customers use promo codes on this page?",
    a: "Yes. Codes without a New users badge can be applied by returning customers on eligible private transfers, airport pickups, round trips, and hourly private drivers.",
  },
  {
    q: "Is there a minimum fare to apply a Waydidi promo code?",
    a: "Each promo code lists its own minimum fare in the table above. Codes marked No minimum can be used on any eligible ride fare.",
  },
  {
    q: "Can I combine a promo code with member tier discounts?",
    a: "Only one promo code can be applied per booking. Check the checkout summary to see the exact discounted THB total before paying.",
  },
  {
    q: "Why is my promo code not applying at checkout?",
    a: "Double-check that your ride meets the minimum fare, matches the eligible service type (Transfer, By the hour, or Round trip), falls within the valid dates, and has not reached its per-customer or campaign redemption limit.",
  },
  {
    q: "Are all promo codes on this page valid all month?",
    a: "Every code shown above is currently active based on Bangkok time, though seasonal campaigns may end earlier once their dates pass or redemption quota is filled.",
  },
] as const;

function formatCampaignDiscount(p: {
  discount_type: string;
  discount_value: number;
  max_discount: number | null;
}) {
  if (p.discount_type === "percent") {
    return `${p.discount_value}% off${
      p.max_discount ? ` · up to THB ${p.max_discount.toLocaleString("en-US")}` : ""
    }`;
  }
  return `THB ${p.discount_value.toLocaleString("en-US")} off`;
}

function formatBangkokMonthYear(date: Date): string {
  return date.toLocaleDateString("en-US", {
    timeZone: "Asia/Bangkok",
    month: "long",
    year: "numeric",
  });
}

function formatBangkokLongDate(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return safe.toLocaleDateString("en-GB", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function escapeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

export default async function PromotionsPage({
  searchParams,
}: {
  searchParams?: Promise<{ q?: string }>;
}) {
  const [monthlyPromotions, campaignPages, resolvedSearch] = await Promise.all([
    publicMonthlyPromotions().catch(() => []),
    publishedPromotionPages().catch(() => []),
    searchParams ? searchParams.catch(() => ({ q: "" })) : Promise.resolve({ q: "" }),
  ]);

  const initialQuery = typeof resolvedSearch?.q === "string" ? resolvedSearch.q.trim() : "";
  const monthYear = formatBangkokMonthYear(new Date());

  const latestUpdatedIso = [...monthlyPromotions, ...campaignPages].reduce<string | null>(
    (latest, item) => {
      if (!item.updated_at) return latest;
      if (!latest || item.updated_at > latest) return item.updated_at;
      return latest;
    },
    null,
  );
  const lastUpdatedLabel = formatBangkokLongDate(latestUpdatedIso);
  const topHighlights = monthlyPromotions.slice(0, 3);

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: PROMO_FAQS.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };

  const featuredCampaignsSection = (
    <section
      id="featured-campaigns"
      aria-labelledby="published-campaigns-heading"
      className="scroll-mt-24"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2
          id="published-campaigns-heading"
          className="border-l-[6px] border-brand pl-[18px] font-home text-[22px] font-bold leading-snug tracking-[-.015em] text-[#3D4245] sm:text-[26px]"
        >
          Featured Waydidi Campaigns
        </h2>
        {campaignPages.length > 0 && (
          <p className="text-xs font-medium tabular-nums text-[#6B7280]">
            {campaignPages.length} {campaignPages.length === 1 ? "campaign" : "campaigns"}
          </p>
        )}
      </div>

      {campaignPages.length > 0 ? (
        <div className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {campaignPages.map((p) => (
            <Link
              key={p.promo_id}
              href={`/promotions/${p.slug}`}
              className="group flex flex-col overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white transition hover:-translate-y-0.5 hover:border-brand/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#FFF9F2]">
                {p.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- dynamic uploaded campaign artwork from /api/promotion-images
                  <img
                    src={p.image}
                    alt={p.image_alt || p.title}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                  />
                ) : (
                  <div className="grid h-full w-full place-items-center bg-gradient-to-br from-[#FFF0DF] to-[#FFF9F2] p-6 text-center">
                    <span className="font-mono text-2xl font-bold tracking-widest text-brand-deep">
                      {p.code}
                    </span>
                  </div>
                )}
                <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-ink shadow-xs">
                  {p.code}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-5">
                <p className="text-xs font-bold tabular-nums text-brand-deep">
                  {formatCampaignDiscount(p)}
                </p>
                <h3 className="mt-1.5 font-home text-[17px] font-bold leading-snug text-[#3D4245] group-hover:text-brand-deep">
                  {p.title}
                </h3>
                {p.excerpt && (
                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#4B5563]">
                    {p.excerpt}
                  </p>
                )}
                <div className="mt-auto flex items-center justify-between pt-4 text-xs text-[#6B7280]">
                  <span className="tabular-nums">
                    {promotionDate(p.starts_at)} – {promotionDate(p.ends_at)}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-brand-deep">
                    View offer
                    <ArrowRight size={14} aria-hidden="true" />
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-4 rounded-[14px] border border-[#E5E7EB] bg-[#F5F7FA] px-5 py-6 text-sm text-[#4B5563]">
          No featured campaign pages are published yet — you can copy and use any active
          promo code from the monthly code board above right away.
        </p>
      )}
    </section>
  );

  return (
    <div className="min-h-screen bg-white text-ink">
      <PromotionsHeader initialQuery={initialQuery} liveFilter />

      <main className="mx-auto max-w-[960px] px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
        {/* Section 1: Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-[13px] text-[#6B7280]"
        >
          <Link href="/" className="transition hover:text-brand-deep hover:underline">
            Home
          </Link>
          <ChevronRight size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
          <span aria-current="page" className="font-semibold text-[#3D4245]">
            Promotions
          </span>
        </nav>

        {/* Section 2: Left-aligned H1 + Last updated + Editorial Intro */}
        <header className="mt-6">
          <h1 className="font-home text-[30px] font-extrabold leading-tight tracking-[-.02em] text-[#3D4245] sm:text-[36px]">
            Waydidi Promo Codes — {monthYear}
          </h1>
          <p className="mt-2.5 text-[13.5px] font-medium text-[#6B7280]">
            Last updated {lastUpdatedLabel}
          </p>
          <div className="mt-4 space-y-3 text-[15.5px] leading-relaxed text-[#3D4245]">
            {topHighlights.length > 0 ? (
              <p>
                Active Waydidi promo codes for {monthYear} apply automatically at checkout when
                your route, service type, and minimum fare match each offer. Highlighted codes
                include{" "}
                {topHighlights.map((promo, index) => (
                  <span key={promo.id}>
                    {index > 0 && (index === topHighlights.length - 1 ? " and " : ", ")}
                    <strong className="font-bold text-[#21140a]">{promo.code}</strong> (
                    {formatCampaignDiscount(promo)})
                  </span>
                ))}
                .
              </p>
            ) : (
              <p>
                Find verified monthly Waydidi promo codes for private airport pickups, city-to-city
                transfers, round trips, and hourly private drivers across Thailand. Copy any active
                code below and apply it before confirming your ride.
              </p>
            )}
          </div>
        </header>

        {/* Sections 3–7: Recommended Table, CTA, Category Jump Strip, Featured Campaigns, Per-Category Tables */}
        <div className="mt-7">
          <PromotionsBoardClient
            promotions={monthlyPromotions}
            initialQuery={initialQuery}
            featuredCampaignsSlot={featuredCampaignsSection}
          />
        </div>

        {/* Section 8: How to Apply Promo Code */}
        <section
          id="how-to-apply"
          aria-labelledby="how-to-apply-heading"
          className="mt-12 scroll-mt-24"
        >
          <h2
            id="how-to-apply-heading"
            className="border-l-[6px] border-brand pl-[18px] font-home text-[22px] font-bold leading-snug tracking-[-.015em] text-[#3D4245] sm:text-[26px]"
          >
            How to apply a Waydidi promo code
          </h2>
          <ol className="mt-5 list-decimal space-y-2.5 pl-5 text-[15px] leading-relaxed text-[#3D4245]">
            {HOW_TO_STEPS.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
          <div className="mt-7 flex justify-center">
            <Link
              href="/#booking-search"
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-brand px-9 py-3.5 text-[15.5px] font-bold text-ink shadow-xs transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
            >
              Book your ride
            </Link>
          </div>
        </section>

        {/* Section 9: FAQ */}
        <section
          id="faq"
          aria-labelledby="promotions-faq-heading"
          className="mt-12 scroll-mt-24"
        >
          <h2
            id="promotions-faq-heading"
            className="border-l-[6px] border-brand pl-[18px] font-home text-[22px] font-bold leading-snug tracking-[-.015em] text-[#3D4245] sm:text-[26px]"
          >
            Frequently Asked Questions (FAQ)
          </h2>
          <div className="mt-5 space-y-6 rounded-[16px] bg-[#F5F7FA] p-6 sm:p-8">
            {PROMO_FAQS.map((item, index) => (
              <div key={index}>
                <h3 className="text-[16.5px] font-bold leading-snug text-[#3D4245]">
                  {item.q}
                </h3>
                <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#4B5563]">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: escapeJsonLd(faqSchema),
        }}
      />

      <WaydidiFooter />
    </div>
  );
}
