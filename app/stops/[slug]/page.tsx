import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  ChevronDown,
  Clock3,
  Lightbulb,
  Luggage,
  Route,
  Shirt,
  Sun,
  Ticket,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import {
  Breadcrumbs,
  JsonLd,
  SHARE_IMAGE,
  breadcrumbSchema,
  faqSchema,
  sightseeingStopMetaDescription,
  sightseeingStopMetaTitle,
} from "@/components/seo";
import { SITE_URL } from "@/lib/public-content";
import {
  buildStopBookingHref,
  getPublicSightseeingStopBySlug,
  loadPublicSightseeingStops,
} from "@/lib/sightseeing-stops-public";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const stop = await getPublicSightseeingStopBySlug(slug);
  if (!stop) {
    return {
      title: "Sightseeing Stop Not Found | Waydidi",
      robots: { index: false, follow: false },
    };
  }
  const url = `${SITE_URL}/stops/${stop.slug}`;
  const title = sightseeingStopMetaTitle(stop);
  const description = sightseeingStopMetaDescription(stop);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: "article",
      images: [SHARE_IMAGE],
    },
  };
}

export default async function SightseeingStopDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const allStops = await loadPublicSightseeingStops();
  const stop = allStops.find((item) => item.slug === slug.trim().toLowerCase());
  if (!stop) notFound();

  const relatedStops = allStops
    .filter((item) => item.slug !== stop.slug)
    .sort(
      (a, b) =>
        Number(b.corridorGroup === stop.corridorGroup) -
        Number(a.corridorGroup === stop.corridorGroup),
    )
    .slice(0, 3);

  const urlPath = `/stops/${stop.slug}`;
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Sightseeing Stops", path: "/stops" },
    { name: stop.name, path: urlPath },
  ];

  const attractionSchema = {
    "@context": "https://schema.org",
    "@type": "TouristAttraction",
    name: stop.name,
    description: stop.description,
    url: `${SITE_URL}${urlPath}`,
    address: {
      "@type": "PostalAddress",
      addressRegion: stop.province,
      addressCountry: "TH",
    },
    offers: {
      "@type": "Offer",
      name: `En-route private transfer stop at ${stop.name} (${stop.recommendedDurationLabel})`,
      price: stop.extraStopFeeThb,
      priceCurrency: "THB",
      availability: "https://schema.org/InStock",
    },
  };

  const primaryBookingHref = buildStopBookingHref(stop);

  return (
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd
        data={[
          breadcrumbSchema(crumbs),
          attractionSchema,
          ...(stop.faq.length > 0 ? [faqSchema([...stop.faq])] : []),
        ]}
      />

      {/* 1. Light/Canvas Split Hero */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                {stop.province} · {stop.region} · Fixed stop fee +฿
                {stop.extraStopFeeThb.toLocaleString()} / vehicle
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                {stop.name}
              </h1>
              <p className="mt-1 text-[14.5px] font-medium text-[#5B616E]">{stop.thaiName}</p>
              <p className="mt-3.5 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                {stop.tagline}
              </p>

              <div className="mt-6 grid max-w-md grid-cols-2 gap-3">
                <div className="rounded-xl border border-black/[0.08] bg-white px-4 py-3">
                  <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#5B616E]">
                    Recommended stop
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-[18px] font-semibold text-[#15161C]">
                    <Clock3 className="size-4 text-brand-deep" aria-hidden="true" />
                    {stop.recommendedDurationLabel}
                  </p>
                </div>
                <div className="rounded-xl border border-black/[0.08] bg-white px-4 py-3">
                  <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#5B616E]">
                    Extra stop fee
                  </p>
                  <p className="mt-1 text-[18px] font-semibold text-brand-deep">
                    +฿{stop.extraStopFeeThb.toLocaleString()}
                    <span className="ml-1 text-[12px] font-normal text-[#5B616E]">/ car</span>
                  </p>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href={primaryBookingHref}
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Book transfer with this stop
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/stops"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-5 py-3 text-[14.5px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  All stops
                </Link>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[4/3] w-full">
                <Image
                  src={stop.heroImage}
                  alt={`${stop.name}, ${stop.province}`}
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1023px) 100vw, 44vw"
                  className="object-cover"
                />
              </div>
              <div className="border-t border-black/[0.08] px-4 py-3">
                <p className="text-[11.5px] font-semibold uppercase tracking-wider text-brand-deep">
                  Best timing window
                </p>
                <p className="mt-0.5 text-[14px] font-medium text-[#15161C]">{stop.bestTimeOfDay}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Overview + Corridors Passing By */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                About this stop
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                Why stop at {stop.name} on your transfer
              </h2>
              <p className="mt-4 text-[15px] leading-[1.7] text-[#4A4F5A] sm:text-[16px]">
                {stop.description}
              </p>

              <ul className="mt-6 space-y-2.5">
                {stop.highlights.map((highlight) => (
                  <li
                    key={highlight}
                    className="flex items-start gap-2.5 text-[15px] font-medium text-[#15161C]"
                  >
                    <BadgeCheck
                      className="mt-0.5 size-4 shrink-0 text-brand-deep"
                      aria-hidden="true"
                    />
                    <span>{highlight}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-9 rounded-2xl border border-brand/25 bg-brand-wash p-6">
                <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
                  <Lightbulb className="size-4" aria-hidden="true" />
                  Local timing tips
                </p>
                <h3 className="mt-2 text-[19px] font-semibold text-[#15161C]">
                  Plan your visit smoothly
                </h3>
                <ol className="mt-4 space-y-3">
                  {stop.insiderTips.map((tip, index) => (
                    <li
                      key={tip}
                      className="flex items-start gap-3 text-[14.5px] leading-[1.6] text-[#4A4F5A]"
                    >
                      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] font-semibold text-ink">
                        {index + 1}
                      </span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <aside className="space-y-6">
              <div className="rounded-2xl border border-black/[0.08] bg-white p-6">
                <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
                  <Route className="size-4" aria-hidden="true" />
                  Transfer corridors passing by
                </p>
                <h3 className="mt-1.5 text-[19px] font-semibold text-[#15161C]">
                  Pick your route with this stop
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-[1.55] text-[#4A4F5A]">
                  Fixed extra stop fee:{" "}
                  <strong className="text-[#15161C]">+฿{stop.extraStopFeeThb.toLocaleString()}</strong>{" "}
                  per private vehicle.
                </p>

                <div className="mt-4 space-y-3">
                  {stop.corridors.map((corridor) => (
                    <div
                      key={corridor.id}
                      className="rounded-xl border border-black/[0.08] bg-canvas p-4"
                    >
                      <p className="text-[15px] font-semibold text-[#15161C]">{corridor.label}</p>
                      <p className="mt-1 text-[12.5px] text-[#5B616E]">
                        Typical drive: {corridor.typicalDrive} · ~{corridor.detourMinutes} min detour
                      </p>
                      <Link
                        href={buildStopBookingHref(stop, corridor)}
                        className="mt-3 inline-flex min-h-tap items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-[13.5px] font-semibold text-ink transition hover:bg-brand-hover"
                      >
                        Book transfer with this stop
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-black/[0.08] bg-canvas p-6">
                <h3 className="text-[18px] font-semibold text-[#15161C]">
                  Practical visitor details
                </h3>
                <dl className="mt-4 space-y-3 text-[14px]">
                  <div className="flex items-start gap-2.5">
                    <Clock3 className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <dt className="font-semibold text-[#15161C]">Opening hours</dt>
                      <dd className="text-[#4A4F5A]">{stop.openingHours}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Sun className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <dt className="font-semibold text-[#15161C]">Best time of day</dt>
                      <dd className="text-[#4A4F5A]">{stop.bestTimeOfDay}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Ticket className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <dt className="font-semibold text-[#15161C]">Tickets &amp; fees</dt>
                      <dd className="text-[#4A4F5A]">{stop.ticketNote}</dd>
                    </div>
                  </div>
                  {stop.dressCode && (
                    <div className="flex items-start gap-2.5">
                      <Shirt className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                      <div>
                        <dt className="font-semibold text-[#15161C]">Dress code &amp; footwear</dt>
                        <dd className="text-[#4A4F5A]">{stop.dressCode}</dd>
                      </div>
                    </div>
                  )}
                  <div className="flex items-start gap-2.5">
                    <Luggage className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <dt className="font-semibold text-[#15161C]">Luggage storage</dt>
                      <dd className="text-[#4A4F5A]">
                        Your suitcases stay locked inside your private Waydidi car with your driver
                        nearby.
                      </dd>
                    </div>
                  </div>
                </dl>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* 3. Stop FAQ */}
      {stop.faq.length > 0 && (
        <section className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
          <div className="mx-auto max-w-[900px] px-4 sm:px-6 lg:px-8">
            <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
              Questions about stopping at {stop.name}
            </h2>
            <div className="mt-6 space-y-3">
              {stop.faq.map((item) => (
                <details
                  key={item.q}
                  className="group rounded-2xl border border-black/[0.08] bg-white px-5 py-1"
                >
                  <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 py-3 text-[15.5px] font-semibold text-[#15161C] [&::-webkit-details-marker]:hidden">
                    <span>{item.q}</span>
                    <ChevronDown
                      className="size-4 shrink-0 text-[#5B616E] transition-transform duration-200 group-open:rotate-180 group-open:text-brand-deep"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="border-t border-black/[0.06] pb-4 pt-3 text-[14.5px] leading-[1.65] text-[#4A4F5A]">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4. Related Stops */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                More Thailand en-route stops
              </p>
              <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
                Other stops along nearby routes
              </h2>
            </div>
            <Link
              href="/stops"
              className="inline-flex min-h-tap items-center gap-1.5 text-[14px] font-semibold text-brand-deep hover:underline"
            >
              View full directory
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-6 grid gap-5 sm:grid-cols-3">
            {relatedStops.map((item) => (
              <Link
                key={item.slug}
                href={`/stops/${item.slug}`}
                className="group overflow-hidden rounded-2xl border border-black/[0.08] bg-white transition hover:border-brand/70"
              >
                <div className="relative h-40 overflow-hidden bg-[#15161C]">
                  <Image
                    src={item.heroImage}
                    alt={item.name}
                    fill
                    unoptimized
                    sizes="(max-width: 639px) 100vw, 33vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                  <span className="absolute right-3 top-3 rounded-full bg-brand px-2.5 py-0.5 text-[11.5px] font-semibold text-ink">
                    +฿{item.extraStopFeeThb.toLocaleString()}
                  </span>
                  <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
                    <p className="text-[11.5px] font-medium text-[#FFB55A]">{item.province}</p>
                    <p className="text-[16.5px] font-semibold leading-tight">{item.name}</p>
                  </div>
                </div>
                <div className="p-4">
                  <p className="text-[13px] text-[#4A4F5A]">
                    {item.recommendedDurationLabel} · {item.corridors[0]?.label}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
