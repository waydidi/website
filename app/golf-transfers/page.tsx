import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock3, MapPin, ShieldCheck, Trophy } from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
import { GolfVehicleRecommender } from "@/components/seo-landings/golf-vehicle-recommender";
import {
  BookingCtaBanner,
  ExploreMoreTransfersStrip,
  FaqAccordion,
  TrustHighlightsStrip,
} from "@/components/seo-landings/landing-blocks";
import { SITE_URL } from "@/lib/public-content";
import { GOLF_FAQ, GOLF_REGIONS } from "@/lib/seo-landing-data";

const URL_PATH = "/golf-transfers";

export const metadata: Metadata = {
  title: "Thailand Golf Transfers & Club-Bag Calculator | Waydidi",
  description:
    "Private transfers for golfers in Bangkok, Pattaya, Hua Hin, and Phuket with an interactive vehicle calculator sized for hard golf travel cases.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Thailand Golf Transfers & Club-Bag Calculator | Waydidi",
    description:
      "Guaranteed golf-bag space across Bangkok, Pattaya, Hua Hin, and Phuket courses. Calculate the right SUV, Alphard, or Commuter Van for your group.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [
      {
        url: `${SITE_URL}/destinations/hua-hin.webp`,
        width: 1200,
        height: 630,
        alt: "Thailand golf course private transfers",
      },
      SHARE_IMAGE,
    ],
  },
};

const GOLF_METRICS = [
  { value: "1–8 Golfers", label: "Recommender sized for hard flight golf travel cases" },
  { value: "4 Golf Hubs", label: "Bangkok, Pattaya, Hua Hin & Phuket championship courses" },
  { value: "05:30 AM", label: "Early-morning hotel pickups for first tee times" },
  { value: "Standby Van", label: "Keep suitcases locked onboard while you play 18 holes" },
] as const;

const GOLF_INCLUSIONS = [
  {
    icon: Clock3,
    title: "Early tee-time reliability",
    body: "Drivers arrive 15 minutes early at your hotel lobby for 05:30 AM Bangkok, Pattaya, and Hua Hin course departures.",
  },
  {
    icon: ShieldCheck,
    title: "Verified cargo room for hard cases",
    body: "No squeezing clubs across passenger seats. Our SUVs, Alphards, and high-roof Commuters are sized around full flight travel covers.",
  },
  {
    icon: Trophy,
    title: "Play-and-fly airport combos",
    body: "Play a final round before departing BKK or HKT while your suitcases stay locked inside your private van with your driver at the clubhouse.",
  },
] as const;

