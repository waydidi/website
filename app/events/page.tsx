import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Building2,
  CalendarRange,
  ChevronDown,
  ClipboardCheck,
  Crown,
  Heart,
  MapPin,
  Radio,
  ShieldCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
import { SITE_URL } from "@/lib/public-content";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";
import { EventsFleetForm } from "./events-fleet-form";

const URL_PATH = "/events";

export const metadata: Metadata = {
  title: "Event & Group Fleet Coordination — QSNCC, BITEC, IMPACT & Weddings | Waydidi",
  description:
    "Multi-vehicle private fleets for Thailand conferences (QSNCC, BITEC, IMPACT), executive roadshows, diplomatic delegations, and destination weddings. Build your mix of Sedans, SUVs, Commuters, and VIP Alphards.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Event & Group Fleet Coordination — QSNCC, BITEC, IMPACT & Weddings | Waydidi",
    description:
      "Coordinated multi-vehicle convoys with on-site staging leads, branded Meet & Greet signs, and live flight manifests across Thailand.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const VENUE_HIGHLIGHTS = [
  {
    code: "QSNCC",
    title: "Queen Sirikit National Convention Center",
    detail: "Ratchadaphisek CBD · Dedicated VIP drop-off & Asoke/Wireless hotel loops",
  },
  {
    code: "BITEC",
    title: "BITEC Bangna Exhibition Centre",
    detail: "Direct BKK Suvarnabhumi expressway shuttles & trade-show exhibitor vans",
  },
  {
    code: "IMPACT",
    title: "IMPACT Muang Thong Thani",
    detail: "DMK & BKK staggered delegate arrivals for Challenger Hall & Arena summits",
  },
  {
    code: "RESORTS",
    title: "Phuket, Samui, Hua Hin & Chiang Mai",
    detail: "Synchronized multi-villa wedding guest shuttles & leadership offsites",
  },
];

const EVENT_PLAYBOOKS = [
  {
    title: "Conferences & International Summits",
    subtitle: "QSNCC · BITEC · IMPACT",
    description:
      "Coordinate dozens of staggered BKK and DMK delegate flights with custom event-branded Meet & Greet placards, consolidated hotel shuttle loops, and real-time flight delay adjustments.",
    Icon: Building2,
  },
  {
    title: "Executive & Investor Roadshows",
    subtitle: "Silom · Sathorn · Wireless · EEC",
    description:
      "Dedicated standby Alphards and executive sedans for tight back-to-back institutional meetings. Instant itinerary updates over a shared WhatsApp / LINE operations channel.",
    Icon: Briefcase,
  },
  {
    title: "Destination Weddings & Celebrations",
    subtitle: "Phuket · Samui · Hua Hin · Khao Yai",
    description:
      "Seamless airport transfers for overseas family and synchronized Toyota Commuter + VIP Alphard shuttles between resorts, ceremony venues, and evening receptions.",
    Icon: Heart,
  },
  {
    title: "Diplomatic & VIP Delegations",
    subtitle: "Embassies · Protocol Convoys",
    description:
      "Uniformed, vetted Thai chauffeurs with numbered vehicle placards, synchronized convoy spacing, quiet-cabin protocol, and confidential manifest handling.",
    Icon: Crown,
  },
];

const DISPATCH_STEPS = [
  {
    step: "01",
    title: "Submit your vehicle mix & manifest",
    description:
      "Select Sedans, SUVs, Commuters, and VIP Alphards below. Share rough dates now and upload final flight numbers or hotel lists later.",
    Icon: ClipboardCheck,
  },
  {
    step: "02",
    title: "Itemized quote & staging plan in 4 hours",
    description:
      "Our Bangkok events coordinator assigns a lead dispatcher, confirms backup standby vehicles, and sends one consolidated fixed-price quote (with Thai 7% VAT).",
    Icon: Radio,
  },
  {
    step: "03",
    title: "Live manifest tracking & on-site execution",
    description:
      "Every driver receives Thai/English pickup cards via LINE, flight arrivals are tracked automatically, and your coordinator gets a live WhatsApp command thread.",
    Icon: ShieldCheck,
  },
];

