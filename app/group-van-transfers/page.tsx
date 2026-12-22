import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  Anchor,
  ArrowRight,
  Baby,
  BriefcaseBusiness,
  CheckCircle2,
  Flag,
  Luggage,
  Scale,
  Ship,
  Sparkles,
  Users,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import {
  Breadcrumbs,
  JsonLd,
  ORGANIZATION_ID,
  SHARE_IMAGE,
  breadcrumbSchema,
  faqSchema,
} from "@/components/seo";
import {
  BookingCtaBanner,
  ExploreMoreTransfersStrip,
  FaqAccordion,
  TrustHighlightsStrip,
} from "@/components/seo-landings/landing-blocks";
import { SITE_URL } from "@/lib/public-content";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";
import { FLEET_CLASSES } from "@/lib/seo-landing-data";
import { VEHICLES } from "@/lib/vehicles";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

const URL_PATH = "/group-van-transfers";

export const metadata: Metadata = {
  title: "Private Minivan & Group Transfers in Thailand | Waydidi",
  description:
    "Book private Toyota Commuter vans (up to 10 pax / 8 bags) & Luxury Alphards (4 VIP / 4 bags) across Thailand. Fixed per-vehicle airport & city fares.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Private Minivan & Group Transfers in Thailand | Waydidi",
    description:
      "Book private Toyota Commuter vans (up to 10 pax / 8 bags) & Luxury Alphards (4 VIP / 4 bags) across Thailand. Fixed per-vehicle airport & city fares.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [
      {
        url: `${SITE_URL}/destinations/bangkok.webp`,
        width: 1200,
        height: 630,
        alt: "Private Toyota Commuter minivan and group transfers in Thailand",
      },
      SHARE_IMAGE,
    ],
  },
};

const GROUP_METRICS = [
  {
    value: "1 Fare / Van",
    label: "Fixed per-vehicle rate—zero per-person or luggage surcharges",
  },
  {
    value: `Up to ${VEHICLES.premium_minivan.passengers} Pax`,
    label: `Toyota Commuter high-roof van fits ${VEHICLES.premium_minivan.bags} full-size 28" suitcases`,
  },
  {
    value: `${AIRPORT_FREE_WAIT_MINUTES}-Min Free Wait`,
    label: "Flight-tracked arrivals at BKK, DMK, HKT, KBV, CNX & UTP",
  },
  {
    value: `${FULL_REFUND_HOURS}h Free Cancel`,
    label: "Full refund more than 48 hours before scheduled pickup",
  },
] as const;

const GROUP_VEHICLE_IDS = ["premium_minivan", "luxury_minivan", "comfort_suv"] as const;

const GROUP_VEHICLE_BADGES: Record<(typeof GROUP_VEHICLE_IDS)[number], string> = {
  premium_minivan: "Best for 5–10 Travelers",
  luxury_minivan: "Executive VIP Lounge",
  comfort_suv: "Compact 3–4 Pax Group",
};

const GROUP_VEHICLES = GROUP_VEHICLE_IDS.map((id) => {
  const spec = FLEET_CLASSES.find((v) => v.id === id);
  if (!spec) throw new Error(`Missing fleet spec for ${id}`);
  return { ...spec, groupBadge: GROUP_VEHICLE_BADGES[id] };
});

