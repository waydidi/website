import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Clock3,
  MapPin,
  PlaneLanding,
  ShieldCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema } from "@/components/seo";
import {
  BookingCtaBanner,
  ExploreMoreTransfersStrip,
  TrustHighlightsStrip,
} from "@/components/seo-landings/landing-blocks";
import { SITE_URL } from "@/lib/public-content";
import { AIRPORT_GUIDES } from "@/lib/seo-landing-data";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

const URL_PATH = "/airports";

export const metadata: Metadata = {
  title: "Thailand Airport Transfers — 7 Airport Guides (BKK, DMK, HKT, CNX, KBV, USM, UTP) | Waydidi",
  description:
    "Door-to-door private airport transfers across all 7 major Thailand airports: Suvarnabhumi (BKK), Don Mueang (DMK), Phuket (HKT), Chiang Mai (CNX), Krabi (KBV), Samui (USM), and U-Tapao (UTP). Exact arrival gate instructions, honest Taxi vs. Grab comparisons, and 60-minute flight-tracked waiting.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Thailand Airport Transfers — 7 Airport Pickup Guides | Waydidi",
    description:
      "Arrival exit-gate meeting guides, fixed-price private transfers, and Taxi vs. Grab comparisons for BKK, DMK, HKT, CNX, KBV, USM, and UTP.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const AIRPORT_HUB_FACTS = [
  { value: "7 Airports", label: "BKK, DMK, HKT, CNX, KBV, USM & UTP covered nationwide" },
  { value: `${AIRPORT_FREE_WAIT_MINUTES} Min Free`, label: "Flight-tracked waiting from actual aircraft touchdown" },
  { value: "Name Sign", label: "Indoor / covered terminal Meet & Greet included free" },
  { value: "0 Surges", label: "Fixed upfront THB fares with highway tolls included" },
] as const;

