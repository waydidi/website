import type { Metadata } from "next";
import Link from "next/link";
import {
  BadgeCheck,
  CalendarCheck,
  CarFront,
  Clock3,
  Compass,
  Globe,
  Headphones,
  ShieldCheck,
  UserRoundCheck,
} from "lucide-react";
import { BookingFlow } from "@/components/home/booking-flow";
import { PublicFooter } from "@/components/public-footer";
import {
  Breadcrumbs,
  JsonLd,
  SHARE_IMAGE,
  breadcrumbSchema,
  faqSchema,
} from "@/components/seo";
import {
  DayTripsCarousel,
  DestinationsExplorer,
  TravelGuidesExplorer,
  type DayTripCityItem,
  type DestinationCardItem,
  type DestinationRegionSection,
  type TravelGuideLinkItem,
} from "@/components/destinations/destinations-explorer";
import { DestinationsFaq } from "@/components/destinations/destinations-faq";
import { categoryLabel } from "@/lib/blog-posts";
import { publishedPosts } from "@/lib/blog-store";
import { multiCityEnabled } from "@/lib/multi-city-server";
import { fromPrice, listPackages, type PackageView } from "@/lib/packages";
import { destinations, SITE_URL } from "@/lib/public-content";
import { AIRPORT_GUIDES } from "@/lib/seo-landing-data";
import {
  TRANSFER_ROUTES,
  transferBookingUrl,
  transferHubs,
  type TransferRoute,
} from "@/lib/transfer-routes";
import {
  publishedTransferRoutes,
  transferPagesEnabled,
} from "@/lib/transfer-routes-server";

export const dynamic = "force-dynamic";

const crumbs = [
  { name: "Home", path: "/" },
  { name: "Destinations", path: "/destinations" },
];

const faq = [
  {
    q: "Where in Thailand does Waydidi operate?",
    a: "Waydidi arranges private transfers around Bangkok, Pattaya, Hua Hin, Ayutthaya, Kanchanaburi, Phuket, Krabi, Koh Chang, Koh Kood, Chiang Mai, and major Thai airports and ferry piers, including long-distance intercity rides.",
  },
  {
    q: "Is the vehicle shared with other passengers?",
    a: "No. Every Waydidi booking reserves one private vehicle for your group only, from your exact pickup to your drop-off.",
  },
  {
    q: "Can I travel between two cities in one booking?",
    a: "Yes. Search your exact pickup and drop-off, such as a Bangkok hotel and a Pattaya or Hua Hin resort, and one private vehicle covers the entire journey door to door.",
  },
  {
    q: "How is the price calculated?",
    a: "Your fixed THB fare depends on your exact route and vehicle class. You see the full upfront total—with tolls included—before you book, and it stays recorded on your booking reference.",
  },
  {
    q: "What happens if my flight arrives late?",
    a: "Share your flight number when booking. Airport pickups include 60 minutes of free waiting from your flight's actual landing time, so arrival delays do not cost you extra.",
  },
  {
    q: "Can I request a child seat or add sightseeing stops?",
    a: "Yes. Child seats can be added during booking, and you can choose planned stops along eligible intercity routes or book an hourly private driver for flexible multi-stop days.",
  },
];

const TRUST_STRIP = [
  { icon: ShieldCheck, label: "Free cancellation >24h before pickup" },
  { icon: Clock3, label: "60 min free airport flight-tracked waiting" },
  { icon: BadgeCheck, label: "Fixed upfront THB fares, tolls included" },
  { icon: UserRoundCheck, label: "Verified Thai private drivers" },
] as const;