const EVENTS_FAQ = [
  {
    q: "How far in advance should we book a multi-vehicle conference or wedding fleet?",
    a: "For 5–20 vehicles we recommend booking 7–14 days in advance, and 3–6 weeks ahead for 30+ vehicles during peak QSNCC/BITEC exhibition weeks or high-season Phuket and Samui weddings. Urgent 48-hour roadshow fleets are also available subject to vehicle availability.",
  },
  {
    q: "Can we update passenger flight numbers after confirming the fleet?",
    a: `Yes. You can lock in your vehicle counts first and send your final Excel/CSV passenger flight manifest up to ${FULL_REFUND_HOURS} hours before arrival, with last-minute name swaps handled smoothly in your dedicated WhatsApp dispatch group.`,
  },
  {
    q: "Do you provide branded Meet & Greet signs and on-site airport greeters?",
    a: "Yes. Every airport pickup includes a custom printed or tablet sign with your summit logo, company name, or wedding crest. For 10+ concurrent BKK or DMK arrivals, we can station an on-site bilingual Waydidi coordinator inside the Arrivals Hall.",
  },
  {
    q: "Can event fleet bookings be billed under a Corporate Account with Thai VAT invoices?",
    a: "Yes. Event planners, DMCs, embassies, and corporate teams receive one consolidated Thai 7% VAT Tax Invoice (ภ.พ. 20) with full vehicle and date breakdown, compatible with corporate Net 30 accounts.",
  },
];