export default function AirportsIndexPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Thailand Airports", path: URL_PATH },
  ];

  const airportsSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Thailand Airport Private Transfer Guides",
    url: `${SITE_URL}${URL_PATH}`,
    numberOfItems: AIRPORT_GUIDES.length,
    itemListElement: AIRPORT_GUIDES.map((airport, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: {
        "@type": "Airport",
        name: airport.name,
        iataCode: airport.iata,
        url: `${SITE_URL}/airports/${airport.slug}`,
      },
    })),
  };

  return (
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), airportsSchema]} />

      {/* 1. Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_20%,rgba(255,138,5,0.28),transparent_52%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-5 grid items-center gap-8 lg:grid-cols-[1.25fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-soft">
                <PlaneLanding size={14} aria-hidden="true" />
                Nationwide Thailand Airport Arrivals
              </p>
              <h1 className="mt-4 text-[34px] font-black leading-[1.07] tracking-[-.035em] text-white sm:text-[48px]">
                Seven Thailand airports. One effortless Meet &amp; Greet.
              </h1>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-white/85 sm:text-[18px]">
                Select your arrival airport below for exact exit-gate meeting points, honest Taxi vs.
                Grab vs. Rail comparisons, and fixed-fare private transfers straight to your hotel or
                pier.
              </p>

              {/* Quick IATA Jump Pills */}
              <div className="mt-7 flex flex-wrap gap-2">
                {AIRPORT_GUIDES.map((airport) => (
                  <Link
                    key={airport.slug}
                    href={`/airports/${airport.slug}`}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-white/12 px-4 text-[13.5px] font-extrabold text-white ring-1 ring-white/25 transition hover:bg-brand hover:text-ink hover:ring-brand"
                  >
                    <span>{airport.iata}</span>
                    <span className="text-[12px] font-semibold opacity-80">{airport.city}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-[24px] border border-white/15 bg-white/10 p-3 backdrop-blur-sm">
              <div className="relative h-[240px] w-full overflow-hidden rounded-[18px] sm:h-[270px]">
                <Image
                  src="/service-ride-airport.webp"
                  alt="Waydidi private airport transfer greeting at Thailand arrivals"
                  fill
                  unoptimized
                  className="object-cover"
                />
              </div>
              <div className="mt-3 flex items-center justify-between gap-3 px-2 pb-1 text-[13px] text-white/85">
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <Clock3 size={15} className="text-brand-soft" aria-hidden="true" />
                  Live flight tracking + {AIRPORT_FREE_WAIT_MINUTES} min free wait
                </span>
                <Link
                  href="/meet-and-greet"
                  className="shrink-0 font-extrabold text-brand-soft hover:underline"
                >
                  Gate photos →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Highlights */}
      <TrustHighlightsStrip label="Thailand airport transfer guarantees" items={AIRPORT_HUB_FACTS} />

      {/* 3. All 7 Thailand Airport Directory Cards */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Airport Arrival Guides
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Choose your Thailand arrival airport
            </h2>
            <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
              Every guide gives you the exact exit gate where your Waydidi driver holds your name
              sign, plus a side-by-side breakdown of local taxi queues, Grab pickup rules, and
              popular fixed-fare destinations.
            </p>
          </div>

          <div className="mt-9 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {AIRPORT_GUIDES.map((airport) => (
              <article
                key={airport.slug}
                className="group flex flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_6px_24px_rgba(33,23,38,.05)] transition hover:border-brand/70 hover:shadow-[0_12px_30px_rgba(33,23,38,.09)]"
              >
                <div className="relative h-[176px] overflow-hidden bg-navy">
                  <Image
                    src={airport.image}
                    alt={`${airport.name} (${airport.iata}) in ${airport.city}`}
                    fill
                    unoptimized
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy/85 via-navy/25 to-transparent"
                  />
                  <div className="absolute left-4 top-4 flex items-center gap-2">
                    <span className="rounded-full bg-brand px-3 py-1 text-[13px] font-black tracking-wide text-ink">
                      {airport.iata}
                    </span>
                    <span className="rounded-full bg-navy/80 px-3 py-1 text-[12px] font-bold text-white backdrop-blur-xs">
                      {airport.city}
                    </span>
                  </div>
                  <div className="absolute bottom-3.5 left-4 right-4">
                    <h3 className="text-[20px] font-black leading-tight text-white">
                      {airport.name}
                    </h3>
                    <p className="text-[12.5px] font-medium text-white/80">{airport.region}</p>
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="rounded-xl bg-brand-wash px-3.5 py-2.5 text-[13px] text-plum ring-1 ring-brand/20">
                    <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-brand-deep">
                      <MapPin size={13} aria-hidden="true" />
                      Meeting Gate
                    </p>
                    <p className="mt-0.5 font-extrabold text-plum">{airport.meetingGateBadge}</p>
                  </div>

                  <p className="mt-3.5 text-[13.5px] leading-6 text-slate-600">
                    {airport.terminalSummary}
                  </p>

                  <div className="mt-4 border-t border-slate-100 pt-3.5">
                    <p className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                      Top Fixed-Fare Routes
                    </p>
                    <ul className="mt-2 space-y-1.5 text-[13px] text-plum">
                      {airport.popularRoutes.slice(0, 3).map((r) => (
                        <li key={r.destination} className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold">{r.destination}</span>
                          <span className="shrink-0 text-[12px] font-bold text-slate-500">
                            {r.duration}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-auto pt-5">
                    <Link
                      href={`/airports/${airport.slug}`}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-[14.5px] font-black text-ink transition hover:bg-brand-hover"
                    >
                      Open {airport.iata} Arrival Guide
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Quick Flight-Delay Promise Banner */}
      <section className="bg-canvas py-12 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-[24px] border border-slate-200 bg-white p-6 shadow-xs md:flex-row md:items-center sm:p-8">
            <div className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-wash text-brand-deep">
                <ShieldCheck size={24} aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-[20px] font-black text-plum sm:text-[23px]">
                  Delayed flight? Your pickup adjusts automatically.
                </h2>
                <p className="mt-1 max-w-2xl text-[14.5px] leading-6 text-slate-600">
                  Share your flight number when booking and our operations desk tracks live landings
                  at all 7 airports—giving you {AIRPORT_FREE_WAIT_MINUTES} minutes of complimentary
                  waiting from actual touchdown.
                </p>
              </div>
            </div>
            <Link
              href="/airport-transfer"
              className="inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-full bg-navy px-6 text-[14.5px] font-bold text-white transition hover:bg-navy/90"
            >
              Book airport pickup
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <BookingCtaBanner
        eyebrow="Door-to-Door Thailand Transfers"
        heading="Compare vehicles before you land."
        description="Unsure whether your group needs a Comfort SUV, Toyota Commuter 10-seater, or Toyota Alphard? Check our exact 28-inch luggage matrix."
        primaryHref="/fleet"
        primaryLabel="View Fleet & Luggage Matrix"
        secondaryHref="/airport-transfer"
        secondaryLabel="Book airport transfer"
      />

      <ExploreMoreTransfersStrip currentPath={URL_PATH} />
      <PublicFooter />
    </main>
  );
}
