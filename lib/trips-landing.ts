// Pure view-model builder for the /trips landing page.
// Zero cloudflare:workers, D1, or server-only imports so unit tests import it directly.
import {
  buildSightseeingDayTrips,
  DESTINATION_NAME_BY_SLUG,
  destinationPhotoFor,
  type PublishedDayTripPackage,
} from "@/lib/popular-showcase";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";
import { AIRPORT_GUIDES } from "@/lib/seo-landing-data";
import {
  CURATED_SIGHTSEEING_STOPS,
  type PublicSightseeingStop,
} from "@/lib/sightseeing-stops-public";

export type TripsPackageKind = "half_day" | "full_day" | "evening" | "multi_day";

export type TripsPackageInput = {
  id?: string;
  slug: string;
  city: string;
  name: string;
  kind: TripsPackageKind | string;
  summary?: string | null;
  highlights?: readonly string[];
  coverImage?: string | null;
  prices?: Record<string, number> | null;
  published?: boolean;
};

export type TripsAttractionInput = {
  id?: string;
  seedKey?: string | null;
  name: string;
  customerName?: string | null;
  area?: string | null;
  category?: string | null;
  shortLine?: string | null;
  durationMin?: number | null;
  coverImage?: string | null;
  published: boolean;
  status: string;
};

export type TripsDestinationCard = {
  slug: string;
  name: string;
  region: string;
  image: string;
  href: string;
  packageCount: number;
};

export type TripsAttractionCard = {
  slug: string;
  name: string;
  subtitle: string;
  area: string;
  image: string;
  href: string;
  stopFeeThb?: number;
  source: "stop" | "attraction";
};

export type TripsExperienceCard = {
  id: string;
  slug: string;
  eyebrow: string;
  title: string;
  meta: string;
  proofLabel: string;
  image: string;
  href: string;
  fromPriceThb: number | null;
  isOriginal: boolean;
  badge: string | null;
  city: string;
  source: "package" | "stop" | "day_trip" | "service";
};

export type TripsWhyBookPillar = {
  id: "private-cars" | "clear-fares" | "flexible-plans";
  title: string;
  description: string;
};

export type TripsDirectoryItem = {
  name: string;
  meta: string;
  href: string;
};

export type TripsCategoryLink = {
  label: string;
  href: string;
};

export type TripsDirectoryData = {
  attractions: TripsDirectoryItem[];
  destinations: TripsDirectoryItem[];
  categories: TripsCategoryLink[];
};

export type TripsSearchEntry = {
  title: string;
  subtitle: string;
  city: string;
  kind: "trip" | "destination" | "stop" | "attraction";
  href: string;
  keywords: string[];
};

export type TripsLandingData = {
  destinations: TripsDestinationCard[];
  attractions: TripsAttractionCard[];
  guidebookTrips: TripsExperienceCard[];
  adventureTrips: TripsExperienceCard[];
  whyBook: TripsWhyBookPillar[];
  directory: TripsDirectoryData;
  searchIndex: TripsSearchEntry[];
  publishedPackageCount: number;
};

export type BuildTripsLandingInput = {
  packages?: readonly TripsPackageInput[];
  attractions?: readonly TripsAttractionInput[];
  stops?: readonly PublicSightseeingStop[];
};

const DEFAULT_FALLBACK_IMAGE = "/destinations/bangkok.webp";

const ALLOWED_IMAGE_EXACT_HOSTS = new Set([
  "upload.wikimedia.org",
  "maps.googleapis.com",
  "maps.gstatic.com",
  "tile.openstreetmap.org",
]);

const KIND_LABELS: Record<string, string> = {
  half_day: "Half day",
  full_day: "Full day",
  evening: "Evening",
  multi_day: "Multi-day",
};

const CATEGORY_LABELS: Record<string, string> = {
  temple: "Temple",
  sight: "Landmark",
  market: "Market",
  nature: "Nature",
  viewpoint: "Viewpoint",
  museum: "Museum",
  beach: "Beach",
  animal: "Wildlife",
  "theme-park": "Theme park",
  show: "Cultural show",
  shopping: "Shopping",
  activity: "Activity",
  "hidden-gem": "Hidden gem",
  restaurant: "Dining",
  cafe: "Cafe",
  nightlife: "Nightlife",
};

