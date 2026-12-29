import { env } from "cloudflare:workers";
import { z } from "zod";
import { overRateLimit } from "@/lib/customer-auth";
import {
  getReviewSummaryStats,
  listPublishedReviews,
  submitVerifiedReview,
  type ReviewCategory,
} from "@/lib/modules/reviews";
import {
  apiError,
  apiOk,
  checkMutationGuards,
  clientIpHash,
  parseJsonBody,
} from "@/lib/modules/shared/api";

const VALID_CATEGORIES = new Set<ReviewCategory>([
  "all",
  "airport",
  "beach",
  "city-heritage",
]);

const SubmitReviewSchema = z.object({
  bookingReference: z.string().trim().min(4).max(64),
  token: z.string().trim().max(128).optional(),
  accessToken: z.string().trim().max(128).optional(),
  email: z.string().trim().email().max(254).optional(),
  rating: z.number().int().min(1).max(5),
  punctualityRating: z.number().int().min(1).max(5).nullable().optional(),
  vehicleRating: z.number().int().min(1).max(5).nullable().optional(),
  driverRating: z.number().int().min(1).max(5).nullable().optional(),
  comment: z.string().max(2000).optional().default(""),
  reviewerName: z.string().max(80).nullable().optional(),
  reviewerCountry: z.string().max(80).nullable().optional(),
  routeSlug: z.string().max(120).nullable().optional(),
});

function rateLimitSalt(): string {
  const vars = env as unknown as Record<string, string | undefined>;
  return vars.RATE_LIMIT_SALT || vars.WAYDIDI_ADMIN_SESSION_SECRET || "waydidi-reviews-salt";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const routeSlug = url.searchParams.get("routeSlug")?.trim() || null;
  const rawCategory = (url.searchParams.get("category")?.trim() || "all") as ReviewCategory;
  const category: ReviewCategory = VALID_CATEGORIES.has(rawCategory) ? rawCategory : "all";
  const rawRating = Number(url.searchParams.get("rating") ?? "");
  const minRating =
    Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5 ? rawRating : null;
  const rawLimit = Number(url.searchParams.get("limit") ?? "24");
  const limit = Number.isInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, 100) : 24;
  const rawOffset = Number(url.searchParams.get("offset") ?? "0");
  const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

  const [{ items, totalMatched }, stats] = await Promise.all([
    listPublishedReviews({ routeSlug, category, minRating, limit, offset }),
    getReviewSummaryStats(),
  ]);

  return apiOk(
    {
      reviews: items,
      totalMatched,
      stats,
      filters: { routeSlug, category, minRating, limit, offset },
    },
    { request },
  );
}

export async function POST(request: Request) {
  const guard = checkMutationGuards(request);
  if (guard) return guard;

  if (await overRateLimit(request, "reviews_submit", 15, 60, rateLimitSalt())) {
    return apiError(
      "RATE_LIMITED",
      "Too many review submissions. Please wait a bit before trying again.",
      429,
      { request },
    );
  }

  const parsed = await parseJsonBody(request, SubmitReviewSchema);
  if (!parsed.ok) return parsed.response;

  const ipHash = await clientIpHash(request);
  const result = await submitVerifiedReview({
    ...parsed.data,
    ipHash,
  });

  if (!result.ok) {
    return apiError(result.code, result.message, result.status, { request });
  }

  return apiOk(
    {
      review: result.review,
      driverScoreUpdate: result.driverScoreUpdate,
      postReview: result.postReview,
    },
    { status: 201, request },
  );
}
