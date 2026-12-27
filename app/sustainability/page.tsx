import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BatteryCharging,
  FileBarChart2,
  FileCheck2,
  Leaf,
  MapPin,
  Route,
  ShieldCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, breadcrumbSchema } from "@/components/seo";
import { SUPPORT_EMAIL } from "@/lib/contact";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/sustainability";

export const metadata: Metadata = {
  title: "Sustainability & EV / Hybrid Fleet Thailand | Waydidi",
  description:
    "See how Waydidi lowers transport emissions in Thailand with BYD EV and Toyota Hybrid options in Bangkok and Phuket, route pairing, and ESG trip logs.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const GREEN_PILLARS = [
  {
    title: "EV & Hybrid options in Bangkok and Phuket",
    body: "Travelers and hotel concierges can request all-electric cars (such as BYD Atto 3 and BYD Seal) alongside fuel-efficient Toyota Camry Hybrid and Corolla Cross Hybrid vehicles on major airport and city corridors.",
    Icon: BatteryCharging,
  },
  {
    title: "Route pairing & empty-kilometer reduction",
    body: "Our dispatch team pairs inbound airport arrivals with outbound city departures across BKK, DMK, Pattaya, Hua Hin, and Phuket, cutting empty return (deadhead) mileage instead of idling outside terminals.",
    Icon: Route,
  },
  {
    title: "Digital vouchers, invoices & LINE dispatch",
    body: "Every booking confirmation, PDF receipt, Thai VAT tax invoice, and driver dispatch runs digitally, replacing stacks of printed hotel transfer vouchers and paper clipboards.",
    Icon: FileCheck2,
  },
  {
    title: "Corporate & hotel ESG distance logs",
    body: "Business accounts, DMCs, and partner resorts can request quarterly distance and vehicle-powertrain summaries to support Scope 3 travel accounting.",
    Icon: FileBarChart2,
  },
] as const;

const FLEET_OPTIONS = [
  {
    classLabel: "All-Electric EV",
    models: "BYD Atto 3 / BYD Seal (or equivalent)",
    corridors: "Bangkok (BKK / DMK / City) & Phuket (HKT / West Coast)",
    highlight:
      "Zero tailpipe emissions and a quiet electric cabin, suited for 1–3 guests with standard luggage.",
  },
  {
    classLabel: "Executive Hybrid",
    models: "Toyota Camry Hybrid / Corolla Cross Hybrid",
    corridors: "Bangkok, Pattaya, Hua Hin, Ayutthaya & Phuket",
    highlight:
      "Long-range hybrid efficiency suited for intercity motorway transfers without charging stops.",
  },
  {
    classLabel: "Right-Sized Group Vans",
    models: "Toyota Commuter & Alphard (up to 10 guests)",
    corridors: "Nationwide Thailand",
    highlight:
      "Consolidating families and corporate groups into one vehicle instead of 3 separate taxis lowers per-passenger emissions.",
  },
] as const;

export default function SustainabilityPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Sustainability & Green Fleet", path: URL_PATH },
  ];

  return (
    <main className="font-home overflow-x-clip bg-white text-[#15161C]">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      {/* Split Light/Canvas Hero with Real Thailand Photography */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-success">
                <Leaf className="size-3.5" aria-hidden="true" />
                Waydidi Green Fleet · Thailand
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Practical steps toward lower-emission transfers in Thailand
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                No vague carbon offsets or inflated claims. We focus on measurable operational work:
                expanding EV and hybrid cars in Bangkok and Phuket, pairing return legs to cut empty
                miles, and giving corporate accounts clear trip distance logs.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Book a private transfer
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Corporate ESG & Green Fleet Inquiry")}`}
                  className="inline-flex min-h-tap items-center justify-center rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  Request corporate ESG report
                </a>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/10] w-full">
                <Image
                  src="/destinations/krabi.webp"
                  alt="Krabi limestone coastline in southern Thailand served by Waydidi"
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
              </div>
              <div className="grid grid-cols-2 divide-x divide-black/[0.08] border-t border-black/[0.08] p-4">
                <div className="pr-3">
                  <p className="text-[12px] font-medium text-[#5B616E]">EV priority hubs</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    Bangkok &amp; Phuket
                  </p>
                </div>
                <div className="pl-4">
                  <p className="text-[12px] font-medium text-[#5B616E]">Reporting format</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    Actual km &amp; fleet mix CSV
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Four Practical Pillars */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-success">
              How we cut real emissions
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Operational efficiency first, fleet electrification alongside
            </h2>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {GREEN_PILLARS.map(({ title, body, Icon }) => (
              <article
                key={title}
                className="rounded-2xl border border-black/[0.08] bg-canvas p-6"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="size-4 shrink-0 text-success" aria-hidden="true" />
                  <h3 className="text-[18px] font-semibold leading-[1.3] text-[#15161C]">
                    {title}
                  </h3>
                </div>
                <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* EV & Hybrid Fleet Matrix */}
      <section className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Low-emission options
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              EV, Hybrid &amp; group-consolidated vehicles
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Mention &ldquo;EV or Hybrid preferred&rdquo; in your booking notes or ask your Partner
              Hub concierge desk. Availability is prioritized in Bangkok and Phuket and expands as
              Thailand&apos;s highway fast-charging network grows.
            </p>
          </div>

          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {FLEET_OPTIONS.map((opt) => (
              <article
                key={opt.classLabel}
                className="rounded-2xl border border-black/[0.08] bg-white p-6"
              >
                <span className="inline-flex items-center rounded-full bg-success-soft px-3 py-1 text-[12px] font-semibold text-success">
                  {opt.classLabel}
                </span>
                <h3 className="mt-4 text-[18px] font-semibold leading-[1.3] text-[#15161C]">
                  {opt.models}
                </h3>
                <p className="mt-2 flex items-start gap-1.5 text-[13px] font-medium text-brand-deep">
                  <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  {opt.corridors}
                </p>
                <p className="mt-3 text-[14px] leading-[1.6] text-[#4A4F5A]">{opt.highlight}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Corporate ESG & Transparency Pledge */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="grid items-center gap-6 rounded-2xl border border-black/[0.08] bg-canvas p-6 sm:p-8 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-success">
                Corporate &amp; Resort ESG Reporting
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
                Transparent trip data for Green Hotel &amp; corporate audits
              </h2>
              <p className="mt-3 text-[15px] leading-[1.65] text-[#4A4F5A]">
                Thai hotels pursuing Green Leaf or GSTC sustainability certification and corporate
                travel teams can request CSV trip logs listing total distance traveled, vehicle
                powertrain category, and passenger consolidation metrics for annual ESG disclosures.
              </p>
            </div>

            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 sm:p-6">
              <p className="flex items-center gap-2 text-[14.5px] font-semibold text-[#15161C]">
                <ShieldCheck className="size-4 text-success" aria-hidden="true" />
                Our transparency pledge
              </p>
              <p className="mt-2 text-[14px] leading-[1.6] text-[#4A4F5A]">
                We report actual route kilometers and fleet mix clearly rather than claiming
                &ldquo;100% zero carbon&rdquo; on combustion trips. As EV fast-charging grows across
                southern and northern highways, we add EV options corridor by corridor.
              </p>
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("ESG Trip Reporting Request")}`}
                className="mt-5 inline-flex min-h-tap w-full items-center justify-center rounded-full bg-brand px-5 text-[14.5px] font-semibold text-ink transition hover:bg-brand-hover"
              >
                Contact sustainability desk
              </a>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