const DESTINATION_PAGE_SLUGS = new Set([
  "bangkok",
  "phuket",
  "pattaya",
  "ayutthaya",
  "krabi",
  "hua-hin",
  "kanchanaburi",
  "koh-chang",
  "koh-kood",
]);

const SIGNATURE_ORIGINAL_STOP_SLUGS = new Set([
  "maeklong-railway-market",
  "damnoen-saduak-floating-market",
  "ancient-city-muang-boran",
  "sanctuary-of-truth-pattaya",
  "wat-mahathat-ayutthaya",
]);

function isAllowedRelativePath(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  if (/[\s\\<>]/.test(value) || value.includes("..")) return false;
  return true;
}

/**
 * Enforces strict CSP `img-src` compliance matching `worker/index.ts`.
 * Allows only safe relative paths (`/destinations/...`) or HTTPS URLs on allowlisted hosts.
 * Rejects `javascript:`, `data:`, `blob:`, `http:`, `//`, GetYourGuide CDN, and unapproved hosts.
 */
export function safeTripsImageUrl(
  url: string | null | undefined,
  fallback: string = DEFAULT_FALLBACK_IMAGE,
): string {
  const safeFallback = isAllowedRelativePath(fallback.trim())
    ? fallback.trim()
    : DEFAULT_FALLBACK_IMAGE;
  if (typeof url !== "string") return safeFallback;
  const trimmed = url.trim();
  if (!trimmed) return safeFallback;
  if (trimmed.startsWith("/")) {
    return isAllowedRelativePath(trimmed) ? trimmed : safeFallback;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return safeFallback;
    if (parsed.username || parsed.password) return safeFallback;
    const host = parsed.hostname.toLowerCase();
    const allowed =
      ALLOWED_IMAGE_EXACT_HOSTS.has(host) ||
      (host.endsWith(".googleusercontent.com") && host.length > ".googleusercontent.com".length);
    return allowed ? parsed.toString() : safeFallback;
  } catch {
    return safeFallback;
  }
}

function safeSlug(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || !/^[a-z0-9-]{2,80}$/.test(trimmed)) return null;
  return trimmed;
}

function normalizeName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 64) || "thailand"
  );
}

function bookingSearchHref(pickup: string, dropoff: string): string {
  const params = new URLSearchParams({
    rebook: "again",
    pickup: pickup.trim(),
    dropoff: dropoff.trim(),
  });
  return `/?${params.toString()}#booking-search`;
}

function citySlugFromArea(area: string | null | undefined): string {
  const key = (area ?? "").trim().toLowerCase();
  if (!key) return "bangkok";
  if (key.includes("bangkok") || key.includes("samut prakan")) return "bangkok";
  if (key.includes("phuket")) return "phuket";
  if (key.includes("pattaya") || key.includes("chonburi") || key.includes("sattahip")) return "pattaya";
  if (key.includes("ayutthaya")) return "ayutthaya";
  if (key.includes("krabi") || key.includes("ao nang")) return "krabi";
  if (key.includes("hua hin") || key.includes("samut songkhram")) return "hua-hin";
  if (key.includes("kanchanaburi") || key.includes("ratchaburi")) return "kanchanaburi";
  if (key.includes("koh chang") || key.includes("trat")) return "koh-chang";
  if (key.includes("koh kood")) return "koh-kood";
  if (key.includes("chiang mai")) return "chiang-mai";
  if (key.includes("khao yai")) return "khao-yai";
  if (key.includes("rayong")) return "rayong";
  if (key.includes("phang nga") || key.includes("khao lak")) return "phang-nga";
  if (key.includes("samui") || key.includes("surat thani")) return "surat-thani";
  return slugify(key);
}

function cityLabelForSlug(slug: string): string {
  if (DESTINATION_NAME_BY_SLUG[slug]) return DESTINATION_NAME_BY_SLUG[slug];
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

function formatThb(amount: number): string {
  return `฿${Math.round(amount).toLocaleString("en-US")}`;
}

function lowestPositivePrice(prices: Record<string, number> | null | undefined): number | null {
  if (!prices || typeof prices !== "object") return null;
  const values = Object.values(prices).filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0,
  );
  return values.length > 0 ? Math.min(...values) : null;
}

