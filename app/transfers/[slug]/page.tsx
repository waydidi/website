import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CarFront,
  Check,
  ChevronRight,
  Clock3,
  ExternalLink,
  Luggage,
  MapPin,
  MessageCircle,
  Plane,
  Plus,
  ShieldCheck,
  Snowflake,
  Sparkles,
  UserCheck,
  Wind,
  X,
} from "lucide-react";
import { env } from "cloudflare:workers";
import { WaydidiFooter } from "@/components/home/footer";
import { WAYDIDI_TRIPADVISOR_URL } from "@/components/home/tripadvisor-reviews";
import { RouteReviewsStrip } from "@/components/reviews/route-reviews-strip";
import { JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema, type Crumb } from "@/components/seo";
import { TransferBookingCard } from "@/components/transfers/transfer-booking-card";
import { TransferMoreRoutes } from "@/components/transfers/transfer-more-routes";
import { TransferPhotoGallery } from "@/components/transfers/transfer-photo-gallery";
import { TransferRouteMapCard } from "@/components/transfers/transfer-route-map-card";
import { TransferSectionNav } from "@/components/transfers/transfer-section-nav";
import { TransferStickyBar } from "@/components/transfers/transfer-sticky-bar";
import { TransferVehiclesSection, type TransferVehicleCardItem } from "@/components/transfers/transfer-vehicles-section";
import { CHILD_SEAT_THB } from "@/lib/addons";
import { getRouteReviews } from "@/lib/modules/reviews";
import { SITE_URL, destinations } from "@/lib/public-content";
import { FULL_REFUND_HOURS, PARTIAL_REFUND_HOURS, PARTIAL_REFUND_PERCENT } from "@/lib/refund-policy";
import { ROUTE_RULES, inclusionLines, resolveInclusions } from "@/lib/route-inclusions";
import { eligibleRouteStopOffers } from "@/lib/route-stops";
import { listRouteStopOffers } from "@/lib/route-stops-db";
import {
  relatedTransferRoutes,
  transferCity,
  transferRouteGallery,
} from "@/lib/transfer-routes";
import { resolveTransferRoutePage, transferPagesEnabled } from "@/lib/transfer-routes-server";
import { ALL_VEHICLES, bmwAllowed } from "@/lib/vehicle-routes";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";
import {
  AIRPORT_FREE_WAIT_MINUTES,
  STANDARD_FREE_WAIT_MINUTES,
  isAirportPickup,
  waitingLine,
} from "@/lib/waiting-policy";
import en from "@/messages/en.json";

const VEHICLE_MODELS: Record<VehicleId, string> = {
  economy_sedan: "Toyota Corolla Altis or similar",
  comfort_sedan: "Toyota Camry or similar",
  comfort_bmw: "BMW 3 Series or similar",
  comfort_suv: "Toyota Fortuner or similar",
  premium_minivan: "Toyota Commuter or similar",
  luxury_minivan: "Toyota Alphard or similar",
};

function formatDuration(minutes: number) {
  const rounded = Math.max(1, Math.round(minutes));
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}min`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await resolveTransferRoutePage(slug);
  if (!data) return {};
  const { route, indexable } = data;
  const title = `Private car transfer from ${route.from.name} to ${route.to.name} | Waydidi`;
  const description = en["transfers.description"];
  const url = `${SITE_URL}/transfers/${route.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", images: [SHARE_IMAGE] },
    robots: { index: indexable, follow: true },
  };
}

