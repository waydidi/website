import { TRANSFER_ROUTES } from "@/lib/transfer-routes";

export const TIP_PRESETS_THB = [100, 200, 300, 500] as const;
export const MIN_TIP_THB = 50;
export const MAX_TIP_THB = 5000;
export const MIN_TIP_MINOR = MIN_TIP_THB * 100; // 5,000 satang (฿50)
export const MAX_TIP_MINOR = MAX_TIP_THB * 100; // 500,000 satang (฿5,000)
export const TIP_CURRENCY = "THB" as const;

export const WAYDIDI_TRIPADVISOR_URL =
  "https://www.tripadvisor.com/Attraction_Review-g293916-d34547135-Reviews-Waydidi_Travel_Thailand-Bangkok.html";

export type PostReviewRewardPayload = {
  referralCode: string | null;
  referralKind: "member_friend" | "guest_share" | null;
  discountThb: number;
  minFareThb: number;
  expiresAt: string | null;
  googleReviewUrl: string | null;
  tripadvisorUrl: string;
  whatsappSupportUrl: string;
};

export const REVIEW_CATEGORIES = [
  { id: "all", label: "All trips" },
  { id: "airport", label: "Airport transfers" },
  { id: "beach", label: "Beach & islands" },
  { id: "city-heritage", label: "City & highlands" },
] as const;

export type ReviewCategory = (typeof REVIEW_CATEGORIES)[number]["id"];

export type PublicReviewItem = {
  id: string;
  bookingReferenceMasked: string;
  routeSlug: string | null;
  routeLabel: string | null;
  category: Exclude<ReviewCategory, "all">;
  rating: number;
  punctualityRating: number | null;
  vehicleRating: number | null;
  driverRating: number | null;
  comment: string;
  reviewerName: string;
  reviewerCountry: string | null;
  verified: boolean;
  createdAt: string;
};

export type RatingBreakdownRow = {
  stars: 5 | 4 | 3 | 2 | 1;
  count: number;
  percentage: number;
};

export type RouteReviewCount = {
  routeSlug: string;
  label: string;
  count: number;
  averageRating: number;
};

export type ReviewSummaryStats = {
  totalCount: number;
  averageRating: number | null;
  averagePunctuality: number | null;
  averageVehicle: number | null;
  averageDriver: number | null;
  breakdown: RatingBreakdownRow[];
  routes: RouteReviewCount[];
};

export type VerifiedBookingPreview = {
  reference: string;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  routeSlug: string | null;
  routeLabel: string | null;
  vehicleName: string;
  driverFirstName: string | null;
  alreadyReviewed: boolean;
  existingReview: {
    id: string;
    rating: number;
    comment: string;
    createdAt: string;
  } | null;
  postReview?: PostReviewRewardPayload;
};

const AIRPORT_TOKENS = new Set([
  "bkk-airport",
  "dmk-airport",
  "phuket-airport",
  "krabi-airport",
]);

const BEACH_DESTINATIONS = new Set([
  "pattaya",
  "hua-hin",
  "phuket",
  "khao-lak",
  "krabi",
  "koh-chang",
  "rayong",
  "laem-chabang",
]);

const ROUTE_BY_SLUG = new Map(TRANSFER_ROUTES.map((route) => [route.slug, route]));

export function routeLabelFromSlug(slug: string | null | undefined): string | null {
  if (!slug) return null;
  const route = ROUTE_BY_SLUG.get(slug);
  if (route) return `${route.from.name} to ${route.to.name}`;
  return slug
    .split("-")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

export function reviewCategoryForRoute(
  routeSlug: string | null | undefined,
): Exclude<ReviewCategory, "all"> {
  if (!routeSlug) return "city-heritage";
  const route = ROUTE_BY_SLUG.get(routeSlug);
  if (route) {
    if (AIRPORT_TOKENS.has(route.from.slug) || AIRPORT_TOKENS.has(route.to.slug)) {
      return "airport";
    }
    if (
      BEACH_DESTINATIONS.has(route.from.destination) ||
      BEACH_DESTINATIONS.has(route.to.destination)
    ) {
      return "beach";
    }
    return "city-heritage";
  }
  const lower = routeSlug.toLowerCase();
  if (lower.includes("airport") || lower.includes("bkk") || lower.includes("dmk") || lower.includes("hkt") || lower.includes("kbv")) {
    return "airport";
  }
  if (/(pattaya|hua-hin|phuket|patong|kata|krabi|ao-nang|khao-lak|koh-chang|rayong)/.test(lower)) {
    return "beach";
  }
  return "city-heritage";
}

export function maskBookingReference(reference: string): string {
  const clean = reference.trim().toUpperCase();
  if (clean.length <= 6) return `${clean.slice(0, 2)}••••`;
  return `${clean.slice(0, 3)}••••${clean.slice(-3)}`;
}

export function isValidRouteSlug(slug: string | null | undefined): slug is string {
  if (!slug) return false;
  return ROUTE_BY_SLUG.has(slug);
}

export function popularRouteOptions() {
  return TRANSFER_ROUTES.map((route) => ({
    slug: route.slug,
    label: `${route.from.name} to ${route.to.name}`,
    category: reviewCategoryForRoute(route.slug),
  }));
}
