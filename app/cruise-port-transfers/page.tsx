import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Compass,
  Luggage,
  MapPin,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
import {
  BookingCtaBanner,
  ExploreMoreTransfersStrip,
  FaqAccordion,
  TrustHighlightsStrip,
} from "@/components/seo-landings/landing-blocks";
import { SITE_URL } from "@/lib/public-content";
import { CRUISE_PORT_FAQ, CRUISE_PORT_ROUTES, FLEET_CLASSES } from "@/lib/seo-landing-data";

const URL_PATH = "/cruise-port-transfers";

export const metadata: Metadata = {
  title: "Laem Chabang Cruise Port Transfers (A1 & C0) | Waydidi",
  description:
    "Private transfers and shore trips from Laem Chabang Cruise Port Terminals A1 & C0 to Bangkok, Pattaya, Ayutthaya, and BKK with AIS ship tracking.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Laem Chabang Cruise Port Transfers (A1 & C0) | Waydidi",
    description:
      "Ship-tracked private transfers and shore excursions from Laem Chabang Terminals A1 & C0 to Bangkok, Pattaya, Ayutthaya, and BKK Airport.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [
      {
        url: `${SITE_URL}/destinations/chonburi.webp`,
        width: 1200,
        height: 630,
        alt: "Laem Chabang Cruise Port private transfer to Bangkok and Pattaya",
      },
      SHARE_IMAGE,
    ],
  },
};

const CRUISE_METRICS = [
  { value: "A1 & C0", label: "Both Laem Chabang cruise passenger terminals served" },
  { value: "AIS Tracked", label: "Pickup synced to live ship docking & gangway clearance" },
  { value: "Up to 10 Pax", label: "Toyota Commuter vans built for cruise luggage trunks" },
  { value: "All-Aboard", label: "Private shore trips timed for ship departure buffers" },
] as const;

const CRUISE_VEHICLES = FLEET_CLASSES.filter(
  (v) => v.id === "comfort_suv" || v.id === "premium_minivan" || v.id === "luxury_minivan",
);

