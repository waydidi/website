import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BellRing,
  CarFront,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Code2,
  FileSpreadsheet,
  MapPin,
  PlaneLanding,
  ShieldCheck,
} from "lucide-react";
import { CommissionCalculator } from "@/components/ecosystem/commission-calculator";
import { WidgetBuilder } from "@/components/ecosystem/widget-builder";
import { PartnerApplyForm } from "@/components/partner/apply-form";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, breadcrumbSchema, faqSchema } from "@/components/seo";
import {
  PARTNER_DEFAULT_COMMISSION_PERCENT,
  PARTNER_DEFAULT_DISCOUNT_PERCENT,
} from "@/lib/partner-hub-rules";
import { SITE_URL } from "@/lib/public-content";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

const URL_PATH = "/hotels";

export const metadata: Metadata = {
  title: "Private Transfers & Quote Widget for Hotels | Waydidi",
  description:
    "Automate pre-arrival airport pickups, pier transfers, and day trips for hotels in Phuket, Samui, Bangkok, and Hua Hin with our white-label widget.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const HOTEL_HUBS = [
  {
    region: "Phuket Resorts",
    image: "/destinations/phuket.webp",
    routes: "HKT Airport ↔ Bang Tao, Patong, Kata, Surin & Kamala",
    detail:
      "Flight-tracked Meet & Greet arrivals with cold towels, child seats on request, and Toyota Alphards for beachfront resorts.",
  },
  {
    region: "Koh Samui & Piers",
    image: "/destinations/surat-thani.webp",
    routes: "USM Airport, Nathon & Bangrak Piers ↔ Bophut, Chaweng, Lamai",
    detail:
      "Coordinated arrival pickups for boutique resorts and hillside retreats, synced with Surat Thani and Koh Phangan ferry timetables.",
  },
  {
    region: "Bangkok City & Riverside",
    image: "/destinations/bangkok.webp",
    routes: "BKK & DMK Airports ↔ Sukhumvit, Silom, Sathorn & Chao Phraya",
    detail:
      "24/7 executive sedans and hybrid fleet pickups for business and city hotels with real-time concierge dispatch updates.",
  },
  {
    region: "Pattaya & Hua Hin",
    image: "/destinations/hua-hin.webp",
    routes: "BKK / DMK / UTP ↔ Pattaya, Jomtien, Cha-am, Hua Hin & Pranburi",
    detail:
      "Long-distance private SUVs and 10-seat VIP minivans with highway tolls included and no taxi haggling after an international flight.",
  },
] as const;

const WORKFLOW_STEPS = [
  {
    step: "1",
    title: "Embed once or add to pre-arrival emails",
    body: "Drop our white-label quote widget onto your booking confirmation page, website Directions tab, or pre-arrival email template with your hotel partner code.",
    Icon: Code2,
  },
  {
    step: "2",
    title: "Guests book fixed fares with 5% savings",
    body: "Guests pick a sedan, SUV, or VIP minivan, add flight number and child seats, and book directly with no back-and-forth for reception.",
    Icon: PlaneLanding,
  },
  {
    step: "3",
    title: "Waydidi tracks flights & dispatches",
    body: `Our Thailand ops team monitors live landing times, sends driver plate and photo details ahead of arrival, and includes ${AIRPORT_FREE_WAIT_MINUTES} minutes free airport waiting.`,
    Icon: BellRing,
  },
  {
    step: "4",
    title: "Monthly commission & VAT statements",
    body: "Track every completed ride in Partner Hub with monthly Thai bank settlements and optional corporate billing statements.",
    Icon: FileSpreadsheet,
  },
] as const;

