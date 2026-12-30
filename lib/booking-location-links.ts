import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { fareQuotes } from "@/db/schema";

export type MapsPlaceUrlInput = {
  lat?: number | null;
  lng?: number | null;
  placeId?: string | null;
  address?: string | null;
};

export type BookingLocationCoords = {
  lat: number;
  lng: number;
};

export type QuotePlaceIds = {
  pickupPlaceId: string | null;
  dropoffPlaceId: string | null;
};

export type BookingLocationRow = {
  pickup?: string | null;
  dropoff?: string | null;
  returnPickup?: string | null;
  returnDropoff?: string | null;
  pickupLatitude?: number | null;
  pickupLongitude?: number | null;
  dropoffLatitude?: number | null;
  dropoffLongitude?: number | null;
  serviceType?: string | null;
};

export type BookingLegLocationMeta = {
  fromMapUrl: string | null;
  toMapUrl: string | null;
  fromHasExactPin: boolean;
  toHasExactPin: boolean;
  fromCoords: BookingLocationCoords | null;
  toCoords: BookingLocationCoords | null;
};

const QUOTE_BATCH_SIZE = 90;

function validCoords(
  lat: number | null | undefined,
  lng: number | null | undefined,
): BookingLocationCoords | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function cleanText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Builds a Google Maps search URL for a booking endpoint.
 * Prefers exact coordinates (plus query_place_id when available) so reverse-geocoded
 * "Unnamed Road" addresses still open the exact pin selected during checkout.
 */
export function googleMapsPlaceUrl({
  lat,
  lng,
  placeId,
  address,
}: MapsPlaceUrlInput): string | null {
  const coords = validCoords(lat, lng);
  if (coords) {
    const base = `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`;
    const cleanPlaceId = cleanText(placeId);
    return cleanPlaceId
      ? `${base}&query_place_id=${encodeURIComponent(cleanPlaceId)}`
      : base;
  }

  const cleanAddress = cleanText(address);
  if (cleanAddress) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanAddress)}`;
  }

  return null;
}

/**
 * Resolves clickable Google Maps links and exact-pin metadata for a booking's
 * outbound or return leg. Custom returnPickup / returnDropoff values that differ
 * from the reversed outbound addresses fall back to address-only URLs instead of
 * reusing mismatched outbound coordinates.
 */
export function bookingLegLocationMeta(
  row: BookingLocationRow,
  leg: "outbound" | "return",
  quotePlaceIds?: QuotePlaceIds | null,
): BookingLegLocationMeta {
  if (leg === "outbound") {
    const fromCoords = validCoords(row.pickupLatitude, row.pickupLongitude);
    const toCoords = validCoords(row.dropoffLatitude, row.dropoffLongitude);
    const fromAddress = cleanText(row.pickup);
    const toAddress = cleanText(row.dropoff);

    return {
      fromMapUrl: googleMapsPlaceUrl({
        lat: fromCoords?.lat,
        lng: fromCoords?.lng,
        placeId: fromCoords ? quotePlaceIds?.pickupPlaceId : null,
        address: fromAddress,
      }),
      toMapUrl: googleMapsPlaceUrl({
        lat: toCoords?.lat,
        lng: toCoords?.lng,
        placeId: toCoords ? quotePlaceIds?.dropoffPlaceId : null,
        address: toAddress,
      }),
      fromHasExactPin: fromCoords !== null,
      toHasExactPin: toCoords !== null,
      fromCoords,
      toCoords,
    };
  }

  const outboundPickup = cleanText(row.pickup);
  const outboundDropoff = cleanText(row.dropoff);
  const customReturnPickup = cleanText(row.returnPickup);
  const customReturnDropoff = cleanText(row.returnDropoff);

  const fromMatchesOutboundDropoff =
    !customReturnPickup || customReturnPickup === outboundDropoff;
  const toMatchesOutboundPickup =
    !customReturnDropoff || customReturnDropoff === outboundPickup;

  const fromAddress = customReturnPickup ?? outboundDropoff;
  const toAddress = customReturnDropoff ?? outboundPickup;

  const fromCoords = fromMatchesOutboundDropoff
    ? validCoords(row.dropoffLatitude, row.dropoffLongitude)
    : null;
  const toCoords = toMatchesOutboundPickup
    ? validCoords(row.pickupLatitude, row.pickupLongitude)
    : null;

  return {
    fromMapUrl: googleMapsPlaceUrl({
      lat: fromCoords?.lat,
      lng: fromCoords?.lng,
      placeId: fromCoords ? quotePlaceIds?.dropoffPlaceId : null,
      address: fromAddress,
    }),
    toMapUrl: googleMapsPlaceUrl({
      lat: toCoords?.lat,
      lng: toCoords?.lng,
      placeId: toCoords ? quotePlaceIds?.pickupPlaceId : null,
      address: toAddress,
    }),
    fromHasExactPin: fromCoords !== null,
    toHasExactPin: toCoords !== null,
    fromCoords,
    toCoords,
  };
}

/**
 * Batch-loads Google Place IDs from `fare_quotes` in D1-safe chunks (<= 90 IDs).
 * Returns an empty/partial map gracefully if the table or query fails.
 */
export async function loadBookingQuotePlaceIds(
  fareQuoteIds: readonly (string | null | undefined)[],
): Promise<Map<string, QuotePlaceIds>> {
  const result = new Map<string, QuotePlaceIds>();
  const uniqueIds = [
    ...new Set(
      fareQuoteIds
        .map((id) => cleanText(id))
        .filter((id): id is string => id !== null),
    ),
  ];
  if (uniqueIds.length === 0) return result;

  let db: ReturnType<typeof getDb>;
  try {
    db = getDb();
  } catch {
    return result;
  }

  for (let i = 0; i < uniqueIds.length; i += QUOTE_BATCH_SIZE) {
    const batch = uniqueIds.slice(i, i + QUOTE_BATCH_SIZE);
    const rows = await db
      .select({
        id: fareQuotes.id,
        pickupPlaceId: fareQuotes.pickupPlaceId,
        dropoffPlaceId: fareQuotes.dropoffPlaceId,
      })
      .from(fareQuotes)
      .where(inArray(fareQuotes.id, batch))
      .catch(() => []);

    for (const row of rows) {
      result.set(row.id, {
        pickupPlaceId: cleanText(row.pickupPlaceId),
        dropoffPlaceId: cleanText(row.dropoffPlaceId),
      });
    }
  }

  return result;
}
