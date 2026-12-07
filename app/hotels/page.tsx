import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  BellRing,
  Building2,
  CarFront,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileSpreadsheet,
  MapPin,
  PlaneLanding,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { CommissionCalculator } from "@/components/ecosystem/commission-calculator";
import { WidgetBuilder } from "@/components/ecosystem/widget-builder";
import { PartnerApplyForm } from "@/components/partner/apply-form";
import { PublicFooter } from "@/components/public-footer";
import { JsonLd, breadcrumbSchema, faqSchema } from "@/components/seo";
import {
  PARTNER_DEFAULT_COMMISSION_PERCENT,
  PARTNER_DEFAULT_DISCOUNT_PERCENT,
} from "@/lib/partner-hub-rules";
import { SITE_URL } from "@/lib/public-content";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";

const URL_PATH = "/hotels";

export const metadata: Metadata = {
  title: "Waydidi for Hotels & Resorts in Thailand | Automated Guest Transfers & Widget",
  description:
    "Automate pre-arrival airport pickups, pier transfers, and private day trips for hotels in Phuket, Koh Samui, Pattaya, Hua Hin, and Bangkok. Embed our white-label quote widget and earn partner commission.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const HOTEL_HUBS = [
  {
    region: "Phuket Resorts",
    image: "/destinations/phuket.webp",
    routes: "HKT Airport ↔ Bang Tao, Patong, Kata, Surin & Kamala",
    detail: "Flight-tracked Meet & Greet arrivals with cold towels, baby seats on request, and VIP Toyota Alphards for 5-star beachfront properties.",
  },
  {
    region: "Koh Samui & Piers",
    image: "/destinations/surat-thani.webp",
    routes: "USM Airport, Nathon & Bangrak Piers ↔ Bophut, Chaweng, Lamai",
    detail: "Coordinated arrival pickups for boutique resorts and hillside retreats, synced with Surat Thani & Koh Phangan ferry timetables.",
  },
  {
    region: "Bangkok City & Riverside",
    image: "/destinations/bangkok.webp",
    routes: "BKK & DMK Airports ↔ Sukhumvit, Silom, Sathorn & Chao Phraya",
    detail: "24/7 executive sedans and hybrid fleet pickups for business and luxury urban hotels with real-time concierge dispatch updates.",
  },
  {
    region: "Pattaya & Hua Hin",
    image: "/destinations/hua-hin.webp",
    routes: "BKK / DMK / UTP ↔ Pattaya, Jomtien, Cha-am, Hua Hin & Pranburi",
    detail: "Long-distance private SUVs and 10-seat VIP minivans with highway tolls included — zero taxi haggling after an international flight.",
  },
] as const;

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Embed once or connect pre-arrival emails",
    body: "Drop our white-label quote widget onto your booking confirmation page, website Directions tab, or pre-arrival email template with your hotel partner code.",
    Icon: Sparkles,
  },
  {
    step: "02",
    title: "Guests book fixed fares with 5% partner savings",
    body: "Guests select sedan, SUV, or VIP minivan, add flight number and child seats, and pay online or via hotel-arranged voucher — zero back-and-forth for reception.",
    Icon: PlaneLanding,
  },
  {
    step: "03",
    title: "Waydidi operations tracks flights & dispatches",
    body: "Our Thailand ops team monitors live landing times, sends driver plate and photo details ahead of arrival, and handles delays with 60 minutes free airport waiting.",
    Icon: BellRing,
  },
  {
    step: "04",
    title: "Monthly commission & VAT statements",
    body: "Track every completed ride in your Partner Hub dashboard with clean monthly Thai bank settlements and optional corporate billing statements.",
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
    a: "Airport pickups include 60 minutes of complimentary waiting from actual landing time. Our Thailand operations desk monitors flight status and coordinates directly with your guest and assigned chauffeur.",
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
    <main className="font-home bg-[#F4F6FA] text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(HOTEL_FAQ)]} />

      {/* Hero */}
      <section className="relative overflow-hidden bg-[#15161C] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <Image
            src="/partners/hero.webp"
            alt=""
            fill
            priority
            unoptimized
            sizes="100vw"
            className="object-cover object-center opacity-40"
          />
          <div className="absolute inset-0 bg-[linear-gradient(110deg,rgba(21,22,28,0.92)_0%,rgba(21,22,28,0.72)_55%,rgba(21,22,28,0.55)_100%)]" />
        </div>

        <div className="relative z-10 mx-auto max-w-[1160px] px-5 py-16 sm:px-6 sm:py-22 lg:px-8">
          <div className="max-w-[700px]">
            <p className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/15 px-3.5 py-1 text-[12px] font-bold uppercase tracking-wider text-[#FFB55A]">
              <Building2 size={14} aria-hidden="true" />
              Waydidi for Hotels &amp; Resorts · Thailand
            </p>
            <h1 className="mt-4 text-[32px] font-bold leading-[1.12] tracking-[-.025em] sm:text-[46px]">
              Turn every airport arrival into a 5-star hotel first impression.
            </h1>
            <p className="mt-4 text-[16px] leading-7 text-white/85 sm:text-[18px]">
              Automate pre-arrival guest transfers across Phuket, Koh Samui, Pattaya, Hua Hin, and Bangkok. Embed our
              white-label quote widget on your site and earn up to 12% commission on every completed ride.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#widget-builder"
                className="inline-flex min-h-[50px] items-center justify-center rounded-full bg-brand px-7 text-[15.5px] font-bold text-ink shadow-[0_8px_24px_rgba(255,138,5,0.35)] transition hover:bg-brand-hover"
              >
                Build your hotel widget
              </a>
              <a
                href="#apply-hotel"
                className="inline-flex min-h-[50px] items-center justify-center rounded-full border border-white/25 bg-white/10 px-7 text-[15.5px] font-semibold text-white transition hover:bg-white/20"
              >
                Activate Partner Hub
              </a>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px] font-semibold text-white/80">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={16} className="text-brand" aria-hidden="true" />
                Zero setup fee or monthly SaaS cost
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock3 size={16} className="text-brand" aria-hidden="true" />
                60 min free airport waiting + flight tracking
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={16} className="text-brand" aria-hidden="true" />
                Licensed Thai chauffeurs &amp; insured fleet
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Pre-arrival Automation Workflow */}
      <section className="bg-white py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">
              Pre-arrival automation
            </p>
            <h2 className="mt-2 text-[26px] font-bold leading-[1.2] tracking-[-.02em] text-[#15161C] sm:text-[34px]">
              Eliminate manual concierge spreadsheets and missed airport pickups
            </h2>
            <p className="mt-2.5 text-[15px] leading-6 text-[#4B5563]">
              Designed with resort general managers and front-office teams across Thailand so reception focuses on
              hospitality while Waydidi manages dispatch end to end.
            </p>
          </div>

          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STEPS.map(({ step, title, body, Icon }) => (
              <li
                key={step}
                className="flex flex-col rounded-[22px] border border-[#E5E9F0] bg-[#F8FAFC] p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand-deep">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <span className="font-mono text-[13px] font-bold text-[#8A919E]">{step}</span>
                </div>
                <h3 className="mt-4 text-[17px] font-bold leading-snug text-[#15161C]">{title}</h3>
                <p className="mt-2 text-[14px] leading-6 text-[#4B5563]">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Live Embed Widget Builder */}
      <section id="widget-builder" className="scroll-mt-24 py-14 sm:py-18">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <WidgetBuilder
            defaultPartner="phuket-pearl-resort"
            defaultOrigin="Phuket International Airport (HKT)"
            defaultTheme="light"
            heading="Embed a white-label transfer quote widget on your hotel website"
            subheading="Pick your partner code, nearest Thai airport, and light/dark theme. Copy the responsive iframe snippet directly into your website, pre-arrival confirmation page, or digital guest directory."
          />
        </div>
      </section>

      {/* Interactive Commission Calculator */}
      <section className="pb-14 sm:pb-18">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <CommissionCalculator audience="hotel" defaultMonthlyRides={45} defaultAvgFareThb={1950} />
        </div>
      </section>

      {/* Thailand Hotel Hub Coverage */}
      <section className="bg-white py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">
                Regional hospitality coverage
              </p>
              <h2 className="mt-2 text-[26px] font-bold leading-[1.2] tracking-[-.02em] text-[#15161C] sm:text-[34px]">
                Built for Thailand’s top resort &amp; city corridors
              </h2>
            </div>
            <Link
              href="/vacation-rentals"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#DCE1EA] bg-[#F8FAFC] px-4 text-[13.5px] font-bold text-[#15161C] transition hover:border-brand hover:bg-brand-wash"
            >
              Managing private villas or Airbnbs? See Villa Hosts →
            </Link>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2">
            {HOTEL_HUBS.map((hub) => (
              <article
                key={hub.region}
                className="overflow-hidden rounded-[24px] border border-[#E5E9F0] bg-[#F8FAFC] shadow-[0_4px_18px_rgba(15,23,42,0.04)]"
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
                    <h3 className="text-[20px] font-bold">{hub.region}</h3>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-semibold text-white/90">
                      <MapPin size={13} className="shrink-0 text-brand" aria-hidden="true" />
                      {hub.routes}
                    </p>
                  </div>
                </div>
                <div className="p-5">
                  <p className="text-[14px] leading-6 text-[#4B5563]">{hub.detail}</p>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-[22px] bg-[#FFF8EF] p-5 ring-1 ring-[#F4DEC2]">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand text-ink">
                <CarFront size={22} aria-hidden="true" />
              </span>
              <div>
                <p className="text-[15.5px] font-bold text-[#15161C]">Need PMS or custom API booking sync?</p>
                <p className="text-[13.5px] text-[#4B5563]">
                  Explore our REST API, contracted agency quotes, and HMAC-signed booking webhooks.
                </p>
              </div>
            </div>
            <Link
              href="/developers"
              className="inline-flex min-h-[42px] items-center justify-center rounded-full bg-[#15161C] px-5 text-[13.5px] font-bold text-white transition hover:bg-[#2A2D39]"
            >
              Read B2B API Docs
            </Link>
          </div>
        </div>
      </section>

      {/* Partner Hub Application */}
      <section id="apply-hotel" className="scroll-mt-24 py-14 sm:py-20">
        <div className="mx-auto max-w-[820px] px-5 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">
              Hotel onboarding
            </p>
            <h2 className="mt-2 text-[28px] font-bold tracking-[-.025em] text-[#15161C] sm:text-[36px]">
              Activate your Hotel Partner Hub
            </h2>
            <p className="mx-auto mt-2.5 max-w-lg text-[15px] leading-6 text-[#4B5563]">
              Apply in two minutes. Once verified by our Thailand partnerships desk, your team unlocks Partner Hub
              concierge booking, commission tracking, and your unique widget attribution code.
            </p>
          </div>
          <div className="mt-8">
            <PartnerApplyForm initialCategory="hotel" />
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="bg-white py-14">
        <div className="mx-auto max-w-[820px] px-5 sm:px-6 lg:px-8">
          <h2 className="text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[30px]">
            Hotel partner FAQ
          </h2>
          <div className="mt-5 divide-y divide-[#E4E8F0] rounded-[20px] bg-[#F4F6FA] px-5 sm:px-7">
            {HOTEL_FAQ.map((item) => (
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