export default async function TransferPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await resolveTransferRoutePage(slug);
  if (!data) notFound();

  const { route, pricesMinor, indexable } = data;
  const routesIndexLive = transferPagesEnabled();
  const routeTitle = `${route.from.name} to ${route.to.name}`;
  const heroTitle = `Private car transfer from ${route.from.name} to ${route.to.name}`;
  const distanceKm = Math.round(route.distanceMeters / 1000);
  const durationText = formatDuration(route.durationMinutes);
  const airportOrigin = isAirportPickup(route.from.name);
  const waitingSummary = waitingLine(route.from.name, "en");
  const inclusions = resolveInclusions(route.from, route.to, ROUTE_RULES);
  const incLines = inclusionLines(inclusions, "en");
  const gallery = transferRouteGallery(route);
  const related = relatedTransferRoutes(route);

  const minPriceMinor = pricesMinor
    ? Math.min(...Object.values(pricesMinor).filter((v) => Number.isFinite(v) && v > 0))
    : null;
  const minPriceThb = minPriceMinor !== null && Number.isFinite(minPriceMinor)
    ? Math.round(minPriceMinor / 100)
    : null;

  const fromPoint = { latitude: route.from.lat, longitude: route.from.lng };
  const toPoint = { latitude: route.to.lat, longitude: route.to.lng };
  const allowedVehicleIds = (
    pricesMinor
      ? ALL_VEHICLES.filter((id) => Object.hasOwn(pricesMinor, id))
      : ALL_VEHICLES.filter((id) => id !== "comfort_bmw" || bmwAllowed(fromPoint, toPoint))
  ) as VehicleId[];

  const vehicleCards: TransferVehicleCardItem[] = allowedVehicleIds.map((id) => {
    const spec = VEHICLES[id];
    return {
      id,
      name: spec.name,
      models: VEHICLE_MODELS[id],
      passengers: spec.passengers,
      bags: spec.bags,
      priceMinor: pricesMinor ? (pricesMinor[id] ?? null) : null,
    };
  });

  // Same rule as checkout's offers: a stop lookup issue must never fail the route page.
  const stops =
    (env as unknown as Record<string, unknown>).ROUTE_STOPS === "1"
      ? eligibleRouteStopOffers(
          await listRouteStopOffers().catch(() => []),
          route.from,
          route.to,
        )
      : [];

  // Route-filtered verified reviews: gracefully empty on 0 rows or DB error.
  const routeReviews = await getRouteReviews(route.slug, 3).catch(() => ({
    reviews: [],
    totalCount: 0,
    averageRating: null,
  }));

  const crumbs: Crumb[] = [
    { name: "Home", path: "/" },
    {
      name: en["transfers.title"],
      path: routesIndexLive ? "/transfers" : "/#popular-transfer-routes-heading",
    },
    { name: routeTitle, path: `/transfers/${route.slug}` },
  ];

  const faq = [
    { q: en["transfers.faq.price.q"], a: en["transfers.faq.price.a"] },
    { q: en["transfers.faq.pickup.q"], a: en["transfers.faq.pickup.a"] },
    { q: en["transfers.faq.time.q"], a: en["transfers.faq.time.a"] },
  ];

  const url = `${SITE_URL}/transfers/${route.slug}`;
  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: routeTitle,
    serviceType: "Private passenger transfer",
    url,
    provider: { "@type": "Organization", name: "Waydidi", url: SITE_URL },
    ...(pricesMinor
      ? {
          offers: Object.entries(pricesMinor).map(([id, minor]) => ({
            "@type": "Offer",
            name: VEHICLES[id as VehicleId]?.name ?? id,
            priceCurrency: "THB",
            price: minor / 100,
            url,
            description: en["transfers.estimate"],
          })),
        }
      : {}),
  };

  const hubs = indexable
    ? [...new Set([route.from.destination, route.to.destination])]
        .map(transferCity)
        .filter((c): c is { slug: string; name: string } => c !== undefined)
    : [];

  const destinationLinks = destinations.filter((d) =>
    [route.from.destination, route.to.destination].includes(d.slug),
  );

  const stopBookingHref = `/?rebook=again&pickup=${encodeURIComponent(route.from.name)}&dropoff=${encodeURIComponent(route.to.name)}#booking-search`;

  const includedItems = [
    {
      icon: MapPin,
      title: "Door-to-door service",
      caption: "Pick-up and drop-off directly at your hotel, airport, or address",
    },
    {
      icon: airportOrigin ? Plane : Clock3,
      title: airportOrigin
        ? `Flight tracking & ${AIRPORT_FREE_WAIT_MINUTES} min free waiting`
        : `${STANDARD_FREE_WAIT_MINUTES} min free waiting at pickup`,
      caption: airportOrigin
        ? "Your driver tracks your flight and waits free after actual landing"
        : "Your driver arrives on time and waits at your scheduled pick-up point",
    },
    {
      icon: UserCheck,
      title: "Professional English-speaking driver",
      caption: "Licensed local Thai driver in a private, never-shared vehicle",
    },
    {
      icon: CarFront,
      title: "Clean, air-conditioned vehicle",
      caption: "Comfortable, climate-controlled private car maintained for long rides",
    },
    {
      icon: ShieldCheck,
      title: "Clear cancellation policy",
      caption: `Full refund >${FULL_REFUND_HOURS}h before pickup, ${PARTIAL_REFUND_PERCENT}% at ${PARTIAL_REFUND_HOURS}–${FULL_REFUND_HOURS}h`,
    },
    {
      icon: Luggage,
      title: inclusions.tolls
        ? "Luggage & motorway tolls included"
        : inclusions.ferry
          ? "Luggage & ferry ticket included"
          : "Luggage included",
      caption: incLines.included.length
        ? `1 suitcase + 1 carry-on per passenger · ${incLines.included.join(" · ")}`
        : "1 checked suitcase and 1 carry-on per passenger",
    },
  ];

  const goodToKnowItems: { text: string; included: boolean }[] = [
    {
      text: `Child seats available as an optional add-on (฿${CHILD_SEAT_THB} per seat; complimentary for eligible member tiers)`,
      included: true,
    },
    {
      text: "1 checked suitcase and 1 carry-on per passenger (up to your selected vehicle capacity)",
      included: true,
    },
    {
      text: `Standard: full refund more than ${FULL_REFUND_HOURS} hours before pickup, ${PARTIAL_REFUND_PERCENT}% at ${PARTIAL_REFUND_HOURS}–${FULL_REFUND_HOURS} hours. Flexible option available at checkout.`,
      included: true,
    },
    {
      text: "Pay securely online (Visa, Mastercard, JCB, Amex, Stripe, Wise, Revolut)",
      included: true,
    },
    ...incLines.included.map((item) => ({ text: item, included: true })),
    ...incLines.excluded.map((item) => ({ text: `Not included: ${item}`, included: false })),
  ];

  return (
    <div className="font-home min-h-screen bg-white text-[#171D21]">
      <JsonLd data={[breadcrumbSchema(crumbs), serviceSchema, faqSchema(faq)]} />

      <main>
        {/* Full-bleed 48px bordered Breadcrumb strip */}
        <div className="border-y border-[#DDE1E6] bg-white">
          <nav
            aria-label="Breadcrumb"
            className="scrollbar-none mx-auto flex h-12 max-w-[1200px] items-center overflow-x-auto whitespace-nowrap px-4 text-[14px] text-[#171D21] [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)] lg:px-5 lg:[mask-image:none]"
          >
            <ol className="flex items-center gap-1.5">
              {crumbs.map((crumb, index) => (
                <li key={crumb.path} className="flex items-center gap-1.5">
                  {index > 0 && <ChevronRight size={14} className="shrink-0 text-[#878D96]" aria-hidden="true" />}
                  {index === crumbs.length - 1 ? (
                    <span aria-current="page" className="font-normal text-[#171D21]">
                      {crumb.name}
                    </span>
                  ) : (
                    <Link
                      href={crumb.path}
                      className="font-medium underline decoration-[#171D21]/40 underline-offset-2 transition hover:text-brand-deep hover:decoration-brand-deep"
                    >
                      {crumb.name}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        </div>

        <div className="mx-auto max-w-[1200px] px-4 lg:px-5">
          {/* Title + Share + 4-photo Bento Gallery (desktop) / Swipe Carousel (mobile) + Lightbox */}
          <TransferPhotoGallery
            title={heroTitle}
            photos={gallery}
            distanceKm={distanceKm}
            durationText={durationText}
            minPriceThb={minPriceThb}
          />

          {/* 2-Column Desktop Split (749px + 40px + 371px = 1160px) / Single-Column Mobile Stack */}
          <div className="mt-0 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_371px] lg:items-start lg:gap-10">
            {/* Left Content Column */}
            <div className="min-w-0">
              <TransferSectionNav />

              {/* Section 1: Route Summary + Trust Card */}
              <section id="how-it-works" className="scroll-mt-[150px]">
                <div className="hidden lg:block">
                  <h2 className="font-home text-[22px] font-medium leading-[25.3px] tracking-[-0.25px] text-[#171D21]">
                    Private transfer in {durationText}
                  </h2>
                  <p className="mt-2 text-[14px] leading-[18.6px] tabular-nums text-[#171D21]">
                    {distanceKm} km · One way
                    {minPriceThb !== null ? ` · From ฿${minPriceThb.toLocaleString("en-US")} per vehicle` : ""}
                  </p>
                </div>

                {/* Factual Waydidi Trust Card: compact 1-row 3-column layout on BOTH mobile and desktop */}
                <div className="mt-2.5 grid min-h-[60px] grid-cols-3 divide-x divide-[#DDE1E6] rounded-[16px] border border-[#DDE1E6] bg-white lg:mt-4 lg:min-h-[81px]">
                  <div className="flex flex-col items-center justify-center gap-1 px-2 py-2 text-center sm:flex-row sm:justify-start sm:gap-3 sm:px-4 sm:py-3.5 sm:text-left">
                    <Sparkles size={15} className="shrink-0 text-brand-deep sm:size-[18px]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[11.5px] font-medium leading-[1.2] text-[#171D21] sm:text-[13.5px]">
                        Private door-to-door
                      </p>
                      <p className="hidden text-[12px] text-[#878D96] sm:block">
                        Across Thailand, never shared
                      </p>
                    </div>
                  </div>

                  <a
                    href={WAYDIDI_TRIPADVISOR_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center gap-1 px-2 py-2 text-center transition hover:bg-brand-wash/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-deep sm:flex-row sm:justify-start sm:gap-2.5 sm:px-4 sm:py-3.5 sm:text-left"
                  >
                    <Image
                      src="/tripadvisor-owl.webp"
                      alt=""
                      width={256}
                      height={165}
                      unoptimized
                      aria-hidden="true"
                      className="h-[18px] w-auto shrink-0 sm:h-[22px]"
                    />
                    <div className="min-w-0">
                      <p className="flex items-center justify-center gap-1 text-[11.5px] font-medium leading-[1.2] text-[#002B11] sm:justify-start sm:text-[13.5px]">
                        <span>Tripadvisor</span>
                        <ExternalLink size={11} className="text-[#878D96]" aria-hidden="true" />
                      </p>
                      <p className="hidden text-[12px] text-[#4C5258] underline decoration-[#DDE1E6] underline-offset-2 sm:block">
                        Read verified reviews
                      </p>
                    </div>
                  </a>

                  <div className="flex flex-col items-center justify-center gap-1 px-2 py-2 text-center sm:flex-row sm:justify-start sm:gap-3 sm:px-4 sm:py-3.5 sm:text-left">
                    <ShieldCheck size={15} className="shrink-0 text-brand-deep sm:size-[18px]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[11.5px] font-medium leading-[1.2] text-[#171D21] sm:text-[13.5px]">
                        Upfront fare
                      </p>
                      <p className="hidden text-[12px] text-[#878D96] sm:block">
                        Local Thai drivers &amp; support
                      </p>
                    </div>
                  </div>
                </div>

                {/* Mobile inline Booking Card + Policy Card right below Trust Card */}
                <div className="mt-2.5 lg:hidden">
                  <TransferBookingCard
                    key={`${route.slug}-mobile`}
                    fromName={route.from.name}
                    toName={route.to.name}
                    variant="mobile"
                    cardId="transfer-booking-mobile"
                  />
                </div>

                {/* What's included (6-item 2-col desktop / 1-col mobile grid) */}
                <div className="mt-8">
                  <h2 className="font-home text-[22px] font-medium leading-[25.3px] tracking-[-0.25px] text-[#171D21]">
                    What&apos;s included
                  </h2>
                  <ul className="mt-4 grid grid-cols-1 gap-x-2 gap-y-3 sm:grid-cols-2">
                    {includedItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <li key={item.title} className="flex items-start gap-3">
                          <span className="mt-0.5 grid size-[26px] shrink-0 place-items-center rounded-full bg-brand-soft text-brand-deep">
                            <Icon size={14} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[16px] font-medium leading-[21.3px] text-[#171D21]">
                              {item.title}
                            </p>
                            <p className="text-[14px] leading-[18.6px] text-[#878D96]">
                              {item.caption}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* Your trip at a glance (Timeline + Optional Stops + Real Road Map Card) */}
                <div className="mt-8">
                  <h2 className="mb-6 font-home text-[22px] font-medium leading-[25.3px] tracking-[-0.25px] text-[#171D21]">
                    Your trip at a glance
                  </h2>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 items-center gap-1 rounded-full border border-[#171D21] bg-white px-2 text-[12px] leading-none tracking-[0.25px] tabular-nums text-[#171D21]">
                      <Clock3 size={12} aria-hidden="true" />
                      {durationText}
                    </span>
                    <span className="inline-flex h-6 items-center gap-1 rounded-full border border-[#171D21] bg-white px-2 text-[12px] leading-none tracking-[0.25px] tabular-nums text-[#171D21]">
                      <ArrowLeftRight size={12} aria-hidden="true" />
                      {distanceKm} km
                    </span>
                    <span className="inline-flex h-6 items-center gap-1 rounded-full border border-[#171D21] bg-white px-2 text-[12px] leading-none tracking-[0.25px] text-[#171D21]">
                      <CarFront size={12} aria-hidden="true" />
                      Private driver
                    </span>
                  </div>

                  {/* Vertical timeline */}
                  <ol className="relative mt-6 ml-2 space-y-6 border-l-2 border-[#DDE1E6] pl-[22px]">
                    {/* Pick up */}
                    <li className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[31px] top-0.5 grid size-4 place-items-center rounded-full border-2 border-[#171D21] bg-white"
                      >
                        <span className="size-1.5 rounded-full bg-[#171D21]" />
                      </span>
                      <h3 className="text-[16px] font-medium leading-[18.4px] tracking-[-0.25px] text-[#171D21]">
                        Pick up
                      </h3>
                      <p className="mt-2 text-[16px] leading-[21.3px] text-[#4C5258]">
                        Your driver will meet you at your address in {route.from.name}.
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <span className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-[#F2F4F8] px-2 text-[12px] leading-none text-[#171D21]">
                          <Luggage size={12} aria-hidden="true" />
                          Help with your luggage
                        </span>
                        <span className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-[#F2F4F8] px-2 text-[12px] leading-none text-[#171D21]">
                          <Clock3 size={12} aria-hidden="true" />
                          {waitingSummary}
                        </span>
                      </div>
                    </li>

                    {/* Trip */}
                    <li className="relative">
                      <h3 className="text-[16px] font-medium leading-[18.4px] tracking-[-0.25px] text-[#171D21]">
                        Trip
                      </h3>
                      <p className="mt-2 text-[16px] leading-[21.3px] text-[#4C5258]">
                        Travel directly in private, air-conditioned comfort for about {durationText}.
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <span className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-[#F2F4F8] px-2 text-[12px] leading-none text-[#171D21]">
                          <Wind size={12} aria-hidden="true" />
                          Smoke-free
                        </span>
                        <span className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-[#F2F4F8] px-2 text-[12px] leading-none text-[#171D21]">
                          <Snowflake size={12} aria-hidden="true" />
                          Air conditioning
                        </span>
                        <span className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-[#F2F4F8] px-2 text-[12px] leading-none text-[#171D21]">
                          <CarFront size={12} aria-hidden="true" />
                          Private vehicle
                        </span>
                        {incLines.included.map((line) => (
                          <span
                            key={line}
                            className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-[#F2F4F8] px-2 text-[12px] leading-none text-[#171D21]"
                          >
                            <Check size={12} aria-hidden="true" />
                            {line}
                          </span>
                        ))}
                      </div>
                    </li>

                    {/* Optional Stops along the way (ONLY when ROUTE_STOPS === '1' && stops.length > 0) */}
                    {stops.length > 0 && (
                      <li className="relative">
                        <span
                          aria-hidden="true"
                          className="absolute -left-[30px] top-0.5 size-3.5 rounded-full border-2 border-[#878D96] bg-white"
                        />
                        <div className="flex items-baseline justify-between gap-3">
                          <h3 className="text-[16px] font-medium leading-[18.4px] tracking-[-0.25px] text-[#171D21]">
                            Stops along the way
                          </h3>
                          <Link
                            href={stopBookingHref}
                            className="shrink-0 text-[14px] font-medium text-brand-deep hover:underline"
                          >
                            See all ({stops.length})
                          </Link>
                        </div>
                        <p className="mt-2 text-[16px] leading-[21.3px] text-[#4C5258]">
                          {en["transfers.stopsNote"]}
                        </p>
                        <ul className="scrollbar-thin mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2">
                          {stops.map((stop) => (
                            <li
                              key={stop.id}
                              className="relative flex h-[278px] w-[280px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[20px] bg-[#171D21] p-4 text-white"
                            >
                              {stop.photo && (
                                /* eslint-disable-next-line @next/next/no-img-element -- dynamic stop photo URL */
                                <img
                                  src={stop.photo}
                                  alt={stop.name}
                                  loading="lazy"
                                  className="absolute inset-0 h-full w-full object-cover"
                                />
                              )}
                              <div
                                aria-hidden="true"
                                className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/20"
                              />
                              <span className="relative inline-flex w-fit rounded-full bg-[#171D21]/80 px-2.5 py-1 text-[12px] font-medium tabular-nums text-white backdrop-blur-xs">
                                {formatDuration(stop.durationMinutes)}
                              </span>
                              <div className="relative">
                                <h4 className="text-[20px] font-medium leading-[23px] tracking-[-0.25px] text-white">
                                  {stop.name}
                                </h4>
                                <p className="mt-1 text-[13px] tabular-nums text-white/90">
                                  +฿{Math.round(stop.priceMinor / 100).toLocaleString("en-US")}
                                </p>
                                <Link
                                  href={stopBookingHref}
                                  className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 text-[14px] font-medium text-[#171D21] transition hover:bg-[#F2F4F8]"
                                >
                                  <span>View stop</span>
                                  <ArrowRight size={14} aria-hidden="true" />
                                </Link>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </li>
                    )}

                    {/* Drop-off */}
                    <li className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[30px] top-0.5 size-3.5 rounded-full bg-[#171D21]"
                      />
                      <h3 className="text-[16px] font-medium leading-[18.4px] tracking-[-0.25px] text-[#171D21]">
                        {route.to.name}
                      </h3>
                      <p className="mt-2 text-[16px] leading-[21.3px] text-[#4C5258]">
                        Your driver will drop you off at your exact address in {route.to.name}.
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <span className="inline-flex h-6 items-center gap-1 rounded-[6px] bg-[#F2F4F8] px-2 text-[12px] leading-none text-[#171D21]">
                          <MapPin size={12} aria-hidden="true" />
                          Door-to-door service
                        </span>
                      </div>
                    </li>
                  </ol>

                  {/* Route Map Card with real road polyline on viewport entry + dark stats bar */}
                  <TransferRouteMapCard
                    pickupName={route.from.name}
                    dropoffName={route.to.name}
                    fromLat={route.from.lat}
                    fromLng={route.from.lng}
                    toLat={route.to.lat}
                    toLng={route.to.lng}
                    distanceKm={distanceKm}
                    durationMinutes={route.durationMinutes}
                    durationText={durationText}
                  />
                </div>
              </section>

              {/* Section 2: Vehicles & Fail-Closed Indicative Fares */}
              <TransferVehiclesSection
                vehicles={vehicleCards}
                estimateFootnote={en["transfers.estimate"]}
                hasLivePrices={pricesMinor !== null}
              />

              {/* Section 3: Reviews — Part 1 "Rated across the web" bar + Part 2 Tinted Carousel Box */}
              <section id="reviews" className="mt-12 scroll-mt-[150px] lg:mt-[72px]">
                {/* Part 1: White bordered Rated across the web card (real TripAdvisor link, zero fake stats) */}
                <div className="flex flex-col gap-4 rounded-[16px] border border-[#DDE1E6] bg-white p-5 lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:p-6">
                  <div>
                    <p className="text-[16px] font-medium leading-[21.3px] text-[#171D21]">
                      Rated across the web
                    </p>
                    <p className="mt-0.5 text-[14px] leading-[18.6px] text-[#697077]">
                      Independent traveler feedback
                    </p>
                  </div>

                  <a
                    href={WAYDIDI_TRIPADVISOR_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-center justify-between gap-4 rounded-[12px] px-1 py-1 transition hover:bg-brand-wash/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep lg:justify-start"
                  >
                    <span className="flex items-center gap-2.5">
                      <Image
                        src="/tripadvisor-owl.webp"
                        alt=""
                        width={256}
                        height={165}
                        unoptimized
                        aria-hidden="true"
                        className="h-[24px] w-auto shrink-0"
                      />
                      <span>
                        <span className="block text-[15px] font-medium leading-[1.2] text-[#002B11]">
                          Tripadvisor
                        </span>
                        <span className="block text-[13px] text-[#4C5258] group-hover:underline">
                          Read verified reviews
                        </span>
                      </span>
                    </span>
                    <ArrowUpRight size={16} className="shrink-0 text-[#697077]" aria-hidden="true" />
                  </a>
                </div>

                {/* Part 2: Tinted reviews / value-prop carousel container */}
                <div className="-mx-4 mt-6 rounded-[16px] bg-cream px-4 py-10 lg:mx-0 lg:mt-8">
                  {routeReviews.reviews.length > 0 ? (
                    <RouteReviewsStrip
                      routeSlug={route.slug}
                      routeTitle={routeTitle}
                      reviews={routeReviews.reviews}
                      totalCount={routeReviews.totalCount}
                      averageRating={routeReviews.averageRating}
                    />
                  ) : (
                    <div>
                      <div className="text-center">
                        <h2 className="font-home text-[24px] font-medium leading-[1.1] tracking-[-0.25px] text-[#171D21] lg:text-[28px]">
                          Why travel with Waydidi
                        </h2>
                        <p className="mx-auto mt-2 max-w-[520px] text-[14px] leading-[18.6px] text-[#4C5258]">
                          Private door-to-door transfers across Thailand with local support before, during, and after pickup.
                        </p>
                      </div>

                      <div className="scrollbar-thin mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-1 lg:grid lg:grid-cols-3 lg:overflow-visible">
                        <div className="flex w-[300px] shrink-0 snap-start flex-col justify-between rounded-[16px] border border-[#DDE1E6] bg-white p-6 lg:w-auto">
                          <div>
                            <CarFront size={20} className="text-brand-deep" aria-hidden="true" />
                            <h3 className="mt-4 text-[16px] font-medium leading-[21.3px] text-[#171D21]">
                              Private door-to-door car
                            </h3>
                            <p className="mt-2 text-[14px] leading-[1.45] text-[#4C5258]">
                              Your vehicle is reserved solely for your group—no shared shuttles, no waiting for other passengers.
                            </p>
                          </div>
                        </div>

                        <div className="flex w-[300px] shrink-0 snap-start flex-col justify-between rounded-[16px] border border-[#DDE1E6] bg-white p-6 lg:w-auto">
                          <div>
                            <MessageCircle size={20} className="text-brand-deep" aria-hidden="true" />
                            <h3 className="mt-4 text-[16px] font-medium leading-[21.3px] text-[#171D21]">
                              English-speaking support
                            </h3>
                            <p className="mt-2 text-[14px] leading-[1.45] text-[#4C5258]">
                              Reach our Thailand operations team anytime on WhatsApp or live chat if your travel plans shift.
                            </p>
                          </div>
                        </div>

                        <div className="flex w-[300px] shrink-0 snap-start flex-col justify-between rounded-[16px] border border-[#DDE1E6] bg-white p-6 lg:w-auto">
                          <div>
                            <ShieldCheck size={20} className="text-brand-deep" aria-hidden="true" />
                            <h3 className="mt-4 text-[16px] font-medium leading-[21.3px] text-[#171D21]">
                              Upfront confirmed fare
                            </h3>
                            <p className="mt-2 text-[14px] leading-[1.45] text-[#4C5258]">
                              See your exact total for your route and vehicle class before paying—zero meter surprises.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Section 4: Questions & Answers (BEFORE Good to know) */}
              <section id="faq" className="mt-12 scroll-mt-[150px]">
                <h2 className="mb-4 font-home text-[22px] font-medium leading-[25.3px] tracking-[-0.25px] text-[#171D21]">
                  Questions &amp; Answers about Traveling from {route.from.name} to {route.to.name}
                </h2>
                <div className="border-b border-[#171D21]">
                  {faq.map((item) => (
                    <details key={item.q} className="group border-t border-[#171D21]">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-6 text-[18px] font-medium leading-[20.7px] tracking-[-0.25px] text-[#171D21] marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep">
                        <span>{item.q}</span>
                        <Plus
                          size={20}
                          className="shrink-0 text-[#171D21] transition-transform duration-200 group-open:rotate-45"
                          aria-hidden="true"
                        />
                      </summary>
                      <p className="pb-6 text-[15px] leading-[1.5] text-[#4C5258]">{item.a}</p>
                    </details>
                  ))}
                </div>
              </section>

              {/* Section 5: Good to know (AFTER Q&A) */}
              <section id="good-to-know" className="mt-12 max-w-[440px] scroll-mt-[150px]">
                <h2 className="mb-[18px] font-home text-[22px] font-medium leading-[25.3px] tracking-[-0.25px] text-[#171D21]">
                  Good to know
                </h2>
                <ul className="grid grid-cols-1 gap-2">
                  {goodToKnowItems.map((item) => (
                    <li key={item.text} className="flex items-start gap-4 text-[16px] leading-[20px] text-[#171D21]">
                      {item.included ? (
                        <Check size={18} className="mt-0.5 shrink-0 text-[#24A148]" aria-hidden="true" />
                      ) : (
                        <X size={18} className="mt-0.5 shrink-0 text-[#878D96]" aria-hidden="true" />
                      )}
                      <span>{item.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            {/* Right Sticky Booking Column (Desktop only) */}
            <aside className="hidden lg:sticky lg:top-[92px] lg:block" aria-label="Check route availability and price">
              <TransferBookingCard
                key={`${route.slug}-desktop`}
                fromName={route.from.name}
                toName={route.to.name}
                variant="desktop"
                cardId="transfer-booking-desktop"
              />
            </aside>
          </div>
        </div>

        {/* Full-Width Below-Split: Tabbed More Routes */}
        <div className="mt-14">
          <TransferMoreRoutes
            fromName={route.from.name}
            toName={route.to.name}
            fromOrigin={related.fromOrigin.map((r) => ({
              slug: r.slug,
              title: `${r.from.name} to ${r.to.name}`,
              distanceKm: Math.round(r.distanceMeters / 1000),
              durationText: formatDuration(r.durationMinutes),
            }))}
            toDestination={related.toDestination.map((r) => ({
              slug: r.slug,
              title: `${r.from.name} to ${r.to.name}`,
              distanceKm: Math.round(r.distanceMeters / 1000),
              durationText: formatDuration(r.durationMinutes),
            }))}
          />
        </div>

        {/* Full-Width Tinted Band: Thailand Destination Guides & Route Hubs */}
        <section aria-labelledby="thailand-guides-heading" className="bg-brand-wash py-10 lg:py-14">
          <div className="mx-auto max-w-[1200px] px-4 lg:px-5">
            <h2
              id="thailand-guides-heading"
              className="mb-6 font-home text-[24px] font-medium leading-[1.15] tracking-[-0.25px] text-[#171D21] lg:text-[28px]"
            >
              Thailand destination guides &amp; route hubs
            </h2>
            <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
              {destinationLinks.map((d) => (
                <Link
                  key={d.slug}
                  href={`/destinations/${d.slug}`}
                  className="text-[14px] font-medium leading-[18.6px] text-brand-deep transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                >
                  {d.name} destination guide
                </Link>
              ))}
              {hubs.map((c) => (
                <Link
                  key={c.slug}
                  href={`/transfers/city/${c.slug}`}
                  className="text-[14px] font-medium leading-[18.6px] text-brand-deep transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                >
                  {en["transfers.cityTitle"].replace("{city}", c.name)}
                </Link>
              ))}
              {routesIndexLive && (
                <Link
                  href="/transfers"
                  prefetch={false}
                  className="text-[14px] font-medium leading-[18.6px] text-brand-deep transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                >
                  {en["transfers.all"]}
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      <WaydidiFooter locale="en" />

      <TransferStickyBar
        routeSummary={routeTitle}
        durationText={durationText}
        minPriceThb={minPriceThb}
      />
    </div>
  );
}
