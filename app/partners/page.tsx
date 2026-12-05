import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  CarFront,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Compass,
  MapPin,
  PlaneLanding,
  Route,
  ShieldCheck,
  Ship,
  UserCheck,
} from "lucide-react";
import { PartnerApplyForm } from "@/components/partner/apply-form";
import { ThailandRoutesTabs } from "@/components/partner/thailand-routes-tabs";
import { PublicFooter } from "@/components/public-footer";
import { JsonLd, breadcrumbSchema, faqSchema } from "@/components/seo";
import { SiteHeader } from "@/components/site-header";
import {
  PARTNER_DEFAULT_COMMISSION_PERCENT,
  PARTNER_DEFAULT_DISCOUNT_PERCENT,
} from "@/lib/partner-hub-rules";
import { SITE_URL } from "@/lib/public-content";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";

const URL_PATH = "/partners";

export const metadata: Metadata = {
  title: `Become our partner — Private transfers for hotels & stores | Waydidi`,
  description:
    "Partner with Waydidi to offer vetted private transfers, airport pickups, and hourly drivers across Thailand. Built for hotels, local stores, and travel partners.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const PARTNER_STATS = [
  { value: "24/7", label: "Local operations support" },
  { value: "77", label: "Thai provinces covered" },
  { value: `${PARTNER_DEFAULT_COMMISSION_PERCENT}%`, label: "Partner commission" },
  { value: `${FULL_REFUND_HOURS}h`, label: "Free cancellation" },
];

const PARTNERSHIP_TYPES = [
  {
    id: "hotel",
    title: "Hotels & Resorts",
    description: "Offer your guests stress-free airport pickups, pier transfers, and private day trips.",
    image: "/partners/hotel.webp",
    href: "#apply",
  },
  {
    id: "store",
    title: "Local Stores & Desks",
    description: "Earn commission on every completed ride referred from your shop, cafe, or travel desk.",
    image: "/partners/store.webp",
    href: "#apply",
  },
  {
    id: "agency",
    title: "Travel Agencies",
    description: "Equip your travel advisors with fixed-price Thailand transfers and clear B2B rates.",
    image: "/partners/agency.webp",
    href: "/agencies",
  },
  {
    id: "concierge",
    title: "Villas & Concierges",
    description: "Seamlessly coordinate sedans, SUVs, and VIP minivans with live driver tracking.",
    image: "/partners/concierge.webp",
    href: "#apply",
  },
];

const SERVICES = [
  {
    title: "City-to-city transfers",
    description: "Book private door-to-door transfers built around any Thailand route and schedule.",
    href: "/a-to-b-transfer",
    Icon: Route,
  },
  {
    title: "Airport transfers",
    description: "Direct Meet & Greet pickups at BKK, DMK, HKT, KBV, and CNX with flight tracking.",
    href: "/airport-transfer",
    Icon: PlaneLanding,
  },
  {
    title: "Hourly private driver",
    description: "Flexible chauffeur by the hour for meetings, shopping, or custom city plans.",
    href: "/hourly-driver",
    Icon: Clock3,
  },
  {
    title: "Sightseeing day trips",
    description: "Private car and driver to temples, viewpoints, markets, and national parks.",
    href: "/trips",
    Icon: Compass,
  },
  {
    title: "Island & pier transfers",
    description: "Coordinated rides to Ao Thammachat, Laem Sok, Rassada, and Donsak piers.",
    href: "/destinations",
    Icon: Ship,
  },
  {
    title: "Multi-stop rides",
    description: "Combine sightseeing stops or multiple hotel drop-offs in a single clear itinerary.",
    href: "#apply",
    Icon: CarFront,
  },
];

const VETTING_STEPS = [
  {
    step: "1",
    title: "Document & license verification",
    description: "We check Thai driver licenses, vehicle registration, and commercial passenger insurance before onboarding.",
  },
  {
    step: "2",
    title: "Vehicle inspection & English screening",
    description: "Clean, air-conditioned sedans, SUVs, and VIP minivans with courteous English-speaking drivers.",
  },
  {
    step: "3",
    title: "Live trip monitoring",
    description: "Our Thailand operations desk tracks flight arrivals, pickup confirmations, and guest feedback on every ride.",
  },
];

