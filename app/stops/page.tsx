import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  Clock3,
  Compass,
  Luggage,
  MapPin,
  Route,
  ShieldCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
import { SITE_URL } from "@/lib/public-content";
import {
  buildStopBookingHref,
  CORRIDOR_GROUPS,
  loadPublicSightseeingStops,
  type CorridorGroupId,
} from "@/lib/sightseeing-stops-public";

const URL_PATH = "/stops";

export const metadata: Metadata = {
  title: "Thailand En-Route Sightseeing Stops Directory | Waydidi",
  description:
    "Add fixed-fee sightseeing stops along Bangkok, Pattaya, Hua Hin, Ayutthaya, or Phuket private transfers with luggage kept locked in your car.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Thailand En-Route Sightseeing Stops Directory | Waydidi",
    description:
      "Fixed-fee sightseeing stops (1h–3h) along Thailand's main private transfer routes with luggage locked safely inside your private car.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const STOPS_FAQ = [
  {
    q: "Is the extra stop fee per passenger or per vehicle?",
    a: "Every Waydidi sightseeing stop fee is a single fixed rate per private vehicle, whether you are 2 travelers in a sedan or 7 family members in a minivan.",
  },
  {
    q: "What happens to our luggage while we explore a market or temple?",
    a: "Your suitcases and carry-ons stay locked inside your private air-conditioned Waydidi car. Your assigned driver waits nearby in the parking zone until you are ready to continue.",
  },
  {
    q: "Are attraction entrance tickets or canal boats included in the stop fee?",
    a: "No. The fixed stop fee covers the route detour, parking, and your driver's waiting window (typically 1 to 3 hours). Any museum admission or boat hire is paid directly on-site.",
  },
  {
    q: "Can we combine two sightseeing stops on a longer transfer?",
    a: "Yes. On routes like Bangkok to Hua Hin, many travelers pair Maeklong Railway Market (1h) with Damnoen Saduak Floating Market (1.5h) for a straightforward morning itinerary before hotel check-in.",
  },
] as const;

function parseCorridorFilter(raw: string | undefined): CorridorGroupId | null {
  if (!raw) return null;
  return CORRIDOR_GROUPS.some((group) => group.id === raw) ? (raw as CorridorGroupId) : null;
}