function shortProvince(province: string): string {
  return province.replace(/\s*\([^)]*\)\s*/g, "").trim() || "Thailand";
}

function categoryLabel(raw: string | null | undefined): string {
  const key = (raw ?? "").trim().toLowerCase();
  return CATEGORY_LABELS[key] ?? "Attraction";
}

type DestinationSeed = {
  slug: string;
  name: string;
  region: string;
  image: string;
  href: string;
};

const TOP_DESTINATION_SEEDS: readonly DestinationSeed[] = [
  { slug: "bangkok", name: "Bangkok", region: "Bangkok & Central", image: "/destinations/bangkok.webp", href: "/destinations/bangkok" },
  { slug: "phuket", name: "Phuket", region: "Andaman Coast", image: "/destinations/phuket.webp", href: "/destinations/phuket" },
  { slug: "pattaya", name: "Pattaya", region: "East Coast & Islands", image: "/destinations/pattaya.webp", href: "/destinations/pattaya" },
  { slug: "ayutthaya", name: "Ayutthaya", region: "Bangkok & Central", image: "/destinations/ayutthaya.webp", href: "/destinations/ayutthaya" },
  { slug: "krabi", name: "Krabi", region: "Andaman Coast", image: "/destinations/krabi.webp", href: "/destinations/krabi" },
  { slug: "hua-hin", name: "Hua Hin", region: "Gulf Coast", image: "/destinations/hua-hin.webp", href: "/destinations/hua-hin" },
  { slug: "kanchanaburi", name: "Kanchanaburi", region: "Bangkok & Central", image: "/destinations/kanchanaburi.webp", href: "/destinations/kanchanaburi" },
  { slug: "koh-chang", name: "Koh Chang", region: "East Coast & Islands", image: "/destinations/koh-chang.webp", href: "/destinations/koh-chang" },
  { slug: "koh-kood", name: "Koh Kood", region: "East Coast & Islands", image: "/destinations/koh-kood.webp", href: "/destinations/koh-kood" },
  {
    slug: "chiang-mai",
    name: "Chiang Mai",
    region: "Northern Thailand",
    image: "/destinations/chiang-mai.webp",
    href: bookingSearchHref("Chiang Mai Airport", "Chiang Mai"),
  },
  {
    slug: "khao-yai",
    name: "Khao Yai",
    region: "Northeast & Highlands",
    image: "/destinations/khao-yai.webp",
    href: bookingSearchHref("Bangkok", "Khao Yai"),
  },
  {
    slug: "rayong",
    name: "Rayong",
    region: "East Coast & Islands",
    image: "/destinations/rayong.webp",
    href: bookingSearchHref("Bangkok", "Rayong"),
  },
];

type DirectoryLandmarkSeed = {
  name: string;
  citySlug: string;
  cityName: string;
  typeLabel: string;
};

const DIRECTORY_LANDMARK_SEEDS: readonly DirectoryLandmarkSeed[] = [
  { name: "The Grand Palace", citySlug: "bangkok", cityName: "Bangkok", typeLabel: "Royal palace" },
  { name: "Wat Arun (Temple of Dawn)", citySlug: "bangkok", cityName: "Bangkok", typeLabel: "Temple" },
  { name: "Wat Pho (Reclining Buddha)", citySlug: "bangkok", cityName: "Bangkok", typeLabel: "Temple" },
  { name: "Wat Chaiwatthanaram", citySlug: "ayutthaya", cityName: "Ayutthaya", typeLabel: "Temple ruins" },
  { name: "Bang Pa-In Royal Palace", citySlug: "ayutthaya", cityName: "Ayutthaya", typeLabel: "Royal palace" },
  { name: "Bridge Over the River Kwai", citySlug: "kanchanaburi", cityName: "Kanchanaburi", typeLabel: "WWII landmark" },
  { name: "Erawan National Park & Waterfalls", citySlug: "kanchanaburi", cityName: "Kanchanaburi", typeLabel: "Waterfall" },
  { name: "Wat Phra That Doi Suthep", citySlug: "chiang-mai", cityName: "Chiang Mai", typeLabel: "Mountain temple" },
  { name: "Doi Inthanon National Park", citySlug: "chiang-mai", cityName: "Chiang Mai", typeLabel: "National park" },
  { name: "Tiger Cave Temple (Wat Tham Sua)", citySlug: "krabi", cityName: "Krabi", typeLabel: "Hilltop temple" },
  { name: "Emerald Pool (Sa Morakot)", citySlug: "krabi", cityName: "Krabi", typeLabel: "Rainforest lagoon" },
  { name: "Promthep Cape", citySlug: "phuket", cityName: "Phuket", typeLabel: "Sunset viewpoint" },
  { name: "Phuket Old Town (Thalang Road)", citySlug: "phuket", cityName: "Phuket", typeLabel: "Heritage district" },
  { name: "Hua Hin Railway Station", citySlug: "hua-hin", cityName: "Hua Hin", typeLabel: "Historic station" },
  { name: "Khao Yai National Park", citySlug: "khao-yai", cityName: "Khao Yai", typeLabel: "UNESCO park" },
  { name: "Amphawa Floating Market", citySlug: "hua-hin", cityName: "Samut Songkhram", typeLabel: "Canal market" },
];

