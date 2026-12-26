import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Building2,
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
  title: "Thailand Event & Group Fleet Coordination | Waydidi",
  description:
    "Multi-vehicle private fleets for QSNCC, BITEC, and IMPACT conferences, executive roadshows, and weddings across Thailand with sedans, vans, and Alphards.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Thailand Event & Group Fleet Coordination | Waydidi",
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
    detail: "Ratchadaphisek CBD · VIP drop-off and Asoke/Wireless hotel loops",
  },
  {
    code: "BITEC",
    title: "BITEC Bangna Exhibition Centre",
    detail: "Direct BKK Suvarnabhumi expressway shuttles and exhibitor vans",
  },
  {
    code: "IMPACT",
    title: "IMPACT Muang Thong Thani",
    detail: "DMK and BKK staggered delegate arrivals for Challenger Hall and Arena",
  },
  {
    code: "RESORTS",
    title: "Phuket, Samui, Hua Hin & Chiang Mai",
    detail: "Synchronized multi-villa wedding guest shuttles and leadership offsites",
  },
];

const EVENT_PLAYBOOKS = [
  {
    title: "Conferences & International Summits",
    subtitle: "QSNCC · BITEC · IMPACT",
    description:
      "Coordinate staggered BKK and DMK delegate flights with branded Meet & Greet signs, hotel shuttle loops, and live flight-delay tracking.",
    Icon: Building2,
  },
  {
    title: "Executive & Investor Roadshows",
    subtitle: "Silom · Sathorn · Wireless · EEC",
    description:
      "Dedicated standby Alphards and executive sedans for back-to-back institutional meetings, managed over a shared WhatsApp / LINE dispatch thread.",
    Icon: Briefcase,
  },
  {
    title: "Destination Weddings & Celebrations",
    subtitle: "Phuket · Samui · Hua Hin · Khao Yai",
    description:
      "Direct airport pickups for overseas family plus scheduled Toyota Commuter and Toyota Alphard shuttles between resorts, ceremony venues, and receptions.",
    Icon: Heart,
  },
  {
    title: "Diplomatic & VIP Delegations",
    subtitle: "Embassies · Protocol Convoys",
    description:
      "Vetted Thai drivers with numbered vehicle placards, coordinated convoy spacing, quiet-cabin protocol, and confidential passenger manifests.",
    Icon: Crown,
  },
];

