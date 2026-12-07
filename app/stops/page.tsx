import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Clock3,
  Compass,
  Luggage,
  MapPin,
  Route,
  ShieldCheck,
  Sparkles,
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
    "Turn your Bangkok, Pattaya, Hua Hin, Ayutthaya, or Phuket private transfer into a sightseeing journey. Add Maeklong Railway Market, Damnoen Saduak, Sanctuary of Truth, Ancient City, Big Buddha Phuket, or Khao Kheow Open Zoo with fixed stop fees.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "En-Route Sightseeing Stops Along Thailand Transfer Corridors | Waydidi",
    description:
      "Fixed-fee sightseeing stops (1h–3h) along Thailand's top private transfer routes. Keep your luggage locked safely in your private car while your driver waits.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const STOPS_FAQ = [
  {
    q: "Is the extra stop fee per passenger or per vehicle?",
    a: "Every Waydidi sightseeing stop fee is a single fixed rate per private vehicle — whether you are 2 travelers in a sedan or 7 family members in an executive minivan.",
  },
  {
    q: "What happens to our luggage while we explore a market or temple?",
    a: "Your suitcases and carry-ons remain locked safely inside your private air-conditioned Waydidi car. Your assigned driver stays nearby in the vehicle parking zone until you are ready to continue.",
  },
  {
    q: "Are attraction entrance tickets or canal boats included in the stop fee?",
    a: "No — the fixed stop fee covers the route detour, parking, and your driver's waiting window (typically 1 to 3 hours). Any museum admission or boat hire is paid directly on-site so you only pay for what you choose.",
  },
  {
    q: "Can we combine two sightseeing stops on a longer transfer?",
    a: "Yes. On routes like Bangkok → Hua Hin, many travelers pair Maeklong Railway Market (1h) with Damnoen Saduak Floating Market (1.5h) for a seamless morning adventure before beach check-in.",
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
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), itemListSchema, faqSchema([...STOPS_FAQ])]} />

      {/* 1. Editorial Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_20%,rgba(255,138,5,0.28),transparent_54%),linear-gradient(135deg,#0f294d_0%,#211726_100%)]"
        />
        <div className="relative mx-auto max-w-[1180px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-6 grid items-end gap-8 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-soft ring-1 ring-white/15">
                <Compass size={14} aria-hidden="true" />
                Thailand En-Route Sightseeing Directory
              </p>
              <h1 className="mt-4 text-[34px] font-black leading-[1.06] tracking-[-.035em] text-white sm:text-[48px]">
                Turn Your Private Transfer Into a Curated Day Trip.
              </h1>
              <p className="mt-4 max-w-2xl text-[16px] leading-7 text-white/85 sm:text-[18px]">
                Why waste a travel day on the highway? Add an iconic railway market, UNESCO temple ruin, floating
                market, or hilltop viewpoint right along your transfer corridor — with a fixed stop fee and your luggage
                safely locked in your private car.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href="#directory"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-brand px-7 text-[15px] font-black text-ink transition hover:bg-brand-hover"
                >
                  Explore {allStops.length} Thailand Stops
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
                <Link
                  href="/#booking-search"
                  className="inline-flex min-h-[50px] items-center rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  Search any custom route
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                <p className="text-[24px] font-black text-brand">From ฿600</p>
                <p className="mt-1 text-[13px] leading-5 text-white/80">Fixed extra stop fee per private vehicle</p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                <p className="text-[24px] font-black text-white">1h – 3h</p>
                <p className="mt-1 text-[13px] leading-5 text-white/80">Relaxed stop pace timed around traffic</p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                <p className="text-[24px] font-black text-white">Zero Hassle</p>
                <p className="mt-1 text-[13px] leading-5 text-white/80">Luggage stays guarded inside your car</p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                <p className="text-[24px] font-black text-brand">4 Corridors</p>
                <p className="mt-1 text-[13px] leading-5 text-white/80">Hua Hin · Pattaya · Ayutthaya · Phuket</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Corridor Filter & Directory Grid */}
      <section id="directory" className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1180px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                Filter By Transfer Corridor
              </p>
              <h2 className="mt-1.5 text-[28px] font-black tracking-[-.03em] text-plum sm:text-[36px]">
                Curated Thailand Sightseeing Stops
              </h2>
            </div>
            <p className="text-[14px] font-semibold text-slate-600">
              Showing <strong>{visibleStops.length}</strong> of {allStops.length} verified stops
            </p>
          </div>

          {/* Filter pills */}
          <nav aria-label="Filter stops by corridor" className="mt-6 flex flex-wrap gap-2">
            <Link
              href="/stops#directory"
              className={`inline-flex min-h-tap items-center rounded-full px-5 py-2 text-[13.5px] font-black transition ${
                activeCorridor === null
                  ? "bg-plum text-white"
                  : "border border-slate-200 bg-canvas text-plum hover:border-brand hover:bg-brand-wash"
              }`}
            >
              All Corridors ({allStops.length})
            </Link>
            {CORRIDOR_GROUPS.map((group) => {
              const count = allStops.filter((stop) => stop.corridorGroup === group.id).length;
              const active = activeCorridor === group.id;
              return (
                <Link
                  key={group.id}
                  href={`/stops?corridor=${group.id}#directory`}
                  className={`inline-flex min-h-tap items-center rounded-full px-5 py-2 text-[13.5px] font-bold transition ${
                    active
                      ? "bg-brand text-ink font-black"
                      : "border border-slate-200 bg-canvas text-plum hover:border-brand hover:bg-brand-wash"
                  }`}
                >
                  {group.label} ({count})
                </Link>
              );
            })}
          </nav>

          {/* Cards Grid */}
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {visibleStops.map((stop) => (
              <article
                key={stop.slug}
                className="group flex flex-col overflow-hidden rounded-[26px] border border-slate-200/90 bg-white shadow-[0_3px_16px_rgba(33,23,38,.05)] transition hover:-translate-y-0.5 hover:border-brand/60 hover:shadow-[0_12px_28px_rgba(33,23,38,.10)]"
              >
                <Link href={`/stops/${stop.slug}`} className="relative block h-52 overflow-hidden bg-plum">
                  <Image
                    src={stop.heroImage}
                    alt={`${stop.name} in ${stop.province}, Thailand`}
                    fill
                    unoptimized
                    loading="eager"
                    sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-plum/85 via-plum/25 to-transparent" />
                  <div className="absolute left-4 top-4 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1 text-[12px] font-black text-plum shadow-sm">
                      <Clock3 size={13} className="text-brand-deep" aria-hidden="true" />
                      {stop.recommendedDurationLabel}
                    </span>
                    <span className="rounded-full bg-brand px-3 py-1 text-[12px] font-black text-ink shadow-sm">
                      +฿{stop.extraStopFeeThb.toLocaleString()}
                    </span>
                  </div>
                  <div className="absolute bottom-3.5 left-4 right-4 text-white">
                    <p className="inline-flex items-center gap-1 text-[12px] font-bold text-brand-soft">
                      <MapPin size={13} aria-hidden="true" />
                      {stop.province}
                    </p>
                    <h3 className="mt-0.5 text-[21px] font-black leading-tight tracking-[-.02em] text-white">
                      {stop.name}
                    </h3>
                  </div>
                </Link>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <p className="text-[14px] leading-6 text-slate-600">{stop.tagline}</p>

                    <div className="mt-4">
                      <p className="text-[11px] font-black uppercase tracking-[.14em] text-slate-400">
                        Transfer Corridors Passing By
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {stop.corridors.slice(0, 2).map((corridor) => (
                          <span
                            key={corridor.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-canvas px-2.5 py-1 text-[12px] font-bold text-plum"
                          >
                            <Route size={12} className="text-brand-deep" aria-hidden="true" />
                            {corridor.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center gap-2.5 border-t border-slate-100 pt-4">
                    <Link
                      href={`/stops/${stop.slug}`}
                      className="inline-flex min-h-tap flex-1 items-center justify-center gap-1.5 rounded-full bg-plum px-4 text-[13.5px] font-black text-white transition hover:bg-navy"
                    >
                      Guide &amp; timing tips
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                    <Link
                      href={buildStopBookingHref(stop)}
                      className="inline-flex min-h-tap items-center justify-center rounded-full bg-brand px-4 text-[13.5px] font-black text-ink transition hover:bg-brand-hover"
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

      {/* 3. How En-Route Sightseeing Stops Work */}
      <section className="bg-canvas py-14 sm:py-16">
        <div className="mx-auto max-w-[1180px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Smart Thailand Travel
            </p>
            <h2 className="mt-2 text-[28px] font-black tracking-[-.03em] text-plum sm:text-[34px]">
              Why travelers add a sightseeing stop between cities
            </h2>
          </div>
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            <article className="rounded-[24px] bg-white p-6 shadow-[0_2px_10px_rgba(33,23,38,.04)]">
              <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand-deep">
                <Luggage size={21} aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-[19px] font-black text-plum">Zero luggage stress</h3>
              <p className="mt-2 text-[14px] leading-6 text-slate-600">
                Check out of Bangkok at 10:00, explore Maeklong or Sanctuary of Truth hands-free with bags locked in
                your private car, and arrive right at hotel check-in time.
              </p>
            </article>
            <article className="rounded-[24px] bg-white p-6 shadow-[0_2px_10px_rgba(33,23,38,.04)]">
              <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand-deep">
                <Sparkles size={21} aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-[19px] font-black text-plum">Skip a separate full-day tour</h3>
              <p className="mt-2 text-[14px] leading-6 text-slate-600">
                Save hours of highway backtracking. Because these stops sit right beside your transfer corridor, you
                pay a small fixed detour fee instead of booking an extra day tour.
              </p>
            </article>
            <article className="rounded-[24px] bg-white p-6 shadow-[0_2px_10px_rgba(33,23,38,.04)]">
              <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand-deep">
                <ShieldCheck size={21} aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-[19px] font-black text-plum">Fixed upfront stop fee</h3>
              <p className="mt-2 text-[14px] leading-6 text-slate-600">
                Every stop fee is agreed upfront per vehicle, recorded on your Waydidi booking confirmation, and backed
                by 24/7 WhatsApp operations support.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* 4. FAQ */}
      <section className="py-14 sm:py-16">
        <div className="mx-auto max-w-[900px] px-4 sm:px-6 lg:px-8">
          <h2 className="text-center text-[28px] font-black tracking-[-.03em] text-plum sm:text-[34px]">
            Sightseeing Stop FAQ
          </h2>
          <div className="mt-8 space-y-3">
            {STOPS_FAQ.map((item) => (
              <details
                key={item.q}
                className="rounded-2xl border border-slate-200/90 bg-canvas px-5 py-4"
              >
                <summary className="cursor-pointer list-none text-[16px] font-black text-plum">
                  {item.q}
                </summary>
                <p className="mt-3 text-[14.5px] leading-7 text-slate-600">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