const GROUP_CORRIDORS = [
  {
    title: "Suvarnabhumi (BKK) → Pattaya",
    duration: "Approx. 1h 50m",
    distance: "125 km",
    note: "Direct motorway van transfer to Pattaya & Jomtien villas, golf resorts, or beachfront hotels.",
    image: "/destinations/pattaya.webp",
    href: "/transfers/bkk-airport-to-pattaya",
  },
  {
    title: "Suvarnabhumi (BKK) → Hua Hin",
    duration: "Approx. 3h 30m",
    distance: "230 km",
    note: "Reclining high-roof cabin built for long Gulf Coast drives with comfort stops anytime.",
    image: "/destinations/hua-hin.webp",
    href: "/transfers/bkk-airport-to-hua-hin",
  },
  {
    title: "Suvarnabhumi (BKK) → Koh Chang Pier",
    duration: "Approx. 4h 30m",
    distance: "310 km",
    note: "Direct mainland transfer to Ao Thammachat ferry pier timed cleanly for island departures.",
    image: "/destinations/koh-chang.webp",
    href: "/transfers/bkk-airport-to-koh-chang-ferry-pier",
  },
  {
    title: "Phuket Airport (HKT) → Patong",
    duration: "Approx. 1h",
    distance: "40 km",
    note: "Keep your group together over Patong Hill instead of splitting across multiple airport taxis.",
    image: "/destinations/phuket.webp",
    href: "/transfers/phuket-airport-to-patong",
  },
  {
    title: "Phuket Airport (HKT) → Khao Lak",
    duration: "Approx. 1h 30m",
    distance: "80 km",
    note: "Roomy luggage bay for beach bags, dive gear, and family suitcases heading north of Phuket.",
    image: "/destinations/phang-nga.webp",
    href: "/transfers/phuket-airport-to-khao-lak",
  },
  {
    title: "Phuket Airport (HKT) → Ao Nang",
    duration: "Approx. 2h 50m",
    distance: "155 km",
    note: "Scenic private overland transfer linking Phuket Airport straight to Krabi & Ao Nang resorts.",
    image: "/destinations/krabi.webp",
    href: "/transfers/phuket-airport-to-ao-nang",
  },
  {
    title: "Chiang Mai Airport (CNX) → Chiang Rai",
    duration: "Approx. 3h 35m",
    distance: "190 km",
    note: "Comfortable highway van over the northern hills for families and small tour groups.",
    image: "/destinations/chiang-rai.webp",
    href: "/transfers/chiang-mai-airport-to-chiang-rai",
  },
  {
    title: "Suvarnabhumi (BKK) → Laem Chabang Port",
    duration: "Approx. 1h 35m",
    distance: "105 km",
    note: "Built for multi-week cruise trunks heading straight to Laem Chabang Terminals A1 & C0.",
    image: "/destinations/chonburi.webp",
    href: "/transfers/bkk-airport-to-laem-chabang",
  },
] as const;

const GROUP_USE_CASES = [
  {
    icon: Baby,
    title: "Multi-generational families",
    body: "Step-in high roof for grandparents, child seat space for grandkids, and room for 2–3 folded strollers alongside checked suitcases.",
    href: "/family-car-seat-transfers",
    linkLabel: "Explore family & car seat guide",
  },
  {
    icon: Ship,
    title: "Friends' beach & island trips",
    body: "Split one fixed vehicle fare across 5–10 friends heading to Pattaya, Hua Hin, Krabi, or mainland island ferry piers.",
    href: "/island-ferry-transfers",
    linkLabel: "See island ferry pier transfers",
  },
  {
    icon: Flag,
    title: "Golf foursomes & buddy tours",
    body: "High-roof Toyota Commuter vans carry hard flight golf cases and suitcases cleanly without stacking clubs across seats.",
    href: "/golf-transfers",
    linkLabel: "Open golf-bag vehicle calculator",
  },
  {
    icon: Anchor,
    title: "Cruise port roll-call groups",
    body: "Disembark at Laem Chabang Terminals A1 or C0 into one private van sized for oversized cruise trunks and shared shore trips.",
    href: "/cruise-port-transfers",
    linkLabel: "Read Laem Chabang port guide",
  },
  {
    icon: BriefcaseBusiness,
    title: "Corporate delegations & roadshows",
    body: "Book Toyota Alphard executive lounges or multi-van fleets for site visits, airport arrivals, and conference shuttles.",
    href: "/corporate",
    linkLabel: "Explore corporate transfers",
  },
  {
    icon: Sparkles,
    title: "Weddings & multi-van events",
    body: "Coordinating 15+ guests across resorts or flight waves? Our operations desk aligns multiple vans under one schedule.",
    href: "/events",
    linkLabel: "Plan event group transport",
  },
] as const;