export default function CruisePortTransfersPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Laem Chabang Cruise Port Transfers", path: URL_PATH },
  ];

  const cruiseSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Laem Chabang Cruise Port Private Transfers & Shore Excursions",
    serviceType: "Cruise Port Transfer",
    provider: { "@type": "Organization", name: "Waydidi", url: SITE_URL },
    areaServed: [
      { "@type": "Place", name: "Laem Chabang Cruise Port Terminal A1 & C0, Chonburi, Thailand" },
      { "@type": "City", name: "Bangkok" },
      { "@type": "City", name: "Pattaya" },
      { "@type": "City", name: "Ayutthaya" },
      { "@type": "Airport", name: "Suvarnabhumi Airport", iataCode: "BKK" },
    ],
    url: `${SITE_URL}${URL_PATH}`,
  };

  return (
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...CRUISE_PORT_FAQ]), cruiseSchema]} />

      {/* 1. Light/Canvas Split Hero */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.9fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Laem Chabang Port · Terminals A1 &amp; C0
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Laem Chabang Cruise Port transfers &amp; private shore trips
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Direct private transfers from Terminals A1 &amp; C0 to Bangkok hotels, Suvarnabhumi
                Airport (BKK), Pattaya, or Ayutthaya with live ship-docking tracking and space for
                full-size cruise trunks.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/?pickup=Laem+Chabang+Cruise+Port"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Book cruise port transfer
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <a
                  href="#port-pickup-notes"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  <MapPin className="size-4 text-brand-deep" aria-hidden="true" />
                  Terminal A1 &amp; C0 pickup guide
                </a>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/9] w-full">
                <Image
                  src="/destinations/chonburi.webp"
                  alt="Laem Chabang Cruise Port and Chonburi coastline"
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
                    Bangkok&apos;s deep-sea cruise gateway
                  </p>
                  <p className="mt-0.5 text-[18px] font-semibold">
                    Laem Chabang (130 km SE of Bangkok)
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 divide-x divide-black/[0.08] p-4">
                <div className="pr-3">
                  <p className="text-[12px] font-semibold text-brand-deep">Terminal A1</p>
                  <p className="mt-0.5 text-[13px] text-[#4A4F5A]">
                    Primary cruise berth &amp; customs hall
                  </p>
                </div>
                <div className="pl-4">
                  <p className="text-[12px] font-semibold text-brand-deep">Terminal C0</p>
                  <p className="mt-0.5 text-[13px] text-[#4A4F5A]">
                    Overflow berth for mega-ships
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Key Highlights */}
      <TrustHighlightsStrip label="Laem Chabang cruise transfer guarantees" items={CRUISE_METRICS} />

      {/* 3. Transfers & Shore Excursions Grid */}
      <section id="cruise-routes" className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Direct disembarkation &amp; shore trips
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Popular Laem Chabang Port routes
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Skip crowded 45-seat cruise buses and pier touts. Step off the gangway into an
              air-conditioned private car or van going straight to your destination.
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-2">
            {CRUISE_PORT_ROUTES.map((route) => (
              <article
                key={route.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white transition hover:border-brand/70"
              >
                <div className="relative h-48 overflow-hidden bg-[#15161C]">
                  <Image
                    src={route.image}
                    alt={route.destination}
                    fill
                    unoptimized
                    sizes="(max-width: 767px) 100vw, 50vw"
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"
                  />
                  <span className="absolute left-4 top-4 rounded-full bg-brand px-3 py-0.5 text-[11.5px] font-semibold uppercase tracking-wider text-ink">
                    {route.type}
                  </span>
                  <div className="absolute bottom-3.5 left-4 right-4">
                    <h3 className="text-[19px] font-semibold leading-tight text-white">
                      {route.destination}
                    </h3>
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-6">
                  <div className="flex flex-wrap gap-2 text-[12.5px] font-semibold text-[#15161C]">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1">
                      <Clock3 className="size-3.5 text-brand-deep" aria-hidden="true" />
                      {route.duration}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1">
                      <Compass className="size-3.5 text-brand-deep" aria-hidden="true" />
                      {route.distance}
                    </span>
                  </div>

                  <p className="mt-3 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{route.highlights}</p>

                  <div className="mt-auto pt-5">
                    <Link
                      href={route.href}
                      className="inline-flex min-h-tap items-center gap-2 rounded-full bg-brand px-6 text-[14.5px] font-semibold text-ink transition hover:bg-brand-hover"
                    >
                      Check fare &amp; book
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Ship-Docking Timing & Port-Gate Pickup Notes */}
      <section id="port-pickup-notes" className="scroll-mt-24 border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-black/[0.08] bg-white p-6 sm:p-8">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                <ShieldCheck className="size-4" aria-hidden="true" />
                Live ship tracking
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
                Ship-docking timing guarantee
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-[1.65] text-[#4A4F5A]">
                Cruise schedules shift with tide windows, customs clearance, and gangway queues.
                Share your ship name (such as Celebrity Solstice, Diamond Princess, Norwegian
                Spirit, or Silver Nova) and our dispatch monitors live AIS berth arrival at Laem
                Chabang.
              </p>
              <ul className="mt-5 space-y-2.5 text-[14px] text-[#15161C]">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>Automatic pickup adjustment if port clearance opens late</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>90-minute buffer planned before ship all-aboard on single-day shore trips</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>Driver contact and vehicle plate sent via WhatsApp the evening before docking</span>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-black/[0.08] bg-white p-6 sm:p-8">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                <MapPin className="size-4" aria-hidden="true" />
                Terminal A1 &amp; C0 logistics
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
                Clear port-gate pickup notes
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-[1.65] text-[#4A4F5A]">
                Laem Chabang is Thailand&apos;s largest commercial deep-sea container and cruise
                port. Follow these simple steps to meet your verified Waydidi driver:
              </p>
              <ol className="mt-5 space-y-3 text-[14px] text-[#15161C]">
                <li className="flex items-start gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] font-semibold text-ink">
                    1
                  </span>
                  <span>
                    <strong>Terminal A1:</strong> Exit immigration and customs into the covered
                    arrival forecourt where permitted Waydidi drivers wait with your name sign.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] font-semibold text-ink">
                    2
                  </span>
                  <span>
                    <strong>Terminal C0:</strong> On multi-ship cargo days when port security
                    restricts quayside cars, take the free 2-minute port shuttle to the main gate
                    where your driver waits immediately outside.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] font-semibold text-ink">
                    3
                  </span>
                  <span>
                    <strong>Verify before boarding:</strong> Match your driver&apos;s name and plate
                    number from your Waydidi WhatsApp confirmation.
                  </span>
                </li>
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Recommended Vehicles for Cruise Trunks */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Sized for cruise luggage trunks
              </p>
              <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                Recommended vehicles for cruise passengers
              </h2>
              <p className="mt-2 text-[15px] leading-[1.6] text-[#4A4F5A]">
                Multi-week Asia cruises bring full-size trunks. Pick our Toyota Commuter Van for
                families and roll-call groups, or the Toyota Alphard for captain-chair comfort.
              </p>
            </div>
            <Link
              href="/fleet"
              className="inline-flex min-h-tap items-center gap-1.5 text-[14px] font-semibold text-brand-deep hover:underline"
            >
              See full 6-class luggage matrix
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-7 grid gap-5 md:grid-cols-3">
            {CRUISE_VEHICLES.map((vehicle) => (
              <article
                key={vehicle.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white"
              >
                <div className="bg-surface px-5 py-5">
                  <span className="rounded-full bg-white px-3 py-1 text-[11.5px] font-semibold uppercase tracking-wider text-[#15161C]">
                    {vehicle.tier}
                  </span>
                  <div className="mt-3 flex h-32 items-center justify-center">
                    <Image
                      src={vehicle.image}
                      alt={vehicle.title}
                      width={280}
                      height={150}
                      unoptimized
                      className="h-auto max-h-28 w-auto object-contain"
                    />
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-[18px] font-semibold text-[#15161C]">{vehicle.title}</h3>
                  <p className="mt-0.5 text-[13px] text-[#5B616E]">{vehicle.models}</p>
                  <div className="mt-3 flex flex-wrap gap-2 text-[12.5px] font-semibold text-[#15161C]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-wash px-3 py-1 text-brand-deep">
                      <Users className="size-3.5" aria-hidden="true" />
                      Up to {vehicle.passengers} pax
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-3 py-1">
                      <Luggage className="size-3.5 text-brand-deep" aria-hidden="true" />
                      {vehicle.largeSuitcases28}× 28&quot; trunks
                    </span>
                  </div>
                  <p className="mt-3 text-[13.5px] leading-[1.55] text-[#4A4F5A]">
                    {vehicle.tagline}
                  </p>
                  <div className="mt-auto pt-5">
                    <Link
                      href={vehicle.bookHref}
                      className="inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-brand px-4 text-[14px] font-semibold text-ink transition hover:bg-brand-hover"
                    >
                      Book for Laem Chabang
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <FaqAccordion heading="Laem Chabang cruise transfer FAQ" items={CRUISE_PORT_FAQ} />

      <BookingCtaBanner
        eyebrow="Laem Chabang Terminals A1 & C0"
        heading="Reserve your private port transfer before you sail."
        description="Book a Toyota Commuter Van, Toyota Alphard, or Comfort SUV with AIS ship tracking and fixed fares to Bangkok, Pattaya, or BKK Airport."
        primaryHref="/"
        primaryLabel="Get instant cruise fare"
        showWhatsApp
      />

      <ExploreMoreTransfersStrip currentPath={URL_PATH} />
      <PublicFooter />
    </main>
  );
}