const USP_ITEMS = [
  {
    icon: Globe,
    title: "Door-to-door across Thailand",
    text: "Connect airports, city hotels, island ferry piers, and coastal resorts across Thailand in one private vehicle.",
  },
  {
    icon: Headphones,
    title: "Local Thai WhatsApp & LINE support",
    text: "Reach our Bangkok operations team before, during, or after your ride whenever flights or plans change.",
  },
  {
    icon: CarFront,
    title: "Vetted licensed private drivers",
    text: "Experienced local drivers who know Thai highways, airport meeting gates, and exact hotel entrances.",
  },
  {
    icon: Compass,
    title: "Flexible sightseeing & comfort stops",
    text: "Personalize long intercity journeys with planned stops or reserve an hourly driver for your own schedule.",
  },
  {
    icon: ShieldCheck,
    title: "60-min airport waiting & clear records",
    text: "Flight-tracked arrivals, roadworthy vehicles, and a clear booking reference recording route, bags, and total.",
  },
  {
    icon: CalendarCheck,
    title: "Easy online booking in minutes",
    text: "Pick a Sedan, SUV, Toyota Commuter, or Alphard sized for your group and luggage with upfront THB pricing.",
  },
] as const;

const POPULAR_CITIES: DestinationCardItem[] = [
  { id: "pop-bangkok", name: "Bangkok", href: "/destinations/bangkok", image: "/destinations/bangkok.webp" },
  { id: "pop-bkk", name: "Suvarnabhumi Airport (BKK)", href: "/airports/bkk", image: "/destinations/bangkok.webp" },
  { id: "pop-pattaya", name: "Pattaya", href: "/destinations/pattaya", image: "/destinations/pattaya.webp" },
  { id: "pop-phuket", name: "Phuket", href: "/destinations/phuket", image: "/destinations/phuket.webp" },
  { id: "pop-hkt", name: "Phuket Airport (HKT)", href: "/airports/hkt", image: "/destinations/phuket.webp" },
  { id: "pop-hua-hin", name: "Hua Hin", href: "/destinations/hua-hin", image: "/destinations/hua-hin.webp" },
  { id: "pop-krabi", name: "Krabi", href: "/destinations/krabi", image: "/destinations/krabi.webp" },
  { id: "pop-ayutthaya", name: "Ayutthaya", href: "/destinations/ayutthaya", image: "/destinations/ayutthaya.webp" },
  { id: "pop-kanchanaburi", name: "Kanchanaburi", href: "/destinations/kanchanaburi", image: "/destinations/kanchanaburi.webp" },
  { id: "pop-koh-chang", name: "Koh Chang", href: "/destinations/koh-chang", image: "/destinations/koh-chang.webp" },
  { id: "pop-koh-kood", name: "Koh Kood", href: "/destinations/koh-kood", image: "/destinations/koh-kood.webp" },
  { id: "pop-cnx", name: "Chiang Mai Airport (CNX)", href: "/airports/cnx", image: "/destinations/chiang-mai.webp" },
];

const CURATED_TRANSFER_SLUGS = [
  "bkk-airport-to-bangkok",
  "dmk-airport-to-bangkok",
  "bkk-airport-to-pattaya",
  "dmk-airport-to-pattaya",
  "bangkok-to-pattaya",
  "bkk-airport-to-hua-hin",
  "dmk-airport-to-hua-hin",
  "bangkok-to-hua-hin",
  "bangkok-to-ayutthaya",
  "dmk-airport-to-ayutthaya",
  "bangkok-to-kanchanaburi",
  "bkk-airport-to-kanchanaburi",
  "bkk-airport-to-koh-chang-ferry-pier",
  "bangkok-to-koh-chang-ferry-pier",
  "bkk-airport-to-laem-sok-pier",
  "bangkok-to-laem-sok-pier",
  "phuket-airport-to-patong",
  "phuket-airport-to-kata",
  "phuket-airport-to-khao-lak",
  "phuket-airport-to-krabi",
  "phuket-airport-to-ao-nang",
  "krabi-airport-to-ao-nang",
  "krabi-airport-to-krabi",
  "chiang-mai-airport-to-chiang-mai",
  "chiang-mai-to-chiang-rai",
  "chiang-mai-to-pai",
  "bangkok-to-khao-yai",
  "bangkok-to-rayong",
  "u-tapao-airport-to-pattaya",
  "bkk-airport-to-laem-chabang",
  "pattaya-to-bkk-airport",
  "hua-hin-to-bkk-airport",
] as const;

