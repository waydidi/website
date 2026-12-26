import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CarFront,
  CheckCircle2,
  Gift,
  Globe2,
  Percent,
  Tag,
  Video,
} from "lucide-react";
import { CreatorApplyForm } from "@/components/ecosystem/creator-apply-form";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, breadcrumbSchema } from "@/components/seo";
import {
  PARTNER_DEFAULT_COMMISSION_PERCENT,
  PARTNER_DEFAULT_DISCOUNT_PERCENT,
} from "@/lib/partner-hub-rules";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/creators";

export const metadata: Metadata = {
  title: "Thailand Travel Creators & Affiliate Program | Waydidi",
  description:
    "Partner with Waydidi as a Thailand YouTuber, TikToker, or travel blogger. Earn 8%–12% commission, share 5% audience codes, and request shoot transfers.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const CREATOR_PERKS = [
  {
    title: "Complimentary Thailand rides for qualified shoots",
    body: "Filming in Bangkok, Phuket, Pattaya, Hua Hin, Krabi, or Chiang Mai? Approved creators can request hosted airport pickups, intercity transfers, or private day-trip drivers to document real door-to-door travel.",
    Icon: CarFront,
  },
  {
    title: "Custom audience promo code (5% off)",
    body: `Give your subscribers a memorable code (e.g. YOURNAME5) that unlocks ${PARTNER_DEFAULT_DISCOUNT_PERCENT}% off upfront fixed fares, paired with your 30-day attribution link (?ref=your-slug).`,
    Icon: Tag,
  },
  {
    title: "8% to 12% recurring affiliate commission",
    body: "Start at 8% on every completed ride, automatically unlock Silver (+2% at 10 rides) and Gold (+4% = 12% at 30+ completed rides). No earning caps on evergreen YouTube guides or SEO articles.",
    Icon: Percent,
  },
] as const;

const TIERS = [
  {
    tier: "Starter",
    rides: "0 – 9 completed rides",
    rate: `${PARTNER_DEFAULT_COMMISSION_PERCENT}%`,
    perks: "Custom tracking link, personal 5% audience promo code, and live creator dashboard.",
    highlight: false,
  },
  {
    tier: "Silver",
    rides: "10 – 29 completed rides",
    rate: `${PARTNER_DEFAULT_COMMISSION_PERCENT + 2}%`,
    perks: "Automatic +2% commission boost plus priority consideration for hosted airport rides in Thailand.",
    highlight: false,
  },
  {
    tier: "Gold",
    rides: "30+ completed rides",
    rate: `${PARTNER_DEFAULT_COMMISSION_PERCENT + 4}%`,
    perks: "Maximum 12% recurring commission, VIP Alphard / SUV shoot support, and quarterly co-marketing.",
    highlight: true,
  },
] as const;

const STORY_IDEAS = [
  {
    title: "BKK Airport Arrival Survival Guide",
    format: "YouTube Vlog · TikTok Reel",
    detail:
      "Compare taxi queues against pre-booked Meet & Greet straight to Sukhumvit, Pattaya, or Hua Hin.",
    image: "/destinations/bangkok.webp",
  },
  {
    title: "Phuket & Island Pier Direct Connections",
    format: "Travel Blog · Shorts",
    detail:
      "Show families and groups stepping off HKT into a private SUV or 10-seat van straight to Patong or island piers.",
    image: "/destinations/phuket.webp",
  },
  {
    title: "Day Trips from Bangkok with a Private Driver",
    format: "YouTube Guide · Instagram Carousel",
    detail:
      "Ayutthaya temples, Kanchanaburi River Kwai, or Hua Hin cafes in one air-conditioned day without public transit transfers.",
    image: "/destinations/ayutthaya.webp",
  },
] as const;

