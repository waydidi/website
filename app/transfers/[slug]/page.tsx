import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeftRight,
  CarFront,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  ExternalLink,
  Luggage,
  MapPin,
  MessageCircle,
  Plane,
  ShieldCheck,
  Sparkles,
  UserCheck,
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

  const goodToKnowItems = [
    `Child seats available as an optional add-on (฿${CHILD_SEAT_THB} per seat; complimentary for eligible member tiers)`,
    "1 checked suitcase and 1 carry-on per passenger (up to your selected vehicle capacity)",
    `Standard: full refund more than ${FULL_REFUND_HOURS} hours before pickup, ${PARTIAL_REFUND_PERCENT}% at ${PARTIAL_REFUND_HOURS}–${FULL_REFUND_HOURS} hours. Flexible option available at checkout.`,
    "Pay securely online (Visa, Mastercard, JCB, Amex, Stripe, Wise, Revolut)",
    ...incLines.included,
    ...incLines.excluded.map((item) => `Not included: ${item}`),
  ];

  return (
    <div className="font-home min-h-screen bg-white text-ink">
      <JsonLd data={[breadcrumbSchema(crumbs), serviceSchema, faqSchema(faq)]} />

      <main>
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6">
          {/* Scrollable single-line breadcrumbs */}
          <nav
            aria-label="Breadcrumb"
            className="scrollbar-none flex items-center overflow-x-auto whitespace-nowrap py-3.5 text-[13px] text-slate-600 [mask-image:linear-gradient(to_right,black_calc(100%-20px),transparent)] sm:py-4 sm:[mask-image:none]"
          >
            <ol className="flex items-center gap-1.5">
              {crumbs.map((crumb, index) => (
                <li key={crumb.path} className="flex items-center gap-1.5">
                  {index > 0 && <ChevronRight size={14} className="shrink-0 text-slate-400" aria-hidden="true" />}
                  {index === crumbs.length - 1 ? (
                    <span aria-current="page" className="font-medium text-ink">
                      {crumb.name}
                    </span>
                  ) : (
                    <Link
                      href={crumb.path}
                      className="underline decoration-slate-300 underline-offset-2 transition hover:text-brand-deep hover:decoration-brand-deep"
                    >
                      {crumb.name}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </nav>

          {/* Title + Share + 4-photo Bento Gallery (desktop) / Swipe Carousel (mobile) + Lightbox */}
          <TransferPhotoGallery
            title={heroTitle}
            photos={gallery}
            distanceKm={distanceKm}
            durationText={durationText}
            minPriceThb={minPriceThb}
          />

          {/* 2-Column Desktop Split / Single-Column Mobile Stack */}
          <div className="mt-6 grid grid-cols-1 gap-10 lg:mt-8 lg:grid-cols-[minmax(0,1fr)_371px] lg:items-start">
            {/* Left Content Column */}
            <div className="min-w-0">
              <TransferSectionNav />

              {/* Section 1: Route Summary + Trust Card */}
              <section id="how-it-works" className="scroll-mt-[150px]">
                <div className="hidden lg:block">
                  <h2 className="font-home text-[22px] font-semibold tracking-[-.02em] text-ink sm:text-[24px]">
                    Private transfer in {durationText}
                  </h2>
                  <p className="mt-1 text-[14.5px] tabular-nums text-slate-600">
                    {distanceKm} km · One way
                    {minPriceThb !== null ? ` · From ฿${minPriceThb.toLocaleString("en-US")} per vehicle` : ""}
                  </p>
                </div>

                {/* Factual Waydidi Trust Card (no fabricated review counts or ratings) */}
                <div className="mt-1 grid grid-cols-1 divide-y divide-[#EAECEF] rounded-2xl border border-[#E5E7EB] bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0 lg:mt-5">
                  <div className="flex items-center gap-3 px-4 py-3.5">
                    <Sparkles size={18} className="shrink-0 text-brand-deep" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold leading-snug text-ink">
                        Private door-to-door
                      </p>
                      <p className="text-[12px] text-slate-500">Across Thailand, never shared</p>
                    </div>
                  </div>

                  <a
                    href={WAYDIDI_TRIPADVISOR_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2.5 px-4 py-3.5 transition hover:bg-brand-wash/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-deep"
                  >
                    <Image
                      src="/tripadvisor-owl.webp"
                      alt=""
                      width={256}
                      height={165}
                      unoptimized
                      aria-hidden="true"
                      className="h-[22px] w-auto shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 text-[13.5px] font-semibold leading-snug text-[#002B11]">
                        <span>Tripadvisor</span>
                        <ExternalLink size={12} className="text-slate-400" aria-hidden="true" />
                      </p>
                      <p className="text-[12px] text-slate-600 underline decoration-slate-300 underline-offset-2">
                        Read verified reviews
                      </p>
                    </div>
                  </a>

                  <div className="flex items-center gap-3 px-4 py-3.5">
                    <ShieldCheck size={18} className="shrink-0 text-brand-deep" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold leading-snug text-ink">
                        Upfront confirmed fare
                      </p>
                      <p className="text-[12px] text-slate-500">Local Thai drivers &amp; support</p>
                    </div>
                  </div>
                </div>

                {/* Mobile inline Booking Card + Policy Card right below Trust Card */}
                <div className="mt-5 lg:hidden">
                  <TransferBookingCard
                    key={`${route.slug}-mobile`}
                    fromName={route.from.name}
                    toName={route.to.name}
                    variant="mobile"
                    cardId="transfer-booking-mobile"
                  />
                </div>

                {/* What's included (6-item 2-col desktop / 1-col mobile grid) */}
                <div className="mt-9">
                  <h2 className="font-home text-[22px] font-semibold tracking-[-.02em] text-ink sm:text-[24px]">
                    What&apos;s included
                  </h2>
                  <ul className="mt-5 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
                    {includedItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <li key={item.title} className="flex items-start gap-3.5">
                          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-deep">
                            <Icon size={18} aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[15px] font-semibold leading-snug text-ink">
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-[13.5px] leading-5 text-slate-600">
                              {item.caption}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* Your trip at a glance (Timeline + Optional Stops + Real Road Map Card) */}
                <div className="mt-11 border-t border-[#EAECEF] pt-10">
                  <h2 className="font-home text-[22px] font-semibold tracking-[-.02em] text-ink sm:text-[24px]">
                    Your trip at a glance
                  </h2>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D5DAE1] bg-white px-3 py-1 text-[13px] font-medium tabular-nums text-ink">
                      <Clock3 size={14} className="text-slate-600" aria-hidden="true" />
                      {durationText}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D5DAE1] bg-white px-3 py-1 text-[13px] font-medium tabular-nums text-ink">
                      <ArrowLeftRight size={14} className="text-slate-600" aria-hidden="true" />
                      {distanceKm} km
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D5DAE1] bg-white px-3 py-1 text-[13px] font-medium text-ink">
                      <CarFront size={14} className="text-slate-600" aria-hidden="true" />
                      Private driver
                    </span>
                  </div>

                  {/* Vertical timeline */}
                  <ol className="relative mt-6 ml-2.5 space-y-6 border-l-2 border-[#E3E5E8] pl-6">
                    {/* Pick up */}
                    <li className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[33px] top-1 grid size-4 place-items-center rounded-full border-2 border-ink bg-white"
                      >
                        <span className="size-1.5 rounded-full bg-ink" />
                      </span>
                      <h3 className="text-[16px] font-semibold text-ink">Pick up</h3>
                      <p className="mt-1 text-[14.5px] leading-6 text-slate-600">
                        Your driver will meet you at your address in {route.from.name}.
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <span className="rounded-md bg-[#F2F4F8] px-2.5 py-1 text-[12.5px] font-medium text-ink">
                          Help with your luggage
                        </span>
                        <span className="rounded-md bg-[#F2F4F8] px-2.5 py-1 text-[12.5px] font-medium text-ink">
                          {waitingSummary}
                        </span>
                      </div>
                    </li>

                    {/* Trip */}
                    <li className="relative">
                      <h3 className="text-[16px] font-semibold text-ink">Trip</h3>
                      <p className="mt-1 text-[14.5px] leading-6 text-slate-600">
                        Travel directly in private, air-conditioned comfort for about {durationText}.
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <span className="rounded-md bg-[#F2F4F8] px-2.5 py-1 text-[12.5px] font-medium text-ink">
                          Smoke-free
                        </span>
                        <span className="rounded-md bg-[#F2F4F8] px-2.5 py-1 text-[12.5px] font-medium text-ink">
                          Air conditioning
                        </span>
                        <span className="rounded-md bg-[#F2F4F8] px-2.5 py-1 text-[12.5px] font-medium text-ink">
                          Private vehicle
                        </span>
                        {incLines.included.map((line) => (
                          <span
                            key={line}
                            className="rounded-md bg-brand-soft px-2.5 py-1 text-[12.5px] font-medium text-brand-deep"
                          >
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
                          className="absolute -left-[32px] top-1.5 size-3.5 rounded-full border-2 border-slate-400 bg-white"
                        />
                        <h3 className="text-[16px] font-semibold text-ink">Stops along the way</h3>
                        <p className="mt-1 text-[14px] text-slate-600">{en["transfers.stopsNote"]}</p>
                        <ul className="scrollbar-none mt-3.5 flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-2">
                          {stops.map((stop) => (
                            <li
                              key={stop.id}
                              className="relative flex h-[210px] w-[220px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl border border-[#E5E7EB] bg-ink p-4 text-white"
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
                                className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/25"
                              />
                              <span className="relative inline-flex w-fit rounded-full bg-ink/80 px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-white backdrop-blur-xs">
                                {formatDuration(stop.durationMinutes)}
                              </span>
                              <div className="relative">
                                <p className="text-[15px] font-bold leading-snug text-white">
                                  {stop.name}
                                </p>
                                <p className="mt-1 text-[12.5px] tabular-nums text-white/85">
                                  +฿{Math.round(stop.priceMinor / 100).toLocaleString("en-US")}
                                </p>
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
                        className="absolute -left-[32px] top-1.5 size-3.5 rounded-full bg-ink"
                      />
                      <h3 className="text-[16px] font-semibold text-ink">{route.to.name}</h3>
                      <p className="mt-1 text-[14.5px] leading-6 text-slate-600">
                        Your driver will drop you off at your exact address in {route.to.name}.
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <span className="rounded-md bg-[#F2F4F8] px-2.5 py-1 text-[12.5px] font-medium text-ink">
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
              <div className="mt-12">
                <TransferVehiclesSection
                  vehicles={vehicleCards}
                  estimateFootnote={en["transfers.estimate"]}
                  hasLivePrices={pricesMinor !== null}
                />
              </div>

              {/* Section 3: Reviews / Why travel with Waydidi (warm Waydidi surface, zero fake reviews) */}
              <section id="reviews" className="mt-12 scroll-mt-[150px] border-t border-[#EAECEF] pt-10">
                <RouteReviewsStrip
                  routeSlug={route.slug}
                  routeTitle={routeTitle}
                  reviews={routeReviews.reviews}
                  totalCount={routeReviews.totalCount}
                  averageRating={routeReviews.averageRating}
                />
                <div className="rounded-[24px] border border-brand/15 bg-cream p-6 sm:p-8">
                  <div className="text-center">
                    <h2 className="font-home text-[22px] font-semibold tracking-[-.02em] text-ink sm:text-[26px]">
                      Why travel with Waydidi
                    </h2>
                    <p className="mx-auto mt-2 max-w-[520px] text-[14.5px] leading-6 text-slate-600">
                      Private door-to-door transfers across Thailand with local support before, during, and after pickup.
                    </p>
                    <div className="mt-4 flex justify-center">
                      <a
                        href={WAYDIDI_TRIPADVISOR_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-tap items-center gap-2.5 rounded-full border border-[#DDE2E8] bg-white px-5 text-[14px] font-semibold text-[#002B11] shadow-xs transition hover:border-brand/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                      >
                        <Image
                          src="/tripadvisor-owl.webp"
                          alt=""
                          width={256}
                          height={165}
                          unoptimized
                          aria-hidden="true"
                          className="h-[20px] w-auto shrink-0"
                        />
                        <span>Read verified reviews on TripAdvisor</span>
                        <ExternalLink size={14} className="text-slate-400" aria-hidden="true" />
                      </a>
                    </div>
                  </div>

                  <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="rounded-2xl border border-[#EFE6DA] bg-white p-5">
                      <CarFront size={20} className="text-brand-deep" aria-hidden="true" />
                      <h3 className="mt-3 text-[15px] font-bold text-ink">Private door-to-door car</h3>
                      <p className="mt-1.5 text-[13.5px] leading-5 text-slate-600">
                        Your vehicle is reserved solely for your group—no shared shuttles, no waiting for other passengers.
                      </p>
                    </div>

                    <div className="rounded-2xl border border-[#EFE6DA] bg-white p-5">
                      <MessageCircle size={20} className="text-brand-deep" aria-hidden="true" />
                      <h3 className="mt-3 text-[15px] font-bold text-ink">English-speaking support</h3>
                      <p className="mt-1.5 text-[13.5px] leading-5 text-slate-600">
                        Reach our Thailand operations team anytime on WhatsApp or live chat if your travel plans shift.
                      </p>
                    </div>

                    <div className="rounded-2xl border border-[#EFE6DA] bg-white p-5">
                      <ShieldCheck size={20} className="text-brand-deep" aria-hidden="true" />
                      <h3 className="mt-3 text-[15px] font-bold text-ink">Upfront confirmed fare</h3>
                      <p className="mt-1.5 text-[13.5px] leading-5 text-slate-600">
                        See your exact total for your route and vehicle class before paying—zero meter surprises.
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 4: Good to know + Route FAQ */}
              <section id="good-to-know" className="mt-12 scroll-mt-[150px] border-t border-[#EAECEF] pt-10">
                <h2 className="font-home text-[22px] font-semibold tracking-[-.02em] text-ink sm:text-[24px]">
                  Good to know
                </h2>
                <ul className="mt-5 space-y-3.5">
                  {goodToKnowItems.map((line) => (
                    <li key={line} className="flex items-start gap-3 text-[14.5px] leading-6 text-ink">
                      <Check size={18} className="mt-1 shrink-0 text-success" aria-hidden="true" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>

                {/* Route FAQ Accordion */}
                <div id="faq" className="mt-11 border-t border-[#EAECEF] pt-10">
                  <h2 className="font-home text-[22px] font-semibold tracking-[-.02em] text-ink sm:text-[24px]">
                    {en["transfers.faq"]}
                  </h2>
                  <div className="mt-4 divide-y divide-[#EAECEF] rounded-2xl border border-[#E5E7EB] bg-white">
                    {faq.map((item) => (
                      <details key={item.q} className="group px-5 py-4">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-semibold text-ink marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep">
                          <span>{item.q}</span>
                          <ChevronDown
                            size={18}
                            className="shrink-0 text-slate-500 transition-transform duration-200 group-open:rotate-180"
                            aria-hidden="true"
                          />
                        </summary>
                        <p className="mt-3 text-[14.5px] leading-6 text-slate-600">{item.a}</p>
                      </details>
                    ))}
                  </div>
                </div>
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

        {/* Destination Guides & Hub Links */}
        <section aria-label="Destination guides and route hubs" className="border-t border-[#EAECEF] bg-[#F8F9FB] py-8">
          <div className="mx-auto flex max-w-[1160px] flex-wrap items-center gap-3 px-4 sm:px-6">
            {destinationLinks.map((d) => (
              <Link
                key={d.slug}
                href={`/destinations/${d.slug}`}
                className="inline-flex min-h-tap items-center rounded-full border border-[#E3E5E8] bg-white px-4 text-[13.5px] font-semibold text-brand-deep transition hover:border-brand/60 hover:underline"
              >
                {d.name} destination guide
              </Link>
            ))}
            {hubs.map((c) => (
              <Link
                key={c.slug}
                href={`/transfers/city/${c.slug}`}
                className="inline-flex min-h-tap items-center rounded-full border border-[#E3E5E8] bg-white px-4 text-[13.5px] font-semibold text-brand-deep transition hover:border-brand/60 hover:underline"
              >
                {en["transfers.cityTitle"].replace("{city}", c.name)}
              </Link>
            ))}
            {routesIndexLive && (
              <Link
                href="/transfers"
                prefetch={false}
                className="inline-flex min-h-tap items-center rounded-full border border-[#E3E5E8] bg-white px-4 text-[13.5px] font-semibold text-brand-deep transition hover:border-brand/60 hover:underline"
              >
                {en["transfers.all"]}
              </Link>
            )}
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
