import type { DestinationRegion } from "./public-content";
import { TRANSFER_ROUTES, transferBookingUrl, type TransferRoute } from "./transfer-routes";

export type SplitExpandState = "split" | "origin" | "destination";

export function nextSplitExpandState(
  current: SplitExpandState,
  side: "origin" | "destination",
): SplitExpandState {
  return current === side ? "split" : side;
}

export const SHOWCASE_REGIONS = [
  "Popular",
  "Bangkok & Central",
  "East Coast & Islands",
  "Gulf Coast",
  "Andaman Coast",
] as const;

export type ShowcaseRegion = (typeof SHOWCASE_REGIONS)[number];

export const DESTINATION_PHOTO_SLUGS = new Set([
  "ayutthaya",
  "bangkok",
  "chiang-mai",
  "chiang-rai",
  "chonburi",
  "hua-hin",
  "kanchanaburi",
  "khao-yai",
  "koh-chang",
  "koh-kood",
  "krabi",
  "lamphun",
  "pattaya",
  "phang-nga",
  "phuket",
  "rayong",
  "saraburi",
  "surat-thani",
  "trat",
]);

export const DESTINATION_REGION_BY_SLUG: Record<string, DestinationRegion> = {
  bangkok: "Bangkok & Central",
  ayutthaya: "Bangkok & Central",
  kanchanaburi: "Bangkok & Central",
  pattaya: "East Coast & Islands",
  "koh-chang": "East Coast & Islands",
  "koh-kood": "East Coast & Islands",
  "hua-hin": "Gulf Coast",
  phuket: "Andaman Coast",
  krabi: "Andaman Coast",
};

export const DESTINATION_NAME_BY_SLUG: Record<string, string> = {
  bangkok: "Bangkok",
  ayutthaya: "Ayutthaya",
  kanchanaburi: "Kanchanaburi",
  pattaya: "Pattaya",
  "koh-chang": "Koh Chang",
  "koh-kood": "Koh Kood",
  "hua-hin": "Hua Hin",
  phuket: "Phuket",
  krabi: "Krabi",
  chonburi: "Chonburi",
  saraburi: "Saraburi",
  rayong: "Rayong",
  trat: "Trat",
  "khao-yai": "Khao Yai",
  "phang-nga": "Phang-nga",
  "surat-thani": "Surat Thani",
  "chiang-mai": "Chiang Mai",
  "chiang-rai": "Chiang Rai",
  lamphun: "Lamphun",
};

export function destinationPhotoFor(slug: string): string | undefined {
  return DESTINATION_PHOTO_SLUGS.has(slug) ? `/destinations/${slug}.webp` : undefined;
}