const DISPATCH_STEPS = [
  {
    step: "1",
    title: "Submit your vehicle mix & manifest",
    description:
      "Select Sedans, SUVs, Commuters, and VIP Alphards below. Share dates now and upload final flight numbers or hotel lists later.",
    Icon: ClipboardCheck,
  },
  {
    step: "2",
    title: "Itemized quote & staging plan in 4 hours",
    description:
      "Our Bangkok events coordinator assigns a lead dispatcher, confirms standby backup cars, and sends one fixed-price quote with Thai 7% VAT.",
    Icon: Radio,
  },
  {
    step: "3",
    title: "Live manifest tracking & on-site execution",
    description:
      "Every driver receives Thai/English pickup cards via LINE, flight arrivals are monitored live, and your coordinator gets a WhatsApp operations thread.",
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
    a: `Yes. You can reserve your vehicle counts first and send your final Excel/CSV passenger flight manifest up to ${FULL_REFUND_HOURS} hours before arrival, with last-minute name swaps handled directly in your WhatsApp dispatch group.`,
  },
  {
    q: "Do you provide branded Meet & Greet signs and on-site airport greeters?",
    a: "Yes. Every airport pickup includes a printed or tablet sign with your summit logo, company name, or wedding crest. For 10+ concurrent BKK or DMK arrivals, we can station a bilingual Waydidi coordinator inside the Arrivals Hall.",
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
    <main className="font-home overflow-x-clip bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(EVENTS_FAQ), serviceSchema]} />

      {/* 1. Split Light/Canvas Hero with Real Bangkok Photo */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Thailand group &amp; event fleet desk
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Multi-vehicle fleets for conferences, roadshows, and weddings
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Coordinated convoys of Sedans, SUVs, Toyota Commuters, and Toyota Alphards with
                flight-tracked airport arrivals and dedicated dispatch leads across QSNCC, BITEC,
                IMPACT, and resort destinations across Thailand.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#fleet-builder"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Build your event fleet
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <Link
                  href="/corporate"
                  className="inline-flex min-h-tap items-center justify-center rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  Corporate VAT accounts
                </Link>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/10] w-full">
                <Image
                  src="/destinations/bangkok.webp"
                  alt="Bangkok skyline and expressway corridor serving QSNCC, BITEC, and IMPACT"
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
              </div>
              <div className="grid grid-cols-2 divide-x divide-black/[0.08] border-t border-black/[0.08] p-4">
                <div className="pr-3">
                  <p className="text-[12px] font-medium text-[#5B616E]">Fleet scale</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">1–200 vehicles</p>
                </div>
                <div className="pl-4">
                  <p className="text-[12px] font-medium text-[#5B616E]">Staging response</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    Itemized quote in 4h
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Major Venues Strip */}
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {VENUE_HIGHLIGHTS.map((venue) => (
              <div
                key={venue.code}
                className="rounded-xl border border-black/[0.08] bg-white p-4"
              >
                <span className="inline-flex items-center gap-1 font-mono text-[11.5px] font-semibold text-brand-deep">
                  <MapPin className="size-3.5" aria-hidden="true" />
                  {venue.code}
                </span>
                <p className="mt-1.5 text-[14.5px] font-semibold text-[#15161C]">{venue.title}</p>
                <p className="mt-1 text-[13px] leading-[1.5] text-[#4A4F5A]">{venue.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Event Playbooks */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Ground logistics
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Four event mobility playbooks, one dispatch desk
            </h2>
          </div>

          <div className="mt-7 grid gap-4 sm:grid-cols-2">
            {EVENT_PLAYBOOKS.map(({ title, subtitle, description, Icon }) => (
              <article
                key={title}
                className="rounded-2xl border border-black/[0.08] bg-canvas p-6"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
                      {subtitle}
                    </p>
                    <h3 className="mt-1.5 text-[19px] font-semibold text-[#15161C]">{title}</h3>
                  </div>
                  <Icon className="mt-1 size-5 shrink-0 text-brand-deep" aria-hidden="true" />
                </div>
                <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Interactive Multi-Vehicle Fleet Builder Form */}
      <section id="fleet-builder" className="scroll-mt-24 border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1040px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Fleet mix builder
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Configure your Thailand event fleet
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Choose your event type and vehicle counts below. You will receive a written staging
              plan, fixed THB pricing, and optional on-site coordinator quote within 4 business
              hours.
            </p>
          </div>

          <div className="mt-7">
            <EventsFleetForm />
          </div>
        </div>
      </section>

      {/* 4. 3-Step Dispatch Execution */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Dispatch workflow
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              How Waydidi runs multi-vehicle dispatch
            </h2>
          </div>

          <ol className="mt-7 grid gap-4 md:grid-cols-3">
            {DISPATCH_STEPS.map(({ step, title, description, Icon }) => (
              <li
                key={step}
                className="rounded-2xl border border-black/[0.08] bg-canvas p-6"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex size-7 items-center justify-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-deep">
                    {step}
                  </span>
                  <Icon className="size-4 text-brand-deep" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-[18px] font-semibold text-[#15161C]">{title}</h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#4A4F5A]">{description}</p>
              </li>
            ))}
          </ol>

          <div className="mt-6 flex flex-wrap gap-6 text-[14px] font-medium text-[#15161C]">
            <span className="inline-flex items-center gap-2">
              <BadgeCheck className="size-4 text-success" aria-hidden="true" />
              Standby backup vehicles included for 10+ car convoys
            </span>
            <span className="inline-flex items-center gap-2">
              <BadgeCheck className="size-4 text-success" aria-hidden="true" />
              Consolidated 7% Thai VAT invoice available
            </span>
          </div>
        </div>
      </section>

      {/* 5. FAQ */}
      <section className="border-t border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[880px] px-5 lg:px-8">
          <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
            Event and group fleet FAQ
          </h2>
          <div className="mt-6 space-y-3">
            {EVENTS_FAQ.map((item) => (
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