const DIRECTORY_AIRPORT_HUB_SLUGS = new Set(["bkk", "dmk", "hkt", "kbv", "cnx", "utp"]);

const DIRECTORY_CATEGORY_LINKS: readonly TripsCategoryLink[] = [
  { label: "Bangkok temples & royal palaces", href: "/destinations/bangkok" },
  { label: "Floating & railway markets", href: "/stops/maeklong-railway-market" },
  { label: "Ayutthaya UNESCO temple ruins", href: "/destinations/ayutthaya" },
  { label: "Pattaya gardens & family parks", href: "/destinations/pattaya" },
  { label: "Phuket viewpoints & Old Town", href: "/destinations/phuket" },
  { label: "Krabi karst cliffs & boat piers", href: "/destinations/krabi" },
  { label: "Kanchanaburi waterfalls & WWII history", href: "/destinations/kanchanaburi" },
  { label: "Khao Yai vineyards & national park", href: "/trips?q=Khao+Yai" },
  { label: "Hua Hin coastal palaces & markets", href: "/destinations/hua-hin" },
  { label: "En-route transfer sightseeing stops", href: "/stops" },
  { label: "Hourly private driver by city", href: "/hourly-driver" },
  { label: "Airport-to-hotel day trips", href: "/airports" },
  { label: "Island ferry pier transfers", href: "/island-ferry-transfers" },
  { label: "Cruise port shore transfers", href: "/cruise-port-transfers" },
  { label: "Golf course private transfers", href: "/golf-transfers" },
  { label: "Multi-city Thailand journeys", href: "/long-journeys" },
  { label: "Private family minivan trips", href: "/fleet" },
  { label: "Chiang Mai mountain temples", href: "/trips?q=Chiang+Mai" },
];

const WHY_BOOK_PILLARS: readonly TripsWhyBookPillar[] = [
  {
    id: "private-cars",
    title: "Private cars built for Thailand trips",
    description:
      "Explore temples, markets, and coastlines at your own pace with a dedicated local driver and locked luggage space.",
  },
  {
    id: "clear-fares",
    title: "Clear THB fares before you go",
    description:
      "Fixed per-vehicle rates in Thai baht with upfront toll rules, confirmed capacity limits, and zero hidden meter fees.",
  },
  {
    id: "flexible-plans",
    title: "Plans change, and that's okay",
    description: `Free full refund more than ${FULL_REFUND_HOURS} hours before pickup, flexible stop timing, and real human support on WhatsApp.`,
  },
];

function packageToExperienceCard(
  pkg: TripsPackageInput,
  options: { isOriginal: boolean; badge: string | null },
): TripsExperienceCard | null {
  const slug = safeSlug(pkg.slug);
  const title = pkg.name?.trim();
  if (!slug || !title) return null;
  const citySlug = citySlugFromArea(pkg.city);
  const cityLabel = cityLabelForSlug(citySlug);
  const fallbackPhoto = destinationPhotoFor(citySlug) ?? DEFAULT_FALLBACK_IMAGE;
  const kindLabel = KIND_LABELS[pkg.kind] ?? "Private day trip";

  return {
    id: `pkg:${slug}`,
    slug,
    eyebrow: cityLabel.toUpperCase(),
    title,
    meta: `${kindLabel} • Private car • Hotel pickup`,
    proofLabel: "Private car",
    image: safeTripsImageUrl(pkg.coverImage, fallbackPhoto),
    href: `/trips/${slug}`,
    fromPriceThb: lowestPositivePrice(pkg.prices),
    isOriginal: options.isOriginal,
    badge: options.badge,
    city: cityLabel,
    source: "package",
  };
}

