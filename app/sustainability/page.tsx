import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  BatteryCharging,
  Building2,
  FileBarChart2,
  FileCheck2,
  Leaf,
  MapPin,
  Route,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { JsonLd, breadcrumbSchema } from "@/components/seo";
import { SUPPORT_EMAIL } from "@/lib/contact";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/sustainability";

export const metadata: Metadata = {
  title: "Sustainability & Green Fleet | EV & Hybrid Transfers in Thailand | Waydidi",
  description:
    "Learn how Waydidi is lowering transport emissions across Thailand with BYD EV and Toyota Camry Hybrid fleet options in Bangkok & Phuket, smarter deadhead route consolidation, and corporate ESG trip reporting.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const GREEN_PILLARS = [
  {
    title: "EV & Hybrid vehicle options in Bangkok & Phuket",
    body: "Travelers and hotel concierges can request all-electric sedans & crossovers (such as BYD Atto 3 and BYD Seal) alongside fuel-efficient Toyota Camry Hybrid and Corolla Cross Hybrid vehicles on major airport and city corridors.",
    Icon: BatteryCharging,
  },
  {
    title: "Route consolidation & empty-kilometer reduction",
    body: "Our dispatch team pairs inbound airport arrivals with outbound city departures across BKK, DMK, Pattaya, Hua Hin, and Phuket — cutting empty return (deadhead) mileage instead of idling outside terminals.",
    Icon: Route,
  },
  {
    title: "100% digital vouchers, receipts & driver dispatch",
    body: "Every booking confirmation, PDF receipt, Thai VAT tax invoice, and LINE driver dispatch flow runs digitally — replacing stacks of printed hotel transfer vouchers and carbon paper clipboards.",
    Icon: FileCheck2,
  },
  {
    title: "Corporate & hotel ESG emissions reporting",
    body: "Business accounts, DMCs, and partner resorts can request quarterly distance and vehicle-class summaries to support Scope 3 business-travel carbon accounting.",
    Icon: FileBarChart2,
  },
] as const;

const FLEET_OPTIONS = [
  {
    classLabel: "All-Electric EV",
    models: "BYD Atto 3 / BYD Seal (or equivalent)",
    corridors: "Bangkok (BKK / DMK / City) & Phuket (HKT / West Coast)",
    highlight: "Zero tailpipe emissions, whisper-quiet cabin, ideal for 1–3 guests with standard luggage.",
  },
  {
    classLabel: "Executive Hybrid",
    models: "Toyota Camry Hybrid / Corolla Cross Hybrid",
    corridors: "Bangkok, Pattaya, Hua Hin, Ayutthaya & Phuket",
    highlight: "Long-range hybrid efficiency suited for intercity motorway transfers without charging stops.",
  },
  {
    classLabel: "Right-Sized Group Vans",
    models: "Toyota Commuter & Alphard (up to 10 guests)",
    corridors: "Nationwide Thailand",
    highlight: "Consolidating families and corporate groups into one vehicle instead of 3 separate taxis lowers per-passenger emissions.",
  },
] as const;