const HOTEL_FAQ = [
  {
    q: "How fast can our hotel launch the Waydidi transfer widget?",
    a: "Under 5 minutes. Use the Live Embed Widget Builder on this page to copy your customized iframe code, then sign up below so our partnerships team activates your Partner Hub account and commission payouts within 1 business day.",
  },
  {
    q: "Can our front desk or concierge also book rides manually for VIP guests?",
    a: "Yes. Every approved hotel gets full access to Waydidi Partner Hub (/partner/hub) to create manual concierge bookings, view upcoming arrivals, download guest PDF vouchers, and track commissions in one workspace.",
  },
  {
    q: "How does Waydidi handle delayed flights or late-night landings?",
    a: `Airport pickups include ${AIRPORT_FREE_WAIT_MINUTES} minutes of complimentary waiting from actual landing time. Our Thailand operations desk monitors flight status and coordinates directly with your guest and assigned chauffeur.`,
  },
  {
    q: "What are the commission and cancellation terms for hotel partners?",
    a: `Hotels earn ${PARTNER_DEFAULT_COMMISSION_PERCENT}%–${PARTNER_DEFAULT_COMMISSION_PERCENT + 4}% commission on completed rides while guests receive ${PARTNER_DEFAULT_DISCOUNT_PERCENT}% off standard fares. Guests receive a full refund when cancelling more than ${FULL_REFUND_HOURS} hours before pickup.`,
  },
];

