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
  PlaneLanding,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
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

  const title = `${airport.name} (${airport.iata}) Private Transfers & Arrival Gate Guide | Waydidi`;
  const description = `Pre-book a fixed-price private transfer from ${airport.name} (${airport.iata}). Exact driver meeting point (${airport.meetingGateBadge}), honest Taxi vs. Grab vs. Waydidi comparison, and ${AIRPORT_FREE_WAIT_MINUTES}-minute flight-tracked waiting.`;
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
    { value: `${AIRPORT_FREE_WAIT_MINUTES} Min Free`, label: "Flight-tracked wait from actual landing" },
    { value: "Name Sign", label: airport.meetingGateBadge },
    { value: "Fixed Fare", label: airport.startingFareNote },
  ] as const;

  const otherAirports = AIRPORT_GUIDES.filter((a) => a.slug !== airport.slug);

  return (
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...airport.faq]), airportSchema]} />

      {/* 1. Airport Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_20%,rgba(255,138,5,0.28),transparent_52%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-5 grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3.5 py-1 text-[12.5px] font-black tracking-wide text-ink">
                  <PlaneLanding size={14} aria-hidden="true" />
                  {airport.iata} Airport Guide
                </span>
                <span className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-semibold text-white/85">
                  {airport.thaiName}
                </span>
              </div>

              <h1 className="mt-4 text-[32px] font-black leading-[1.08] tracking-[-.035em] text-white sm:text-[46px]">
                {airport.name} ({airport.iata}) Private Transfers
              </h1>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-white/85 sm:text-[18px]">
                {airport.terminalSummary} Skip the arrival queue with a pre-assigned driver waiting
                at <strong>{airport.meetingGateBadge}</strong>.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href={airport.bookHref}
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-black text-ink transition hover:bg-brand-hover"
                >
                  Book {airport.iata} Transfer
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <a
                  href="#comparison"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  <Scale size={16} aria-hidden="true" />
                  Taxi vs. Grab vs. Waydidi
                </a>
              </div>
            </div>

            {/* Right Gate & Destination Card */}
            <div className="overflow-hidden rounded-[24px] border border-white/15 bg-white/10 backdrop-blur-sm">
              <div className="relative h-[190px]">
                <Image
                  src={airport.image}
                  alt={`${airport.name} (${airport.iata}) private pickup`}
                  fill
                  unoptimized
                  className="object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy via-navy/35 to-transparent"
                />
                <div className="absolute bottom-3.5 left-4 right-4">
                  <p className="text-[11px] font-black uppercase tracking-[.16em] text-brand-soft">
                    Exact Meeting Point
                  </p>
                  <p className="mt-0.5 text-[20px] font-black text-white">
                    {airport.meetingGateBadge}
                  </p>
                </div>
              </div>
              <div className="p-5 text-[14px] leading-6 text-white/85">
                <p>{airport.meetingGateDetail}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Quick Metrics */}
      <TrustHighlightsStrip label={`${airport.iata} key transfer facts`} items={quickFacts} />

      {/* 3. Step-by-Step Exit-Gate Pickup Guide + Flight-Delay Waiting Policy */}
      <section id="meeting-point" className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-[1.25fr_0.95fr]">
            <div className="rounded-[26px] border border-slate-200/90 bg-white p-6 shadow-[0_6px_26px_rgba(33,23,38,.05)] sm:p-8">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                <MapPin size={14} aria-hidden="true" />
                Arrival Exit-Gate Instructions
              </p>
              <h2 className="mt-2 text-[26px] font-black leading-[1.14] tracking-[-.025em] text-plum sm:text-[32px]">
                Where to meet your driver at {airport.iata}
              </h2>
              <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
                {airport.meetingGateDetail}
              </p>

              <ol className="mt-6 space-y-3.5">
                {airport.meetingSteps.map((step, idx) => (
                  <li
                    key={step}
                    className="flex items-start gap-3.5 rounded-2xl border border-slate-100 bg-canvas/75 px-4 py-3.5"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand text-[13px] font-black text-ink">
                      {idx + 1}
                    </span>
                    <span className="pt-0.5 text-[14.5px] font-semibold leading-6 text-plum">
                      {step}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            {/* Flight Delay & WhatsApp Support Column */}
            <div className="flex flex-col gap-5">
              <div className="rounded-[26px] border border-brand/25 bg-brand-wash p-6 sm:p-7">
                <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-white text-brand-deep shadow-xs">
                  <Clock3 size={22} aria-hidden="true" />
                </span>
                <p className="mt-4 text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                  Flight-Delay Protection
                </p>
                <h3 className="mt-1 text-[22px] font-black tracking-[-.02em] text-plum">
                  {AIRPORT_FREE_WAIT_MINUTES} minutes free wait from touchdown
                </h3>
                <p className="mt-2.5 text-[14.5px] leading-7 text-slate-700">
                  {airport.flightDelayPolicy}
                </p>
              </div>

              <div className="rounded-[26px] border border-slate-200/90 bg-white p-6 shadow-xs sm:p-7">
                <div className="flex items-center gap-2 text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                  <ShieldCheck size={15} aria-hidden="true" />
                  Live 24/7 Arrivals Desk
                </div>
                <h3 className="mt-1.5 text-[19px] font-black text-plum">
                  Need help at {airport.iata}? Message us instantly
                </h3>
                <p className="mt-2 text-[14px] leading-6 text-slate-600">
                  Long immigration queue or delayed baggage belt? Message our bilingual WhatsApp
                  operations team and we update your driver immediately.
                </p>
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#16A34A] px-5 text-[14.5px] font-bold text-white transition hover:bg-[#15803D]"
                >
                  <MessageCircle size={17} aria-hidden="true" />
                  WhatsApp Operations ({WHATSAPP})
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Honest Taxi / Grab / Rail Link vs. Waydidi Comparison Table */}
      <section id="comparison" className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Honest Ground Transport Breakdown
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Taxi vs. Grab vs. Waydidi at {airport.iata}
            </h2>
            <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
              {airport.comparisonIntro}
            </p>
          </div>

          <div className="mt-8 overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_6px_26px_rgba(33,23,38,.05)]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-navy text-[12px] font-extrabold uppercase tracking-wider text-white">
                    <th scope="col" className="px-5 py-4">Transport Option</th>
                    <th scope="col" className="px-4 py-4">Typical Cost</th>
                    <th scope="col" className="px-4 py-4">Wait &amp; Pickup Friction</th>
                    <th scope="col" className="px-4 py-4">Luggage &amp; Vehicle Reality</th>
                    <th scope="col" className="px-5 py-4">Honest Verdict</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-[14px]">
                  {airport.comparisonRows.map((row) => (
                    <tr
                      key={row.mode}
                      className={row.highlight ? "bg-brand-wash/75" : "bg-white"}
                    >
                      <th scope="row" className="px-5 py-4 font-extrabold text-plum">
                        <span className="inline-flex items-center gap-2">
                          {row.highlight ? (
                            <CheckCircle2
                              size={17}
                              className="shrink-0 text-brand-deep"
                              aria-hidden="true"
                            />
                          ) : null}
                          {row.mode}
                        </span>
                      </th>
                      <td className="px-4 py-4 font-semibold text-plum">{row.typicalCost}</td>
                      <td className="px-4 py-4 text-slate-700">{row.waitTime}</td>
                      <td className="px-4 py-4 text-slate-700">{row.luggageNote}</td>
                      <td className="px-5 py-4 font-medium text-slate-800">{row.verdict}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Popular Fixed-Fare Destinations from this Airport */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                Direct Door-to-Door Routes
              </p>
              <h2 className="mt-1.5 text-[28px] font-black tracking-[-.03em] text-plum sm:text-[34px]">
                Popular destinations from {airport.name} ({airport.iata})
              </h2>
            </div>
            <Link
              href="/fleet"
              className="inline-flex items-center gap-1.5 text-[14px] font-bold text-brand-deep hover:underline"
            >
              Match vehicle to your suitcases
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2">
            {airport.popularRoutes.map((route) => (
              <Link
                key={route.destination}
                href={route.href}
                className="group flex flex-col justify-between rounded-[22px] border border-slate-200/90 bg-white p-6 shadow-[0_4px_18px_rgba(33,23,38,.04)] transition hover:border-brand hover:bg-brand-wash/40"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-canvas px-3 py-1 text-[12px] font-extrabold text-plum">
                      {route.duration} · {route.distance}
                    </span>
                    <span className="text-[12px] font-bold text-brand-deep">Fixed private fare</span>
                  </div>
                  <h3 className="mt-3.5 text-[19px] font-black text-plum group-hover:text-brand-deep">
                    {airport.iata} → {route.destination}
                  </h3>
                  <p className="mt-1.5 text-[14px] leading-6 text-slate-600">{route.idealFor}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-extrabold text-brand-deep">
                  View destination &amp; book
                  <ArrowRight
                    size={15}
                    className="transition group-hover:translate-x-0.5"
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
      <section className="border-t border-slate-200/80 bg-white py-12">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
            Flying Into Another Hub?
          </p>
          <h2 className="mt-1.5 text-[22px] font-black text-plum sm:text-[26px]">
            Other Thailand airport transfer guides
          </h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {otherAirports.map((other) => (
              <Link
                key={other.slug}
                href={`/airports/${other.slug}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-canvas/60 px-4 py-3.5 transition hover:border-brand hover:bg-brand-wash"
              >
                <div>
                  <span className="inline-block rounded-md bg-navy px-2 py-0.5 text-[11.5px] font-black text-white">
                    {other.iata}
                  </span>
                  <p className="mt-1 text-[14.5px] font-extrabold text-plum">{other.name}</p>
                  <p className="text-[12.5px] text-slate-500">{other.meetingGateBadge}</p>
                </div>
                <ArrowRight size={16} className="shrink-0 text-brand-deep" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 8. CTA */}
      <BookingCtaBanner
        eyebrow={`${airport.name} · ${airport.iata}`}
        heading={`Pre-book your ${airport.iata} arrival driver in 60 seconds.`}
        description={`Walk out to ${airport.meetingGateBadge} and see your name sign waiting—with ${AIRPORT_FREE_WAIT_MINUTES} minutes free flight-tracked waiting and zero surge surprises.`}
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
