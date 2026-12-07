import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CarFront,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
import { FleetCapacityMatrix } from "@/components/seo-landings/fleet-capacity-matrix";
import {
  BookingCtaBanner,
  ExploreMoreTransfersStrip,
  FaqAccordion,
  TrustHighlightsStrip,
} from "@/components/seo-landings/landing-blocks";
import { SITE_URL } from "@/lib/public-content";
import { FLEET_CLASSES, FLEET_FAQ } from "@/lib/seo-landing-data";

const URL_PATH = "/fleet";

export const metadata: Metadata = {
  title: "Thailand Private Chauffeur Fleet & Luggage Matrix | Waydidi",
  description:
    "Compare all 6 Waydidi vehicle classes across Thailand—Economy & Comfort Sedans, BMW Executive, Fortuner SUV, Toyota Commuter 10-seater VIP Van, and Toyota Alphard—with exact 28-inch suitcase, stroller, and golf-bag capacities.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Thailand Private Chauffeur Fleet & Luggage Matrix | Waydidi",
    description:
      "Exact passenger, 28-inch suitcase, carry-on, stroller, and golf-bag capacities across Waydidi's 6 private vehicle classes in Thailand.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const FLEET_METRICS = [
  { value: "6 Classes", label: "From smart private sedans to Toyota Alphard VIP Lounge" },
  { value: "28\" Tested", label: "Real luggage ratings for full-size checked suitcases" },
  { value: "All-In Fare", label: "Highway tolls, fuel, airport parking & Meet & Greet included" },
  { value: "Up to 10 Pax", label: "High-roof Toyota Commuter vans for groups & golf foursomes" },
] as const;

const CHAUFFEUR_STANDARDS = [
  {
    icon: ShieldCheck,
    title: "Late-model, licensed tourist vehicles",
    body: "Every sedan, SUV, Commuter van, and Alphard is commercially insured, regularly inspected, and chilled before your arrival.",
  },
  {
    icon: UserCheck,
    title: "Vetted professional chauffeurs",
    body: "English-assisted dispatch, uniformed drivers, and luggage loading from airport arrivals or hotel lobby straight to the trunk.",
  },
  {
    icon: BadgeCheck,
    title: "Guaranteed vehicle class—zero downgrades",
    body: "Book a Fortuner SUV, Commuter VIP van, or Toyota Alphard and that exact class arrives—never a cramped compact taxi.",
  },
] as const;

