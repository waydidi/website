import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronDown,
  Home,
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
import { JsonLd, breadcrumbSchema, faqSchema } from "@/components/seo";
import {
  PARTNER_DEFAULT_COMMISSION_PERCENT,
  PARTNER_DEFAULT_DISCOUNT_PERCENT,
} from "@/lib/partner-hub-rules";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/vacation-rentals";

export const metadata: Metadata = {
  title: "Waydidi for Villas & Airbnb Hosts in Thailand | Guest Transfer Automation",
  description:
    "Give Airbnb, Booking.com, and private pool villa guests effortless airport pickups across Phuket, Koh Samui, Pattaya, Hua Hin, and Bangkok. Share one booking link or embed our quote widget and earn recurring commission.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const PRE_ARRIVAL_TEMPLATE = `Hi {{guest_first_name}}! We can't wait to welcome you to our villa.

To make your arrival smooth (especially with luggage or an evening flight), you can pre-book a private air-conditioned sedan, SUV, or VIP minivan with our trusted Thailand transfer partner Waydidi — with 5% guest savings and 60 minutes free airport waiting:

https://waydidi.com/?ref=YOUR_VILLA_CODE

Just enter your flight number and our villa Google Maps pin. Your driver will meet you at Arrivals with a name sign and bring you straight to our gate!`;

const HOST_BENEFITS = [
  {
    title: "Zero 11 PM taxi confusion at hillside villas",
    body: "Drivers receive exact Google Maps villa pins, gate codes, and host phone numbers in advance — preventing lost drivers in Kamala, Bophut hills, or Pranburi sois.",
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
    title: "5-star arrival reviews for Superhosts",
    body: "A calm, name-signed airport Meet & Greet eliminates post-flight stress — directly boosting check-in cleanliness, accuracy, and hospitality ratings.",
    Icon: Users,
  },
] as const;

const VILLA_REGIONS = [
  {
    name: "Phuket Pool Villas",
    areas: "Bang Tao · Layan · Kamala · Rawai · Nai Harn · Cape Yamu",
    note: "Direct HKT airport pickups with luggage-ready SUVs & Commuter VIP vans.",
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
    note: "Fixed-fare motorway transfers and city airport pickups with zero surge pricing.",
  },
] as const;

const VILLA_FAQ = [
  {
    q: "Do I need a website to partner with Waydidi as an Airbnb host?",
    a: "No. If you have a direct-booking villa site, you can embed our quote widget in one copy-paste. If you host only on Airbnb, Vrbo, or Booking.com, simply add your unique Waydidi tracking link (?ref=your-code) into your scheduled pre-arrival guest message.",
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
    <main className="font-home bg-[#F4F6FA] text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(VILLA_FAQ)]} />

      {/* Hero */}
      <section className="relative overflow-hidden bg-[#15161C] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <Image
            src="/destinations/phuket.webp"
            alt=""
            fill
            priority
            unoptimized
            sizes="100vw"
            className="object-cover object-center opacity-40"
          />
          <div className="absolute inset-0 bg-[linear-gradient(110deg,rgba(21,22,28,0.92)_0%,rgba(21,22,28,0.72)_58%,rgba(21,22,28,0.52)_100%)]" />
        </div>

        <div className="relative z-10 mx-auto max-w-[1160px] px-5 py-16 sm:px-6 sm:py-22 lg:px-8">
          <div className="max-w-[700px]">
            <p className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/15 px-3.5 py-1 text-[12px] font-bold uppercase tracking-wider text-[#FFB55A]">
              <Home size={14} aria-hidden="true" />
              Waydidi for Villas &amp; Airbnb Hosts · Thailand
            </p>
            <h1 className="mt-4 text-[32px] font-bold leading-[1.12] tracking-[-.025em] sm:text-[46px]">
              Effortless airport pickups for your villa guests. Passive income for hosts.
            </h1>
            <p className="mt-4 text-[16px] leading-7 text-white/85 sm:text-[18px]">
              Stop manually coordinating airport drivers for every check-in in Phuket, Koh Samui, Pattaya, Hua Hin, or
              Bangkok. Share one pre-arrival link or embed our quote widget and let Waydidi handle every arrival.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#villa-widget"
                className="inline-flex min-h-[50px] items-center justify-center rounded-full bg-brand px-7 text-[15.5px] font-bold text-ink shadow-[0_8px_24px_rgba(255,138,5,0.35)] transition hover:bg-brand-hover"
              >
                Create your villa widget
              </a>
              <a
                href="#pre-arrival-script"
                className="inline-flex min-h-[50px] items-center justify-center rounded-full border border-white/25 bg-white/10 px-7 text-[15.5px] font-semibold text-white transition hover:bg-white/20"
              >
                Copy Airbnb message template
              </a>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px] font-semibold text-white/80">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={16} className="text-brand" aria-hidden="true" />
                Works with Airbnb, Vrbo, Booking.com &amp; direct sites
              </span>
              <span className="inline-flex items-center gap-1.5">
                <PlaneLanding size={16} className="text-brand" aria-hidden="true" />
                Up to 10 passengers + 8 suitcases per VIP van
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={16} className="text-brand" aria-hidden="true" />
                Exact pin navigation to private villa gates
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Why Villa Hosts & Property Managers Choose Waydidi */}
      <section className="bg-white py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">
              Built for short-term rentals
            </p>
            <h2 className="mt-2 text-[26px] font-bold leading-[1.2] tracking-[-.02em] text-[#15161C] sm:text-[34px]">
              Smooth check-ins start at the arrivals hall
            </h2>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {HOST_BENEFITS.map(({ title, body, Icon }) => (
              <article key={title} className="rounded-[22px] border border-[#E5E9F0] bg-[#F8FAFC] p-6">
                <span className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand-deep">
                  <Icon size={22} aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-[18px] font-bold text-[#15161C]">{title}</h3>
                <p className="mt-2 text-[14.5px] leading-6 text-[#4B5563]">{body}</p>
              </article>
            ))}
          </div>

          {/* Copy-Paste Airbnb / Booking.com Automated Message */}
          <div
            id="pre-arrival-script"
            className="mt-10 scroll-mt-24 rounded-[26px] border border-[#F3D5B5] bg-[#FFF8EF] p-5 sm:p-8"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-xl">
                <p className="inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
                  <MessageSquareQuote size={14} aria-hidden="true" />
                  Airbnb / Hospitable / Guesty Scheduled Message
                </p>
                <h3 className="mt-2 text-[22px] font-bold text-[#15161C]">
                  Automate transfers in 60 seconds with one pre-arrival message
                </h3>
                <p className="mt-1.5 text-[14px] leading-6 text-[#4B5563]">
                  Schedule this message 7 days before check-in. Replace{" "}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[12.5px] text-[#15161C]">
                    YOUR_VILLA_CODE
                  </code>{" "}
                  with your approved Partner Hub code.
                </p>
              </div>
              <CopyTextButton text={PRE_ARRIVAL_TEMPLATE} label="Copy guest template" copiedLabel="Template copied!" />
            </div>

            <pre className="mt-4 whitespace-pre-wrap rounded-2xl border border-[#EED7BC] bg-white p-4 font-sans text-[14px] leading-6 text-[#211726]">
              {PRE_ARRIVAL_TEMPLATE}
            </pre>
          </div>
        </div>
      </section>

      {/* Villa Regions */}
      <section className="py-14 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">
                Where we pick up
              </p>
              <h2 className="mt-1.5 text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[32px]">
                Coverage across Thailand’s top villa markets
              </h2>
            </div>
            <Link
              href="/hotels"
              className="inline-flex min-h-[40px] items-center rounded-full border border-[#DCE1EA] bg-white px-4 text-[13.5px] font-bold text-[#15161C] transition hover:border-brand"
            >
              Operating a hotel or resort? See Hotels →
            </Link>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {VILLA_REGIONS.map((region) => (
              <article key={region.name} className="rounded-[20px] border border-[#E2E6EE] bg-white p-5">
                <h3 className="text-[17px] font-bold text-[#15161C]">{region.name}</h3>
                <p className="mt-1.5 text-[12.5px] font-semibold text-brand-deep">{region.areas}</p>
                <p className="mt-2.5 text-[13.5px] leading-6 text-[#4B5563]">{region.note}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Live Embed Widget Builder */}
      <section id="villa-widget" className="scroll-mt-24 pb-14 sm:pb-18">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <WidgetBuilder
            defaultPartner="samui-sunset-villas"
            defaultOrigin="Samui International Airport (USM)"
            defaultTheme="dark"
            heading="Add an instant transfer widget to your direct-booking villa website"
            subheading="Works cleanly on WordPress, Wix, Squarespace, Webflow, Lodgify, and Hostaway direct-booking sites. Choose light or dark mode to match your brand."
          />
        </div>
      </section>

      {/* Interactive Commission Calculator */}
      <section className="pb-14 sm:pb-18">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <CommissionCalculator audience="villa" defaultMonthlyRides={20} defaultAvgFareThb={2200} />
        </div>
      </section>

      {/* Apply Form */}
      <section id="apply-villa" className="scroll-mt-24 bg-white py-14 sm:py-20">
        <div className="mx-auto max-w-[820px] px-5 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">Host onboarding</p>
            <h2 className="mt-2 text-[28px] font-bold tracking-[-.025em] text-[#15161C] sm:text-[36px]">
              Register your villa or portfolio
            </h2>
            <p className="mx-auto mt-2.5 max-w-lg text-[15px] leading-6 text-[#4B5563]">
              Select &ldquo;Hotel&rdquo; (covers villas, resorts, and holiday homes) to unlock your Partner Hub link,
              widget code, and monthly commission payouts.
            </p>
          </div>
          <div className="mt-8">
            <PartnerApplyForm initialCategory="hotel" />
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-14">
        <div className="mx-auto max-w-[820px] px-5 sm:px-6 lg:px-8">
          <h2 className="text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[30px]">
            Villa &amp; host FAQ
          </h2>
          <div className="mt-5 divide-y divide-[#E4E8F0] rounded-[20px] bg-white px-5 sm:px-7">
            {VILLA_FAQ.map((item) => (
              <details key={item.q} className="group py-4">
                <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-bold text-[#15161C]">
                  {item.q}
                  <ChevronDown size={20} className="shrink-0 text-slate-500 transition group-open:rotate-180" />
                </summary>
                <p className="pb-1 pt-2 text-[15px] leading-7 text-[#4B5563]">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