const FAQ = [
  {
    q: "Who can apply for the Waydidi Partner Hub?",
    a: "Hotels, resorts, villas, local retail stores, tour desks, and travel partners operating in Thailand. Choose Hotel or Store on the application form below.",
  },
  {
    q: "How much commission do partners earn?",
    a: `Standard partners earn ${PARTNER_DEFAULT_COMMISSION_PERCENT}% commission on every completed ride, while guests receive ${PARTNER_DEFAULT_DISCOUNT_PERCENT}% off with your partner code. Commission is calculated on completed bookings only.`,
  },
  {
    q: "How do I sign in to Partner Hub?",
    a: "Once our partnerships team approves your application, we send your Partner Hub credentials so you can sign in at /partner/sign-in and manage bookings, history, and business settings.",
  },
  {
    q: "What is the cancellation policy for partner bookings?",
    a: `Guests receive a full refund when cancelling more than ${FULL_REFUND_HOURS} hours before pickup. Airport pickups include 60 minutes of free waiting time with flight tracking.`,
  },
];

export default function PartnersPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Become our partner", path: URL_PATH },
  ];

  return (
    <main className="font-home bg-[#F4F6FA] text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(FAQ)]} />

      {/* 1. Full-Bleed Hero matching Daytrip B2B layout */}
      <section className="relative overflow-hidden bg-[#15161C] text-white">
        <SiteHeader overlay />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <Image
            src="/partners/hero.webp"
            alt=""
            fill
            priority
            unoptimized
            className="object-cover object-[72%_center] md:object-center"
          />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(15,17,21,0.58)_0%,rgba(15,17,21,0.34)_45%,rgba(15,17,21,0.68)_100%)]" />
        </div>

        <div className="relative z-10 mx-auto max-w-[1160px] px-5 pb-12 pt-[108px] sm:px-6 sm:pb-20 sm:pt-[152px] lg:px-8 lg:pb-24 lg:pt-[168px]">
          <div className="max-w-[680px]">
            <h1 className="text-[31px] font-semibold leading-[1.16] tracking-[-.025em] text-white [text-shadow:0_2px_16px_rgba(0,0,0,0.4)] sm:text-[42px] lg:text-[48px]">
              Local drivers. Thailand-wide reach. Private city-to-city transfers for travel partners.
            </h1>
            <div className="mt-7 flex flex-col gap-3 sm:mt-9 sm:flex-row sm:items-center">
              <a
                href="#apply"
                className="inline-flex h-[52px] w-full items-center justify-center rounded-full bg-brand px-9 text-[16px] font-semibold text-white shadow-[0_8px_24px_rgba(255,138,5,0.35)] transition hover:bg-brand-hover sm:w-auto"
              >
                Become our partner
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Trust Strip on #F4F6FA canvas */}
      <section aria-label="Partner trust highlights" className="bg-[#F4F6FA]">
        <div className="mx-auto max-w-[1160px] px-5 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="divide-y divide-[#E4E8F0] sm:grid sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {/* Row 1: Waydidi Trusted Partner Badge */}
            <div className="flex items-center justify-center gap-3 py-4 sm:py-2">
              <span className="inline-flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand-deep">
                <ShieldCheck size={22} aria-hidden="true" />
              </span>
              <div className="text-left leading-tight">
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-deep">Waydidi Thailand</p>
                <p className="text-[15px] font-bold text-[#15161C]">Vetted Local Drivers</p>
              </div>
            </div>

            {/* Row 2: Tripadvisor 5.0 */}
            <div className="flex items-center justify-center gap-2.5 py-4 sm:py-2">
              <Image
                src="/tripadvisor-owl.webp"
                alt="Tripadvisor"
                width={30}
                height={20}
                unoptimized
                className="h-[20px] w-auto object-contain"
              />
              <span className="text-[15px] font-bold text-[#15161C]">Tripadvisor</span>
              <span className="text-[15px] font-semibold text-[#15161C]">5.0</span>
              <span role="img" className="inline-flex items-center gap-[3px]" aria-label="5 out of 5 rating">
                {[0, 1, 2, 3, 4].map((dot) => (
                  <span key={dot} className="inline-block size-3 rounded-full bg-[#00AA6C]" />
                ))}
              </span>
            </div>

            {/* Row 3: Airport Meet & Greet + Fixed Price */}
            <div className="flex items-center justify-center gap-2.5 py-4 sm:py-2">
              <span className="text-[14px] font-semibold text-[#15161C]">Fixed upfront fares</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[12px] font-bold text-emerald-700">
                <CheckCircle2 size={14} aria-hidden="true" />
                60 min airport wait
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Rounded-top White Surface: Why partner + 2x2 Stats + Types of partnerships */}
      <section className="rounded-t-[28px] bg-white pb-14 pt-10 shadow-[0_-2px_16px_rgba(15,23,42,0.03)] sm:rounded-t-[36px] sm:pb-20 sm:pt-16">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          {/* Why partner with Waydidi? */}
          <div className="mx-auto max-w-[660px] text-center">
            <h2 className="text-[24px] font-bold leading-[1.2] tracking-[-.02em] text-[#15161C] sm:text-[34px]">
              Why partner with Waydidi?
            </h2>
            <p className="mt-3.5 text-[14.5px] leading-[1.6] text-[#4B5563] sm:text-[16px]">
              Waydidi elevates private car transfers across Thailand into unforgettable guest experiences. Gain access
              to our Thailand-wide network of vetted English-speaking drivers to book flexible, high-margin routes
              through our dedicated Partner Hub.
            </p>
          </div>

          {/* 2×2 (4-col desktop) Bold Stats */}
          <dl className="mx-auto mt-9 grid max-w-[920px] grid-cols-2 gap-x-6 gap-y-8 text-center sm:mt-12 sm:grid-cols-4">
            {PARTNER_STATS.map((stat) => (
              <div key={stat.label} className="flex flex-col">
                <dt className="order-2 mt-1.5 text-[14px] font-medium text-[#15161C] sm:text-[15px]">
                  {stat.label}
                </dt>
                <dd className="order-1 text-[38px] font-bold leading-none tracking-[-.03em] text-[#15161C] sm:text-[46px]">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>

          {/* Types of partnerships */}
          <div id="partnership-types" className="mt-14 scroll-mt-24 sm:mt-20">
            <div className="max-w-2xl">
              <h2 className="text-[24px] font-bold leading-[1.2] tracking-[-.02em] text-[#15161C] sm:text-[32px]">
                Types of partnerships
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-[1.55] text-[#4B5563] sm:text-[15.5px]">
                Find the model that fits your business, set it up in minutes, and earn commission on every completed
                booking.
              </p>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:gap-5">
              {PARTNERSHIP_TYPES.map(({ id, title, description, image, href }) => (
                <article
                  key={id}
                  className="flex flex-col justify-between rounded-[20px] bg-[#F4F6FA] p-5 sm:p-6"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="text-[18px] font-bold leading-snug text-[#15161C] sm:text-[20px]">
                        {title}
                      </h3>
                      <p className="mt-2 text-[14px] leading-[1.5] text-[#4B5563] sm:text-[14.5px]">
                        {description}
                      </p>
                    </div>
                    <div className="size-[84px] shrink-0 sm:size-[96px]">
                      <Image
                        src={image}
                        alt={title}
                        width={96}
                        height={96}
                        unoptimized
                        className="h-full w-full object-contain"
                      />
                    </div>
                  </div>
                  <div className="mt-6">
                    {href.startsWith("/") ? (
                      <Link
                        href={href}
                        className="flex h-[44px] w-full items-center justify-center rounded-full bg-white text-[15px] font-semibold text-[#15161C] shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition hover:bg-brand hover:text-white"
                      >
                        Learn more
                      </Link>
                    ) : (
                      <a
                        href={href}
                        className="flex h-[44px] w-full items-center justify-center rounded-full bg-white text-[15px] font-semibold text-[#15161C] shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition hover:bg-brand hover:text-white"
                      >
                        Learn more
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 4. Waydidi Partner Hub Brand Card + Services Cards (matching Daytrip Screenshot 3) */}
      <section className="bg-white pb-16 pt-2 sm:pb-24">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          {/* Featured Brand Portal Banner (Waydidi Orange equivalent of Daytrip Blue Card) */}
          <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-b from-[#FF8A05] via-[#F27900] to-[#DD6700] px-5 pt-10 text-center text-white sm:rounded-[32px] sm:px-10 sm:pt-14">
            {/* Decorative curved background ribbon */}
            <svg
              aria-hidden="true"
              viewBox="0 0 600 500"
              fill="none"
              className="pointer-events-none absolute -right-12 -top-10 h-[420px] w-[420px] opacity-20 sm:h-[520px] sm:w-[520px]"
            >
              <path
                d="M120 -20 C120 140, 390 140, 390 280 C390 400, 210 420, 210 520"
                stroke="#FFFFFF"
                strokeWidth="76"
                strokeLinecap="round"
              />
            </svg>

            <div className="relative z-10 mx-auto max-w-[540px]">
              <h2 className="text-[26px] font-bold leading-[1.18] tracking-[-.025em] text-white sm:text-[36px]">
                Our Partner Hub is built for Thailand travel partners
              </h2>
              <p className="mt-3.5 text-[15px] leading-[1.55] text-white/90 sm:text-[16.5px]">
                Book and manage guest trips, track commissions, and keep your hotel or store profile updated in one
                dedicated portal.
              </p>
              <div className="mt-6">
                <Link
                  href="/partner/hub"
                  className="inline-flex h-[48px] items-center justify-center rounded-full bg-white px-9 text-[15.5px] font-bold text-[#D96500] shadow-[0_6px_20px_rgba(0,0,0,0.14)] transition hover:bg-orange-50"
                >
                  Sign in
                </Link>
              </div>
            </div>

            {/* Layered Partner Hub UI Mockups clipped cleanly at the bottom edge */}
            <div className="relative z-10 mx-auto mt-9 max-w-[760px] text-left sm:mt-12">
              <div className="relative pb-24 sm:pb-32">
                {/* Back window: My bookings */}
                <div className="w-[86%] rounded-t-2xl border border-white/40 bg-white p-3.5 text-[#15161C] shadow-2xl sm:w-[78%] sm:p-5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <span className="text-[12px] font-black tracking-tight text-brand sm:text-[13px]">
                      Waydidi <span className="font-medium text-slate-400">Partner Hub</span>
                    </span>
                    <span className="rounded-full bg-brand px-2.5 py-1 text-[10px] font-bold text-white">
                      + New booking
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-[84px_1fr] gap-3 sm:grid-cols-[120px_1fr] sm:gap-4">
                    <div className="space-y-1 text-[10.5px] font-semibold text-slate-500 sm:text-[11.5px]">
                      <div className="rounded-lg bg-brand-wash px-2 py-1.5 font-bold text-brand-deep">My bookings</div>
                      <div className="rounded-lg px-2 py-1.5">History</div>
                      <div className="rounded-lg px-2 py-1.5">Settings</div>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[13px] font-bold text-[#15161C] sm:text-[14px]">My bookings</p>
                      <div className="rounded-xl border border-slate-100 bg-[#F8FAFC] p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[11.5px] font-bold text-[#15161C]">
                            Bangkok (BKK) → Pattaya
                          </span>
                          <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[9.5px] font-bold text-emerald-700">
                            Confirmed
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] text-slate-500">Comfort SUV · 2 guests · 10% commission</p>
                      </div>
                      <div className="rounded-xl border border-slate-100 bg-[#F8FAFC] p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[11.5px] font-bold text-[#15161C]">
                            Phuket Airport → Patong
                          </span>
                          <span className="shrink-0 rounded-full bg-orange-100 px-2 py-0.5 text-[9.5px] font-bold text-brand-deep">
                            Upcoming
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] text-slate-500">VIP Minivan · 5 guests · Flight tracked</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Front overlapping window: Quick Search & Auto Light/Dark Portal */}
                <div className="absolute bottom-0 right-0 w-[82%] rounded-t-2xl border border-slate-200/80 bg-white p-3.5 text-[#15161C] shadow-[0_14px_40px_rgba(15,23,42,0.28)] sm:w-[74%] sm:p-5">
                  <div className="flex items-center justify-between pb-2.5">
                    <span className="text-[12px] font-black text-brand sm:text-[13px]">
                      Waydidi <span className="font-medium text-slate-400">Partner Hub</span>
                    </span>
                    <span className="rounded-full bg-[#F4F6FA] px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {PARTNER_DEFAULT_COMMISSION_PERCENT}% commission · Auto Light/Dark
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#0F294D] p-3 text-white sm:p-4">
                    <div className="flex items-center gap-2 text-[10px] font-semibold text-white/80">
                      <span className="rounded-full bg-brand px-2.5 py-0.5 text-white">Transfers</span>
                      <span>By the hour</span>
                      <span>Day trips</span>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-full bg-white px-3 py-1.5 text-[10.5px] text-slate-500">
                      <span className="truncate">Suvarnabhumi Airport → Hua Hin</span>
                      <span className="shrink-0 rounded-full bg-brand px-3 py-1 text-[10px] font-bold text-white">
                        Search
                      </span>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2.5 text-[10.5px]">
                    <div className="rounded-xl bg-[#F4F6FA] p-2.5">
                      <p className="font-bold text-[#15161C]">Chiang Mai → Chiang Rai</p>
                      <p className="mt-0.5 text-slate-500">Fixed upfront fare</p>
                    </div>
                    <div className="rounded-xl bg-[#F4F6FA] p-2.5">
                      <p className="font-bold text-[#15161C]">Krabi → Koh Lanta</p>
                      <p className="mt-0.5 text-slate-500">Private pier transfer</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Services Cards (exact Daytrip Screenshot 3 bottom card design) */}
          <div className="mt-10 grid gap-4 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
            {SERVICES.map(({ title, description, href, Icon }) => (
              <article
                key={title}
                className="flex flex-col justify-between rounded-[20px] bg-[#F4F6FA] p-5 sm:p-6"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="text-[18px] font-bold leading-snug text-[#15161C]">{title}</h3>
                    <p className="mt-1.5 text-[14px] leading-[1.5] text-[#4B5563]">{description}</p>
                  </div>
                  <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white text-brand-deep shadow-[0_2px_8px_rgba(15,23,42,0.06)]">
                    <Icon size={26} aria-hidden="true" />
                  </span>
                </div>
                <div className="mt-5">
                  {href.startsWith("/") ? (
                    <Link
                      href={href}
                      className="flex h-[44px] w-full items-center justify-center rounded-full bg-white text-[15px] font-semibold text-[#15161C] shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition hover:bg-brand hover:text-white"
                    >
                      Learn more
                    </Link>
                  ) : (
                    <a
                      href={href}
                      className="flex h-[44px] w-full items-center justify-center rounded-full bg-white text-[15px] font-semibold text-[#15161C] shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition hover:bg-brand hover:text-white"
                    >
                      Learn more
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Thailand Coverage Explorer */}
      <section className="bg-[#F4F6FA] py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-[24px] font-bold leading-[1.2] tracking-[-.02em] text-[#15161C] sm:text-[32px]">
              Explore private transfers across Thailand
            </h2>
            <p className="mt-2 text-[15px] leading-6 text-[#4B5563]">
              Airports, city hotels, beaches, and island piers — all with upfront pricing and local operations support.
            </p>
          </div>
          <div className="mt-6 rounded-[24px] bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] sm:p-7">
            <ThailandRoutesTabs />
          </div>
        </div>
      </section>

      {/* 6. Driver Vetting ("Drivers are our stars") */}
      <section className="bg-white py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">Quality &amp; safety</p>
            <h2 className="mt-2 text-[24px] font-bold leading-[1.2] tracking-[-.02em] text-[#15161C] sm:text-[32px]">
              Drivers are our stars
            </h2>
            <p className="mt-2 text-[15px] leading-6 text-[#4B5563]">
              Every driver in the Waydidi network is screened before they ever meet your guests.
            </p>
          </div>
          <ol className="mt-7 grid gap-4 sm:grid-cols-3">
            {VETTING_STEPS.map(({ step, title, description }) => (
              <li key={step} className="rounded-[20px] bg-[#F4F6FA] p-6">
                <span className="inline-grid size-9 place-items-center rounded-full bg-brand text-[15px] font-bold text-white">
                  {step}
                </span>
                <h3 className="mt-4 text-[17px] font-bold text-[#15161C]">{title}</h3>
                <p className="mt-1.5 text-[14px] leading-6 text-[#4B5563]">{description}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap gap-6 text-[14px] font-semibold text-[#15161C]">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck size={18} className="text-emerald-600" aria-hidden="true" />
              Upfront fixed fares
            </span>
            <span className="inline-flex items-center gap-2">
              <UserCheck size={18} className="text-emerald-600" aria-hidden="true" />
              Verified local drivers
            </span>
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 size={18} className="text-emerald-600" aria-hidden="true" />
              Dedicated Thailand operations team
            </span>
            <span className="inline-flex items-center gap-2">
              <MapPin size={18} className="text-emerald-600" aria-hidden="true" />
              Airports, cities &amp; island piers
            </span>
          </div>
        </div>
      </section>

      {/* 7. Application Form */}
      <section id="apply" className="scroll-mt-24 bg-[#F4F6FA] py-14 sm:py-20">
        <div className="mx-auto max-w-[820px] px-5 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">Get started</p>
            <h2 className="mt-2 text-[28px] font-bold tracking-[-.025em] text-[#15161C] sm:text-[36px]">
              Become our partner
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-[15px] leading-6 text-[#4B5563]">
              Apply in 2 minutes as a Hotel or Store. Once approved by our team, you&apos;ll unlock your Waydidi
              Partner Hub.
            </p>
          </div>
          <div className="mt-8">
            <PartnerApplyForm />
          </div>
        </div>
      </section>

      {/* 8. FAQ + Partner Terms */}
      <section className="bg-white py-14">
        <div className="mx-auto max-w-[820px] px-5 sm:px-6 lg:px-8">
          <h2 className="text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[30px]">
            Frequently asked questions
          </h2>
          <div className="mt-5 divide-y divide-[#E4E8F0] rounded-[20px] bg-[#F4F6FA] px-5 sm:px-7">
            {FAQ.map((f) => (
              <details key={f.q} className="group py-4">
                <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-bold text-[#15161C]">
                  {f.q}
                  <ChevronDown size={20} className="shrink-0 text-slate-500 transition group-open:rotate-180" />
                </summary>
                <p className="pb-1 pt-2 text-[15px] leading-7 text-[#4B5563]">{f.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-6 text-[13px] leading-6 text-slate-500">
            <strong className="text-slate-700">Partner terms (short):</strong> commission is paid on completed rides
            only, based on what the customer paid; cancelled or refunded rides earn nothing. Self-bookings do not earn
            commission, and paid search ads using the Waydidi name are not permitted. Waydidi may pause a partner
            account that breaks these rules. Rates may change with 30 days&apos; notice.
          </p>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
