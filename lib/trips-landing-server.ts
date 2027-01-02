// Server-only D1 loader for the /trips landing page.
// Fail-soft so a database outage never 500s or 404s /trips, and zero cookie/session reads
// so edgeTtl("/trips") === 120 stays safe for Cloudflare edge caching.
import { listAttractions, type AttractionView } from "@/lib/attractions";
import { listPackages, type PackageView } from "@/lib/packages";
import {
  CURATED_SIGHTSEEING_STOPS,
  loadPublicSightseeingStops,
} from "@/lib/sightseeing-stops-public";
import {
  buildTripsLandingData,
  type TripsAttractionInput,
  type TripsLandingData,
  type TripsPackageInput,
} from "@/lib/trips-landing";

function toPublicPackage(pkg: PackageView): TripsPackageInput {
  return {
    id: pkg.id,
    slug: pkg.slug,
    city: pkg.city,
    name: pkg.name,
    kind: pkg.kind,
    summary: pkg.summary,
    highlights: pkg.highlights,
    coverImage: pkg.coverImage,
    prices: pkg.prices,
    published: pkg.published,
  };
}

/**
 * Projects ONLY safe public fields for strictly active + published D1 attractions.
 * Internal staff fields (internalNotes, supplierId, phone, verifiedBy, etc.) are never forwarded.
 */
function toPublicAttraction(row: AttractionView): TripsAttractionInput {
  return {
    id: row.id,
    seedKey: row.seedKey,
    name: row.name,
    customerName: row.customerName,
    area: row.area,
    category: row.category,
    shortLine: row.shortLine,
    durationMin: row.durationMin,
    coverImage: row.coverImage,
    published: row.published,
    status: row.status,
  };
}

export async function loadTripsLandingData(): Promise<TripsLandingData> {
  const [packages, attractions, stops] = await Promise.all([
    listPackages({ publishedOnly: true }).catch(() => [] as PackageView[]),
    listAttractions({ includeHidden: false }).catch(() => [] as AttractionView[]),
    loadPublicSightseeingStops().catch(() => [...CURATED_SIGHTSEEING_STOPS]),
  ]);

  const publicPackages = packages.filter((pkg) => pkg.published === true).map(toPublicPackage);
  const publicAttractions = attractions
    .filter((row) => row.status === "active" && row.published === true)
    .map(toPublicAttraction);

  return buildTripsLandingData({
    packages: publicPackages,
    attractions: publicAttractions,
    stops,
  });
}
