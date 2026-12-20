import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ArrowDown, Car, Compass, ShieldCheck } from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, breadcrumbSchema } from "@/components/seo";
import { AllTripsCatalog } from "@/components/trips/all-trips-catalog";
import { buildAllTripsCatalog } from "@/lib/all-trips";
import { listPackages, type PackageView } from "@/lib/packages";
import { SITE_URL } from "@/lib/public-content";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";
import { isStagingOnlyBuild } from "@/lib/staging-only";
import en from "@/messages/en.json";

export const dynamic = "force-dynamic";

const url = `${SITE_URL}/trips`;

export const metadata: Metadata = {
  title: `${en["trips.title"]} | Waydidi`,
  description: en["trips.description"],
  alternates: { canonical: url },
  openGraph: {
    title: `${en["trips.title"]} | Waydidi`,
    description: en["trips.description"],
    url,
    type: "website",
  },
};

export default async function TripsPage({
  searchParams,
}: {
  searchParams?: Promise<{ category?: string; destination?: string; q?: string }>;
}) {
  const stagingEnabled = isStagingOnlyBuild();
  const packages = await listPackages({ publishedOnly: true }).catch(
    () => [] as PackageView[],
  );

  // Production fails closed when no published D1 packages exist; staging-only tours never leak.
  if (!stagingEnabled && !packages.length) notFound();

  const { trips, categories } = buildAllTripsCatalog({
    packages,
    includeStagingTours: stagingEnabled,
  });

  if (!trips.length) notFound();

  const resolvedParams = searchParams ? await searchParams : {};
  const crumbs = [
    { name: "Home", path: "/" },
    { name: en["trips.title"], path: "/trips" },
  ];

  return (
    <main className="font-home bg-canvas text-plum">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      {/* Full-bleed 700px top hero with dark scrims for the transparent white overlay header */}
      <section
        data-testid="all-trips-hero"
        aria-labelledby="all-trips-hero-heading"
        className="relative h-[700px] w-full overflow-hidden bg-slate-950 text-white"
      >
        <Image
          src="/destinations/krabi.webp"
          alt="Longtail boats anchored beside emerald water and limestone cliffs in Thailand"
          fill
          priority
          unoptimized
          sizes="100vw"
          className="object-cover object-center"
        />

        {/* Top protective scrim so the white transparent SiteHeader overlay stays crisp */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-32 bg-gradient-to-b from-black/65 via-black/30 to-transparent"
        />

        {/* Editorial contrast scrim for hero copy */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 bg-[linear-gradient(180deg,rgba(15,23,42,0.18)_0%,rgba(15,23,42,0.42)_46%,rgba(15,23,42,0.88)_100%)] lg:bg-[linear-gradient(105deg,rgba(15,23,42,0.84)_0%,rgba(15,23,42,0.48)_54%,rgba(15,23,42,0.22)_100%)]"
        />

        <div className="relative z-20 mx-auto flex h-full w-full max-w-[1200px] flex-col justify-end px-5 pb-10 pt-24 sm:pb-14 lg:px-6 lg:pb-16">
          <div className="max-w-2xl">
            <Breadcrumbs
              crumbs={crumbs}
              className="text-white/80 [&_a]:text-white/80 [&_a:hover]:text-white"
            />

            <p className="mt-4 text-[12px] font-semibold uppercase tracking-[0.22em] text-amber-300">
              EXPLORE THAILAND
            </p>

            <h1
              id="all-trips-hero-heading"
              className="mt-2.5 text-[36px] font-semibold leading-[1.06] tracking-[-0.03em] text-white sm:text-[48px] lg:text-[56px]"
            >
              Private Day Trips &amp; Experiences
            </h1>

            <p className="mt-4 max-w-xl text-[16px] leading-[1.6] text-white/90 sm:text-[18px]">
              Private car and driver, hotel pickup across Thailand, and curated
              island, temple, and food itineraries — all in one place.
            </p>

            <ul className="mt-6 flex flex-wrap gap-2.5 text-[13px] font-medium text-white sm:text-[14px]">
              <li className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 backdrop-blur-md">
                <Compass size={15} aria-hidden="true" className="text-amber-300" />
                <span>
                  {trips.length} {trips.length === 1 ? "curated trip" : "curated trips"}
                </span>
              </li>
              <li className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 backdrop-blur-md">
                <Car size={15} aria-hidden="true" className="text-amber-300" />
                <span>Private hotel pickup</span>
              </li>
              <li className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 backdrop-blur-md">
                <ShieldCheck
                  size={15}
                  aria-hidden="true"
                  className="text-amber-300"
                />
                <span>Free {FULL_REFUND_HOURS}h cancellation</span>
              </li>
            </ul>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#trips-catalog"
                className="inline-flex h-12 items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-semibold text-ink shadow-[0_8px_24px_rgba(255,138,5,0.35)] transition-colors hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
              >
                <span>Browse all {trips.length} trips</span>
                <ArrowDown size={16} aria-hidden="true" />
              </a>
              <a
                href="#all-trips-search"
                className="inline-flex h-12 items-center rounded-full border border-white/30 bg-white/10 px-5 text-[14px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                Search destinations
              </a>
            </div>
          </div>
        </div>
      </section>

      <AllTripsCatalog
        trips={trips}
        categories={categories}
        initialCategory={resolvedParams.category}
        initialDestination={resolvedParams.destination}
        initialQuery={resolvedParams.q}
      />

      <PublicFooter />
    </main>
  );
}
