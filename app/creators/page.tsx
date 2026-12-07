import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  Camera,
  CarFront,
  CheckCircle2,
  Clapperboard,
  Gift,
  Globe2,
  Percent,
  Sparkles,
  Tag,
  TrendingUp,
  Video,
} from "lucide-react";
import { CreatorApplyForm } from "@/components/ecosystem/creator-apply-form";
import { PublicFooter } from "@/components/public-footer";
import { JsonLd, breadcrumbSchema } from "@/components/seo";
import {
  PARTNER_DEFAULT_COMMISSION_PERCENT,
  PARTNER_DEFAULT_DISCOUNT_PERCENT,
} from "@/lib/partner-hub-rules";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/creators";

export const metadata: Metadata = {
  title: "Waydidi Travel Creators Program | Thailand YouTubers, TikTokers & Bloggers",
  description:
    "Join the Waydidi Travel Creators Program in Thailand. Get complimentary airport & intercity transfers for qualified shoots, custom audience promo codes, and 8%–12% recurring affiliate commissions.",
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
    body: `Give your subscribers a memorable code (e.g. YOURNAME5) that unlocks ${PARTNER_DEFAULT_DISCOUNT_PERCENT}% off upfront fixed fares — paired with your 30-day attribution link (?ref=your-slug).`,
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
  },
  {
    tier: "Silver",
    rides: "10 – 29 completed rides",
    rate: `${PARTNER_DEFAULT_COMMISSION_PERCENT + 2}%`,
    perks: "Automatic +2% commission boost plus priority consideration for hosted airport rides in Thailand.",
  },
  {
    tier: "Gold",
    rides: "30+ completed rides",
    rate: `${PARTNER_DEFAULT_COMMISSION_PERCENT + 4}%`,
    perks: "Maximum 12% recurring commission, VIP Alphard / SUV shoot support, and quarterly co-marketing.",
  },
] as const;

const STORY_IDEAS = [
  {
    title: "BKK Airport Arrival Survival Guide",
    format: "YouTube Vlog · TikTok Reel",
    detail: "Compare taxi queues vs. pre-booked Meet & Greet straight to Sukhumvit, Pattaya, or Hua Hin.",
    image: "/destinations/bangkok.webp",
  },
  {
    title: "Phuket & Island Pier Seamless Connections",
    format: "Travel Blog · Shorts",
    detail: "Show families and groups stepping off HKT into a private SUV or 10-seat van straight to Patong or piers.",
    image: "/destinations/phuket.webp",
  },
  {
    title: "Hidden Day Trips from Bangkok with a Private Driver",
    format: "YouTube Guide · Instagram Carousel",
    detail: "Ayutthaya temples, Kanchanaburi River Kwai, or Hua Hin cafes in one calm, air-conditioned day.",
    image: "/destinations/ayutthaya.webp",
  },
] as const;