export default function EventsPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Event & Group Fleets", path: URL_PATH },
  ];

  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Waydidi Event & Group Fleet Coordination Thailand",
    provider: { "@type": "Organization", name: "Waydidi", url: SITE_URL },
    areaServed: "Thailand",
    serviceType: "Conference, executive roadshow, diplomatic convoy and wedding fleet transportation",
    url: `${SITE_URL}${URL_PATH}`,
  };

  return (
    <main className="font-home overflow-x-clip bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(EVENTS_FAQ), serviceSchema]} />

      {/* 1. Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(255,138,5,0.28),transparent_52%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-6 grid items-center gap-10 lg:grid-cols-[1.15fr_0.95fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-[.12em] text-brand-soft">
                <CalendarRange size={14} aria-hidden="true" />
                Thailand Group &amp; Event Fleet Desk
              </p>
              <h1 className="mt-4 text-[32px] font-black leading-[1.08] tracking-[-.035em] text-white sm:text-[46px]">
                Multi-Vehicle Fleets for Conferences, Roadshows &amp; Weddings
              </h1>
              <p className="mt-4 max-w-xl text-[15.5px] leading-7 text-white/85 sm:text-[17.5px]">
                Coordinated convoys of Executive Sedans, SUVs, Toyota Commuters, and VIP Alphards with
                flight-tracked airport arrivals and dedicated dispatch leads across QSNCC, BITEC, IMPACT,
                and Thailand&apos;s premier resort destinations.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#fleet-builder"
                  className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-brand px-7 text-[15.5px] font-black text-ink shadow-[0_8px_24px_rgba(255,138,5,0.3)] transition hover:bg-brand-hover"
                >
                  Build Your Event Fleet
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
                <Link
                  href="/corporate"
                  className="inline-flex min-h-[52px] items-center rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  Corporate VAT Accounts
                </Link>
              </div>
            </div>

            {/* Venue & Corridor Readiness Card */}
            <div className="grid gap-3 rounded-[26px] border border-white/15 bg-white/10 p-5 backdrop-blur-md">
              <div className="flex items-center justify-between border-b border-white/15 pb-3">
                <span className="text-[11.5px] font-black uppercase tracking-[.16em] text-brand-soft">
                  Major Thailand Event Venues Covered
                </span>
                <span className="rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-black text-ink">
                  1 – 200 Vehicles
                </span>
              </div>
              {VENUE_HIGHLIGHTS.map((venue) => (
                <div
                  key={venue.code}
                  className="flex items-start gap-3 rounded-2xl bg-[#0B1E38]/75 p-3.5"
                >
                  <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand/20 px-2.5 py-1 font-mono text-[11px] font-black text-brand-soft">
                    <MapPin size={12} aria-hidden="true" />
                    {venue.code}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-white">{venue.title}</p>
                    <p className="mt-0.5 text-[12.5px] leading-5 text-white/75">{venue.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Event Playbooks */}
      <section className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Tailored Ground Logistics
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Four event mobility playbooks, one operations command desk
            </h2>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:gap-5">
            {EVENT_PLAYBOOKS.map(({ title, subtitle, description, Icon }) => (
              <article
                key={title}
                className="flex flex-col rounded-[24px] border border-[#E6E4DF] bg-white p-6 shadow-[0_2px_12px_rgba(33,23,38,.04)]"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[11.5px] font-black uppercase tracking-[.12em] text-brand-deep">
                      {subtitle}
                    </p>
                    <h3 className="mt-1 text-[20px] font-black text-plum">{title}</h3>
                  </div>
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-deep">
                    <Icon size={22} aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-[14.5px] leading-6 text-slate-600">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Interactive Multi-Vehicle Fleet Builder Form */}
      <section id="fleet-builder" className="scroll-mt-24 py-14 sm:py-20">
        <div className="mx-auto max-w-[1040px] px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Interactive Fleet Mix Builder
            </p>
            <h2 className="mt-2 text-[28px] font-black tracking-[-.03em] text-plum sm:text-[36px]">
              Configure your Thailand event fleet
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-[15px] leading-6 text-slate-600">
              Choose your event type and vehicle counts below. You&apos;ll receive a written staging plan,
              fixed THB pricing, and optional on-site coordinator quote within 4 business hours.
            </p>
          </div>

          <div className="mt-8">
            <EventsFleetForm />
          </div>
        </div>
      </section>

      {/* 4. 3-Step Dispatch Execution */}
      <section className="bg-canvas py-14 sm:py-18">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Zero-Stress Execution
            </p>
            <h2 className="mt-2 text-[26px] font-black tracking-[-.03em] text-plum sm:text-[34px]">
              How Waydidi runs multi-vehicle dispatch
            </h2>
          </div>

          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {DISPATCH_STEPS.map(({ step, title, description, Icon }) => (
              <li
                key={step}
                className="rounded-[24px] border border-[#E6E4DF] bg-white p-6 shadow-[0_2px_10px_rgba(33,23,38,.03)]"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex rounded-full bg-brand px-3 py-1 font-mono text-[13px] font-black text-ink">
                    Step {step}
                  </span>
                  <Icon size={20} className="text-brand-deep" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-[18px] font-black text-plum">{title}</h3>
                <p className="mt-2 text-[14px] leading-6 text-slate-600">{description}</p>
              </li>
            ))}
          </ol>

          <div className="mt-6 flex flex-wrap gap-6 text-[14px] font-semibold text-plum">
            <span className="inline-flex items-center gap-2">
              <BadgeCheck size={17} className="text-success" aria-hidden="true" />
              Standby backup vehicles included for 10+ car convoys
            </span>
            <span className="inline-flex items-center gap-2">
              <BadgeCheck size={17} className="text-success" aria-hidden="true" />
              Consolidated 7% Thai VAT invoice available
            </span>
          </div>
        </div>
      </section>

      {/* 5. FAQ */}
      <section className="py-14 sm:py-16">
        <div className="mx-auto max-w-[880px] px-4 sm:px-6 lg:px-8">
          <h2 className="text-center text-[26px] font-black tracking-[-.03em] text-plum sm:text-[32px]">
            Event &amp; group fleet FAQ
          </h2>
          <div className="mt-7 space-y-3">
            {EVENTS_FAQ.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-[0_1px_4px_rgba(33,23,38,.03)]"
              >
                <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 text-[15.5px] font-bold text-plum">
                  <span>{item.q}</span>
                  <ChevronDown
                    size={19}
                    className="shrink-0 text-slate-400 transition group-open:rotate-180 group-open:text-brand-deep"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-2.5 text-[14.5px] leading-7 text-slate-600">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
