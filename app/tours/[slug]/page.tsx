import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Backpack,
  CalendarDays,
  CheckCircle2,
  Clock,
  Landmark,
  MapPin,
  ShieldCheck,
  Shirt,
  X,
} from "lucide-react";
import { HighlightsCard } from "@/components/itinerary/highlights-card";
import { InfoRow } from "@/components/itinerary/info-row";
import { PageTools } from "@/components/itinerary/page-tools";
import { SectionTabs } from "@/components/itinerary/section-tabs";
import { StopPhoto } from "@/components/itinerary/stop-photo";
import { TripGallery } from "@/components/itinerary/trip-gallery";
import { TripMap, type MapPlace } from "@/components/itinerary/trip-map";
import { StagingTourActions } from "@/components/tours/staging-tour-actions";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";
import {
  STAGING_TOUR_GROUPS,
  getStagingTourBySlug,
} from "@/lib/staging-novatrip-tours";
import { isStagingOnlyBuild } from "@/lib/staging-only";
import { fill, tripWords } from "@/lib/trip-i18n";
import type { TripPhoto } from "@/lib/trip-photos";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  if (!isStagingOnlyBuild()) notFound();
  const { slug } = await params;
  const tour = getStagingTourBySlug(slug);
  if (!tour) notFound();
  return {
    title: `${tour.title} · Waydidi`,
    description: `${tour.duration} experience in ${tour.location} departing from ${tour.departingFrom}. From THB ${tour.priceThb} ${tour.priceUnit}.`,
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

export default async function StagingTourPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  if (!isStagingOnlyBuild()) notFound();
  const { slug } = await params;
  const tour = getStagingTourBySlug(slug);
  if (!tour) notFound();

  const w = tripWords("en");
  const group = STAGING_TOUR_GROUPS.find((g) =>
    g.tours.some((item) => item.id === tour.id),
  );

  const galleryPhotos: TripPhoto[] = tour.gallery.map((photo) => ({
    src: photo.url,
    stop: photo.caption,
  }));

  const highlightItems = [
    ...new Set([
      ...tour.highlights,
      fill(w.hlCancel, { hours: FULL_REFUND_HOURS }),
    ]),
  ];

  const mapPlaces: MapPlace[] = [
    {
      id: `pickup-${tour.id}`,
      kind: "pickup",
      lat: tour.pickupCoords.lat,
      lng: tour.pickupCoords.lng,
      name: tour.departingFrom,
      photo: null,
      subtitle: `${w.departure} · ${tour.startTime}`,
      detail: tour.location,
    },
    ...tour.stops.map((stop, index) => ({
      id: `${tour.id}-${stop.id}`,
      kind: "stop" as const,
      number: index + 1,
      lat: stop.lat,
      lng: stop.lng,
      name: stop.name,
      photo: stop.photos[0] ?? null,
      subtitle: w.mapAttraction,
      detail: stop.area,
    })),
  ];

  const tabs = [
    { id: "highlights", label: w.highlights },
    { id: "expect", label: w.tabExpect },
    { id: "includes", label: w.tabIncludes },
  ];

  const card =
    "-mx-4 scroll-mt-[124px] bg-white px-4 py-6 sm:scroll-mt-[130px] sm:px-7 lg:mx-0 lg:rounded-2xl lg:border lg:border-slate-200/80 lg:p-8 lg:shadow-[0_1px_3px_rgba(15,23,42,.04)]";
  const heading =
    "border-l-4 border-brand pl-3 text-[22px] font-semibold leading-7 tracking-[-.02em]";
  const dot =
    "absolute left-0 top-0 grid size-10 place-items-center rounded-full";

  const chips = [
    tour.priceUnit === "per boat" ? "Private boat & crew" : "Private car & driver",
    w.hotelPickup,
    `${tour.durationHours} hours`,
    `${tour.stops.length} ${tour.stops.length === 1 ? "stop" : "stops"}`,
  ];

  return (
    <main className="font-home bg-canvas text-plum pb-40 lg:pb-16">
      <div className="relative overflow-hidden bg-slate-950">
        {galleryPhotos[0] && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={galleryPhotos[0].src}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hidden h-full w-full scale-110 object-cover opacity-45 blur-xl sm:block lg:hidden"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-20 h-24 bg-gradient-to-b from-black/55 via-black/25 to-transparent sm:h-28"
        />
        <div className="relative mx-auto max-w-[880px] lg:max-w-none">
          <TripGallery photos={galleryPhotos} words={w} />
        </div>
      </div>

      <div className="lg:border-b lg:border-slate-100 lg:bg-white">
        <div
          className={`relative z-10 mx-auto max-w-[880px] bg-white px-4 pb-6 pt-6 sm:px-7 lg:mt-0 lg:max-w-[1200px] lg:rounded-none lg:px-6 lg:py-5 ${
            galleryPhotos.length ? "-mt-5 rounded-t-card" : ""
          }`}
        >
          <Link
            href="/#staging-tour-showcase-heading"
            className="inline-flex items-center gap-1 text-[14px] font-semibold text-slate-600 transition-colors hover:text-brand-deep"
          >
            ← All tours
          </Link>

          <h1 className="mt-2 text-[32px] font-semibold leading-[1.1] tracking-[-.03em] sm:text-[40px] lg:text-[38px] md:tracking-[-.02em]">
            {tour.title}
          </h1>

          <div className="mt-2 flex flex-col gap-1 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-5 lg:gap-y-1">
            <p className="text-[17px] text-slate-600 lg:text-[15px]">
              Departing from{" "}
              <span className="font-semibold text-plum">{tour.departingFrom}</span>
            </p>

            <p className="text-[15px] font-semibold text-brand-deep">
              {group ? `${group.title} · ` : ""}
              {tour.priceUnit === "per boat" ? "Private boat tour" : w.privateTrip}
            </p>

            <p className="flex items-center gap-1.5 text-[15px] text-slate-700">
              <CalendarDays size={15} className="shrink-0 text-slate-500" />
              {tour.duration} · {tour.startTime} – {tour.returnTime}
            </p>
          </div>

          <ul className="mt-4 flex flex-wrap gap-2 text-[15px] text-slate-700 lg:mt-3 lg:text-[14px]">
            {chips.map((chip) => (
              <li key={chip} className="rounded-md bg-slate-100 px-3 py-1.5">
                {chip}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <SectionTabs tabs={tabs} label={w.sectionsNav} />

      <div className="mx-auto mt-5 grid max-w-[880px] gap-4 px-4 lg:mt-6 lg:max-w-[1200px] lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-x-8 lg:gap-y-6 lg:px-6">
        <div className="grid min-w-0 gap-4 lg:col-start-1 lg:gap-6">
        <section id="highlights" aria-label={w.highlights} className={card}>
          <div className="rounded-card bg-[#fcfaf8] px-5 py-5 ring-1 ring-slate-100 sm:px-6">
            <ul className="grid gap-3 text-[17px] leading-6 text-plum">
              <li className="flex gap-3">
                <Landmark
                  size={22}
                  aria-hidden
                  className="mt-px shrink-0 text-emerald-600"
                />
                <ul className="grid gap-2.5">
                  {tour.stops.map((stop) => (
                    <li key={stop.id}>{stop.name}</li>
                  ))}
                </ul>
              </li>
              <li className="flex gap-3">
                <Clock
                  size={22}
                  aria-hidden
                  className="mt-px shrink-0 text-emerald-600"
                />
                <span>
                  {tour.startTime} – {tour.returnTime}
                </span>
              </li>
              <li className="flex gap-3">
                <MapPin
                  size={22}
                  aria-hidden
                  className="mt-px shrink-0 text-emerald-600"
                />
                <span>
                  Hotel pickup · {tour.departingFrom}
                </span>
              </li>
              <li className="flex gap-3">
                <ShieldCheck
                  size={22}
                  aria-hidden
                  className="mt-px shrink-0 text-emerald-600"
                />
                <span>
                  Free cancellation up to {FULL_REFUND_HOURS} hours before
                </span>
              </li>
            </ul>
            <TripMap places={mapPlaces} words={w} />
          </div>
          <div className="mt-5">
            <HighlightsCard items={highlightItems} words={w} />
          </div>
        </section>

        <section id="expect" className={card}>
          <h2 className={heading}>{w.tabExpect}</h2>
          <p className="mt-4 text-[17px] leading-7">
            {fill(w.expectIntro, { place: tour.departingFrom })}
          </p>
          <ul className="mt-3 grid gap-2.5 text-[17px] leading-7">
            {tour.stops.map((stop) => (
              <li key={stop.id} className="flex gap-3">
                <span
                  aria-hidden
                  className="mt-[11px] size-1.5 shrink-0 rounded-full bg-plum"
                />
                {stop.description}
              </li>
            ))}
          </ul>

          <h3 className="mt-8 text-[20px] font-semibold tracking-[-.02em]">
            {w.itineraryHeading}
          </h3>
          <div className="mt-5 grid gap-8">
            <div className="min-w-0 scroll-mt-[124px] sm:scroll-mt-[130px]">
              <ol className="relative grid min-w-0 gap-6 before:absolute before:bottom-5 before:left-5 before:top-5 before:w-0.5 before:-translate-x-1/2 before:bg-slate-200">
                <li className="relative min-h-10 min-w-0 pl-14">
                  <span
                    aria-hidden
                    className={`${dot} bg-brand-wash text-brand-deep`}
                  >
                    <MapPin size={20} />
                  </span>
                  <p className="pt-1.5 text-[18px] font-semibold tracking-[-.02em]">
                    <span className="tabular-nums">{tour.startTime}</span> ·{" "}
                    {w.departure}
                  </p>
                  <p className="mt-0.5 text-[15px] text-slate-600">
                    {tour.departingFrom}
                  </p>
                </li>

                {tour.stops.map((stop, index) => (
                  <li key={stop.id} className="relative min-w-0 pl-14">
                    <span
                      aria-hidden
                      className={`${dot} bg-brand-wash font-semibold text-brand-deep`}
                    >
                      {index + 1}
                    </span>
                    <h4 className="pt-1.5 text-[18px] font-semibold tracking-[-.02em]">
                      {stop.name}
                    </h4>
                    <p className="mt-0.5 text-[14px] text-slate-500">
                      {stop.area}
                    </p>
                    {stop.note && (
                      <p className="mt-1.5 whitespace-pre-line text-[14px] text-slate-600">
                        {stop.note}
                      </p>
                    )}
                    {stop.photos.length > 0 && (
                      <div className="mt-3 min-w-0">
                        <StopPhoto
                          photos={[...stop.photos]}
                          name={stop.name}
                          words={w}
                        />
                      </div>
                    )}
                  </li>
                ))}

                <li className="relative min-h-10 min-w-0 pl-14">
                  <span
                    aria-hidden
                    className={`${dot} bg-brand-wash text-brand-deep`}
                  >
                    <MapPin size={20} />
                  </span>
                  <p className="pt-1.5 text-[18px] font-semibold tracking-[-.02em]">
                    <span className="tabular-nums">{tour.returnTime}</span> ·{" "}
                    {w.returnLabel}
                  </p>
                  <p className="mt-0.5 text-[15px] text-slate-600">
                    {w.backAtHotel}
                  </p>
                </li>
              </ol>
              <p className="mt-4 text-[13px] text-slate-500">* {w.timesNote}</p>
            </div>
          </div>
        </section>

        <section id="includes" className={card}>
          <h2 className={heading}>{w.included}</h2>
          <ul className="mt-4 grid gap-3 text-[16px]">
            {tour.included.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <CheckCircle2
                  size={20}
                  className="mt-0.5 shrink-0 text-emerald-600"
                />
                {item}
              </li>
            ))}
            {tour.excluded.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <X size={20} className="mt-0.5 shrink-0 text-slate-400" />
                <span>
                  <span className="sr-only">{w.notIncluded}: </span>
                  {item}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-6 divide-y divide-slate-200 border-y border-slate-200">
            <InfoRow title="Pickup & drop-off" closeLabel={w.closeLabel}>
              <p>
                {fill(w.pickupAt, {
                  time: tour.startTime,
                  place: tour.departingFrom,
                })}
                .
              </p>
              <p className="mt-1.5">
                {fill(w.backAround, { time: tour.returnTime })} ({w.backAtHotel}).
              </p>
            </InfoRow>

            <InfoRow title="Know before you go" closeLabel={w.closeLabel}>
              <p className="font-semibold text-plum">{w.whatToBring}</p>
              <ul className="mt-1.5 grid gap-1.5">
                {tour.packing.map((item) => (
                  <li key={item} className="flex gap-2">
                    <Backpack
                      size={16}
                      className="mt-1 shrink-0 text-brand-text"
                    />
                    {item}
                  </li>
                ))}
              </ul>
              {tour.dressCode && (
                <p className="mt-3 flex gap-2">
                  <Shirt size={16} className="mt-1 shrink-0 text-brand-text" />
                  <span>{tour.dressCode}</span>
                </p>
              )}
            </InfoRow>

            <InfoRow title="Cancellation & terms" closeLabel={w.closeLabel}>
              <p>
                Free cancellation up to {FULL_REFUND_HOURS} hours before pickup;
                see the{" "}
                <Link
                  href="/refund-policy"
                  className="font-semibold text-brand-deep underline"
                >
                  {w.policy}
                </Link>
                .
              </p>
              <p className="mt-2">{w.timesNote}</p>
            </InfoRow>

            <InfoRow title="How it works" closeLabel={w.closeLabel}>
              <ol className="grid list-decimal gap-1.5 pl-5">
                <li>
                  Tap Book now to enter your preferred date, group size, and
                  pickup hotel, or tap Ask for a change for custom stops.
                </li>
                <li>
                  Your pre-filled request opens on WhatsApp so our local Waydidi
                  team can confirm availability and exact pickup time.
                </li>
                <li>
                  Receive your confirmed itinerary and driver details before
                  your tour morning.
                </li>
              </ol>
            </InfoRow>
          </div>
        </section>

        </div>

        <aside
          data-testid="desktop-booking-card"
          className="-mx-4 bg-white px-4 py-6 sm:px-7 lg:sticky lg:top-[140px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mx-0 lg:rounded-2xl lg:border lg:border-slate-200/80 lg:p-6 lg:shadow-[0_10px_30px_rgba(15,23,42,.08)]"
        >
          <StagingTourActions
            tourTitle={tour.title}
            priceThb={tour.priceThb}
            priceUnit={tour.priceUnit}
            departingFrom={tour.departingFrom}
            duration={tour.duration}
            startTime={tour.startTime}
            returnTime={tour.returnTime}
          />
          <p className="mt-4 text-[12px] text-slate-500">
            Free cancellation up to {FULL_REFUND_HOURS} hours before pickup;
            see the{" "}
            <Link href="/refund-policy" className="underline">
              {w.policy}
            </Link>
            .
          </p>
        </aside>

        <PageTools words={w} />
      </div>
    </main>
  );
}