export default function CreatorsPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Travel Creators Program", path: URL_PATH },
  ];

  return (
    <main className="font-home bg-[#F4F6FA] text-[#15161C]">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      {/* Hero */}
      <section className="relative overflow-hidden bg-[#15161C] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <Image
            src="/hero-driver-customer.webp"
            alt=""
            fill
            priority
            unoptimized
            sizes="100vw"
            className="object-cover object-center opacity-40"
          />
          <div className="absolute inset-0 bg-[linear-gradient(110deg,rgba(21,22,28,0.92)_0%,rgba(21,22,28,0.72)_55%,rgba(21,22,28,0.52)_100%)]" />
        </div>

        <div className="relative z-10 mx-auto max-w-[1160px] px-5 py-16 sm:px-6 sm:py-22 lg:px-8">
          <div className="max-w-[700px]">
            <p className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/15 px-3.5 py-1 text-[12px] font-bold uppercase tracking-wider text-[#FFB55A]">
              <Clapperboard size={14} aria-hidden="true" />
              Waydidi Travel Creators Program
            </p>
            <h1 className="mt-4 text-[32px] font-bold leading-[1.12] tracking-[-.025em] sm:text-[46px]">
              Film Thailand seamlessly. Earn recurring commission on every ride your audience books.
            </h1>
            <p className="mt-4 text-[16px] leading-7 text-white/85 sm:text-[18px]">
              Built for YouTubers, TikTokers, Instagram storytellers, and Thailand travel bloggers. Unlock hosted
              airport &amp; intercity rides, a personal 5% follower promo code, and 8%–12% affiliate payouts with 30-day
              cookie tracking.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#apply-creator"
                className="inline-flex min-h-[50px] items-center justify-center rounded-full bg-brand px-7 text-[15.5px] font-bold text-ink shadow-[0_8px_24px_rgba(255,138,5,0.35)] transition hover:bg-brand-hover"
              >
                Apply as a Creator
              </a>
              <Link
                href="/gift-cards"
                className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full border border-white/25 bg-white/10 px-6 text-[15px] font-semibold text-white transition hover:bg-white/20"
              >
                <Gift size={16} aria-hidden="true" />
                Giveaway Gift Cards
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px] font-semibold text-white/80">
              <span className="inline-flex items-center gap-1.5">
                <Video size={16} className="text-brand" aria-hidden="true" />
                YouTube · TikTok · Instagram · Travel Blogs
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Globe2 size={16} className="text-brand" aria-hidden="true" />
                30-day referral cookie (<code className="font-mono text-[#FFB55A]">?ref=your-slug</code>)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={16} className="text-brand" aria-hidden="true" />
                Transparent live ride tracking
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Core Perks */}
      <section className="bg-white py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">
              Creator benefits
            </p>
            <h2 className="mt-2 text-[26px] font-bold leading-[1.2] tracking-[-.02em] text-[#15161C] sm:text-[34px]">
              Practical travel perks plus evergreen monetization
            </h2>
            <p className="mt-2.5 text-[15px] leading-6 text-[#4B5563]">
              Every Thailand itinerary video or blog post answers the same viewer question: &ldquo;How did you get from
              the airport to your hotel?&rdquo; Waydidi turns that moment into genuine viewer value and reliable
              commission.
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {CREATOR_PERKS.map(({ title, body, Icon }) => (
              <article key={title} className="rounded-[24px] border border-[#E5E9F0] bg-[#F8FAFC] p-6">
                <span className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand-deep">
                  <Icon size={23} aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-[19px] font-bold leading-snug text-[#15161C]">{title}</h3>
                <p className="mt-2.5 text-[14.5px] leading-6 text-[#4B5563]">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Commission Tiers */}
      <section className="py-14 sm:py-18">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="rounded-[28px] bg-[#15161C] p-6 text-white sm:p-10">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-[#FFB55A]">
                  <TrendingUp size={14} aria-hidden="true" />
                  Automatic tier upgrades
                </p>
                <h2 className="mt-2 text-[26px] font-bold tracking-[-.02em] sm:text-[34px]">
                  Your commission grows as your referrals scale
                </h2>
              </div>
              <span className="rounded-full bg-white/10 px-4 py-1.5 text-[13px] font-semibold text-white/85">
                Paid on completed rides · Zero cap
              </span>
            </div>

            <div className="mt-7 grid gap-4 md:grid-cols-3">
              {TIERS.map((item, idx) => (
                <div
                  key={item.tier}
                  className={`rounded-[22px] border p-5 ${
                    idx === 2
                      ? "border-brand/60 bg-gradient-to-b from-brand/20 to-white/5"
                      : "border-white/15 bg-white/5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[16px] font-bold text-white">{item.tier}</span>
                    <span className="rounded-full bg-brand px-3 py-0.5 text-[13px] font-extrabold text-ink">
                      {item.rate}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] font-semibold text-[#FFB55A]">{item.rides}</p>
                  <p className="mt-3 text-[14px] leading-6 text-white/80">{item.perks}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Content Inspiration */}
      <section className="bg-white py-14 sm:py-18">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
              <Camera size={14} aria-hidden="true" />
              High-converting Thailand formats
            </p>
            <h2 className="mt-2 text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[32px]">
              Stories travelers actually search for before landing
            </h2>
          </div>

          <div className="mt-7 grid gap-5 md:grid-cols-3">
            {STORY_IDEAS.map((idea) => (
              <article
                key={idea.title}
                className="overflow-hidden rounded-[22px] border border-[#E5E9F0] bg-[#F8FAFC]"
              >
                <div className="relative h-[165px] w-full bg-[#15161C]">
                  <Image
                    src={idea.image}
                    alt={idea.title}
                    fill
                    loading="eager"
                    unoptimized
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover"
                  />
                  <span className="absolute left-3.5 top-3.5 rounded-full bg-black/65 px-3 py-1 text-[11px] font-bold text-white backdrop-blur-xs">
                    {idea.format}
                  </span>
                </div>
                <div className="p-5">
                  <h3 className="text-[17px] font-bold text-[#15161C]">{idea.title}</h3>
                  <p className="mt-2 text-[14px] leading-6 text-[#4B5563]">{idea.detail}</p>
                </div>
              </article>
            ))}
          </div>

          {/* Brand Credibility Links */}
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-[#E5E9F0] bg-[#FFF8EF] p-5">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand text-ink">
                <Sparkles size={20} aria-hidden="true" />
              </span>
              <div>
                <p className="text-[15.5px] font-bold text-[#15161C]">Need Waydidi logos, media facts, or brand boilerplate?</p>
                <p className="text-[13.5px] text-[#4B5563]">
                  Visit our Newsroom, Green Fleet overview, or Thailand Careers page.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/press"
                className="inline-flex min-h-[40px] items-center rounded-full bg-white px-4 text-[13px] font-bold text-[#15161C] ring-1 ring-[#DCE1EA] transition hover:border-brand"
              >
                Press &amp; Media Kit
              </Link>
              <Link
                href="/sustainability"
                className="inline-flex min-h-[40px] items-center rounded-full bg-white px-4 text-[13px] font-bold text-[#15161C] ring-1 ring-[#DCE1EA] transition hover:border-brand"
              >
                Green Fleet
              </Link>
              <Link
                href="/careers"
                className="inline-flex min-h-[40px] items-center rounded-full bg-white px-4 text-[13px] font-bold text-[#15161C] ring-1 ring-[#DCE1EA] transition hover:border-brand"
              >
                Careers
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Creator Application Form */}
      <section id="apply-creator" className="scroll-mt-24 py-14 sm:py-20">
        <div className="mx-auto max-w-[820px] px-5 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">Join the roster</p>
            <h2 className="mt-2 text-[28px] font-bold tracking-[-.025em] text-[#15161C] sm:text-[36px]">
              Apply to the Waydidi Creators Program
            </h2>
            <p className="mx-auto mt-2.5 max-w-lg text-[15px] leading-6 text-[#4B5563]">
              Open to creators actively publishing Thailand travel guides, vlogs, or itineraries. We review applications
              within 2 working days.
            </p>
          </div>
          <div className="mt-8">
            <CreatorApplyForm />
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
