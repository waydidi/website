import type { Metadata } from "next";
import { WaydidiFooter } from "@/components/home/footer";
import { ReviewsHubClient } from "@/components/reviews/reviews-hub-client";
import { JsonLd, SHARE_IMAGE, breadcrumbSchema, reviewsHubServiceSchema } from "@/components/seo";
import {
  getReviewSummaryStats,
  listPublishedReviews,
  type ReviewCategory,
  type ReviewSummaryStats,
} from "@/lib/modules/reviews";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verified Traveler Reviews | Waydidi Thailand Private Transfers",
  description:
    "Read 100% booking-verified reviews from Waydidi private transfer travelers across Bangkok, Pattaya, Phuket, Hua Hin, Krabi, and Chiang Mai.",
  alternates: { canonical: `${SITE_URL}/reviews` },
  openGraph: {
    title: "Verified Traveler Reviews | Waydidi",
    description:
      "Every review on Waydidi is verified against a confirmed private transfer booking in Thailand.",
    url: `${SITE_URL}/reviews`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const VALID_CATEGORIES = new Set<ReviewCategory>([
  "all",
  "airport",
  "beach",
  "city-heritage",
]);

const EMPTY_STATS: ReviewSummaryStats = {
  totalCount: 0,
  averageRating: null,
  averagePunctuality: null,
  averageVehicle: null,
  averageDriver: null,
  breakdown: [5, 4, 3, 2, 1].map((stars) => ({
    stars: stars as 5 | 4 | 3 | 2 | 1,
    count: 0,
    percentage: 0,
  })),
  routes: [],
};

export default async function ReviewsHubPage({
  searchParams,
}: {
  searchParams: Promise<{ route?: string; category?: string; rating?: string }>;
}) {
  const params = await searchParams;
  const routeSlug = params.route?.trim().toLowerCase() || "";
  const rawCategory = (params.category?.trim() || "all") as ReviewCategory;
  const category: ReviewCategory = VALID_CATEGORIES.has(rawCategory) ? rawCategory : "all";
  const parsedRating = Number(params.rating ?? "");
  const minRating =
    Number.isInteger(parsedRating) && parsedRating >= 1 && parsedRating <= 5
      ? parsedRating
      : null;

  const [stats, listing] = await Promise.all([
    getReviewSummaryStats().catch(() => EMPTY_STATS),
    listPublishedReviews({
      routeSlug: routeSlug || null,
      category,
      minRating,
      limit: 24,
    }).catch(() => ({ items: [], totalMatched: 0 })),
  ]);

  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Verified Reviews", path: "/reviews" },
  ];

  return (
    <div className="min-h-screen bg-white">
      <JsonLd data={[breadcrumbSchema(crumbs), reviewsHubServiceSchema(stats)]} />
      <ReviewsHubClient
        initialStats={stats}
        initialReviews={listing.items}
        initialCategory={category}
        initialRouteSlug={routeSlug}
        initialMinRating={minRating}
      />
      <WaydidiFooter locale="en" />
    </div>
  );
}