function stopToExperienceCard(stop: PublicSightseeingStop): TripsExperienceCard | null {
  const slug = safeSlug(stop.slug);
  const title = stop.name?.trim();
  if (!slug || !title) return null;
  const province = shortProvince(stop.province);
  const fallbackPhoto = destinationPhotoFor(citySlugFromArea(stop.province)) ?? DEFAULT_FALLBACK_IMAGE;

  return {
    id: `stop:${slug}`,
    slug,
    eyebrow: province.toUpperCase(),
    title,
    meta: `${stop.recommendedDurationLabel} stop • Driver waits with luggage`,
    proofLabel: "Fixed stop fee",
    image: safeTripsImageUrl(stop.heroImage, fallbackPhoto),
    href: `/stops/${slug}`,
    fromPriceThb: stop.extraStopFeeThb > 0 ? stop.extraStopFeeThb : null,
    isOriginal: SIGNATURE_ORIGINAL_STOP_SLUGS.has(slug),
    badge: null,
    city: province,
    source: "stop",
  };
}

/**
 * Pure builder for the `/trips` landing page view model.
 * Defense-in-depth: filters out unpublished/hidden packages and attractions, strips all non-public fields,
 * enforces CSP-safe image URLs, and populates authentic Thailand sections even when D1 packages are empty.
 */
