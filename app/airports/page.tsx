import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Clock3, MapPin, ShieldCheck } from "lucide-react";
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
  title: "Thailand Airport Transfers: 7 Airport Guides | Waydidi",
  description:
    `Private transfers across 7 Thailand airports (BKK, DMK, HKT, CNX, KBV, USM, UTP) with exact gate maps, Taxi vs. Grab tables, and ${AIRPORT_FREE_WAIT_MINUTES}-min free wait.`,
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Thailand Airport Transfers: 7 Airport Guides | Waydidi",
    description:
      "Arrival exit-gate meeting guides, fixed-price private transfers, and Taxi vs. Grab comparisons for BKK, DMK, HKT, CNX, KBV, USM, and UTP.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const AIRPORT_HUB_FACTS = [
  { value: "7 Airports", label: "BKK, DMK, HKT, CNX, KBV, USM & UTP covered nationwide" },
  { value: `${AIRPORT_FREE_WAIT_MINUTES} Min Free`, label: "Flight-tracked waiting from actual landing" },
  { value: "Name Sign", label: "Indoor terminal Meet & Greet included at no extra fee" },
  { value: "Fixed Fare", label: "Upfront THB pricing with zero surge multipliers" },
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
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), airportsSchema]} />

      {/* 1. Light/Canvas Split Hero with Real Airport Photo */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.2fr_0.9fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Nationwide Thailand airport arrivals
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Seven Thailand airports. One clear Meet &amp; Greet.
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Choose your arrival airport below for exact exit-gate meeting points, honest Taxi
                vs. Grab vs. Rail comparisons, and fixed-fare private transfers to your hotel or
                pier.
              </p>

              {/* Quick IATA Jump Links */}
              <div className="mt-6 flex flex-wrap gap-2">
                {AIRPORT_GUIDES.map((airport) => (
                  <Link
                    key={airport.slug}
                    href={`/airports/${airport.slug}`}
                    className="inline-flex min-h-tap items-center gap-1.5 rounded-full border border-black/15 bg-white px-4 text-[13.5px] font-semibold text-[#15161C] transition hover:border-brand hover:bg-brand-wash"
                  >
                    <span className="text-brand-deep">{airport.iata}</span>
                    <span className="text-[12.5px] font-normal text-[#4A4F5A]">{airport.city}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/10] w-full">
                <Image
                  src="/hero-suvarnabhumi-airport.webp"
                  alt="Suvarnabhumi Airport Bangkok terminal concourse for Thailand private transfers"
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-black/[0.08] px-4 py-3 text-[13px] text-[#4A4F5A]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#15161C]">
                  <Clock3 className="size-4 text-brand-deep" aria-hidden="true" />
                  Live flight tracking + {AIRPORT_FREE_WAIT_MINUTES} min free wait
                </span>
                <Link
                  href="/meet-and-greet"
                  className="shrink-0 font-semibold text-brand-deep hover:underline"
                >
                  Gate maps →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Highlights */}
      <TrustHighlightsStrip label="Thailand airport transfer guarantees" items={AIRPORT_HUB_FACTS} />

      {/* 3. All 7 Thailand Airport Directory Cards */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Airport arrival guides
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Choose your Thailand arrival airport
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Every guide gives you the exact exit gate where your Waydidi driver holds your name
              sign, plus a side-by-side breakdown of local taxis, Grab pickup rules, and popular
              fixed-fare routes.
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {AIRPORT_GUIDES.map((airport) => (
              <article
                key={airport.slug}
                className="group flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_1px_4px_rgba(21,22,28,0.04)] transition hover:border-brand/70"
              >
                <div className="relative h-44 overflow-hidden bg-[#15161C]">
                  <Image
                    src={airport.image}
                    alt={`${airport.name} (${airport.iata}) in ${airport.city}`}
                    fill
                    unoptimized
                    sizes="(max-width: 767px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"
                  />
                  <div className="absolute left-4 top-4 flex items-center gap-2">
                    <span className="rounded-full bg-brand px-3 py-0.5 text-[12.5px] font-semibold text-ink">
                      {airport.iata}
                    </span>
                    <span className="rounded-full bg-black/60 px-2.5 py-0.5 text-[12px] font-medium text-white">
                      {airport.city}
                    </span>
                  </div>
                  <div className="absolute bottom-3.5 left-4 right-4">
                    <h3 className="text-[19px] font-semibold leading-tight text-white">
                      {airport.name}
                    </h3>
                    <p className="text-[12.5px] text-white/80">{airport.region}</p>
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="rounded-xl border border-brand/20 bg-brand-wash px-3.5 py-2.5 text-[13px]">
                    <p className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-brand-deep">
                      <MapPin className="size-3.5" aria-hidden="true" />
                      Meeting gate
                    </p>
                    <p className="mt-0.5 font-semibold text-[#15161C]">{airport.meetingGateBadge}</p>
                  </div>

                  <p className="mt-3 text-[14px] leading-[1.55] text-[#4A4F5A]">
                    {airport.terminalSummary}
                  </p>

                  <div className="mt-4 border-t border-black/[0.06] pt-3.5">
                    <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#5B616E]">
                      Top fixed-fare routes
                    </p>
                    <ul className="mt-2 space-y-1.5 text-[13px] text-[#15161C]">
                      {airport.popularRoutes.slice(0, 3).map((r) => (
                        <li key={r.destination} className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium">{r.destination}</span>
                          <span className="shrink-0 text-[12px] text-[#5B616E]">{r.duration}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-auto pt-5">
                    <Link
                      href={`/airports/${airport.slug}`}
                      className="inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-[14.5px] font-semibold text-ink transition hover:bg-brand-hover"
                    >
                      Open {airport.iata} arrival guide
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Flight-Delay Promise Banner */}
      <section className="border-y border-black/[0.06] bg-canvas py-10 sm:py-12">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-black/[0.08] bg-white p-6 md:flex-row md:items-center sm:p-8">
            <div className="flex items-start gap-3.5">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand-deep" aria-hidden="true" />
              <div>
                <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C]">
                  Delayed flight? Your pickup adjusts automatically.
                </h2>
                <p className="mt-1.5 max-w-2xl text-[14.5px] leading-[1.6] text-[#4A4F5A]">
                  Share your flight number when booking and our operations desk tracks live landings
                  at all 7 airports, giving you {AIRPORT_FREE_WAIT_MINUTES} minutes of complimentary
                  waiting from actual touchdown.
                </p>
              </div>
            </div>
            <Link
              href="/airport-transfer"
              className="inline-flex min-h-tap shrink-0 items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[14.5px] font-semibold text-ink transition hover:bg-brand-hover"
            >
              Book airport pickup
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <BookingCtaBanner
        eyebrow="Door-to-door Thailand transfers"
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
