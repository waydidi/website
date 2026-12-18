import type { ReactNode } from "react";
import { TransferLinks } from "./transfer-links";
import { DestinationCards } from "./destination-cards";
import { MobileShowcaseSection } from "./mobile-showcase-section";
import { HowItWorks } from "@/components/home/how-it-works";
import { PopularTransferRoutes } from "@/components/home/popular-transfer-routes";
import { TopDayTripsSection } from "@/components/city/top-day-trips-section";
import { HomeFaq } from "@/components/home/home-faq";
import { getMessages, type Locale } from "@/lib/i18n";
import { BookingFlow } from "./booking-flow";
import { multiCityEnabled } from "@/lib/multi-city-server";
import { ThailandDestinationMap } from "./destination-map";
const SHOW_MAP: boolean = false;
import { WaydidiFooter } from "./footer";
import { FleetSection } from "./fleet-section";
import { fromPrice, listPackages, type PackageView } from "@/lib/packages";
import {
  buildPopularTransferItems,
  buildSightseeingDayTrips,
} from "@/lib/popular-showcase";
import { publishedTransferRoutes } from "@/lib/transfer-routes-server";
import type { PublicStorefrontBranding } from "@/lib/storefront";
import { TripadvisorReviewsBar } from "./tripadvisor-reviews";
import { isStagingOnlyBuild } from "@/lib/staging-only";
import { StagingTourShowcase } from "./staging-tour-showcase";

// The booking flow is interactive and owns the page; the marketing sections
// below it render on the server and are handed in as children, so they ship
// as HTML rather than as part of the client bundle. Shared by the homepage and
// the search results address (/reservation); homepage-only extras such as the
// "under development" notice come in as children.
export async function HomeContent({
  locale,
  children,
  storefront,
}: {
  locale: Locale;
  children?: ReactNode;
  storefront?: PublicStorefrontBranding | null;
}) {
  const messages = getMessages(locale);
  const [pricedTransfers, publishedPackages] = await Promise.all([
    publishedTransferRoutes().catch(() => []),
    listPackages({ publishedOnly: true }).catch(() => [] as PackageView[]),
  ]);
  const pricesMinorBySlug = Object.fromEntries(
    pricedTransfers.map((route) => [route.slug, Math.min(...Object.values(route.pricesMinor))]),
  );
  const transferItems = buildPopularTransferItems({
    pricesMinorBySlug,
    routePagesEnabled: true,
  });
  const dayTripItems = buildSightseeingDayTrips({
    publishedPackages: publishedPackages.map((pkg) => ({
      slug: pkg.slug,
      city: pkg.city,
      name: pkg.name,
      fromPriceThb: fromPrice(pkg),
    })),
  });

  return (
    <BookingFlow
      locale={locale}
      messages={messages}
      multiCity={multiCityEnabled()}
      storefront={storefront}
    >
      {children}
      <TripadvisorReviewsBar />
      <HowItWorks />
      <FleetSection />
      <PopularTransferRoutes items={transferItems} />
      <TopDayTripsSection items={dayTripItems} />
      {isStagingOnlyBuild() && <StagingTourShowcase />}
      {/* Hidden for now: "Where Waydidi takes you" map. */}
      {SHOW_MAP && <ThailandDestinationMap />}
      <DestinationCards />
      <MobileShowcaseSection />
      <HomeFaq />
      <TransferLinks />
      <WaydidiFooter locale={locale} />
    </BookingFlow>
  );
}