const GROUP_FAQ = [
  {
    q: "Are Waydidi minivan transfers priced per vehicle or per person?",
    a: "Every transfer is priced per private vehicle—never per passenger. Whether 4 or 9 travelers ride in your Toyota Commuter, the confirmed upfront THB vehicle fare stays the same.",
  },
  {
    q: "How many passengers and suitcases fit in a Toyota Commuter vs. Toyota Alphard?",
    a: `Our Toyota Commuter VIP High-Roof Minivan carries up to ${VEHICLES.premium_minivan.passengers} passengers and ${VEHICLES.premium_minivan.bags} large 28-inch suitcases (plus carry-ons). Our Luxury Minivan (Toyota Alphard Executive Lounge) seats up to ${VEHICLES.luxury_minivan.passengers} VIP passengers with ${VEHICLES.luxury_minivan.bags} large 28-inch suitcases in first-class ottoman comfort.`,
  },
  {
    q: "When should our group book 1 minivan instead of 2 sedans?",
    a: "For 4 to 10 travelers—or even 4 travelers carrying 5–8 large suitcases—one Toyota Commuter keeps everyone together on a single pickup, avoids coordinating two separate drivers in traffic, and provides dramatically more cabin and baggage space than two compact sedans.",
  },
  {
    q: "What if our group has 9–10 people and everyone has a large 28-inch suitcase plus extra gear?",
    a: "A single Toyota Commuter comfortably fits up to 8 large 28-inch suitcases in the rear bay. If all 9–10 guests carry full-size checked trunks plus golf cases, dive bags, or strollers, we recommend booking two vehicles (for example, 1 Commuter + 1 Comfort SUV) so no luggage blocks the aisle.",
  },
  {
    q: "How do we pay and what is the cancellation policy for group vans?",
    a: `You can pay via Wise, Revolut, Thai bank transfer / PromptPay, or cash in THB at pickup. Cancellations more than ${FULL_REFUND_HOURS} hours before pickup receive a full refund; see our Refund & Cancellation Policy for full tiers.`,
  },
] as const;