const SPECIALIZED_TRANSFER_LINKS = [
  { label: "Island & Ferry Pier Transfers", href: "/island-ferry-transfers" },
  { label: "Laem Chabang Cruise Port Transfers", href: "/cruise-port-transfers" },
  { label: "Thailand Golf Transfers", href: "/golf-transfers" },
  { label: "Airport Transfers Across Thailand", href: "/airport-transfer" },
  { label: "A-to-B Private Transfers", href: "/a-to-b-transfer" },
  { label: "Long-Distance Intercity Journeys", href: "/long-journeys" },
  { label: "Hourly Private Driver", href: "/hourly-driver" },
  { label: "Vehicle Fleet & Luggage Guide", href: "/fleet" },
  { label: "Airport Meet & Greet Service", href: "/meet-and-greet" },
] as const;

const LOCAL_CITY_IMAGE: Record<string, string> = {
  bangkok: "/destinations/bangkok.webp",
  ayutthaya: "/destinations/ayutthaya.webp",
  kanchanaburi: "/destinations/kanchanaburi.webp",
  "khao-yai": "/destinations/khao-yai.webp",
  pattaya: "/destinations/pattaya.webp",
  "koh-chang": "/destinations/koh-chang.webp",
  "koh-kood": "/destinations/koh-kood.webp",
  rayong: "/destinations/rayong.webp",
  chonburi: "/destinations/chonburi.webp",
  phuket: "/destinations/phuket.webp",
  krabi: "/destinations/krabi.webp",
  "phang-nga": "/destinations/phang-nga.webp",
  "hua-hin": "/destinations/hua-hin.webp",
  "chiang-mai": "/destinations/chiang-mai.webp",
  "chiang-rai": "/destinations/chiang-rai.webp",
  "surat-thani": "/destinations/surat-thani.webp",
  trat: "/destinations/trat.webp",
};

export const metadata: Metadata = {
  title: "Private Transfers & Airport Taxi in Thailand | Waydidi",
  description:
    "Explore Waydidi private transfers in Bangkok, Phuket, Krabi, Pattaya, Kanchanaburi, Koh Chang, Koh Kood, Ayutthaya and Hua Hin.",
  alternates: { canonical: `${SITE_URL}/destinations` },
  openGraph: {
    title: "Private Transfers & Airport Taxi in Thailand | Waydidi",
    url: `${SITE_URL}/destinations`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

function safeLocalImage(src: string | null | undefined, citySlug: string): string {
  if (LOCAL_CITY_IMAGE[citySlug]) return LOCAL_CITY_IMAGE[citySlug];
  if (src && src.startsWith("/") && !src.startsWith("//")) return src;
  return "/hero-home.webp";
}

function buildDayTripCities(packages: PackageView[]): DayTripCityItem[] {
  const byCity = new Map<string, PackageView[]>();
  for (const pkg of packages) {
    const key = pkg.city.trim().toLowerCase();
    if (!key) continue;
    const list = byCity.get(key) ?? [];
    list.push(pkg);
    byCity.set(key, list);
  }

  return [...byCity.entries()].map(([citySlug, list]) => {
    const matched = destinations.find((d) => d.slug === citySlug);
    const cityName =
      matched?.name ??
      citySlug
        .split("-")
        .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ""))
        .join(" ");
    const prices = list
      .map((p) => fromPrice(p))
      .filter((n): n is number => typeof n === "number" && n > 0);
    const minPriceThb = prices.length ? Math.min(...prices) : null;
    const cover = list.find((p) => p.coverImage)?.coverImage ?? null;
    return {
      citySlug,
      cityName,
      image: safeLocalImage(cover, citySlug),
      tripCount: list.length,
      minPriceThb,
      href: `/trips#${citySlug}`,
    };
  });
}