export default function FleetPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Fleet & Luggage Matrix", path: URL_PATH },
  ];

  const fleetSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Waydidi Thailand Private Transfer Fleet",
    url: `${SITE_URL}${URL_PATH}`,
    numberOfItems: FLEET_CLASSES.length,
    itemListElement: FLEET_CLASSES.map((v, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: {
        "@type": "Service",
        name: v.title,
        description: `${v.tagline} Typical models: ${v.models}. Capacity: up to ${v.passengers} passengers, ${v.largeSuitcases28} large 28-inch suitcases.`,
        image: `${SITE_URL}${v.image}`,
        provider: { "@type": "Organization", name: "Waydidi", url: SITE_URL },
        offers: {
          "@type": "Offer",
          priceCurrency: "THB",
          price: v.startingFareThb,
          url: `${SITE_URL}${v.bookHref}`,
        },
      },
    })),
  };

  return (
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...FLEET_FAQ]), fleetSchema]} />

      {/* 1. Flagship Fleet Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(255,138,5,0.28),transparent_52%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-5 grid items-center gap-8 lg:grid-cols-[1.15fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-soft">
                <CarFront size={14} aria-hidden="true" />
                Thailand Private Chauffeur Fleet
              </p>
              <h1 className="mt-4 text-[34px] font-black leading-[1.07] tracking-[-.035em] text-white sm:text-[48px]">
                Six private vehicle classes, built for real Thailand luggage.
              </h1>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-white/85 sm:text-[18px]">
                From smart Bangkok airport sedans to 10-seater Toyota Commuter VIP vans and
                first-class Toyota Alphards—compare exact 28-inch suitcase, stroller, and golf-bag
                capacity before you book.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#capacity-matrix"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-black text-ink transition hover:bg-brand-hover"
                >
                  Compare Luggage Matrix
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
                <Link
                  href="/golf-transfers"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  <Sparkles size={16} aria-hidden="true" />
                  Golf-bag calculator
                </Link>
              </div>
            </div>

            {/* Right visual preview triad */}
            <div className="grid grid-cols-2 gap-3.5">
              <div className="col-span-2 rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-sm">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-[.16em] text-brand-soft">
                      Flagship VIP Class
                    </p>
                    <p className="mt-0.5 text-[19px] font-black text-white">
                      Toyota Alphard Executive Lounge
                    </p>
                  </div>
                  <span className="rounded-full bg-brand px-3 py-1 text-[12px] font-black text-ink">
                    4 VIP · 4 Bags
                  </span>
                </div>
                <div className="mt-3 flex h-[120px] items-center justify-center">
                  <Image
                    src="/vehicle-luxury-minivan.webp"
                    alt="Toyota Alphard Executive Lounge private transfer vehicle"
                    width={320}
                    height={180}
                    unoptimized
                    className="h-auto max-h-[114px] w-auto object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,.35)]"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                <p className="text-[11px] font-black uppercase tracking-[.14em] text-brand-soft">
                  Groups &amp; Golf
                </p>
                <p className="mt-0.5 text-[15px] font-black text-white">Toyota Commuter</p>
                <p className="text-[12px] text-white/75">10 pax · 8× 28&quot; bags</p>
                <div className="mt-2 flex h-[74px] items-center justify-center">
                  <Image
                    src="/vehicle-premium-minivan.webp"
                    alt="Toyota Commuter 10-seater VIP high-roof van"
                    width={220}
                    height={120}
                    unoptimized
                    className="h-auto max-h-[70px] w-auto object-contain"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                <p className="text-[11px] font-black uppercase tracking-[.14em] text-brand-soft">
                  Family All-Rounder
                </p>
                <p className="mt-0.5 text-[15px] font-black text-white">Fortuner SUV</p>
                <p className="text-[12px] text-white/75">4 pax · 4× 28&quot; bags</p>
                <div className="mt-2 flex h-[74px] items-center justify-center">
                  <Image
                    src="/vehicle-comfort-suv.webp"
                    alt="Comfort SUV Toyota Fortuner private transfer"
                    width={220}
                    height={120}
                    unoptimized
                    className="h-auto max-h-[70px] w-auto object-contain"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Fleet Highlights Strip */}
      <TrustHighlightsStrip label="Waydidi fleet guarantees" items={FLEET_METRICS} />

      {/* 3. Interactive Vehicle Showcase + Full Capacity Matrix */}
      <FleetCapacityMatrix />

      {/* 4. Every Vehicle Includes — Service Standards */}
      <section className="py-14 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              The Waydidi Standard
            </p>
            <h2 className="mt-2 text-[28px] font-black tracking-[-.03em] text-plum sm:text-[35px]">
              Included across every vehicle class
            </h2>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {CHAUFFEUR_STANDARDS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_4px_18px_rgba(33,23,38,.04)]"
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

      {/* 5. FAQ */}
      <FaqAccordion heading="Fleet & luggage capacity questions" items={FLEET_FAQ} />

      {/* 6. CTA */}
      <BookingCtaBanner
        eyebrow="Fixed Upfront Pricing"
        heading="Ready to lock in your exact Thailand vehicle?"
        description="Reserve a Sedan, Fortuner SUV, Toyota Commuter VIP Van, or Toyota Alphard with tolls, fuel, and 60-minute flight-tracked airport Meet & Greet included."
        primaryHref="/"
        primaryLabel="Book your transfer"
        secondaryHref="/airports"
        secondaryLabel="Browse 7 airport guides"
      />

      <ExploreMoreTransfersStrip currentPath={URL_PATH} />
      <PublicFooter />
    </main>
  );
}
