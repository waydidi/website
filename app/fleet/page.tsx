import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Flag, ShieldCheck, UserCheck } from "lucide-react";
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
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

const URL_PATH = "/fleet";

export const metadata: Metadata = {
  title: "Thailand Private Transfer Fleet & Luggage Matrix | Waydidi",
  description:
    "Compare all 5 Waydidi Thailand vehicle classes, from sedans and SUVs to 10-seater Commuter vans and Alphards, with 28-inch bag and golf-bag limits.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Thailand Private Transfer Fleet & Luggage Matrix | Waydidi",
    description:
      "Exact passenger, 28-inch suitcase, carry-on, stroller, and golf-bag capacities across Waydidi's 5 private vehicle classes in Thailand.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const FLEET_METRICS = [
  { value: "5 Classes", label: "From private sedans to Toyota Alphard executive vans" },
  { value: '28" Tested', label: "Luggage ratings based on full-size checked suitcases" },
  { value: "Fixed Fare", label: "Upfront vehicle pricing with stated toll rules" },
  { value: "Up to 10 Pax", label: "High-roof Toyota Commuter vans for groups & golf bags" },
] as const;

const CHAUFFEUR_STANDARDS = [
  {
    icon: ShieldCheck,
    title: "Late-model, licensed tourist vehicles",
    body: "Every sedan, SUV, Commuter van, and Alphard is commercially insured, regularly inspected, and air-conditioned before pickup.",
  },
  {
    icon: UserCheck,
    title: "Vetted local drivers",
    body: "English-assisted dispatch, clear pickup signs, and luggage loading from airport arrivals or your hotel lobby.",
  },
  {
    icon: BadgeCheck,
    title: "Confirmed vehicle class",
    body: "Book a Comfort SUV (Toyota Fortuner), Premium Minivan (Toyota Commuter), or Luxury Minivan (Toyota Alphard) and that confirmed class arrives with the stated trunk capacity.",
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
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...FLEET_FAQ]), fleetSchema]} />

      {/* 1. Light/Canvas Split Hero */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Thailand private transfer fleet
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Five private vehicle classes sized for real Thailand luggage
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Compare Economy Sedan, Comfort Sedan, Comfort SUV (Toyota Fortuner),
                Premium Minivan (Toyota Commuter), and Luxury Minivan (Toyota Alphard) by exact
                28-inch suitcase, stroller, and golf-bag capacity before you book.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#capacity-matrix"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Compare luggage matrix
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <Link
                  href="/golf-transfers"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  <Flag className="size-4 text-brand-deep" aria-hidden="true" />
                  Golf-bag calculator
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div className="col-span-2 rounded-2xl border border-black/[0.08] bg-white p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
                      Executive van
                    </p>
                    <p className="mt-0.5 text-[17px] font-semibold text-[#15161C]">
                      Luxury Minivan (Toyota Alphard)
                    </p>
                  </div>
                  <span className="rounded-full bg-brand-soft px-3 py-1 text-[12px] font-semibold text-brand-deep">
                    4 pax · 4 bags
                  </span>
                </div>
                <div className="mt-3 flex h-28 items-center justify-center rounded-xl bg-surface p-3">
                  <Image
                    src="/vehicle-luxury-minivan.webp"
                    alt="Luxury Minivan (Toyota Alphard) private transfer vehicle"
                    width={300}
                    height={160}
                    priority
                    unoptimized
                    className="h-auto max-h-24 w-auto object-contain"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
                <p className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-brand-deep">
                  Groups &amp; golf
                </p>
                <p className="mt-0.5 text-[15px] font-semibold leading-[1.3] text-[#15161C]">
                  Premium Minivan (Toyota Commuter)
                </p>
                <p className="text-[12.5px] text-[#5B616E]">10 pax · 8× 28&quot; bags</p>
                <div className="mt-2.5 flex h-16 items-center justify-center rounded-lg bg-surface p-2">
                  <Image
                    src="/vehicle-premium-minivan.webp"
                    alt="Premium Minivan (Toyota Commuter) 10-seater high-roof van"
                    width={200}
                    height={110}
                    unoptimized
                    className="h-auto max-h-14 w-auto object-contain"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
                <p className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-brand-deep">
                  Family SUV
                </p>
                <p className="mt-0.5 text-[15px] font-semibold leading-[1.3] text-[#15161C]">
                  Comfort SUV (Toyota Fortuner)
                </p>
                <p className="text-[12.5px] text-[#5B616E]">4 pax · 4× 28&quot; bags</p>
                <div className="mt-2.5 flex h-16 items-center justify-center rounded-lg bg-surface p-2">
                  <Image
                    src="/vehicle-comfort-suv.webp"
                    alt="Comfort SUV (Toyota Fortuner) private transfer"
                    width={200}
                    height={110}
                    unoptimized
                    className="h-auto max-h-14 w-auto object-contain"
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

      {/* 4. Service Standards */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Operating standards
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Included across every vehicle class
            </h2>
          </div>

          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {CHAUFFEUR_STANDARDS.map((item) => {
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

      {/* 5. FAQ */}
      <FaqAccordion heading="Fleet & luggage capacity questions" items={FLEET_FAQ} />

      {/* 6. CTA */}
      <BookingCtaBanner
        eyebrow="Fixed upfront pricing"
        heading="Ready to reserve your Thailand vehicle?"
        description={`Book an Economy Sedan, Comfort Sedan, Comfort SUV (Toyota Fortuner), Premium Minivan (Toyota Commuter), or Luxury Minivan (Toyota Alphard) with confirmed capacity and ${AIRPORT_FREE_WAIT_MINUTES}-minute flight-tracked airport Meet & Greet.`}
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
