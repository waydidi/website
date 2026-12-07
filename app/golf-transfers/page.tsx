import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Flag,
  MapPin,
  ShieldCheck,
  Trophy,
} from "lucide-react";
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
  title: "Thailand Golf Course Private Transfers & Golf-Bag Vehicle Calculator | Waydidi",
  description:
    "Private chauffeur transfers for golfers across Bangkok, Pattaya (Siam Country Club), Hua Hin (Black Mountain), and Phuket (Red Mountain). Use our interactive Golf-Bag & Suitcase Vehicle Recommender to fit 1–8 golfers with hard travel cases in an SUV, Toyota Alphard, or Toyota Commuter VIP Van.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Thailand Golf Transfers — Interactive Golf-Bag Vehicle Recommender | Waydidi",
    description:
      "Guaranteed golf-bag space across Bangkok, Pattaya, Hua Hin & Phuket championship courses. Calculate the exact Fortuner SUV, Alphard, or Commuter Van for your foursome.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [
      {
        url: `${SITE_URL}/destinations/hua-hin.webp`,
        width: 1200,
        height: 630,
        alt: "Thailand golf course private chauffeur transfers",
      },
      SHARE_IMAGE,
    ],
  },
};

const GOLF_METRICS = [
  { value: "1–8 Golfers", label: "Interactive recommender matched to hard flight golf cases" },
  { value: "4 Golf Hubs", label: "Bangkok, Pattaya, Hua Hin & Phuket championship courses" },
  { value: "05:30 AM", label: "Punctual early-morning hotel pickups for prime tee times" },
  { value: "Standby Van", label: "Keep extra gear locked onboard while you play 18 holes" },
] as const;

