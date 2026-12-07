import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Clock3,
  Lightbulb,
  Luggage,
  MapPin,
  Route,
  Shirt,
  Sun,
  Ticket,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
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
  return {
    title: `${stop.name} En-Route Transfer Stop (+฿${stop.extraStopFeeThb.toLocaleString()}) | Waydidi`,
    description: `${stop.tagline} Recommended duration: ${stop.recommendedDurationLabel}. Fixed extra stop fee +฿${stop.extraStopFeeThb.toLocaleString()} per private vehicle along ${stop.corridors[0]?.label ?? "Thailand transfer routes"}.`,
    alternates: { canonical: url },
    openGraph: {
      title: `${stop.name} — Private Transfer Sightseeing Stop | Waydidi`,
      description: stop.tagline,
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
    .sort((a, b) => Number(b.corridorGroup === stop.corridorGroup) - Number(a.corridorGroup === stop.corridorGroup))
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
    <main className="font-home bg-white text-plum">
      <JsonLd
        data={[
          breadcrumbSchema(crumbs),
          attractionSchema,
          ...(stop.faq.length > 0 ? [faqSchema([...stop.faq])] : []),
        ]}
      />

      {/* 1. Stop Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(255,138,5,0.28),transparent_52%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-6 grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12px] font-bold text-brand-soft ring-1 ring-white/15">
                  <MapPin size={13} aria-hidden="true" />
                  {stop.province} · {stop.region}
                </span>
                <span className="rounded-full bg-brand px-3 py-1 text-[12px] font-black text-ink">
                  Fixed stop fee +฿{stop.extraStopFeeThb.toLocaleString()} / vehicle
                </span>
              </div>

              <h1 className="mt-4 text-[34px] font-black leading-[1.06] tracking-[-.035em] text-white sm:text-[46px]">
                {stop.name}
              </h1>
              <p className="mt-1.5 text-[15px] font-bold text-white/65">{stop.thaiName}</p>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-white/85 sm:text-[17.5px]">
                {stop.tagline}
              </p>

              <div className="mt-6 grid grid-cols-2 gap-3 sm:max-w-lg">
                <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/65">Recommended Stop</p>
                  <p className="mt-1 flex items-center gap-1.5 text-[19px] font-black text-white">
                    <Clock3 size={17} className="text-brand" aria-hidden="true" />
                    {stop.recommendedDurationLabel}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/65">Fixed Extra Stop Fee</p>
                  <p className="mt-1 text-[19px] font-black text-brand">
                    +฿{stop.extraStopFeeThb.toLocaleString()}
                    <span className="ml-1 text-[12px] font-bold text-white/75">/ car</span>
                  </p>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href={primaryBookingHref}
                  className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-brand px-7 text-[15px] font-black text-ink transition hover:bg-brand-hover"
                >
                  Book Transfer with This Stop
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <Link
                  href="/stops"
                  className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-white/12 px-5 text-[14px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  <ArrowLeft size={16} aria-hidden="true" />
                  All sightseeing stops
                </Link>
              </div>
            </div>

            <div className="overflow-hidden rounded-[28px] border border-white/15 bg-plum shadow-2xl">
              <div className="relative aspect-[4/3] w-full overflow-hidden">
                <Image
                  src={stop.heroImage}
                  alt={`${stop.name}, ${stop.province}`}
                  fill
                  unoptimized
                  sizes="(max-width: 1023px) 100vw, 45vw"
                  className="object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-plum/90 via-plum/40 to-transparent p-5">
                  <p className="text-[12px] font-bold uppercase tracking-wider text-brand-soft">
                    Best Timing Window
                  </p>
                  <p className="mt-1 text-[14.5px] font-bold text-white">{stop.bestTimeOfDay}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Overview + Corridors Passing Right By */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                About This Stop
              </p>
              <h2 className="mt-2 text-[28px] font-black tracking-[-.03em] text-plum sm:text-[34px]">
                Why stop at {stop.name} on your transfer
              </h2>
              <p className="mt-4 text-[15.5px] leading-8 text-slate-700">{stop.description}</p>

              <ul className="mt-6 space-y-3">
                {stop.highlights.map((highlight) => (
                  <li key={highlight} className="flex items-start gap-3 text-[15px] font-semibold text-plum">
                    <BadgeCheck size={19} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    <span>{highlight}</span>
                  </li>
                ))}
              </ul>

              {/* Insider Local Timing Tips */}
              <div className="mt-10 rounded-[26px] border border-orange-200/80 bg-brand-wash/70 p-6 sm:p-7">
                <p className="inline-flex items-center gap-2 text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                  <Lightbulb size={16} aria-hidden="true" />
                  Insider Local Timing Tips
                </p>
                <h3 className="mt-2 text-[22px] font-black text-plum">
                  Plan your visit like a Thailand local
                </h3>
                <ol className="mt-4 space-y-3.5">
                  {stop.insiderTips.map((tip, index) => (
                    <li key={tip} className="flex items-start gap-3 text-[14.5px] leading-7 text-slate-700">
                      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] font-black text-ink">
                        {index + 1}
                      </span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            {/* Right column: Corridors & Practical Notes */}
            <aside className="space-y-6">
              <div className="rounded-[26px] border border-slate-200 bg-white p-6 shadow-[0_4px_20px_rgba(33,23,38,.06)]">
                <p className="inline-flex items-center gap-1.5 text-[12px] font-black uppercase tracking-[.15em] text-brand-deep">
                  <Route size={15} aria-hidden="true" />
                  Transfer Corridors Passing By
                </p>
                <h3 className="mt-1.5 text-[21px] font-black text-plum">
                  Pick your route with this stop
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-6 text-slate-600">
                  Every corridor below passes near {stop.name} with minimal highway detour. Fixed extra stop fee:{" "}
                  <strong className="text-plum">+฿{stop.extraStopFeeThb.toLocaleString()}</strong> per private car.
                </p>

                <div className="mt-5 space-y-3">
                  {stop.corridors.map((corridor) => (
                    <div
                      key={corridor.id}
                      className="rounded-2xl border border-slate-200 bg-canvas/80 p-4 transition hover:border-brand/60"
                    >
                      <p className="text-[15px] font-black text-plum">{corridor.label}</p>
                      <p className="mt-1 text-[12.5px] font-semibold text-slate-600">
                        Typical drive: {corridor.typicalDrive} · ~{corridor.detourMinutes} min detour
                      </p>
                      <Link
                        href={buildStopBookingHref(stop, corridor)}
                        className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-brand px-4 py-1.5 text-[13px] font-black text-ink transition hover:bg-brand-hover"
                      >
                        Book Transfer with This Stop
                        <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </div>
                  ))}
                </div>
              </div>

              {/* Practical Visitor Facts */}
              <div className="rounded-[26px] border border-slate-200 bg-canvas p-6">
                <h3 className="text-[18px] font-black text-plum">Practical visitor details</h3>
                <dl className="mt-4 space-y-3.5 text-[14px]">
                  <div className="flex items-start gap-3">
                    <Clock3 size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <dt className="font-black text-plum">Opening hours</dt>
                      <dd className="text-slate-600">{stop.openingHours}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Sun size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <dt className="font-black text-plum">Best time of day</dt>
                      <dd className="text-slate-600">{stop.bestTimeOfDay}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Ticket size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <dt className="font-black text-plum">Tickets &amp; fees</dt>
                      <dd className="text-slate-600">{stop.ticketNote}</dd>
                    </div>
                  </div>
                  {stop.dressCode && (
                    <div className="flex items-start gap-3">
                      <Shirt size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                      <div>
                        <dt className="font-black text-plum">Dress code &amp; footwear</dt>
                        <dd className="text-slate-600">{stop.dressCode}</dd>
                      </div>
                    </div>
                  )}
                  <div className="flex items-start gap-3">
                    <Luggage size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <dt className="font-black text-plum">Luggage storage</dt>
                      <dd className="text-slate-600">
                        Your suitcases stay safely inside your locked private Waydidi car with your driver nearby.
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
        <section className="bg-canvas py-12 sm:py-16">
          <div className="mx-auto max-w-[900px] px-4 sm:px-6 lg:px-8">
            <h2 className="text-[26px] font-black tracking-[-.03em] text-plum sm:text-[32px]">
              Questions about stopping at {stop.name}
            </h2>
            <div className="mt-6 space-y-3">
              {stop.faq.map((item) => (
                <details
                  key={item.q}
                  className="rounded-2xl border border-slate-200/90 bg-white px-5 py-4"
                >
                  <summary className="cursor-pointer list-none text-[16px] font-black text-plum">
                    {item.q}
                  </summary>
                  <p className="mt-3 text-[14.5px] leading-7 text-slate-600">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4. Related Sightseeing Stops */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                More Thailand En-Route Ideas
              </p>
              <h2 className="mt-1.5 text-[26px] font-black tracking-[-.03em] text-plum sm:text-[32px]">
                Other sightseeing stops travelers love
              </h2>
            </div>
            <Link
              href="/stops"
              className="inline-flex items-center gap-1.5 text-[14px] font-black text-brand-deep hover:underline"
            >
              View full directory
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-6 grid gap-5 sm:grid-cols-3">
            {relatedStops.map((item) => (
              <Link
                key={item.slug}
                href={`/stops/${item.slug}`}
                className="group overflow-hidden rounded-[22px] border border-slate-200 bg-white transition hover:border-brand/60 hover:shadow-md"
              >
                <div className="relative h-40 overflow-hidden bg-plum">
                  <Image
                    src={item.heroImage}
                    alt={item.name}
                    fill
                    unoptimized
                    sizes="(max-width: 639px) 100vw, 33vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-plum/80 via-plum/20 to-transparent" />
                  <span className="absolute right-3 top-3 rounded-full bg-brand px-2.5 py-0.5 text-[11.5px] font-black text-ink">
                    +฿{item.extraStopFeeThb.toLocaleString()}
                  </span>
                  <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
                    <p className="text-[11px] font-bold text-brand-soft">{item.province}</p>
                    <p className="text-[17px] font-black leading-tight">{item.name}</p>
                  </div>
                </div>
                <div className="p-4">
                  <p className="text-[13px] font-semibold text-slate-600">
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