export default async function DestinationsPage() {
  let routePagesOn = false;
  try {
    routePagesOn = transferPagesEnabled();
  } catch {
    routePagesOn = false;
  }

  const [priced, publishedPackages, blogPosts] = await Promise.all([
    publishedTransferRoutes().catch(() => []),
    listPackages({ publishedOnly: true }).catch(() => [] as PackageView[]),
    publishedPosts().catch(() => []),
  ]);

  const pricedSlugs = new Set(priced.map((r) => r.slug));
  const pricedCities = new Set(transferHubs(priced).map((c) => c.slug));

  const cityHubHref = (citySlug: string, fallbackHref: string) =>
    routePagesOn && pricedCities.has(citySlug)
      ? `/transfers/city/${citySlug}`
      : fallbackHref;

  const routeHref = (route: TransferRoute) =>
    routePagesOn && pricedSlugs.has(route.slug)
      ? `/transfers/${route.slug}`
      : transferBookingUrl(route);

  const regionSections: DestinationRegionSection[] = [
    {
      id: "bangkok-central",
      name: "Bangkok & Central",
      places: [
        {
          id: "bangkok",
          name: "Bangkok",
          href: "/destinations/bangkok",
          image: "/destinations/bangkok.webp",
          popular: true,
        },
        {
          id: "ayutthaya",
          name: "Ayutthaya",
          href: "/destinations/ayutthaya",
          image: "/destinations/ayutthaya.webp",
          popular: true,
        },
        {
          id: "kanchanaburi",
          name: "Kanchanaburi",
          href: "/destinations/kanchanaburi",
          image: "/destinations/kanchanaburi.webp",
          popular: true,
        },
        {
          id: "khao-yai",
          name: "Khao Yai",
          href: cityHubHref(
            "khao-yai",
            "/?rebook=again&pickup=Bangkok+city+centre&dropoff=Khao+Yai+(Pak+Chong)#booking-search",
          ),
          image: "/destinations/khao-yai.webp",
        },
      ],
    },
    {
      id: "east-coast-islands",
      name: "East Coast & Islands",
      places: [
        {
          id: "pattaya",
          name: "Pattaya",
          href: "/destinations/pattaya",
          image: "/destinations/pattaya.webp",
          popular: true,
        },
        {
          id: "koh-chang",
          name: "Koh Chang",
          href: "/destinations/koh-chang",
          image: "/destinations/koh-chang.webp",
          popular: true,
        },
        {
          id: "koh-kood",
          name: "Koh Kood",
          href: "/destinations/koh-kood",
          image: "/destinations/koh-kood.webp",
        },
        {
          id: "rayong",
          name: "Rayong & Ban Phe Pier",
          href: cityHubHref("rayong", "/island-ferry-transfers"),
          image: "/destinations/rayong.webp",
        },
        {
          id: "chonburi",
          name: "Chonburi & Laem Chabang",
          href: "/cruise-port-transfers",
          image: "/destinations/chonburi.webp",
        },
      ],
    },
    {
      id: "andaman-coast",
      name: "Andaman Coast",
      places: [
        {
          id: "phuket",
          name: "Phuket",
          href: "/destinations/phuket",
          image: "/destinations/phuket.webp",
          popular: true,
        },
        {
          id: "krabi",
          name: "Krabi",
          href: "/destinations/krabi",
          image: "/destinations/krabi.webp",
          popular: true,
        },
        {
          id: "khao-lak",
          name: "Khao Lak & Phang Nga",
          href: cityHubHref(
            "khao-lak",
            "/?rebook=again&pickup=Phuket+Airport+(HKT)&dropoff=Khao+Lak#booking-search",
          ),
          image: "/destinations/phang-nga.webp",
        },
      ],
    },
    {
      id: "gulf-coast",
      name: "Gulf Coast",
      places: [
        {
          id: "hua-hin",
          name: "Hua Hin",
          href: "/destinations/hua-hin",
          image: "/destinations/hua-hin.webp",
          popular: true,
        },
        {
          id: "koh-samui",
          name: "Koh Samui (USM Airport)",
          href: "/airports/usm",
          image: "/destinations/surat-thani.webp",
        },
      ],
    },
    {
      id: "northern-thailand",
      name: "Northern Thailand",
      places: [
        {
          id: "chiang-mai",
          name: "Chiang Mai (CNX)",
          href: "/airports/cnx",
          image: "/destinations/chiang-mai.webp",
          popular: true,
        },
        {
          id: "chiang-rai",
          name: "Chiang Rai",
          href: cityHubHref(
            "chiang-rai",
            "/?rebook=again&pickup=Chiang+Mai&dropoff=Chiang+Rai#booking-search",
          ),
          image: "/destinations/chiang-rai.webp",
        },
      ],
    },
    {
      id: "airports-piers",
      name: "Airports & Piers",
      places: [
        {
          id: "airport-bkk",
          name: "Suvarnabhumi Airport (BKK)",
          href: "/airports/bkk",
          image: "/destinations/bangkok.webp",
          popular: true,
        },
        {
          id: "airport-dmk",
          name: "Don Mueang Airport (DMK)",
          href: "/airports/dmk",
          image: "/destinations/bangkok.webp",
        },
        {
          id: "airport-hkt",
          name: "Phuket Airport (HKT)",
          href: "/airports/hkt",
          image: "/destinations/phuket.webp",
          popular: true,
        },
        {
          id: "airport-kbv",
          name: "Krabi Airport (KBV)",
          href: "/airports/kbv",
          image: "/destinations/krabi.webp",
        },
        {
          id: "airport-cnx",
          name: "Chiang Mai Airport (CNX)",
          href: "/airports/cnx",
          image: "/destinations/chiang-mai.webp",
        },
        {
          id: "airport-usm",
          name: "Samui Airport (USM)",
          href: "/airports/usm",
          image: "/destinations/surat-thani.webp",
        },
        {
          id: "airport-utp",
          name: "U-Tapao Airport (UTP)",
          href: "/airports/utp",
          image: "/destinations/rayong.webp",
        },
        {
          id: "island-piers",
          name: "Island Ferry Piers",
          href: "/island-ferry-transfers",
          image: "/destinations/trat.webp",
        },
      ],
    },
  ];

  const dayTripCities = buildDayTripCities(publishedPackages);

  const guideItems: TravelGuideLinkItem[] = blogPosts.slice(0, 20).map((post) => ({
    slug: post.slug,
    title: post.title,
    categories: (post.categories ?? []).map((c) => ({
      key: c,
      label: categoryLabel(c),
    })),
  }));

  const routeBySlug = new Map(TRANSFER_ROUTES.map((r) => [r.slug, r]));
  const popularTransferRoutes: TransferRoute[] = CURATED_TRANSFER_SLUGS.map(
    (slug) => routeBySlug.get(slug),
  ).filter((r): r is TransferRoute => Boolean(r));

  const itemListSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: destinations.map((d, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: `${d.name} private transfers`,
      url: `${SITE_URL}/destinations/${d.slug}`,
    })),
  };

  return (
    <BookingFlow
      multiCity={multiCityEnabled()}
      hero={{
        title: "Private Transfers & Day Trips Across Thailand",
        subtitle: "",
        image: "/hero-home.webp",
        homeSpacing: true,
        top: <Breadcrumbs crumbs={crumbs} className="text-white" />,
      }}
    >
      <main className="font-home overflow-x-clip bg-white text-[#171D21]">
        <JsonLd data={[breadcrumbSchema(crumbs), itemListSchema, faqSchema(faq)]} />

        {/* Band 2: Full-bleed factual trust / guarantee strip */}
        <section
          aria-label="Waydidi booking guarantees"
          className="bg-[#F2F4F8]"
          data-destinations-band="trust-strip"
        >
          <ul className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-5 sm:py-6">
            {TRUST_STRIP.map(({ icon: Icon, label }) => (
              <li
                key={label}
                className="flex items-center gap-2 text-[14px] font-medium leading-[18.62px] text-[#171D21]"
              >
                <Icon
                  size={18}
                  aria-hidden="true"
                  className="shrink-0 text-[#171D21]"
                />
                <span>{label}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Band 3 & Band 4: Rounded white Explore sheet + interactive region filter pills + 12-card Popular Cities & Airports grid */}
        <DestinationsExplorer
          regions={regionSections}
          popularCities={POPULAR_CITIES}
        />

        {/* Band 5: 6-Item Trust / USP Band */}
        <section
          aria-label="Why book Thailand transfers with Waydidi"
          className="bg-[#FFF3E6] py-16"
          data-destinations-band="usp-grid"
        >
          <div className="mx-auto max-w-[1200px] px-5">
            <h2 className="sr-only">Why book with Waydidi</h2>
            <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
              {USP_ITEMS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex flex-col items-start">
                  <Icon
                    size={24}
                    aria-hidden="true"
                    className="text-[#171D21]"
                    strokeWidth={1.75}
                  />
                  <h3 className="mt-3 text-[18px] font-medium leading-[23px] text-[#171D21]">
                    {title}
                  </h3>
                  <p className="mt-1.5 text-[14px] leading-[18.62px] text-[#4C5258]">
                    {text}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Band 6: Conditional Live D1 "Popular cities for day trips" */}
        {dayTripCities.length > 0 ? (
          <DayTripsCarousel items={dayTripCities} />
        ) : null}

        {/* Band 8: Conditional Live "Travel guides & collections" */}
        {guideItems.length > 0 ? (
          <TravelGuidesExplorer guides={guideItems} />
        ) : null}

        {/* Band 9: 2-Column Independent Multi-Expand FAQ */}
        <DestinationsFaq items={faq} />

        {/* Band 10: 4-Column Directory — The most popular transfers */}
        <section
          aria-labelledby="popular-transfers-heading"
          className="bg-white py-16 sm:py-20"
          data-destinations-band="popular-transfers"
        >
          <div className="mx-auto max-w-[1200px] px-5">
            <h2
              id="popular-transfers-heading"
              className="text-[20px] font-medium leading-[23px] tracking-[-0.25px] text-[#171D21]"
            >
              The most popular transfers
            </h2>
            <ul className="mt-6 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
              {popularTransferRoutes.map((route) => (
                <li key={route.slug}>
                  <Link
                    href={routeHref(route)}
                    className="block text-[14px] leading-[18.62px] text-[#4C5258] transition-colors hover:text-[#171D21] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05]"
                  >
                    {route.from.name} to {route.to.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Band 11: 4-Column Directory — Popular airports & specialized transfers */}
        <section
          aria-labelledby="popular-airports-directory-heading"
          className="bg-[#F2F4F8] py-16 sm:py-20"
          data-destinations-band="airports-specialized"
        >
          <div className="mx-auto max-w-[1200px] px-5">
            <h2
              id="popular-airports-directory-heading"
              className="text-[20px] font-medium leading-[23px] tracking-[-0.25px] text-[#171D21]"
            >
              Popular airports &amp; specialized transfers
            </h2>
            <ul className="mt-6 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
              {AIRPORT_GUIDES.map((airport) => (
                <li key={airport.slug}>
                  <Link
                    href={`/airports/${airport.slug}`}
                    className="block text-[14px] leading-[18.62px] text-[#4C5258] transition-colors hover:text-[#171D21] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05]"
                  >
                    {airport.name} ({airport.iata}) transfers
                  </Link>
                </li>
              ))}
              {SPECIALIZED_TRANSFER_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="block text-[14px] leading-[18.62px] text-[#4C5258] transition-colors hover:text-[#171D21] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              {publishedPackages.slice(0, 8).map((pkg) => (
                <li key={pkg.slug}>
                  <Link
                    href={`/trips/${pkg.slug}`}
                    className="block text-[14px] leading-[18.62px] text-[#4C5258] transition-colors hover:text-[#171D21] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF8A05]"
                  >
                    {pkg.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <PublicFooter />
      </main>
    </BookingFlow>
  );
}