export default function CreatorsPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Travel Creators Program", path: URL_PATH },
  ];

  return (
    <main className="font-home overflow-x-clip bg-white text-[#15161C]">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      {/* Split Light/Canvas Hero with Real Waydidi Photography */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Waydidi Travel Creators Program
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Film across Thailand and earn on every ride your audience books
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Built for YouTubers, TikTokers, Instagram storytellers, and Thailand travel
                bloggers. Unlock hosted airport and intercity rides, a personal 5% follower promo
                code, and 8%–12% affiliate payouts with 30-day cookie tracking.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#apply-creator"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Apply as a Creator
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <Link
                  href="/gift-cards"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  <Gift className="size-4 text-brand-deep" aria-hidden="true" />
                  Giveaway Gift Cards
                </Link>
              </div>
              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13.5px] font-medium text-[#4A4F5A]">
                <span className="inline-flex items-center gap-1.5">
                  <Video className="size-4 text-brand-deep" aria-hidden="true" />
                  YouTube · TikTok · Instagram · Blogs
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Globe2 className="size-4 text-brand-deep" aria-hidden="true" />
                  30-day referral cookie (<code className="font-mono text-[#15161C]">?ref=slug</code>)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                  Live ride tracking
                </span>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/10] w-full">
                <Image
                  src="/hero-driver-customer.webp"
                  alt="Travelers boarding a private Waydidi airport transfer in Thailand"
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
              </div>
              <div className="grid grid-cols-2 divide-x divide-black/[0.08] border-t border-black/[0.08] p-4">
                <div className="pr-3">
                  <p className="text-[12px] font-medium text-[#5B616E]">Commission tiers</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    8% → 10% → 12%
                  </p>
                </div>
                <div className="pl-4">
                  <p className="text-[12px] font-medium text-[#5B616E]">Audience discount</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    {PARTNER_DEFAULT_DISCOUNT_PERCENT}% off fixed fares
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Core Perks */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Creator benefits
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Practical travel perks plus evergreen monetization
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Every Thailand itinerary video or blog post answers the same viewer question:
              &ldquo;How did you get from the airport to your hotel?&rdquo; Waydidi turns that
              moment into genuine viewer value and recurring commission.
            </p>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {CREATOR_PERKS.map(({ title, body, Icon }) => (
              <article
                key={title}
                className="rounded-2xl border border-black/[0.08] bg-canvas p-6"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <h3 className="text-[18px] font-semibold leading-[1.3] text-[#15161C]">
                    {title}
                  </h3>
                </div>
                <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Commission Tiers */}
      <section className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Automatic tier upgrades
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                Your commission grows as your referrals scale
              </h2>
            </div>
            <span className="rounded-full border border-black/10 bg-white px-4 py-1.5 text-[13px] font-medium text-[#4A4F5A]">
              Paid on completed rides · Zero cap
            </span>
          </div>

          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {TIERS.map((item) => (
              <article
                key={item.tier}
                className={`rounded-2xl border p-6 ${
                  item.highlight
                    ? "border-brand bg-brand-wash"
                    : "border-black/[0.08] bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[18px] font-semibold text-[#15161C]">{item.tier}</h3>
                  <span className="rounded-full bg-brand px-3 py-0.5 text-[13px] font-semibold text-ink">
                    {item.rate}
                  </span>
                </div>
                <p className="mt-1.5 text-[13px] font-semibold text-brand-deep">{item.rides}</p>
                <p className="mt-3 text-[14px] leading-[1.6] text-[#4A4F5A]">{item.perks}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Content Inspiration */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              High-converting Thailand formats
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Stories travelers actually search for before landing
            </h2>
          </div>

          <div className="mt-7 grid gap-5 md:grid-cols-3">
            {STORY_IDEAS.map((idea) => (
              <article
                key={idea.title}
                className="overflow-hidden rounded-2xl border border-black/[0.08] bg-canvas"
              >
                <div className="relative h-[175px] w-full bg-[#15161C]">
                  <Image
                    src={idea.image}
                    alt={idea.title}
                    fill
                    loading="eager"
                    unoptimized
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover"
                  />
                  <span className="absolute left-3.5 top-3.5 rounded-full bg-black/70 px-3 py-1 text-[11px] font-semibold text-white">
                    {idea.format}
                  </span>
                </div>
                <div className="p-5">
                  <h3 className="text-[17px] font-semibold leading-[1.3] text-[#15161C]">
                    {idea.title}
                  </h3>
                  <p className="mt-2 text-[14px] leading-[1.6] text-[#4A4F5A]">{idea.detail}</p>
                </div>
              </article>
            ))}
          </div>

          {/* Brand Credibility Links */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/[0.08] bg-canvas p-5 sm:p-6">
            <div>
              <p className="text-[15.5px] font-semibold text-[#15161C]">
                Need Waydidi logos, media facts, or brand boilerplate?
              </p>
              <p className="mt-0.5 text-[13.5px] text-[#4A4F5A]">
                Visit our Newsroom, Green Fleet overview, or Thailand Careers page.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/press"
                className="inline-flex min-h-tap items-center rounded-full border border-black/15 bg-white px-4 text-[13.5px] font-semibold text-[#15161C] transition hover:border-brand"
              >
                Press &amp; Media Kit
              </Link>
              <Link
                href="/sustainability"
                className="inline-flex min-h-tap items-center rounded-full border border-black/15 bg-white px-4 text-[13.5px] font-semibold text-[#15161C] transition hover:border-brand"
              >
                Green Fleet
              </Link>
              <Link
                href="/careers"
                className="inline-flex min-h-tap items-center rounded-full border border-black/15 bg-white px-4 text-[13.5px] font-semibold text-[#15161C] transition hover:border-brand"
              >
                Careers
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Creator Application Form */}
      <section
        id="apply-creator"
        className="scroll-mt-24 border-t border-black/[0.06] bg-canvas py-12 sm:py-16"
      >
        <div className="mx-auto max-w-[820px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Join the roster
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Apply to the Waydidi Creators Program
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Open to creators actively publishing Thailand travel guides, vlogs, or itineraries. We
              review applications within 2 working days.
            </p>
          </div>
          <div className="mt-7">
            <CreatorApplyForm />
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