export function buildTripsLandingData(input: BuildTripsLandingInput = {}): TripsLandingData {
  const livePackages = (input.packages ?? []).filter(
    (pkg) => pkg.published !== false && Boolean(safeSlug(pkg.slug)) && Boolean(pkg.name?.trim()),
  );

  // Defense-in-depth: only strictly active + published D1 attractions ever enter the public view model.
  const publicAttractions = (input.attractions ?? []).filter(
    (row) => row.published === true && row.status === "active" && Boolean((row.customerName || row.name)?.trim()),
  );

  const publicStops = (input.stops && input.stops.length > 0 ? input.stops : CURATED_SIGHTSEEING_STOPS).filter(
    (stop) => Boolean(safeSlug(stop.slug)) && Boolean(stop.name?.trim()),
  );

  // Count live packages per city slug for authentic destination metadata.
  const packageCountByCity = new Map<string, number>();
  for (const pkg of livePackages) {
    const slug = citySlugFromArea(pkg.city);
    packageCountByCity.set(slug, (packageCountByCity.get(slug) ?? 0) + 1);
  }

  // Section 2: 12 Thailand destination cards
  const destinations: TripsDestinationCard[] = TOP_DESTINATION_SEEDS.map((seed) => ({
    slug: seed.slug,
    name: seed.name,
    region: seed.region,
    image: safeTripsImageUrl(seed.image, DEFAULT_FALLBACK_IMAGE),
    href: seed.href,
    packageCount: packageCountByCity.get(seed.slug) ?? 0,
  }));

  // Section 3: Attractions you can't miss (curated/merged stops + published active D1 attractions with safe coverImage)
  const attractions: TripsAttractionCard[] = [];
  const seenSeedKeys = new Set<string>();
  const seenAttractionNames = new Set<string>();

  for (const stop of publicStops) {
    const slug = safeSlug(stop.slug);
    if (!slug) continue;
    const norm = normalizeName(stop.name);
    if (seenAttractionNames.has(norm)) continue;
    seenAttractionNames.add(norm);
    seenSeedKeys.add(slug);
    for (const key of stop.seedKeys) {
      if (key.trim()) seenSeedKeys.add(key.trim().toLowerCase());
    }
    const province = shortProvince(stop.province);
    const subtitle =
      stop.extraStopFeeThb > 0
        ? `${province} · From ${formatThb(stop.extraStopFeeThb)} stop`
        : `${province} · ${stop.recommendedDurationLabel} stop`;
    attractions.push({
      slug,
      name: stop.name.trim(),
      subtitle,
      area: province,
      image: safeTripsImageUrl(stop.heroImage, DEFAULT_FALLBACK_IMAGE),
      href: `/stops/${slug}`,
      ...(stop.extraStopFeeThb > 0 ? { stopFeeThb: stop.extraStopFeeThb } : {}),
      source: "stop",
    });
  }

  for (const row of publicAttractions) {
    const displayName = (row.customerName?.trim() || row.name.trim());
    const norm = normalizeName(displayName);
    const seedKey = row.seedKey?.trim().toLowerCase() || "";
    if (!norm || seenAttractionNames.has(norm) || (seedKey && seenSeedKeys.has(seedKey))) {
      continue;
    }
    const rawCover = row.coverImage?.trim() ?? "";
    const safeCover = rawCover ? safeTripsImageUrl(rawCover, "/__invalid__") : "/__invalid__";
    if (safeCover === "/__invalid__") continue;

    seenAttractionNames.add(norm);
    if (seedKey) seenSeedKeys.add(seedKey);

    const areaLabel = row.area?.trim() || "Thailand";
    const citySlug = citySlugFromArea(areaLabel);
    const pickupName = cityLabelForSlug(citySlug);
    const href = bookingSearchHref(pickupName, displayName);

    attractions.push({
      slug: slugify(displayName),
      name: displayName,
      subtitle: `${areaLabel} · ${categoryLabel(row.category)}`,
      area: areaLabel,
      image: safeCover,
      href,
      source: "attraction",
    });
  }

  // Section 4: Go beyond the guidebook (8–10 cards)
  const guidebookTrips: TripsExperienceCard[] = [];
  const usedPackageSlugs = new Set<string>();
  const usedGuidebookHrefs = new Set<string>();

  const guidebookCandidates = livePackages.filter(
    (pkg) => pkg.kind === "half_day" || pkg.kind === "evening",
  );
  const initialGuidebookPackages =
    guidebookCandidates.length > 0
      ? guidebookCandidates
      : livePackages.slice(0, Math.min(4, Math.ceil(livePackages.length / 2)));

  for (const pkg of initialGuidebookPackages) {
    if (guidebookTrips.length >= 10) break;
    const card = packageToExperienceCard(pkg, { isOriginal: true, badge: null });
    if (!card || usedGuidebookHrefs.has(card.href)) continue;
    usedPackageSlugs.add(card.slug);
    usedGuidebookHrefs.add(card.href);
    guidebookTrips.push(card);
  }

  for (const stop of publicStops) {
    if (guidebookTrips.length >= 8) break;
    const card = stopToExperienceCard(stop);
    if (!card || usedGuidebookHrefs.has(card.href)) continue;
    usedGuidebookHrefs.add(card.href);
    guidebookTrips.push(card);
  }

  if (guidebookTrips.length < 8) {
    const hourlyHref = "/hourly-driver";
    if (!usedGuidebookHrefs.has(hourlyHref)) {
      usedGuidebookHrefs.add(hourlyHref);
      guidebookTrips.push({
        id: "service:hourly-cultural-loop",
        slug: "hourly-driver",
        eyebrow: "BANGKOK & CITIES",
        title: "Custom Private Cultural Loop with Hourly Driver",
        meta: "4h – 10h • Private car • Flexible stops",
        proofLabel: "Flexible route",
        image: "/destinations/bangkok.webp",
        href: hourlyHref,
        fromPriceThb: null,
        isOriginal: true,
        badge: null,
        city: "Bangkok",
        source: "service",
      });
    }
  }

  // Section 5: Adventures to plan your trip around (8–10 cards)
  const adventureTrips: TripsExperienceCard[] = [];
  const usedAdventureHrefs = new Set<string>();

  const remainingPackages = [
    ...livePackages.filter(
      (pkg) =>
        !usedPackageSlugs.has(safeSlug(pkg.slug) ?? "") &&
        (pkg.kind === "full_day" || pkg.kind === "multi_day"),
    ),
    ...livePackages.filter(
      (pkg) =>
        !usedPackageSlugs.has(safeSlug(pkg.slug) ?? "") &&
        pkg.kind !== "full_day" &&
        pkg.kind !== "multi_day",
    ),
  ];

  for (const pkg of remainingPackages) {
    if (adventureTrips.length >= 10) break;
    const badge = pkg.kind === "multi_day" ? "Multi-day trip" : "Full-day trip";
    const card = packageToExperienceCard(pkg, { isOriginal: false, badge });
    if (!card || usedAdventureHrefs.has(card.href)) continue;
    usedPackageSlugs.add(card.slug);
    usedAdventureHrefs.add(card.href);
    adventureTrips.push(card);
  }

  const publishedForShowcase: PublishedDayTripPackage[] = livePackages.map((pkg) => ({
    slug: safeSlug(pkg.slug) ?? pkg.slug,
    city: citySlugFromArea(pkg.city),
    name: pkg.name.trim(),
    fromPriceThb: lowestPositivePrice(pkg.prices),
  }));

  const curatedDayTrips = buildSightseeingDayTrips({ publishedPackages: publishedForShowcase });
  let curatedIndex = 0;
  for (const item of curatedDayTrips) {
    if (adventureTrips.length >= 10) break;
    if (usedAdventureHrefs.has(item.href) || usedGuidebookHrefs.has(item.href)) continue;
    usedAdventureHrefs.add(item.href);
    adventureTrips.push({
      id: `daytrip:${item.slug}`,
      slug: item.slug,
      eyebrow: `FROM ${item.originName.toUpperCase()}`,
      title: `${item.title} Private Day Trip`,
      meta: `${item.durationText} • ${item.groupLabel} • Hotel pickup`,
      proofLabel: "Hotel pickup",
      image: safeTripsImageUrl(item.destinationPhoto, DEFAULT_FALLBACK_IMAGE),
      href: item.href,
      fromPriceThb: typeof item.priceThb === "number" && item.priceThb > 0 ? item.priceThb : null,
      isOriginal: false,
      badge: curatedIndex < 4 ? "Popular route" : "Private group",
      city: item.originName,
      source: "day_trip",
    });
    curatedIndex += 1;
  }

  // Section 7: Split Non-Tabbed Directory (ONLY attractions, destinations, categories — ZERO countries)
  const directoryAttractions: TripsDirectoryItem[] = [];
  const seenDirAttractionNames = new Set<string>();

  for (const stop of publicStops) {
    const slug = safeSlug(stop.slug);
    if (!slug) continue;
    const norm = normalizeName(stop.name);
    if (seenDirAttractionNames.has(norm)) continue;
    seenDirAttractionNames.add(norm);
    const province = shortProvince(stop.province);
    directoryAttractions.push({
      name: stop.name.trim(),
      meta:
        stop.extraStopFeeThb > 0
          ? `${province} · From ${formatThb(stop.extraStopFeeThb)}`
          : `${province} · En-route stop`,
      href: `/stops/${slug}`,
    });
  }

  for (const landmark of DIRECTORY_LANDMARK_SEEDS) {
    if (directoryAttractions.length >= 24) break;
    const norm = normalizeName(landmark.name);
    if (seenDirAttractionNames.has(norm)) continue;
    seenDirAttractionNames.add(norm);

    const coreLandmark = normalizeName(
      landmark.name.replace(/\s*\([^)]*\)\s*/g, "").replace(/^the\s+/i, ""),
    );
    const matchedPkg = livePackages.find(
      (pkg) =>
        citySlugFromArea(pkg.city) === landmark.citySlug &&
        coreLandmark.length > 0 &&
        (normalizeName(pkg.name).includes(coreLandmark) ||
          (pkg.highlights ?? []).some((h) => normalizeName(h).includes(coreLandmark))),
    );
    const matchedSlug = matchedPkg ? safeSlug(matchedPkg.slug) : null;
    const href = matchedSlug
      ? `/trips/${matchedSlug}`
      : DESTINATION_PAGE_SLUGS.has(landmark.citySlug)
        ? `/destinations/${landmark.citySlug}`
        : bookingSearchHref(landmark.cityName, landmark.name);

    directoryAttractions.push({
      name: landmark.name,
      meta: `${landmark.cityName} · ${landmark.typeLabel}`,
      href,
    });
  }

  const directoryDestinations: TripsDirectoryItem[] = [
    ...destinations.map((dest) => ({
      name: dest.name,
      meta:
        dest.packageCount > 0
          ? `${dest.packageCount} private ${dest.packageCount === 1 ? "trip" : "trips"}`
          : dest.region,
      href: dest.href,
    })),
    ...AIRPORT_GUIDES.filter((airport) => DIRECTORY_AIRPORT_HUB_SLUGS.has(airport.slug)).map((airport) => ({
      name: `${airport.name} (${airport.iata})`,
      meta: "Airport transfers & trips",
      href: `/airports/${airport.slug}`,
    })),
  ];

  const directory: TripsDirectoryData = {
    attractions: directoryAttractions,
    destinations: directoryDestinations,
    categories: DIRECTORY_CATEGORY_LINKS.map((cat) => ({ ...cat })),
  };

  // Client search index (strictly public fields — zero internal IDs, emails, phones, notes, or staff fields)
  const searchIndex: TripsSearchEntry[] = [];
  const seenSearchKeys = new Set<string>();

  const pushSearch = (entry: TripsSearchEntry) => {
    const key = `${entry.kind}:${normalizeName(entry.title)}`;
    if (!entry.title.trim() || seenSearchKeys.has(key)) return;
    seenSearchKeys.add(key);
    searchIndex.push(entry);
  };

  for (const pkg of livePackages) {
    const slug = safeSlug(pkg.slug);
    const title = pkg.name?.trim();
    if (!slug || !title) continue;
    const city = cityLabelForSlug(citySlugFromArea(pkg.city));
    const price = lowestPositivePrice(pkg.prices);
    pushSearch({
      title,
      subtitle: price ? `${city} · From ${formatThb(price)}` : `${city} · Private day trip`,
      city,
      kind: "trip",
      href: `/trips/${slug}`,
      keywords: [city, KIND_LABELS[pkg.kind] ?? "day trip", ...(pkg.highlights ?? []).slice(0, 4)],
    });
  }

  for (const dest of destinations) {
    pushSearch({
      title: dest.name,
      subtitle:
        dest.packageCount > 0
          ? `${dest.region} · ${dest.packageCount} private ${dest.packageCount === 1 ? "trip" : "trips"}`
          : dest.region,
      city: dest.name,
      kind: "destination",
      href: dest.href,
      keywords: [dest.name, dest.region, "thailand", "private transfer", "day trip"],
    });
  }

  const stopSeedKeys = new Set<string>();
  for (const stop of publicStops) {
    const slug = safeSlug(stop.slug);
    if (!slug) continue;
    stopSeedKeys.add(slug);
    for (const key of stop.seedKeys) {
      if (key.trim()) stopSeedKeys.add(key.trim().toLowerCase());
    }
    const province = shortProvince(stop.province);
    pushSearch({
      title: stop.name.trim(),
      subtitle:
        stop.extraStopFeeThb > 0
          ? `${province} · From ${formatThb(stop.extraStopFeeThb)} stop`
          : `${province} · Sightseeing stop`,
      city: province,
      kind: "stop",
      href: `/stops/${slug}`,
      keywords: [province, stop.region, "sightseeing stop", "en-route"],
    });
  }

  for (const row of publicAttractions) {
    const seedKey = row.seedKey?.trim().toLowerCase() || "";
    if (seedKey && stopSeedKeys.has(seedKey)) continue;
    const title = row.customerName?.trim() || row.name.trim();
    const areaLabel = row.area?.trim() || "Thailand";
    const city = cityLabelForSlug(citySlugFromArea(areaLabel));
    pushSearch({
      title,
      subtitle: row.shortLine?.trim() || `${areaLabel} · ${categoryLabel(row.category)}`,
      city,
      kind: "attraction",
      href: bookingSearchHref(city, title),
      keywords: [areaLabel, city, categoryLabel(row.category)],
    });
  }

  return {
    destinations,
    attractions,
    guidebookTrips,
    adventureTrips,
    whyBook: WHY_BOOK_PILLARS.map((pillar) => ({ ...pillar })),
    directory,
    searchIndex,
    publishedPackageCount: livePackages.length,
  };
}