export default function SustainabilityPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Sustainability & Green Fleet", path: URL_PATH },
  ];

  return (
    <main className="font-home bg-[#F4F6FA] text-[#15161C]">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      {/* Hero */}
      <section className="relative overflow-hidden bg-[#10261E] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <Image
            src="/destinations/krabi.webp"
            alt=""
            fill
            priority
            unoptimized
            sizes="100vw"
            className="object-cover object-center opacity-30"
          />
          <div className="absolute inset-0 bg-[linear-gradient(115deg,rgba(16,38,30,0.94)_0%,rgba(16,38,30,0.78)_60%,rgba(21,22,28,0.65)_100%)]" />
        </div>

        <div className="relative z-10 mx-auto max-w-[1160px] px-5 py-16 sm:px-6 sm:py-22 lg:px-8">
          <div className="max-w-[700px]">
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-300/35 bg-emerald-400/15 px-3.5 py-1 text-[12px] font-bold uppercase tracking-wider text-emerald-200">
              <Leaf size={14} aria-hidden="true" />
              Waydidi Green Fleet · Thailand
            </p>
            <h1 className="mt-4 text-[32px] font-bold leading-[1.12] tracking-[-.025em] sm:text-[46px]">
              Practical steps toward cleaner private mobility across Thailand.
            </h1>
            <p className="mt-4 text-[16px] leading-7 text-white/85 sm:text-[18px]">
              No vague offsets or empty slogans. We focus on measurable operational improvements: expanding EV and
              hybrid cars in Bangkok and Phuket, reducing empty return miles, and giving corporate partners transparent
              trip distance data.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/"
                className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-brand px-7 text-[15px] font-bold text-ink shadow-[0_8px_24px_rgba(255,138,5,0.3)] transition hover:bg-brand-hover"
              >
                Book a private transfer
              </Link>
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Corporate ESG & Green Fleet Inquiry")}`}
                className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/25 bg-white/10 px-6 text-[15px] font-semibold text-white transition hover:bg-white/20"
              >
                Request corporate ESG report
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Four Practical Pillars */}
      <section className="bg-white py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-bold uppercase tracking-wider text-emerald-800">
              How we cut real emissions
            </p>
            <h2 className="mt-2 text-[26px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[34px]">
              Operational efficiency first, fleet electrification alongside
            </h2>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2">
            {GREEN_PILLARS.map(({ title, body, Icon }) => (
              <article key={title} className="rounded-[24px] border border-[#E5E9F0] bg-[#F8FAFC] p-6">
                <span className="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-800">
                  <Icon size={23} aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-[18px] font-bold text-[#15161C]">{title}</h3>
                <p className="mt-2 text-[14.5px] leading-6 text-[#4B5563]">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* EV & Hybrid Fleet Matrix */}
      <section className="py-14 sm:py-18">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">Low-emission options</p>
            <h2 className="mt-2 text-[26px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[32px]">
              EV, Hybrid &amp; group-consolidated vehicles
            </h2>
            <p className="mt-2 text-[15px] leading-6 text-[#4B5563]">
              Mention &ldquo;EV or Hybrid preferred&rdquo; in your booking notes or ask your Partner Hub concierge desk.
              Availability is prioritized in Bangkok and Phuket and expanding steadily with Thailand’s fast-charging
              corridor.
            </p>
          </div>

          <div className="mt-7 grid gap-5 md:grid-cols-3">
            {FLEET_OPTIONS.map((opt) => (
              <article key={opt.classLabel} className="rounded-[24px] border border-[#E2E6EE] bg-white p-6">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-bold text-emerald-800">
                  <Sparkles size={13} aria-hidden="true" />
                  {opt.classLabel}
                </span>
                <h3 className="mt-4 text-[19px] font-bold text-[#15161C]">{opt.models}</h3>
                <p className="mt-2 flex items-start gap-1.5 text-[13px] font-semibold text-brand-deep">
                  <MapPin size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                  {opt.corridors}
                </p>
                <p className="mt-3 text-[14px] leading-6 text-[#4B5563]">{opt.highlight}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Corporate ESG & Hotel Sustainability Partnerships */}
      <section className="bg-white py-14 sm:py-18">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="rounded-[28px] bg-[#15161C] p-6 text-white sm:p-10">
            <div className="grid items-center gap-8 lg:grid-cols-[1.2fr_0.8fr]">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-emerald-300">
                  <Building2 size={14} aria-hidden="true" />
                  Corporate &amp; Resort ESG Reporting
                </span>
                <h2 className="mt-3 text-[24px] font-bold tracking-[-.02em] sm:text-[32px]">
                  Transparent transfer data for Green Hotel &amp; corporate travel audits
                </h2>
                <p className="mt-3 text-[15px] leading-7 text-white/80">
                  Thai hotels pursuing Green Leaf or GSTC sustainability certification and multinational corporate travel
                  teams can request CSV trip logs detailing total distance traveled, vehicle powertrain category, and
                  passenger consolidation metrics — ready for annual ESG disclosures.
                </p>
              </div>
              <div className="rounded-[22px] border border-white/15 bg-white/5 p-5">
                <p className="flex items-center gap-2 text-[14px] font-bold text-emerald-300">
                  <ShieldCheck size={18} aria-hidden="true" />
                  Our transparency pledge
                </p>
                <p className="mt-2 text-[13.5px] leading-6 text-white/80">
                  We report actual route kilometers and fleet mix clearly rather than claiming &ldquo;100% zero
                  carbon&rdquo; on combustion trips. As Thailand’s EV infrastructure grows across southern and northern
                  highways, we expand EV availability corridor by corridor.
                </p>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("ESG Trip Reporting Request")}`}
                  className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-brand px-5 text-[14px] font-bold text-ink transition hover:bg-brand-hover"
                >
                  Contact sustainability desk
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