export default function HotelsPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Partners", path: "/partners" },
    { name: "Hotels & Resorts", path: URL_PATH },
  ];

  return (
    <main className="font-home overflow-x-clip bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(HOTEL_FAQ)]} />

      {/* Split Light/Canvas Hero with Real Hotel Photography */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Waydidi for Hotels &amp; Resorts · Thailand
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Turn every airport arrival into a dependable hotel welcome
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Automate pre-arrival guest transfers across Phuket, Koh Samui, Pattaya, Hua Hin, and
                Bangkok. Embed our white-label quote widget on your site and earn up to 12%
                commission on every completed ride.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#widget-builder"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Build your hotel widget
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <a
                  href="#apply-hotel"
                  className="inline-flex min-h-tap items-center justify-center rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  Activate Partner Hub
                </a>
              </div>
              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13.5px] font-medium text-[#4A4F5A]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                  Zero setup or monthly fee
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock3 className="size-4 text-brand-deep" aria-hidden="true" />
                  {AIRPORT_FREE_WAIT_MINUTES} min free airport wait
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="size-4 text-brand-deep" aria-hidden="true" />
                  Licensed Thai drivers
                </span>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/10] w-full">
                <Image
                  src="/partners/hero.webp"
                  alt="Waydidi driver greeting arriving hotel guests in Thailand"
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
              </div>
              <div className="grid grid-cols-2 divide-x divide-black/[0.08] border-t border-black/[0.08] p-4">
                <div className="pr-3">
                  <p className="text-[12px] font-medium text-[#5B616E]">Partner commission</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    {PARTNER_DEFAULT_COMMISSION_PERCENT}% – {PARTNER_DEFAULT_COMMISSION_PERCENT + 4}% per ride
                  </p>
                </div>
                <div className="pl-4">
                  <p className="text-[12px] font-medium text-[#5B616E]">Guest discount</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    {PARTNER_DEFAULT_DISCOUNT_PERCENT}% off fixed fares
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pre-arrival Automation Workflow */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Pre-arrival automation
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Eliminate manual concierge spreadsheets and missed airport pickups
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Designed with resort general managers and front-office teams across Thailand so
              reception focuses on hospitality while Waydidi manages dispatch end to end.
            </p>
          </div>

          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map(({ step, title, body, Icon }) => (
              <li
                key={step}
                className="flex flex-col rounded-2xl border border-black/[0.08] bg-canvas p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex size-7 items-center justify-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-deep">
                    {step}
                  </span>
                  <Icon className="size-4 text-brand-deep" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-[17px] font-semibold leading-[1.3] text-[#15161C]">
                  {title}
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#4A4F5A]">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Live Embed Widget Builder + Commission Calculator */}
      <section
        id="widget-builder"
        className="scroll-mt-24 border-y border-black/[0.06] bg-canvas py-12 sm:py-16"
      >
        <div className="mx-auto max-w-[1160px] space-y-10 px-5 lg:px-8">
          <WidgetBuilder
            defaultPartner="phuket-pearl-resort"
            defaultOrigin="Phuket International Airport (HKT)"
            defaultTheme="light"
            heading="Embed a white-label transfer quote widget on your hotel website"
            subheading="Pick your partner code, nearest Thai airport, and light/dark theme. Copy the responsive iframe snippet directly into your website, pre-arrival confirmation page, or digital guest directory."
          />

          <CommissionCalculator audience="hotel" defaultMonthlyRides={45} defaultAvgFareThb={1950} />
        </div>
      </section>

      {/* Thailand Hotel Hub Coverage */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Regional hospitality coverage
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                Built for Thailand&apos;s main resort &amp; city corridors
              </h2>
            </div>
            <Link
              href="/vacation-rentals"
              className="inline-flex min-h-tap items-center gap-1.5 rounded-full border border-black/15 bg-white px-5 text-[13.5px] font-semibold text-[#15161C] transition hover:border-brand"
            >
              Managing private villas or Airbnbs? See Villa Hosts
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2">
            {HOTEL_HUBS.map((hub) => (
              <article
                key={hub.region}
                className="overflow-hidden rounded-2xl border border-black/[0.08] bg-canvas"
              >
                <div className="relative h-[190px] w-full bg-[#15161C]">
                  <Image
                    src={hub.image}
                    alt={hub.region}
                    fill
                    loading="eager"
                    unoptimized
                    sizes="(max-width: 640px) 100vw, 50vw"
                    className="object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                  <div className="absolute bottom-3.5 left-4 right-4 text-white">
                    <h3 className="text-[19px] font-semibold">{hub.region}</h3>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-medium text-white/90">
                      <MapPin className="size-3.5 shrink-0 text-brand" aria-hidden="true" />
                      {hub.routes}
                    </p>
                  </div>
                </div>
                <div className="p-5">
                  <p className="text-[14px] leading-[1.6] text-[#4A4F5A]">{hub.detail}</p>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/[0.08] bg-canvas p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <CarFront className="mt-0.5 size-5 shrink-0 text-brand-deep" aria-hidden="true" />
              <div>
                <p className="text-[15.5px] font-semibold text-[#15161C]">
                  Need PMS or custom API booking sync?
                </p>
                <p className="mt-0.5 text-[13.5px] text-[#4A4F5A]">
                  Explore our REST API, contracted agency quotes, and HMAC-signed booking webhooks.
                </p>
              </div>
            </div>
            <Link
              href="/developers"
              className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-ink transition hover:bg-brand-hover"
            >
              Read B2B API Docs
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* Partner Hub Application */}
      <section
        id="apply-hotel"
        className="scroll-mt-24 border-y border-black/[0.06] bg-canvas py-12 sm:py-16"
      >
        <div className="mx-auto max-w-[820px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Hotel onboarding
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Activate your Hotel Partner Hub
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Apply in two minutes. Once verified by our Thailand partnerships desk, your team
              unlocks Partner Hub concierge booking, commission tracking, and your unique widget
              attribution code.
            </p>
          </div>
          <div className="mt-7">
            <PartnerApplyForm initialCategory="hotel" />
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[880px] px-5 lg:px-8">
          <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
            Hotel partner FAQ
          </h2>
          <div className="mt-6 space-y-3">
            {HOTEL_FAQ.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-black/[0.08] bg-canvas px-5 py-1"
              >
                <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 py-3 text-[15.5px] font-semibold text-[#15161C] [&::-webkit-details-marker]:hidden">
                  <span>{item.q}</span>
                  <ChevronDown
                    className="size-4 shrink-0 text-[#5B616E] transition-transform duration-200 group-open:rotate-180 group-open:text-brand-deep"
                    aria-hidden="true"
                  />
                </summary>
                <p className="border-t border-black/[0.06] pb-4 pt-3 text-[14.5px] leading-[1.65] text-[#4A4F5A]">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
