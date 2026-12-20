import { destinations } from "@/lib/public-content";
import { STAGING_TOUR_GROUPS } from "@/lib/staging-novatrip-tours";

export const CURATED_PACKAGES_CATEGORY_ID = "curated-packages";
export const CURATED_PACKAGES_CATEGORY_LABEL = "Curated Packages";

const PACKAGE_KIND_LABELS: Record<string, string> = {
  half_day: "Half day",
  full_day: "Full day",
  evening: "Evening",
  multi_day: "Multi-day",
};

const KNOWN_DESTINATION_IMAGES = new Set([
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

export type CatalogPackageInput = {
  id: string;
  slug: string;
  city: string;
  name: string;
  kind: string;
  summary: string | null;
  highlights: readonly string[];
  coverImage: string | null;
  prices: Record<string, number>;
};

export type CatalogCategory = {
  id: string;
  label: string;
};

export type CatalogTripItem = {
  id: string;
  slug: string;
  title: string;
  href: string;
  image: string;
  categoryId: string;
  categoryLabel: string;
  destination: string;
  locationLabel: string;
  duration: string;
  durationHours: number | null;
  stopsCount: number | null;
  highlight: string;
  highlights: readonly string[];
  priceAmount: number | null;
  priceThb: string | null;
  priceUnit: string;
  source: "staging" | "package";
  saveKey: string | null;
};

function cityNameFromSlug(slug: string): string {
  const match = destinations.find((d) => d.slug === slug);
  if (match) return match.name;
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

function destinationFromLocation(location: string): string {
  const city = location.split(",")[0]?.trim();
  return city || location.trim();
}

function fallbackPackageImage(citySlug: string): string {
  return KNOWN_DESTINATION_IMAGES.has(citySlug)
    ? `/destinations/${citySlug}.webp`
    : "/destinations/bangkok.webp";
}

function lowestPackagePrice(prices: Record<string, number>): number | null {
  const values = Object.values(prices).filter(
    (n) => typeof n === "number" && Number.isFinite(n) && n > 0,
  );
  return values.length ? Math.min(...values) : null;
}

export function buildAllTripsCatalog({
  packages,
  includeStagingTours,
}: {
  packages: readonly CatalogPackageInput[];
  includeStagingTours: boolean;
}): {
  trips: CatalogTripItem[];
  categories: CatalogCategory[];
} {
  const trips: CatalogTripItem[] = [];
  const categories: CatalogCategory[] = [];
  const seenSlugs = new Set<string>();
  const seenTitles = new Set<string>();

  if (includeStagingTours) {
    for (const group of STAGING_TOUR_GROUPS) {
      categories.push({ id: group.id, label: group.title });
      for (const tour of group.tours) {
        const slugKey = tour.id.toLowerCase();
        const titleKey = tour.title.trim().toLowerCase();
        if (seenSlugs.has(slugKey) || seenTitles.has(titleKey)) continue;
        seenSlugs.add(slugKey);
        seenTitles.add(titleKey);
        trips.push({
          id: tour.id,
          slug: tour.id,
          title: tour.title,
          href: tour.href,
          image: tour.image,
          categoryId: group.id,
          categoryLabel: group.title,
          destination: destinationFromLocation(tour.location),
          locationLabel: tour.location,
          duration: tour.duration,
          durationHours: tour.durationHours,
          stopsCount: tour.stops.length,
          highlight: tour.highlights[0] ?? `Departing from ${tour.departingFrom}`,
          highlights: tour.highlights,
          priceAmount: tour.priceAmount,
          priceThb: tour.priceThb,
          priceUnit: tour.priceUnit,
          source: "staging",
          saveKey: tour.id,
        });
      }
    }
  }

  let addedPackages = 0;
  for (const pkg of packages) {
    const slugKey = pkg.slug.toLowerCase();
    const titleKey = pkg.name.trim().toLowerCase();
    if (seenSlugs.has(slugKey) || seenTitles.has(titleKey)) continue;
    seenSlugs.add(slugKey);
    seenTitles.add(titleKey);
    addedPackages += 1;

    const destination = cityNameFromSlug(pkg.city);
    const minPrice = lowestPackagePrice(pkg.prices);
    const highlights = pkg.highlights.length
      ? pkg.highlights
      : pkg.summary
        ? [pkg.summary]
        : [];

    trips.push({
      id: `pkg-${pkg.id}`,
      slug: pkg.slug,
      title: pkg.name,
      href: `/trips/${pkg.slug}`,
      image: pkg.coverImage || fallbackPackageImage(pkg.city),
      categoryId: CURATED_PACKAGES_CATEGORY_ID,
      categoryLabel: CURATED_PACKAGES_CATEGORY_LABEL,
      destination,
      locationLabel: `${destination}, Thailand`,
      duration: PACKAGE_KIND_LABELS[pkg.kind] ?? "Day trip",
      durationHours: null,
      stopsCount: null,
      highlight:
        highlights[0] ?? "Private car and driver with hotel pickup across Thailand",
      highlights,
      priceAmount: minPrice,
      priceThb: minPrice != null ? minPrice.toLocaleString("en-US") : null,
      priceUnit: "per car",
      source: "package",
      saveKey: null,
    });
  }

  if (addedPackages > 0) {
    categories.push({
      id: CURATED_PACKAGES_CATEGORY_ID,
      label: CURATED_PACKAGES_CATEGORY_LABEL,
    });
  }

  return { trips, categories };
}