export default function GroupVanTransfersPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Group Minivan Transfers", path: URL_PATH },
  ];

  const groupSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Waydidi Private Minivan & Group Transfers in Thailand",
    serviceType: "Private Minivan & Group Chauffeur Transfer",
    provider: { "@id": ORGANIZATION_ID },
    areaServed: [
      { "@type": "Country", name: "Thailand" },
      { "@type": "City", name: "Bangkok" },
      { "@type": "City", name: "Pattaya" },
      { "@type": "City", name: "Hua Hin" },
      { "@type": "City", name: "Phuket" },
      { "@type": "City", name: "Krabi" },
      { "@type": "City", name: "Chiang Mai" },
    ],
    url: `${SITE_URL}${URL_PATH}`,
  };

  return (
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...GROUP_FAQ]), groupSchema]} />

      {/* 1. Hero */}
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
                <Users size={14} aria-hidden="true" />
                Fixed Per-Vehicle Pricing · Zero Per-Person Fees
              </p>
              <h1 className="mt-4 text-[33px] font-black leading-[1.07] tracking-[-.035em] text-white sm:text-[47px]">
                Private Minivans &amp; Group Transfers Across Thailand—One Fare Per Vehicle.
              </h1>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-white/85 sm:text-[18px]">
                Keep your entire group, suitcases, and gear together in a high-roof{" "}
                <strong>Toyota Commuter</strong> (up to {VEHICLES.premium_minivan.passengers} pax /{" "}
                {VEHICLES.premium_minivan.bags} large bags) or executive{" "}
                <strong>Toyota Alphard</strong>. Fixed per-vehicle rates for airports, piers, and
                intercity routes.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/?vehicle=premium_minivan"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-black text-ink transition hover:bg-brand-hover"
                >
                  Book a Private Minivan
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <a
                  href="#van-comparison"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  <Scale size={16} aria-hidden="true" />
                  Compare group vehicles
                </a>
              </div>
            </div>

            <div className="overflow-hidden rounded-[24px] border border-white/15 bg-white/10 p-5 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[.16em] text-brand-soft">
                    Group Workhorse · High-Roof VIP Cabin
                  </p>
                  <p className="mt-0.5 text-[20px] font-black text-white">
                    Toyota Commuter VIP Minivan
                  </p>
                </div>
                <span className="rounded-full bg-brand px-3 py-1 text-[12px] font-black text-ink">
                  Up to {VEHICLES.premium_minivan.passengers} Pax
                </span>
              </div>
              <p className="mt-1.5 text-[13.5px] text-white/80">
                Reclining captain seats, rear air-conditioning throughout, and space for{" "}
                {VEHICLES.premium_minivan.bags}× 28&quot; suitcases plus carry-ons.
              </p>
              <div className="mt-4 flex h-[145px] items-center justify-center rounded-2xl bg-white/10 p-3">
                <Image
                  src="/vehicle-premium-minivan.webp"
                  alt="Toyota Commuter VIP high-roof minivan for Thailand group transfers"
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

      {/* 2. Trust Highlights */}
      <TrustHighlightsStrip label="Group minivan transfer guarantees" items={GROUP_METRICS} />

      {/* 3. Head-to-Head Group Fleet Comparison */}
      <section id="van-comparison" className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                Head-to-Head Group Fleet
              </p>
              <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
                Compare Commuter Van, Luxury Alphard &amp; Comfort SUV
              </h2>
              <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
                Every capacity below reflects full-size 28-inch checked suitcases so your group
                rides comfortably with zero luggage piled on seats.
              </p>
            </div>
            <Link
              href="/fleet"
              className="inline-flex items-center gap-1.5 text-[14px] font-bold text-brand-deep hover:underline"
            >
              See all 6 vehicle classes
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-9 grid gap-6 md:grid-cols-3">
            {GROUP_VEHICLES.map((vehicle) => (
              <article
                key={vehicle.id}
                className="flex flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_6px_22px_rgba(33,23,38,.05)]"
              >
                <div className="bg-canvas px-5 py-6">
                  <span
                    className={`rounded-full px-3 py-1 text-[11.5px] font-extrabold uppercase tracking-wider ${
                      vehicle.id === "premium_minivan"
                        ? "bg-brand text-ink"
                        : "bg-white text-plum shadow-xs"
                    }`}
                  >
                    {vehicle.groupBadge}
                  </span>
                  <div className="mt-3 flex h-[142px] items-center justify-center">
                    <Image
                      src={vehicle.image}
                      alt={vehicle.title}
                      width={300}
                      height={168}
                      unoptimized
                      className="h-auto max-h-[132px] w-auto object-contain"
                    />
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-6">
                  <h3 className="text-[19px] font-black text-plum">{vehicle.title}</h3>
                  <p className="mt-0.5 text-[13px] font-semibold text-slate-500">
                    {vehicle.models}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2 text-[12.5px] font-extrabold text-plum">
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-wash px-3 py-1 text-brand-deep">
                      <Users size={13} aria-hidden="true" />
                      Up to {vehicle.passengers} pax
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-3 py-1">
                      <Luggage size={13} className="text-brand-deep" aria-hidden="true" />
                      {vehicle.largeSuitcases28}× 28&quot; bags
                    </span>
                  </div>

                  <p className="mt-3 text-[14px] leading-6 text-slate-600">{vehicle.tagline}</p>

                  <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-[13.5px] text-slate-700">
                    {vehicle.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2
                          size={15}
                          className="mt-0.5 shrink-0 text-brand-deep"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-auto pt-5">
                    <Link
                      href={vehicle.bookHref}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-brand px-4 text-[14px] font-black text-ink transition hover:bg-brand-hover"
                    >
                      Book {vehicle.id === "premium_minivan" ? "Commuter Van" : vehicle.id === "luxury_minivan" ? "Luxury Alphard" : "Comfort SUV"}
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {/* Honest 1 Van vs 2 Sedans Guide */}
          <div className="mt-9 grid gap-5 lg:grid-cols-2">
            <div className="rounded-[24px] border border-slate-200/90 bg-canvas p-6">
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                Smart Group Sizing
              </p>
              <h3 className="mt-1.5 text-[21px] font-black text-plum">
                When 1 Toyota Commuter beats 2 sedans
              </h3>
              <ul className="mt-4 space-y-2.5 text-[14px] leading-6 text-slate-700">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-1 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>5–9 travelers (or 4 with 5+ big bags):</strong> Two economy sedans only
                    hold 4 checked bags total (2 each), while one Commuter holds 8 full-size
                    suitcases with everyone riding together.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-1 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>One pickup, one highway schedule:</strong> Zero risk of two cars getting
                    separated at Bangkok toll booths, airport curbs, or island ferry queues.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-1 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>Easier boarding &amp; headroom:</strong> High roof lets adults and
                    seniors step upright into wide captain seats for 2–4 hour intercity journeys.
                  </span>
                </li>
              </ul>
            </div>

            <div className="rounded-[24px] border border-slate-200/90 bg-white p-6 shadow-xs">
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                Honest Luggage Check
              </p>
              <h3 className="mt-1.5 text-[21px] font-black text-plum">
                When to split into 2 vehicles instead
              </h3>
              <ul className="mt-4 space-y-2.5 text-[14px] leading-6 text-slate-700">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-1 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>9–10 travelers with 9–10 large trunks:</strong> Because one Commuter
                    caps safely at {VEHICLES.premium_minivan.bags} large 28&quot; suitcases, heavy
                    packers or cruise groups should pair 1 Commuter + 1 Comfort SUV.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-1 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>Bulky sports gear + full passenger load:</strong> Combining 6+ hard golf
                    cases, surfboards, or bicycle boxes with 7+ travelers needs a second support
                    vehicle.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={16} className="mt-1 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>Different arrival flights or hotels:</strong> Two staggered vehicles let
                    each sub-group head straight to check-in without waiting at arrivals.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Popular Group Corridors */}
      <section id="group-corridors" className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Popular Group Corridors
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Top Thailand routes booked in private minivans
            </h2>
            <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
              Select any route to view live Commuter, Alphard, and SUV fixed vehicle fares directly
              on the route page.
            </p>
          </div>

          <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {GROUP_CORRIDORS.map((route) => (
              <Link
                key={route.href}
                href={route.href}
                className="group flex flex-col overflow-hidden rounded-[22px] border border-slate-200/90 bg-white shadow-[0_6px_20px_rgba(33,23,38,.05)] transition hover:border-brand"
              >
                <div className="relative h-[146px] overflow-hidden bg-navy">
                  <Image
                    src={route.image}
                    alt={`${route.title} private group minivan transfer`}
                    fill
                    unoptimized
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy/85 via-navy/25 to-transparent"
                  />
                  <span className="absolute left-3.5 top-3.5 rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-black text-ink">
                    {route.duration} · {route.distance}
                  </span>
                  <h3 className="absolute bottom-3 left-3.5 right-3.5 text-[17px] font-black leading-tight text-white">
                    {route.title}
                  </h3>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  <p className="text-[13.5px] leading-6 text-slate-600">{route.note}</p>
                  <span className="mt-auto inline-flex items-center gap-1.5 pt-3.5 text-[13px] font-extrabold text-brand-deep">
                    View live van fares
                    <ArrowRight
                      size={14}
                      className="transition group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Group Use Cases */}
      <section id="group-use-cases" className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Built for Every Group Itinerary
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Specialist group transfer options across Thailand
            </h2>
          </div>

          <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {GROUP_USE_CASES.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.title}
                  href={item.href}
                  className="group flex flex-col rounded-[22px] border border-slate-200/90 bg-white p-6 shadow-[0_4px_18px_rgba(33,23,38,.04)] transition hover:border-brand hover:bg-brand-wash/40"
                >
                  <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-brand-wash text-brand-deep">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-[18px] font-extrabold text-plum group-hover:text-brand-deep">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-[14px] leading-6 text-slate-600">{item.body}</p>
                  <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-[13.5px] font-bold text-brand-deep">
                    {item.linkLabel}
                    <ArrowRight
                      size={14}
                      className="transition group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <FaqAccordion heading="Private minivan & group transfer questions" items={GROUP_FAQ} />

      <BookingCtaBanner
        eyebrow="One Private Van · Fixed Upfront Fare"
        heading="Keep your whole group riding together across Thailand."
        description="Book a Toyota Commuter VIP high-roof van, executive Toyota Alphard, or multi-vehicle charter with flight-tracked airport pickup and zero per-person surcharges."
        primaryHref="/?vehicle=premium_minivan"
        primaryLabel="Book a minivan"
        secondaryHref="/hourly-driver"
        secondaryLabel="Hourly standby van"
        showWhatsApp
      />

      <ExploreMoreTransfersStrip currentPath={URL_PATH} />
      <PublicFooter />
    </main>
  );
}
