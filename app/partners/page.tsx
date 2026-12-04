import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  CarFront,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Compass,
  Headphones,
  History,
  MapPin,
  PlaneLanding,
  Route,
  Settings,
  ShieldCheck,
  Ship,
  Store,
  UserCheck,
} from "lucide-react";
import { PartnerApplyForm } from "@/components/partner/apply-form";
import { ThailandRoutesTabs } from "@/components/partner/thailand-routes-tabs";
import { PublicFooter } from "@/components/public-footer";
import { JsonLd, breadcrumbSchema, faqSchema } from "@/components/seo";
import { PARTNER_DEFAULT_COMMISSION_PERCENT, PARTNER_DEFAULT_DISCOUNT_PERCENT } from "@/lib/partner-hub-rules";
import { SITE_URL } from "@/lib/public-content";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";

const URL_PATH = "/partners";

export const metadata: Metadata = {
  title: `Become our partner — Private transfers for hotels & stores | Waydidi`,
  description:
    "Partner with Waydidi to offer vetted private transfers, airport pickups, and hourly drivers across Thailand. Built for hotels, local stores, and travel partners.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

// Verifiable service facts only (no fabricated partner counts or ratings).
const SERVICE_FACTS = [
  { value: "Fixed", label: "Upfront fare confirmed before pickup" },
  { value: `${FULL_REFUND_HOURS}h`, label: "Free cancellation window" },
  { value: "60 min", label: "Free airport waiting time" },
  { value: "Meet & Greet", label: "Name sign at arrivals" },
];

const PARTNERSHIP_TYPES = [
  {
    id: "hotel",
    title: "Hotels & Resorts",
    badge: "Partner Hub · Hotel",
    description:
      "Arrange seamless airport pickups, pier transfers, and private day trips for guests right from your front desk.",
    cta: "Apply as a hotel",
    href: "#apply",
    Icon: Building2,
  },
  {
    id: "store",
    title: "Retail & Local Stores",
    badge: "Partner Hub · Store",
    description:
      "Dive shops, cafes, boutiques, and local travel desks earn commission on every completed ride referred to Waydidi.",
    cta: "Apply as a store",
    href: "#apply",
    Icon: Store,
  },
  {
    id: "agency",
    title: "Travel Agencies",
    badge: "B2B Rates",
    description:
      "Equip your advisors with reliable Thailand transfers, clear invoices, and direct local operations support.",
    cta: "Explore agency portal",
    href: "/agencies",
    Icon: Compass,
  },
  {
    id: "concierge",
    title: "Villas & Concierges",
    badge: "On-demand",
    description:
      "Book private sedans, SUVs, and VIP minivans for multi-stop itineraries with live driver coordination.",
    cta: "Apply to partner",
    href: "#apply",
    Icon: Headphones,
  },
];

const SERVICES = [
  {
    title: "City-to-city transfers",
    description: "Private door-to-door rides connecting Bangkok, Pattaya, Hua Hin, Phuket, Krabi, and more.",
    Icon: Route,
  },
  {
    title: "Airport transfers",
    description: "Direct Meet & Greet pickups at BKK, DMK, HKT, KBV, and CNX with flight tracking.",
    Icon: PlaneLanding,
  },
  {
    title: "Hourly driver",
    description: "Flexible private chauffeur by the hour for meetings, shopping, or custom city plans.",
    Icon: Clock3,
  },
  {
    title: "Sightseeing day trips",
    description: "Private car and driver to temples, viewpoints, markets, and national parks.",
    Icon: Compass,
  },
  {
    title: "Island & pier transfers",
    description: "Coordinated rides to Ao Thammachat, Laem Sok, Rassada, and Donsak piers.",
    Icon: Ship,
  },
  {
    title: "Multi-stop rides",
    description: "Combine sightseeing stops or multiple hotel drop-offs in a single clear itinerary.",
    Icon: CarFront,
  },
];

const VETTING_STEPS = [
  {
    step: "1",
    title: "One-on-one screening",
    description: "Every driver is interviewed and reviewed by our Thailand operations team before joining.",
  },
  {
    step: "2",
    title: "License & vehicle check",
    description: "Licensed commercial vehicles inspected for cleanliness, air conditioning, and luggage space.",
  },
  {
    step: "3",
    title: "Hospitality standards",
    description: "Punctual Meet & Greet service, clear pickup coordination, and responsive local support.",
  },
];

const FAQ = [
  { q: "How much does it cost to become a Waydidi partner?", a: "Nothing. Joining the Waydidi partner program is free, with no monthly subscription fees." },
  {
    q: "Who can use the Partner Hub?",
    a: "Approved Hotels and Stores receive access to the Partner Hub to track bookings, review customer history, and keep their business profile up to date.",
  },
  {
    q: "When do I earn commission?",
    a: `Partners earn ${PARTNER_DEFAULT_COMMISSION_PERCENT}% on completed rides (and your guests save ${PARTNER_DEFAULT_DISCOUNT_PERCENT}% with your partner code). Cancelled rides and self-bookings do not earn commission.`,
  },
  {
    q: "How long does approval take?",
    a: "Our partnerships team reviews every application manually and typically responds within 1 business day.",
  },
  {
    q: "Can I update my business address, phone number, or category later?",
    a: "Yes. Once approved, open the Setting tab in your Partner Hub to update your address, phone number, or category (Hotel or Store) at any time.",
  },
];

export default function PartnersPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Become our partner", path: URL_PATH },
  ];

  return (
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(FAQ)]} />

      {/* 1. Hero — Daytrip B2B cadence adapted to Waydidi G7 */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(255,138,5,0.28),transparent_55%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-14 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[13px] font-bold uppercase tracking-wider text-brand-soft">
              Waydidi Partner Program
            </p>
            <h1 className="mt-5 text-[36px] font-black leading-[1.08] tracking-[-.035em] text-white sm:text-[48px]">
              Local drivers. Thailand-wide reach.
            </h1>
            <p className="mt-4 max-w-xl text-[17px] leading-7 text-white/85 sm:text-[19px]">
              Private airport transfers, city-to-city rides, and hourly drivers for hotels, local stores, and travel
              partners — managed in one dedicated Partner Hub.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a
                href="#apply"
                className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-brand px-7 text-[16px] font-bold text-ink transition hover:bg-brand-hover"
              >
                Become our partner
                <ArrowRight size={18} aria-hidden="true" />
              </a>
              <Link
                href="/partner/hub"
                className="inline-flex min-h-[52px] items-center rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
              >
                Sign in to Partner Hub
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Verifiable Service Facts Strip */}
      <section aria-label="Service highlights" className="border-b border-slate-200/70 bg-canvas">
        <div className="mx-auto grid max-w-[1160px] grid-cols-2 gap-4 px-4 py-7 sm:px-6 lg:grid-cols-4 lg:px-8">
          {SERVICE_FACTS.map((fact) => (
            <div key={fact.label} className="rounded-2xl bg-white px-4 py-3.5 shadow-[0_1px_4px_rgba(33,23,38,.04)]">
              <p className="text-[22px] font-black tracking-[-.02em] text-plum sm:text-[26px]">{fact.value}</p>
              <p className="mt-0.5 text-[13px] leading-5 text-slate-600">{fact.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Why Partner + 4. Types of Partnerships */}
      <section id="partnership-types" className="scroll-mt-20 py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-[30px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Why partner with Waydidi?
            </h2>
            <p className="mt-3 text-[16px] leading-7 text-slate-600">
              Give your guests reliable private transfers with transparent upfront pricing while earning{" "}
              <strong className="text-plum">{PARTNER_DEFAULT_COMMISSION_PERCENT}% commission</strong> on completed rides
              and offering <strong className="text-plum">{PARTNER_DEFAULT_DISCOUNT_PERCENT}% off</strong> with your
              partner code.
            </p>
          </div>

          <h3 className="mt-12 text-[22px] font-black tracking-[-.02em] text-plum sm:text-[26px]">
            Types of partnerships
          </h3>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PARTNERSHIP_TYPES.map(({ id, title, badge, description, cta, href, Icon }) => (
              <article
                key={id}
                className="flex flex-col justify-between rounded-2xl bg-canvas p-6 transition hover:bg-brand-wash/70"
              >
                <div>
                  <span className="inline-flex size-11 items-center justify-center rounded-xl bg-white text-brand-deep shadow-xs">
                    <Icon size={22} aria-hidden="true" />
                  </span>
                  <p className="mt-4 text-[11px] font-black uppercase tracking-wider text-brand-deep">{badge}</p>
                  <h4 className="mt-1 text-[19px] font-bold text-plum">{title}</h4>
                  <p className="mt-2 text-[14px] leading-6 text-slate-600">{description}</p>
                </div>
                <div className="mt-6">
                  {href.startsWith("/") ? (
                    <Link
                      href={href}
                      className="inline-flex min-h-tap items-center gap-1.5 rounded-full bg-white px-4 text-[14px] font-bold text-plum shadow-xs transition hover:bg-brand hover:text-ink"
                    >
                      {cta}
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  ) : (
                    <a
                      href={href}
                      className="inline-flex min-h-tap items-center gap-1.5 rounded-full bg-white px-4 text-[14px] font-bold text-plum shadow-xs transition hover:bg-brand hover:text-ink"
                    >
                      {cta}
                      <ArrowRight size={15} aria-hidden="true" />
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Partner Hub Spotlight */}
      <section className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-8 rounded-card bg-white p-6 shadow-[0_6px_24px_rgba(33,23,38,.06)] sm:p-10 lg:grid-cols-[1.15fr_1fr]">
            <div>
              <p className="text-[12px] font-black uppercase tracking-wider text-brand-deep">Partner Hub</p>
              <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[34px]">
                Built for hotel desks and local store partners
              </h2>
              <p className="mt-3 text-[15px] leading-7 text-slate-600">
                Track upcoming rides, review your customers&apos; transfer history, and keep your business details
                current from desktop or mobile — with automatic daytime Light mode (06:01–18:00) and evening Dark mode
                (18:01–06:00).
              </p>
              <ul className="mt-5 grid gap-3 text-[14px] text-plum">
                <li className="flex items-center gap-2.5">
                  <CalendarClock size={18} className="shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>My bookings:</strong> live status, pickup times, and route details
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <History size={18} className="shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>History:</strong> past customer trips with privacy-safe contact masking
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Settings size={18} className="shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>Setting:</strong> update your Address, Phone number, and Category (Hotel / Store)
                  </span>
                </li>
              </ul>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href="/partner/hub"
                  className="inline-flex min-h-tap items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-bold text-ink transition hover:bg-brand-hover"
                >
                  Sign in to Partner Hub
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Clean static visual preview card of Partner Hub */}
            <div className="rounded-2xl border border-slate-200 bg-canvas p-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <span className="text-[13px] font-black text-plum">Waydidi Partner Hub</span>
                <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand-deep">
                  Auto Light / Dark
                </span>
              </div>
              <div className="mt-4 grid grid-cols-[120px_1fr] gap-3">
                <div className="space-y-1.5 rounded-xl bg-white p-2.5 text-[12px] font-bold">
                  <div className="rounded-lg bg-brand-soft px-2.5 py-2 text-brand-deep">My bookings</div>
                  <div className="rounded-lg px-2.5 py-2 text-slate-600">History</div>
                  <div className="rounded-lg px-2.5 py-2 text-slate-600">Setting</div>
                </div>
                <div className="space-y-2.5">
                  <div className="rounded-xl bg-white p-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Example preview</p>
                    <p className="mt-1 text-[13px] font-bold text-plum">BKK Airport → Pattaya</p>
                    <p className="text-[12px] text-slate-500">Confirmed · Comfort SUV</p>
                  </div>
                  <div className="rounded-xl bg-white p-3">
                    <p className="text-[13px] font-bold text-plum">HKT Airport → Patong</p>
                    <p className="text-[12px] text-slate-500">Completed · Minivan</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 6. 6-Card Service Grid (3×2 desktop) */}
          <div className="mt-14">
            <h2 className="text-[26px] font-black tracking-[-.03em] text-plum sm:text-[32px]">
              Transfers and private drivers for every guest need
            </h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {SERVICES.map(({ title, description, Icon }) => (
                <div
                  key={title}
                  className="grid grid-cols-[1fr_64px] items-center gap-4 rounded-2xl bg-white p-5 shadow-[0_1px_4px_rgba(33,23,38,.05)]"
                >
                  <div>
                    <h3 className="text-[17px] font-bold text-plum">{title}</h3>
                    <p className="mt-1.5 text-[14px] leading-6 text-slate-600">{description}</p>
                  </div>
                  <span className="grid size-16 place-items-center rounded-2xl bg-brand-wash text-brand-deep">
                    <Icon size={28} aria-hidden="true" />
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 7. Thailand Coverage Explorer */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[34px]">
              Explore private transfers across Thailand
            </h2>
            <p className="mt-2 text-[15px] leading-6 text-slate-600">
              Airports, city hotels, beaches, and island piers — all with upfront pricing and local operations support.
            </p>
          </div>
          <div className="mt-6 rounded-card bg-canvas p-5 sm:p-7">
            <ThailandRoutesTabs />
          </div>
        </div>
      </section>

      {/* 8. Driver Vetting ("Drivers are our stars") */}
      <section className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-wider text-brand-deep">Quality & safety</p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[34px]">
              Drivers are our stars
            </h2>
            <p className="mt-2 text-[15px] leading-6 text-slate-600">
              Every driver in the Waydidi network is screened before they ever meet your guests.
            </p>
          </div>
          <ol className="mt-7 grid gap-4 sm:grid-cols-3">
            {VETTING_STEPS.map(({ step, title, description }) => (
              <li key={step} className="rounded-2xl bg-white p-6 shadow-[0_1px_4px_rgba(33,23,38,.05)]">
                <span className="inline-grid size-9 place-items-center rounded-full bg-brand text-[15px] font-black text-ink">
                  {step}
                </span>
                <h3 className="mt-4 text-[18px] font-bold text-plum">{title}</h3>
                <p className="mt-1.5 text-[14px] leading-6 text-slate-600">{description}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-wrap gap-6 text-[14px] font-semibold text-slate-700">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck size={18} className="text-success" aria-hidden="true" />
              Upfront fixed fares
            </span>
            <span className="inline-flex items-center gap-2">
              <UserCheck size={18} className="text-success" aria-hidden="true" />
              Verified local drivers
            </span>
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 size={18} className="text-success" aria-hidden="true" />
              Dedicated Thailand operations team
            </span>
            <span className="inline-flex items-center gap-2">
              <MapPin size={18} className="text-success" aria-hidden="true" />
              Airports, cities & island piers
            </span>
          </div>
        </div>
      </section>

      {/* 9. Application Form */}
      <section id="apply" className="scroll-mt-24 py-14 sm:py-20">
        <div className="mx-auto max-w-[820px] px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-[12px] font-black uppercase tracking-wider text-brand-deep">Get started</p>
            <h2 className="mt-2 text-[30px] font-black tracking-[-.03em] text-plum sm:text-[38px]">
              Become our partner
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-[15px] leading-6 text-slate-600">
              Apply in 2 minutes as a Hotel or Store. Once approved by our team, you&apos;ll unlock your Waydidi
              Partner Hub.
            </p>
          </div>
          <div className="mt-8">
            <PartnerApplyForm />
          </div>
        </div>
      </section>

      {/* 10. FAQ + Partner Terms */}
      <section className="border-t border-slate-200/80 bg-canvas py-14">
        <div className="mx-auto max-w-[820px] px-4 sm:px-6 lg:px-8">
          <h2 className="text-[26px] font-black tracking-[-.03em] text-plum sm:text-[30px]">
            Frequently asked questions
          </h2>
          <div className="mt-5 divide-y divide-slate-200 rounded-card bg-white px-5 sm:px-7">
            {FAQ.map((f) => (
              <details key={f.q} className="group py-4">
                <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-bold text-plum">
                  {f.q}
                  <ChevronDown size={20} className="shrink-0 text-slate-500 transition group-open:rotate-180" />
                </summary>
                <p className="pb-1 pt-2 text-[15px] leading-7 text-slate-600">{f.a}</p>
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