export default async function SightseeingStopsDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ corridor?: string }>;
}) {
  const { corridor: rawCorridor } = await searchParams;
  const activeCorridor = parseCorridorFilter(rawCorridor);
  const allStops = await loadPublicSightseeingStops();
  const visibleStops = activeCorridor
    ? allStops.filter((stop) => stop.corridorGroup === activeCorridor)
    : allStops;

  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Sightseeing Stops", path: URL_PATH },
  ];

  const itemListSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Waydidi Thailand En-Route Sightseeing Stops",
    itemListElement: allStops.map((stop, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: stop.name,
      url: `${SITE_URL}/stops/${stop.slug}`,
    })),
  };

  return (
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), itemListSchema, faqSchema([...STOPS_FAQ])]} />

      {/* 1. Light/Canvas Hero */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-end gap-8 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Thailand en-route sightseeing directory
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Add a sightseeing stop along your Thailand transfer
              </h1>
              <p className="mt-4 max-w-2xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Add a railway market, historic temple park, floating market, or coastal viewpoint
                along your transfer route for a fixed per-vehicle stop fee while your suitcases stay
                locked inside your car.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href="#directory"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Browse {allStops.length} stops
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <Link
                  href="/#booking-search"
                  className="inline-flex min-h-tap items-center justify-center rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  Search any route
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
                <p className="text-[20px] font-semibold text-[#15161C]">From ฿600</p>
                <p className="mt-1 text-[13px] leading-[1.45] text-[#4A4F5A]">
                  Fixed extra stop fee per vehicle
                </p>
              </div>
              <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
                <p className="text-[20px] font-semibold text-[#15161C]">1h – 3h</p>
                <p className="mt-1 text-[13px] leading-[1.45] text-[#4A4F5A]">
                  Wait window built around local traffic
                </p>
              </div>
              <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
                <p className="text-[20px] font-semibold text-[#15161C]">Locked car</p>
                <p className="mt-1 text-[13px] leading-[1.45] text-[#4A4F5A]">
                  Suitcases stay guarded in your vehicle
                </p>
              </div>
              <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
                <p className="text-[20px] font-semibold text-[#15161C]">4 corridors</p>
                <p className="mt-1 text-[13px] leading-[1.45] text-[#4A4F5A]">
                  Hua Hin · Pattaya · Ayutthaya · Phuket
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Corridor Filter & Directory Grid */}
      <section id="directory" className="scroll-mt-24 py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-end">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Filter by transfer corridor
              </p>
              <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                Thailand en-route sightseeing stops
              </h2>
            </div>
            <p className="text-[14px] text-[#4A4F5A]">
              Showing <strong className="text-[#15161C]">{visibleStops.length}</strong> of{" "}
              {allStops.length} stops
            </p>
          </div>

          <nav aria-label="Filter stops by corridor" className="mt-5 flex flex-wrap gap-2">
            <Link
              href="/stops#directory"
              className={`inline-flex min-h-tap items-center rounded-full px-5 py-2 text-[13.5px] font-semibold transition ${
                activeCorridor === null
                  ? "bg-[#15161C] text-white"
                  : "border border-black/15 bg-white text-[#15161C] hover:border-brand hover:bg-brand-wash"
              }`}
            >
              All corridors ({allStops.length})
            </Link>
            {CORRIDOR_GROUPS.map((group) => {
              const count = allStops.filter((stop) => stop.corridorGroup === group.id).length;
              const active = activeCorridor === group.id;
              return (
                <Link
                  key={group.id}
                  href={`/stops?corridor=${group.id}#directory`}
                  className={`inline-flex min-h-tap items-center rounded-full px-5 py-2 text-[13.5px] font-semibold transition ${
                    active
                      ? "bg-brand text-ink"
                      : "border border-black/15 bg-white text-[#15161C] hover:border-brand hover:bg-brand-wash"
                  }`}
                >
                  {group.label} ({count})
                </Link>
              );
            })}
          </nav>

          <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visibleStops.map((stop) => (
              <article
                key={stop.slug}
                className="group flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white transition hover:border-brand/70"
              >
                <Link
                  href={`/stops/${stop.slug}`}
                  className="relative block h-48 overflow-hidden bg-[#15161C]"
                >
                  <Image
                    src={stop.heroImage}
                    alt={`${stop.name} in ${stop.province}, Thailand`}
                    fill
                    unoptimized
                    sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  <div className="absolute left-3.5 top-3.5 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[12px] font-semibold text-[#15161C]">
                      <Clock3 className="size-3.5 text-brand-deep" aria-hidden="true" />
                      {stop.recommendedDurationLabel}
                    </span>
                    <span className="rounded-full bg-brand px-2.5 py-1 text-[12px] font-semibold text-ink">
                      +฿{stop.extraStopFeeThb.toLocaleString()}
                    </span>
                  </div>
                  <div className="absolute bottom-3.5 left-4 right-4 text-white">
                    <p className="inline-flex items-center gap-1 text-[12px] font-medium text-[#FFB55A]">
                      <MapPin className="size-3.5" aria-hidden="true" />
                      {stop.province}
                    </p>
                    <h3 className="mt-0.5 text-[19px] font-semibold leading-tight text-white">
                      {stop.name}
                    </h3>
                  </div>
                </Link>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <p className="text-[14px] leading-[1.55] text-[#4A4F5A]">{stop.tagline}</p>

                    <div className="mt-4">
                      <p className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#5B616E]">
                        Corridors passing by
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {stop.corridors.slice(0, 2).map((corridor) => (
                          <span
                            key={corridor.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-canvas px-2.5 py-1 text-[12px] font-medium text-[#15161C]"
                          >
                            <Route className="size-3 text-brand-deep" aria-hidden="true" />
                            {corridor.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center gap-2.5 border-t border-black/[0.06] pt-4">
                    <Link
                      href={`/stops/${stop.slug}`}
                      className="inline-flex min-h-tap flex-1 items-center justify-center gap-1.5 rounded-full border border-black/15 bg-white px-4 text-[13.5px] font-semibold text-[#15161C] transition hover:bg-canvas"
                    >
                      Guide &amp; tips
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                    <Link
                      href={buildStopBookingHref(stop)}
                      className="inline-flex min-h-tap items-center justify-center rounded-full bg-brand px-4 text-[13.5px] font-semibold text-ink transition hover:bg-brand-hover"
                    >
                      Book
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 3. How En-Route Stops Work */}
      <section className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Practical transfer days
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Why travelers add a stop between cities
            </h2>
          </div>
          <div className="mt-7 grid gap-4 md:grid-cols-3">
            <article className="rounded-2xl border border-black/[0.08] bg-white p-6">
              <div className="flex items-center gap-2.5">
                <Luggage className="size-4 text-brand-deep" aria-hidden="true" />
                <h3 className="text-[18px] font-semibold text-[#15161C]">Hands-free luggage</h3>
              </div>
              <p className="mt-2.5 text-[14px] leading-[1.6] text-[#4A4F5A]">
                Check out of Bangkok at 10:00, visit Maeklong or Sanctuary of Truth with bags locked
                in your private car, and arrive in time for afternoon check-in.
              </p>
            </article>
            <article className="rounded-2xl border border-black/[0.08] bg-white p-6">
              <div className="flex items-center gap-2.5">
                <Compass className="size-4 text-brand-deep" aria-hidden="true" />
                <h3 className="text-[18px] font-semibold text-[#15161C]">
                  Skip a separate day tour
                </h3>
              </div>
              <p className="mt-2.5 text-[14px] leading-[1.6] text-[#4A4F5A]">
                Avoid backtracking along the same highway. Because these stops sit along your
                transfer corridor, you pay a fixed detour fee instead of a separate tour.
              </p>
            </article>
            <article className="rounded-2xl border border-black/[0.08] bg-white p-6">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="size-4 text-brand-deep" aria-hidden="true" />
                <h3 className="text-[18px] font-semibold text-[#15161C]">Upfront stop fee</h3>
              </div>
              <p className="mt-2.5 text-[14px] leading-[1.6] text-[#4A4F5A]">
                Every stop fee is agreed upfront per vehicle, listed on your Waydidi confirmation,
                and supported by our 24/7 WhatsApp desk.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* 4. FAQ */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[900px] px-4 sm:px-6 lg:px-8">
          <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
            Sightseeing stop FAQ
          </h2>
          <div className="mt-6 space-y-3">
            {STOPS_FAQ.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-black/[0.08] bg-canvas px-5 py-1"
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
