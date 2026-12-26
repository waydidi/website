import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  MapPin,
  MessageCircle,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import {
  Breadcrumbs,
  JsonLd,
  SHARE_IMAGE,
  airportMetaDescription,
  airportMetaTitle,
  breadcrumbSchema,
  faqSchema,
} from "@/components/seo";
import {
  BookingCtaBanner,
  ExploreMoreTransfersStrip,
  FaqAccordion,
  TrustHighlightsStrip,
} from "@/components/seo-landings/landing-blocks";
import { WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { SITE_URL } from "@/lib/public-content";
import { AIRPORT_GUIDES, AIRPORT_SLUGS, getAirportBySlug } from "@/lib/seo-landing-data";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

export function generateStaticParams() {
  return AIRPORT_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const airport = getAirportBySlug(slug);
  if (!airport) return {};

  const title = airportMetaTitle(airport);
  const description = airportMetaDescription(airport);
  const url = `${SITE_URL}/airports/${airport.slug}`;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: "website",
      images: [
        {
          url: `${SITE_URL}${airport.image}`,
          width: 1200,
          height: 630,
          alt: `${airport.name} (${airport.iata}) private airport transfer`,
        },
        SHARE_IMAGE,
      ],
    },
  };
}

export default async function AirportDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const airport = getAirportBySlug(slug);
  if (!airport) notFound();

  const urlPath = `/airports/${airport.slug}`;
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Thailand Airports", path: "/airports" },
    { name: `${airport.name} (${airport.iata})`, path: urlPath },
  ];

  const airportSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: `${airport.name} (${airport.iata}) Private Airport Transfer`,
    serviceType: "Airport Transfer",
    provider: { "@type": "Organization", name: "Waydidi", url: SITE_URL },
    areaServed: {
      "@type": "Airport",
      name: airport.name,
      iataCode: airport.iata,
      address: {
        "@type": "PostalAddress",
        addressLocality: airport.city,
        addressCountry: "TH",
      },
    },
    url: `${SITE_URL}${urlPath}`,
  };

  const quickFacts = [
    { value: airport.iata, label: `${airport.city} · ${airport.region}` },
    { value: `${AIRPORT_FREE_WAIT_MINUTES} Min Free`, label: "Flight-tracked wait from landing" },
    { value: "Name Sign", label: airport.meetingGateBadge },
    { value: "Fixed Fare", label: airport.startingFareNote },
  ] as const;

  const otherAirports = AIRPORT_GUIDES.filter((a) => a.slug !== airport.slug);

  return (
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...airport.faq]), airportSchema]} />

      {/* 1. Light/Canvas Split Hero with Real Airport Photo */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.9fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                {airport.iata} Airport Guide · {airport.thaiName}
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                {airport.name} ({airport.iata}) private transfers
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                {airport.terminalSummary} Skip the arrival queue with a pre-assigned driver waiting
                at <strong className="text-[#15161C]">{airport.meetingGateBadge}</strong>.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href={airport.bookHref}
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Book {airport.iata} transfer
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <a
                  href="#comparison"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  <Scale className="size-4 text-brand-deep" aria-hidden="true" />
                  Taxi vs. Grab vs. Waydidi
                </a>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/9] w-full">
                <Image
                  src={airport.image}
                  alt={`${airport.name} (${airport.iata}) private pickup`}
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"
                />
                <div className="absolute bottom-3.5 left-4 right-4 text-white">
                  <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#FFB55A]">
                    Exact meeting point
                  </p>
                  <p className="mt-0.5 text-[18px] font-semibold">{airport.meetingGateBadge}</p>
                </div>
              </div>
              <div className="p-4 text-[13.5px] leading-[1.55] text-[#4A4F5A]">
                <p>{airport.meetingGateDetail}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Quick Metrics */}
      <TrustHighlightsStrip label={`${airport.iata} key transfer facts`} items={quickFacts} />

      {/* 3. Step-by-Step Exit-Gate Pickup Guide + Flight-Delay Waiting Policy */}
      <section id="meeting-point" className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-[1.25fr_0.9fr]">
            <div className="rounded-2xl border border-black/[0.08] bg-white p-6 sm:p-8">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                <MapPin className="size-3.5" aria-hidden="true" />
                Arrival exit-gate instructions
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                Where to meet your driver at {airport.iata}
              </h2>
              <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
                {airport.meetingGateDetail}
              </p>

              <ol className="mt-6 space-y-3">
                {airport.meetingSteps.map((step, idx) => (
                  <li
                    key={step}
                    className="flex items-start gap-3.5 rounded-xl border border-black/[0.06] bg-canvas px-4 py-3.5"
                  >
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] font-semibold text-ink">
                      {idx + 1}
                    </span>
                    <span className="text-[14.5px] font-medium leading-[1.55] text-[#15161C]">
                      {step}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex flex-col gap-5">
              <div className="rounded-2xl border border-brand/25 bg-brand-wash p-6">
                <div className="flex items-center gap-2 text-brand-deep">
                  <Clock3 className="size-4" aria-hidden="true" />
                  <p className="text-[12px] font-semibold uppercase tracking-[0.14em]">
                    Flight-delay protection
                  </p>
                </div>
                <h3 className="mt-2.5 text-[19px] font-semibold text-[#15161C]">
                  {AIRPORT_FREE_WAIT_MINUTES} minutes free wait from touchdown
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#4A4F5A]">
                  {airport.flightDelayPolicy}
                </p>
              </div>

              <div className="rounded-2xl border border-black/[0.08] bg-white p-6">
                <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
                  <ShieldCheck className="size-4" aria-hidden="true" />
                  24/7 arrivals desk
                </div>
                <h3 className="mt-2.5 text-[19px] font-semibold text-[#15161C]">
                  Need help at {airport.iata}? Message us directly
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#4A4F5A]">
                  Long immigration queue or delayed baggage belt? Message our bilingual WhatsApp
                  operations team and we update your driver immediately.
                </p>
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-[#15803D] px-5 text-[14.5px] font-semibold text-white transition hover:bg-[#166534]"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  WhatsApp Operations ({WHATSAPP})
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Honest Taxi / Grab / Rail vs. Waydidi Comparison Table */}
      <section id="comparison" className="scroll-mt-24 border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Ground transport breakdown
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Taxi vs. Grab vs. Waydidi at {airport.iata}
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              {airport.comparisonIntro}
            </p>
          </div>

          <div className="mt-7 overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-black/[0.08] bg-canvas text-[12px] font-semibold uppercase tracking-wider text-[#5B616E]">
                    <th scope="col" className="px-5 py-3.5">Transport option</th>
                    <th scope="col" className="px-4 py-3.5">Typical cost</th>
                    <th scope="col" className="px-4 py-3.5">Wait &amp; pickup</th>
                    <th scope="col" className="px-4 py-3.5">Luggage &amp; vehicle</th>
                    <th scope="col" className="px-5 py-3.5">Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] text-[14px]">
                  {airport.comparisonRows.map((row) => (
                    <tr
                      key={row.mode}
                      className={row.highlight ? "bg-brand-wash/80" : "bg-white"}
                    >
                      <th scope="row" className="px-5 py-4 font-semibold text-[#15161C]">
                        <span className="inline-flex items-center gap-2">
                          {row.highlight ? (
                            <CheckCircle2
                              className="size-4 shrink-0 text-brand-deep"
                              aria-hidden="true"
                            />
                          ) : null}
                          {row.mode}
                        </span>
                      </th>
                      <td className="px-4 py-4 font-medium text-[#15161C]">{row.typicalCost}</td>
                      <td className="px-4 py-4 text-[#4A4F5A]">{row.waitTime}</td>
                      <td className="px-4 py-4 text-[#4A4F5A]">{row.luggageNote}</td>
                      <td className="px-5 py-4 text-[#15161C]">{row.verdict}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Popular Fixed-Fare Destinations from this Airport */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Direct door-to-door routes
              </p>
              <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                Popular destinations from {airport.name} ({airport.iata})
              </h2>
            </div>
            <Link
              href="/fleet"
              className="inline-flex min-h-tap items-center gap-1.5 text-[14px] font-semibold text-brand-deep hover:underline"
            >
              Match vehicle to your suitcases
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-7 grid gap-4 sm:grid-cols-2">
            {airport.popularRoutes.map((route) => (
              <Link
                key={route.destination}
                href={route.href}
                className="group flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-6 transition hover:border-brand hover:bg-canvas/40"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-canvas px-3 py-1 text-[12px] font-semibold text-[#15161C]">
                      {route.duration} · {route.distance}
                    </span>
                    <span className="text-[12px] font-semibold text-brand-deep">
                      Fixed private fare
                    </span>
                  </div>
                  <h3 className="mt-3 text-[18px] font-semibold text-[#15161C] group-hover:text-brand-deep">
                    {airport.iata} → {route.destination}
                  </h3>
                  <p className="mt-1.5 text-[14px] leading-[1.55] text-[#4A4F5A]">
                    {route.idealFor}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-brand-deep">
                  View destination &amp; book
                  <ArrowRight
                    className="size-4 transition group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Airport FAQ */}
      <FaqAccordion heading={`${airport.iata} Airport pickup questions`} items={airport.faq} />

      {/* 7. Other Thailand Airports Switcher */}
      <section className="border-t border-black/[0.06] bg-white py-12">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
            Other arrival hubs
          </p>
          <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
            Other Thailand airport transfer guides
          </h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {otherAirports.map((other) => (
              <Link
                key={other.slug}
                href={`/airports/${other.slug}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-black/[0.08] bg-canvas px-4 py-3.5 transition hover:border-brand hover:bg-white"
              >
                <div>
                  <span className="inline-block rounded-md bg-[#15161C] px-2 py-0.5 text-[11.5px] font-semibold text-white">
                    {other.iata}
                  </span>
                  <p className="mt-1 text-[14.5px] font-semibold text-[#15161C]">{other.name}</p>
                  <p className="text-[12.5px] text-[#5B616E]">{other.meetingGateBadge}</p>
                </div>
                <ArrowRight className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 8. CTA */}
      <BookingCtaBanner
        eyebrow={`${airport.name} · ${airport.iata}`}
        heading={`Pre-book your ${airport.iata} arrival driver in 60 seconds.`}
        description={`Walk out to ${airport.meetingGateBadge} and see your name sign waiting, with ${AIRPORT_FREE_WAIT_MINUTES} minutes free flight-tracked waiting and upfront fixed fares.`}
        primaryHref={airport.bookHref}
        primaryLabel={`Book ${airport.iata} transfer`}
        secondaryHref="/fleet"
        secondaryLabel="Compare vehicle sizes"
      />

      <ExploreMoreTransfersStrip currentPath="/airports" />
      <PublicFooter />
    </main>
  );
}