const GOLF_INCLUSIONS = [
  {
    icon: Clock3,
    title: "Early tee-time reliability",
    body: "Chauffeurs arrive 15 minutes early at your hotel lobby—crucial for 05:30 AM Bangkok and Pattaya championship course departures.",
  },
  {
    icon: ShieldCheck,
    title: "Real cargo space for hard flight cases",
    body: "Never squeeze carbon drivers across passenger laps. Our SUVs, Alphards, and high-roof Commuters are verified on full flight travel covers.",
  },
  {
    icon: Trophy,
    title: "Flexible 19th-hole & airport combos",
    body: "Play a final round before flying out of BKK or HKT—your suitcases stay safely locked in your private van with your driver at the clubhouse.",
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
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...GOLF_FAQ]), golfSchema]} />

      {/* 1. Golf Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_20%,rgba(255,138,5,0.28),transparent_52%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-5 grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-soft">
                <Flag size={14} aria-hidden="true" />
                Bangkok · Pattaya · Hua Hin · Phuket
              </p>
              <h1 className="mt-4 text-[33px] font-black leading-[1.07] tracking-[-.035em] text-white sm:text-[47px]">
                Thailand Golf Course Private Transfers—Sized for Every Club Bag.
              </h1>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-white/85 sm:text-[18px]">
                From early tee times at Siam Country Club and Black Mountain to direct BKK airport
                transfers with hard golf travel cases—calculate the exact SUV, Alphard, or Toyota
                Commuter VIP Van for your group below.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#vehicle-recommender"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-black text-ink transition hover:bg-brand-hover"
                >
                  Calculate My Golf Vehicle
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
                <a
                  href="#golf-regions"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  <MapPin size={16} aria-hidden="true" />
                  Explore 4 golf hubs
                </a>
              </div>
            </div>

            <div className="overflow-hidden rounded-[24px] border border-white/15 bg-white/10 p-5 backdrop-blur-sm">
              <p className="text-[11px] font-black uppercase tracking-[.16em] text-brand-soft">
                Foursome Favorite · High-Roof VIP Bay
              </p>
              <p className="mt-0.5 text-[20px] font-black text-white">
                Toyota Commuter Golf Cruiser
              </p>
              <p className="mt-1 text-[13.5px] text-white/80">
                Seats 4–8 golfers with dedicated rear floor space for up to 6 hard golf cases &amp;
                suitcases.
              </p>
              <div className="mt-4 flex h-[145px] items-center justify-center rounded-2xl bg-white/10 p-3">
                <Image
                  src="/vehicle-premium-minivan.webp"
                  alt="Toyota Commuter VIP high-roof van for Thailand golf groups"
                  width={320}
                  height={180}
                  unoptimized
                  className="h-auto max-h-[130px] w-auto object-contain drop-shadow-[0_12px_18px_rgba(0,0,0,.35)]"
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

      {/* 4. Four Flagship Thailand Golf Regions */}
      <section id="golf-regions" className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Championship Corridors
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Thailand&apos;s four premier golf regions
            </h2>
            <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
              Door-to-clubhouse private transfers and multi-day golf charters covering Thailand&apos;s
              top Asian Tour and LPGA championship layouts.
            </p>
          </div>

          <div className="mt-9 grid gap-6 md:grid-cols-2">
            {GOLF_REGIONS.map((hub) => (
              <article
                key={hub.id}
                className="group flex flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_6px_24px_rgba(33,23,38,.05)] transition hover:border-brand/70"
              >
                <div className="relative h-[190px] overflow-hidden bg-navy">
                  <Image
                    src={hub.image}
                    alt={`${hub.region} private golf transfers`}
                    fill
                    unoptimized
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy/85 via-navy/25 to-transparent"
                  />
                  <span className="absolute left-4 top-4 rounded-full bg-brand px-3 py-1 text-[12px] font-black text-ink">
                    {hub.driveSummary}
                  </span>
                  <div className="absolute bottom-3.5 left-4 right-4">
                    <h3 className="text-[22px] font-black leading-tight text-white">{hub.region}</h3>
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-6">
                  <p className="text-[11.5px] font-black uppercase tracking-wider text-slate-500">
                    Popular Courses Served
                  </p>
                  <ul className="mt-2.5 grid gap-2 text-[14px] font-bold text-plum">
                    {hub.courses.map((course) => (
                      <li key={course} className="flex items-start gap-2">
                        <CheckCircle2
                          size={16}
                          className="mt-0.5 shrink-0 text-brand-deep"
                          aria-hidden="true"
                        />
                        <span>{course}</span>
                      </li>
                    ))}
                  </ul>

                  <p className="mt-4 rounded-2xl bg-brand-wash px-4 py-3 text-[13.5px] leading-6 text-slate-700">
                    <strong className="text-brand-deep">Local caddie-day tip: </strong>
                    {hub.tip}
                  </p>

                  <div className="mt-auto pt-5">
                    <Link
                      href={hub.href}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-brand px-6 text-[14px] font-black text-ink transition hover:bg-brand-hover"
                    >
                      Book {hub.id === "hua-hin-golf" ? "Hua Hin" : hub.region.split(" ")[0]} Golf Ride
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Why Golf Groups Choose Waydidi */}
      <section className="py-14 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-5 md:grid-cols-3">
            {GOLF_INCLUSIONS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs"
                >
                  <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-brand-wash text-brand-deep">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[18px] font-extrabold text-plum">{item.title}</h3>
                  <p className="mt-2 text-[14.5px] leading-6 text-slate-600">{item.body}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <FaqAccordion heading="Thailand golf transfer questions" items={GOLF_FAQ} />

      <BookingCtaBanner
        eyebrow="Airport-to-Fairway Private Chauffeurs"
        heading="Lock in your golf van before tee times fill up."
        description="Reserve point-to-point airport & clubhouse transfers or full-day standby Toyota Commuter & Alphard chauffeurs across Bangkok, Pattaya, Hua Hin, and Phuket."
        primaryHref="/?vehicle=premium_minivan"
        primaryLabel="Book Golf Transfer"
        secondaryHref="/hourly-driver"
        secondaryLabel="By-the-Hour Standby Van"
        showWhatsApp
      />

      <ExploreMoreTransfersStrip currentPath={URL_PATH} />
      <PublicFooter />
    </main>
  );
}
