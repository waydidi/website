import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  KeyRound,
  Luggage,
  MessageSquareQuote,
  MoonStar,
  PlaneLanding,
  ShieldCheck,
  Users,
} from "lucide-react";
import { CommissionCalculator } from "@/components/ecosystem/commission-calculator";
import { CopyTextButton } from "@/components/ecosystem/copy-text-button";
import { WidgetBuilder } from "@/components/ecosystem/widget-builder";
import { PartnerApplyForm } from "@/components/partner/apply-form";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, breadcrumbSchema, faqSchema } from "@/components/seo";
import {
  PARTNER_DEFAULT_COMMISSION_PERCENT,
  PARTNER_DEFAULT_DISCOUNT_PERCENT,
} from "@/lib/partner-hub-rules";
import { SITE_URL } from "@/lib/public-content";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

const URL_PATH = "/vacation-rentals";

export const metadata: Metadata = {
  title: "Airport Transfers for Villas & Airbnb Hosts | Waydidi",
  description:
    "Give Airbnb, Booking.com, and pool villa guests fixed-fare airport pickups in Phuket, Samui, Pattaya, Hua Hin, and Bangkok while earning commission.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const PRE_ARRIVAL_TEMPLATE = `Hi {{guest_first_name}}! We look forward to welcoming you to our villa.

To make your arrival easy (especially with luggage or an evening flight), you can pre-book a private air-conditioned sedan, SUV, or VIP minivan with our trusted Thailand transfer partner Waydidi — with 5% guest savings and ${AIRPORT_FREE_WAIT_MINUTES} minutes free airport waiting:

https://waydidi.com/?ref=YOUR_VILLA_CODE

Just enter your flight number and our villa Google Maps pin. Your driver will meet you at Arrivals with a name sign and bring you straight to our gate.`;

const HOST_BENEFITS = [
  {
    title: "No 11 PM taxi confusion at hillside villas",
    body: "Drivers receive exact Google Maps villa pins, gate codes, and host phone numbers in advance, preventing lost drivers in Kamala, Bophut hills, or Pranburi sois.",
    Icon: MoonStar,
  },
  {
    title: "Built for groups, kids & big suitcases",
    body: "Airbnb groups rarely fit in standard metered taxis. Guests pick SUVs or 10-seat VIP minivans with optional baby seats before they even board their flight.",
    Icon: Luggage,
  },
  {
    title: "One automated Airbnb / Booking.com message",
    body: "Paste your unique Waydidi referral link into your scheduled pre-arrival message once and earn passive commission every stay without chasing local drivers on LINE.",
    Icon: KeyRound,
  },
  {
    title: "Smoother check-ins for Superhosts",
    body: "A clear, name-signed airport Meet & Greet removes post-flight arrival friction and supports strong check-in accuracy and hospitality ratings.",
    Icon: Users,
  },
] as const;

const VILLA_REGIONS = [
  {
    name: "Phuket Pool Villas",
    areas: "Bang Tao · Layan · Kamala · Rawai · Nai Harn · Cape Yamu",
    note: "Direct HKT airport pickups with luggage-ready SUVs and Commuter VIP vans.",
  },
  {
    name: "Koh Samui Retreats",
    areas: "Bophut · Plai Laem · Choeng Mon · Lamai · Lipa Noi",
    note: "Synced with USM landings and Seatran / Lomprayah pier transfers.",
  },
  {
    name: "Pattaya & Jomtien Villas",
    areas: "Pratumnak · Na Jomtien · Huay Yai · Mabprachan",
    note: "2-hour direct private rides from Suvarnabhumi (BKK) and Don Mueang (DMK).",
  },
  {
    name: "Hua Hin & Bangkok Condos",
    areas: "Hua Hin · Khao Takiab · Pranburi · Thonglor · Ekkamai · Sathorn",
    note: "Fixed-fare motorway transfers and city airport pickups with no surge pricing.",
  },
] as const;

const VILLA_FAQ = [
  {
    q: "Do I need a website to partner with Waydidi as an Airbnb host?",
    a: "No. If you have a direct-booking villa site, you can embed our quote widget in one copy-paste. If you host only on Airbnb, Vrbo, or Booking.com, add your unique Waydidi tracking link (?ref=your-code) into your scheduled pre-arrival guest message.",
  },
  {
    q: "How much do villa managers and hosts earn?",
    a: `Hosts earn ${PARTNER_DEFAULT_COMMISSION_PERCENT}%–${PARTNER_DEFAULT_COMMISSION_PERCENT + 4}% commission on completed rides, and every guest receives ${PARTNER_DEFAULT_DISCOUNT_PERCENT}% off standard Waydidi fares.`,
  },
  {
    q: "Can property managers managing 10+ villas use one Partner Hub account?",
    a: "Yes. Manage your entire villa portfolio under a single Partner Hub login, track upcoming guest pickups across properties, and receive consolidated monthly payouts.",
  },
];

export default function VacationRentalsPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Partners", path: "/partners" },
    { name: "Villas & Vacation Rentals", path: URL_PATH },
  ];

  return (
    <main className="font-home overflow-x-clip bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(VILLA_FAQ)]} />

      {/* Split Light/Canvas Hero with Real Phuket Photography */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Waydidi for Villas &amp; Airbnb Hosts · Thailand
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Fixed-fare airport pickups for your villa guests, passive income for hosts
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Stop manually coordinating airport drivers for every check-in in Phuket, Koh Samui,
                Pattaya, Hua Hin, or Bangkok. Share one pre-arrival link or embed our quote widget
                and let Waydidi handle every arrival.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#villa-widget"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Create your villa widget
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <a
                  href="#pre-arrival-script"
                  className="inline-flex min-h-tap items-center justify-center rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  Copy Airbnb message template
                </a>
              </div>
              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13.5px] font-medium text-[#4A4F5A]">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                  Airbnb, Vrbo, Booking.com &amp; direct sites
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <PlaneLanding className="size-4 text-brand-deep" aria-hidden="true" />
                  Up to 10 guests + 8 suitcases
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="size-4 text-brand-deep" aria-hidden="true" />
                  Exact Google Maps villa pin drop-off
                </span>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/10] w-full">
                <Image
                  src="/destinations/phuket.webp"
                  alt="Phuket villa and coastal transfer destination in Thailand"
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
              </div>
              <div className="grid grid-cols-2 divide-x divide-black/[0.08] border-t border-black/[0.08] p-4">
                <div className="pr-3">
                  <p className="text-[12px] font-medium text-[#5B616E]">Host commission</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    {PARTNER_DEFAULT_COMMISSION_PERCENT}% – {PARTNER_DEFAULT_COMMISSION_PERCENT + 4}% per ride
                  </p>
                </div>
                <div className="pl-4">
                  <p className="text-[12px] font-medium text-[#5B616E]">No site required</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    Link or iframe embed
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Why Villa Hosts & Property Managers Choose Waydidi */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Built for short-term rentals
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Smooth check-ins start at the arrivals hall
            </h2>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {HOST_BENEFITS.map(({ title, body, Icon }) => (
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

          {/* Copy-Paste Airbnb / Booking.com Automated Message */}
          <div
            id="pre-arrival-script"
            className="mt-8 scroll-mt-24 rounded-2xl border border-brand/25 bg-brand-wash p-5 sm:p-8"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-xl">
                <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                  <MessageSquareQuote className="size-4" aria-hidden="true" />
                  Airbnb / Hospitable / Guesty Scheduled Message
                </p>
                <h3 className="mt-2 text-[19px] font-semibold leading-[1.3] text-[#15161C]">
                  Automate transfers in 60 seconds with one pre-arrival message
                </h3>
                <p className="mt-1.5 text-[14px] leading-[1.6] text-[#4A4F5A]">
                  Schedule this message 7 days before check-in. Replace{" "}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[12.5px] text-[#15161C]">
                    YOUR_VILLA_CODE
                  </code>{" "}
                  with your approved Partner Hub code.
                </p>
              </div>
              <CopyTextButton
                text={PRE_ARRIVAL_TEMPLATE}
                label="Copy guest template"
                copiedLabel="Template copied!"
              />
            </div>

            <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-black/[0.08] bg-white p-4 font-sans text-[14px] leading-[1.65] text-[#15161C]">
              {PRE_ARRIVAL_TEMPLATE}
            </pre>
          </div>
        </div>
      </section>

      {/* Villa Regions + Widget Builder + Commission Calculator */}
      <section className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] space-y-12 px-5 lg:px-8">
          <div>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                  Where we pick up
                </p>
                <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                  Coverage across Thailand&apos;s main villa markets
                </h2>
              </div>
              <Link
                href="/hotels"
                className="inline-flex min-h-tap items-center gap-1.5 rounded-full border border-black/15 bg-white px-5 text-[13.5px] font-semibold text-[#15161C] transition hover:border-brand"
              >
                Operating a hotel or resort? See Hotels
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {VILLA_REGIONS.map((region) => (
                <article
                  key={region.name}
                  className="rounded-2xl border border-black/[0.08] bg-white p-5"
                >
                  <h3 className="text-[17px] font-semibold text-[#15161C]">{region.name}</h3>
                  <p className="mt-1.5 text-[12.5px] font-semibold text-brand-deep">
                    {region.areas}
                  </p>
                  <p className="mt-2.5 text-[13.5px] leading-[1.55] text-[#4A4F5A]">
                    {region.note}
                  </p>
                </article>
              ))}
            </div>
          </div>

          <div id="villa-widget" className="scroll-mt-24">
            <WidgetBuilder
              defaultPartner="samui-sunset-villas"
              defaultOrigin="Samui International Airport (USM)"
              defaultTheme="light"
              heading="Add an instant transfer widget to your direct-booking villa website"
              subheading="Works cleanly on WordPress, Wix, Squarespace, Webflow, Lodgify, and Hostaway direct-booking sites. Choose light or dark mode to match your brand."
            />
          </div>

          <CommissionCalculator audience="villa" defaultMonthlyRides={20} defaultAvgFareThb={2200} />
        </div>
      </section>

      {/* Apply Form */}
      <section id="apply-villa" className="scroll-mt-24 py-12 sm:py-16">
        <div className="mx-auto max-w-[820px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Host onboarding
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Register your villa or portfolio
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Select &ldquo;Hotel&rdquo; (covers villas, resorts, and holiday homes) to unlock your
              Partner Hub link, widget code, and monthly commission payouts.
            </p>
          </div>
          <div className="mt-7">
            <PartnerApplyForm initialCategory="hotel" />
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[880px] px-5 lg:px-8">
          <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
            Villa &amp; host FAQ
          </h2>
          <div className="mt-6 space-y-3">
            {VILLA_FAQ.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-black/[0.08] bg-white px-5 py-1"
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