export function formatShowcaseDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}min` : `${h}h`;
}

export function formatShowcaseDistance(distanceMeters: number): string {
  const km = Math.round(distanceMeters / 1000);
  const mi = (km * 0.621371).toFixed(1);
  return `${km}km (${mi}mi)`;
}

export type PopularTransferItem = {
  slug: string;
  title: string;
  originSlug: string;
  originName: string;
  originPhoto: string;
  destinationSlug: string;
  destinationName: string;
  destinationPhoto: string;
  durationText: string;
  distanceText: string;
  region: DestinationRegion;
  href: string;
  priceMinor?: number;
};

const FEATURED_TRANSFER_SLUGS = [
  "bangkok-to-pattaya",
  "bangkok-to-hua-hin",
  "bangkok-to-ayutthaya",
  "bangkok-to-kanchanaburi",
  "phuket-airport-to-krabi",
  "bkk-airport-to-pattaya",
  "bkk-airport-to-hua-hin",
  "bkk-airport-to-koh-chang-ferry-pier",
  "pattaya-to-bangkok",
  "hua-hin-to-bangkok",
  "krabi-to-phuket-airport",
  "ayutthaya-to-bangkok",
  "kanchanaburi-to-bangkok",
  "koh-chang-ferry-pier-to-bkk-airport",
  "dmk-airport-to-pattaya",
  "dmk-airport-to-ayutthaya",
] as const;

const ROUTE_BY_SLUG = new Map<string, TransferRoute>(
  TRANSFER_ROUTES.map((route) => [route.slug, route]),
);

export function buildPopularTransferItems(options: {
  pricesMinorBySlug?: Record<string, number>;
  routePagesEnabled?: boolean;
} = {}): PopularTransferItem[] {
  const prices = options.pricesMinorBySlug ?? {};
  const useRoutePages = Boolean(options.routePagesEnabled);

  const items: PopularTransferItem[] = [];
  for (const slug of FEATURED_TRANSFER_SLUGS) {
    const route = ROUTE_BY_SLUG.get(slug);
    if (!route) continue;
    const originPhoto = destinationPhotoFor(route.from.destination);
    const destinationPhoto = destinationPhotoFor(route.to.destination);
    if (!originPhoto || !destinationPhoto || route.from.destination === route.to.destination) {
      continue;
    }
    const region =
      DESTINATION_REGION_BY_SLUG[route.to.destination] ??
      DESTINATION_REGION_BY_SLUG[route.from.destination] ??
      "Bangkok & Central";

    items.push({
      slug: route.slug,
      title: `${route.from.name} to ${route.to.name}`,
      originSlug: route.from.destination,
      originName: DESTINATION_NAME_BY_SLUG[route.from.destination] ?? route.from.name,
      originPhoto,
      destinationSlug: route.to.destination,
      destinationName: DESTINATION_NAME_BY_SLUG[route.to.destination] ?? route.to.name,
      destinationPhoto,
      durationText: formatShowcaseDuration(route.durationMinutes),
      distanceText: formatShowcaseDistance(route.distanceMeters),
      region,
      href: useRoutePages ? `/transfers/${route.slug}` : transferBookingUrl(route),
      ...(prices[route.slug] ? { priceMinor: prices[route.slug] } : {}),
    });
  }
  return items;
}

export function filterTransfersByRegion(
  items: PopularTransferItem[],
  region: ShowcaseRegion,
): PopularTransferItem[] {
  if (region === "Popular") return items;
  return items.filter(
    (item) =>
      item.region === region ||
      DESTINATION_REGION_BY_SLUG[item.originSlug] === region ||
      DESTINATION_REGION_BY_SLUG[item.destinationSlug] === region,
  );
}

export type SightseeingDayTripItem = {
  slug: string;
  title: string;
  originSlug: string;
  originName: string;
  originPhoto: string;
  destinationSlug: string;
  destinationName: string;
  destinationPhoto: string;
  durationText: string;
  groupLabel: string;
  region: DestinationRegion;
  href: string;
  priceThb?: number;
};

type DayTripSeed = {
  slug: string;
  title: string;
  originSlug: string;
  destinationSlug: string;
  durationMinutes: number;
  region: DestinationRegion;
};

const DAY_TRIP_SEEDS: DayTripSeed[] = [
  {
    slug: "bangkok-to-ayutthaya",
    title: "Bangkok to Ayutthaya",
    originSlug: "bangkok",
    destinationSlug: "ayutthaya",
    durationMinutes: 450,
    region: "Bangkok & Central",
  },
  {
    slug: "bangkok-to-kanchanaburi",
    title: "Bangkok to Kanchanaburi",
    originSlug: "bangkok",
    destinationSlug: "kanchanaburi",
    durationMinutes: 600,
    region: "Bangkok & Central",
  },
  {
    slug: "bangkok-to-pattaya",
    title: "Bangkok to Pattaya",
    originSlug: "bangkok",
    destinationSlug: "pattaya",
    durationMinutes: 540,
    region: "East Coast & Islands",
  },
  {
    slug: "phuket-to-krabi",
    title: "Phuket to Krabi",
    originSlug: "phuket",
    destinationSlug: "krabi",
    durationMinutes: 540,
    region: "Andaman Coast",
  },
  {
    slug: "bangkok-to-hua-hin",
    title: "Bangkok to Hua Hin",
    originSlug: "bangkok",
    destinationSlug: "hua-hin",
    durationMinutes: 600,
    region: "Gulf Coast",
  },
  {
    slug: "krabi-to-phuket",
    title: "Krabi to Phuket",
    originSlug: "krabi",
    destinationSlug: "phuket",
    durationMinutes: 540,
    region: "Andaman Coast",
  },
  {
    slug: "pattaya-to-bangkok",
    title: "Pattaya to Bangkok",
    originSlug: "pattaya",
    destinationSlug: "bangkok",
    durationMinutes: 540,
    region: "East Coast & Islands",
  },
  {
    slug: "hua-hin-to-kanchanaburi",
    title: "Hua Hin to Kanchanaburi",
    originSlug: "hua-hin",
    destinationSlug: "kanchanaburi",
    durationMinutes: 570,
    region: "Gulf Coast",
  },
  {
    slug: "ayutthaya-to-kanchanaburi",
    title: "Ayutthaya to Kanchanaburi",
    originSlug: "ayutthaya",
    destinationSlug: "kanchanaburi",
    durationMinutes: 510,
    region: "Bangkok & Central",
  },
  {
    slug: "kanchanaburi-to-ayutthaya",
    title: "Kanchanaburi to Ayutthaya",
    originSlug: "kanchanaburi",
    destinationSlug: "ayutthaya",
    durationMinutes: 510,
    region: "Bangkok & Central",
  },
  {
    slug: "pattaya-to-ayutthaya",
    title: "Pattaya to Ayutthaya",
    originSlug: "pattaya",
    destinationSlug: "ayutthaya",
    durationMinutes: 600,
    region: "East Coast & Islands",
  },
  {
    slug: "koh-chang-to-pattaya",
    title: "Koh Chang to Pattaya",
    originSlug: "koh-chang",
    destinationSlug: "pattaya",
    durationMinutes: 570,
    region: "East Coast & Islands",
  },
  {
    slug: "koh-kood-to-pattaya",
    title: "Koh Kood Pier to Pattaya",
    originSlug: "koh-kood",
    destinationSlug: "pattaya",
    durationMinutes: 600,
    region: "East Coast & Islands",
  },
  {
    slug: "hua-hin-to-bangkok",
    title: "Hua Hin to Bangkok",
    originSlug: "hua-hin",
    destinationSlug: "bangkok",
    durationMinutes: 570,
    region: "Gulf Coast",
  },
];

export type PublishedDayTripPackage = {
  slug: string;
  city: string;
  name: string;
  fromPriceThb?: number | null;
};

export function buildSightseeingDayTrips(options: {
  publishedPackages?: PublishedDayTripPackage[];
} = {}): SightseeingDayTripItem[] {
  const pkgList = options.publishedPackages ?? [];
  return DAY_TRIP_SEEDS.map((seed) => {
    const originName = DESTINATION_NAME_BY_SLUG[seed.originSlug] ?? seed.originSlug;
    const destinationName = DESTINATION_NAME_BY_SLUG[seed.destinationSlug] ?? seed.destinationSlug;
    const matchedPkg = pkgList.find(
      (pkg) =>
        pkg.slug === seed.slug ||
        (pkg.city === seed.originSlug &&
          pkg.name.toLowerCase().includes(destinationName.toLowerCase())),
    );
    const searchHref =
      "/?" +
      new URLSearchParams({
        rebook: "again",
        pickup: originName,
        dropoff: destinationName,
      }).toString() +
      "#booking-search";

    return {
      slug: seed.slug,
      title: seed.title,
      originSlug: seed.originSlug,
      originName,
      originPhoto: destinationPhotoFor(seed.originSlug) ?? `/destinations/${seed.originSlug}.webp`,
      destinationSlug: seed.destinationSlug,
      destinationName,
      destinationPhoto:
        destinationPhotoFor(seed.destinationSlug) ?? `/destinations/${seed.destinationSlug}.webp`,
      durationText: formatShowcaseDuration(seed.durationMinutes),
      groupLabel: "Private group",
      region: seed.region,
      href: matchedPkg ? `/trips/${matchedPkg.slug}` : searchHref,
      ...(matchedPkg?.fromPriceThb && matchedPkg.fromPriceThb > 0
        ? { priceThb: matchedPkg.fromPriceThb }
        : {}),
    };
  });
}

export function filterDayTripsByRegion(
  items: SightseeingDayTripItem[],
  region: ShowcaseRegion,
): SightseeingDayTripItem[] {
  if (region === "Popular") return items;
  return items.filter(
    (item) =>
      item.region === region ||
      DESTINATION_REGION_BY_SLUG[item.originSlug] === region ||
      DESTINATION_REGION_BY_SLUG[item.destinationSlug] === region,
  );
}

export function dayTripsForCity(
  items: SightseeingDayTripItem[],
  citySlug: string,
): SightseeingDayTripItem[] {
  const fromCity = items.filter((item) => item.originSlug === citySlug);
  const toCity = items.filter(
    (item) => item.destinationSlug === citySlug && item.originSlug !== citySlug,
  );
  const rest = items.filter(
    (item) => item.originSlug !== citySlug && item.destinationSlug !== citySlug,
  );
  return [...fromCity, ...toCity, ...rest];
}