export default function GolfTransfersPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Thailand Golf Transfers", path: URL_PATH },
  ];

  const golfSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Waydidi Thailand Golf Course Private Transfers",
    serviceType: "Golf Group Chauffeur & Airport Transfer",
    provider: { "@type": "Organization", name: "Waydidi", url: SITE_URL },
    areaServed: [
      { "@type": "City", name: "Bangkok" },
      { "@type": "City", name: "Pattaya" },
      { "@type": "City", name: "Hua Hin" },
      { "@type": "City", name: "Phuket" },
    ],
    url: `${SITE_URL}${URL_PATH}`,
  };

  return (
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...GOLF_FAQ]), golfSchema]} />

      {/* 1. Light/Canvas Split Hero */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.9fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Bangkok · Pattaya · Hua Hin · Phuket
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Thailand golf transfers sized for every club bag
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                From early tee times at Siam Country Club and Black Mountain to direct BKK airport
                pickups with hard travel cases, calculate the exact SUV, Alphard, or Toyota Commuter
                van for your group below.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#vehicle-recommender"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Calculate my golf vehicle
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <a
                  href="#golf-regions"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  <MapPin className="size-4 text-brand-deep" aria-hidden="true" />
                  Explore 4 golf hubs
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
                Foursome choice · High-roof van
              </p>
              <p className="mt-1 text-[19px] font-semibold text-[#15161C]">
                Toyota Commuter (10-Seater)
              </p>
              <p className="mt-1 text-[13.5px] leading-[1.55] text-[#4A4F5A]">
                Seats 4–8 golfers with rear floor space for up to 6 hard golf travel cases and
                suitcases.
              </p>
              <div className="mt-4 flex h-36 items-center justify-center rounded-xl bg-surface p-3">
                <Image
                  src="/vehicle-premium-minivan.webp"
                  alt="Toyota Commuter high-roof van for Thailand golf groups"
                  width={300}
                  height={165}
                  priority
                  unoptimized
                  className="h-auto max-h-32 w-auto object-contain"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Key Highlights */}
      <TrustHighlightsStrip label="Waydidi golf transfer standards" items={GOLF_METRICS} />

      {/* 3. Interactive Golf-Bag & Suitcase Vehicle Recommender */}
      <GolfVehicleRecommender />

      {/* 4. Four Thailand Golf Regions */}
      <section id="golf-regions" className="scroll-mt-24 border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Championship corridors
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Thailand&apos;s four main golf regions
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Door-to-clubhouse private transfers and multi-day golf charters covering Thailand&apos;s
              Asian Tour and LPGA championship layouts.
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-2">
            {GOLF_REGIONS.map((hub) => (
              <article
                key={hub.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white transition hover:border-brand/70"
              >
                <div className="relative h-48 overflow-hidden bg-[#15161C]">
                  <Image
                    src={hub.image}
                    alt={`${hub.region} private golf transfers`}
                    fill
                    unoptimized
                    sizes="(max-width: 767px) 100vw, 50vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"
                  />
                  <span className="absolute left-4 top-4 rounded-full bg-brand px-3 py-0.5 text-[12px] font-semibold text-ink">
                    {hub.driveSummary}
                  </span>
                  <div className="absolute bottom-3.5 left-4 right-4">
                    <h3 className="text-[20px] font-semibold leading-tight text-white">
                      {hub.region}
                    </h3>
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-6">
                  <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#5B616E]">
                    Popular courses served
                  </p>
                  <ul className="mt-2.5 grid gap-2 text-[14px] font-medium text-[#15161C]">
                    {hub.courses.map((course) => (
                      <li key={course} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 size-4 shrink-0 text-brand-deep"
                          aria-hidden="true"
                        />
                        <span>{course}</span>
                      </li>
                    ))}
                  </ul>

                  <p className="mt-4 rounded-xl border border-brand/20 bg-brand-wash px-4 py-3 text-[13.5px] leading-[1.55] text-[#4A4F5A]">
                    <strong className="text-brand-deep">Local caddie-day tip: </strong>
                    {hub.tip}
                  </p>

                  <div className="mt-auto pt-5">
                    <Link
                      href={hub.href}
                      className="inline-flex min-h-tap items-center gap-2 rounded-full bg-brand px-6 text-[14px] font-semibold text-ink transition hover:bg-brand-hover"
                    >
                      Book {hub.id === "hua-hin-golf" ? "Hua Hin" : hub.region.split(" ")[0]} golf
                      ride
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Why Golf Groups Choose Waydidi */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-4 md:grid-cols-3">
            {GOLF_INCLUSIONS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-black/[0.08] bg-canvas p-6"
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    <h3 className="text-[17.5px] font-semibold text-[#15161C]">{item.title}</h3>
                  </div>
                  <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{item.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <FaqAccordion heading="Thailand golf transfer questions" items={GOLF_FAQ} />

      <BookingCtaBanner
        eyebrow="Airport-to-fairway transfers"
        heading="Reserve your golf van before tee times fill up."
        description="Book point-to-point airport and clubhouse transfers or full-day standby Toyota Commuter and Alphard drivers across Bangkok, Pattaya, Hua Hin, and Phuket."
        primaryHref="/?vehicle=premium_minivan"
        primaryLabel="Book golf transfer"
        secondaryHref="/hourly-driver"
        secondaryLabel="By-the-hour standby van"
        showWhatsApp
      />

      <ExploreMoreTransfersStrip currentPath={URL_PATH} />
      <PublicFooter />
    </main>
  );
}
