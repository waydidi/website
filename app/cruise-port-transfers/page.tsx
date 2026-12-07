import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  Anchor,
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
  title: "Laem Chabang Cruise Port Transfers (Terminals A1 & C0) to Bangkok, Pattaya & BKK | Waydidi",
  description:
    "Private door-to-door transfers & shore excursions from Laem Chabang Cruise Port (Terminals A1 & C0) to Bangkok hotels, Pattaya, Ayutthaya, and Suvarnabhumi Airport (BKK). Ship-docking AIS timing guarantee plus 10-seater Toyota Commuter & Toyota Alphard fleet.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Laem Chabang Cruise Port Transfers (Terminals A1 & C0) | Waydidi",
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
  { value: "Up to 10 Pax", label: "Toyota Commuter VIP vans built for cruise luggage trunks" },
  { value: "All-Aboard", label: "Private shore trips timed strictly for port departure" },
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
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...CRUISE_PORT_FAQ]), cruiseSchema]} />

      {/* 1. Cruise Port Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_84%_18%,rgba(255,138,5,0.28),transparent_52%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-5 grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-soft">
                <Anchor size={14} aria-hidden="true" />
                Laem Chabang Port · Terminals A1 &amp; C0
              </p>
              <h1 className="mt-4 text-[33px] font-black leading-[1.07] tracking-[-.035em] text-white sm:text-[47px]">
                Laem Chabang Cruise Port Transfers &amp; Private Shore Excursions
              </h1>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-white/85 sm:text-[18px]">
                Seamless private chauffeur transfers from Terminals A1 &amp; C0 straight to Bangkok
                hotels, Suvarnabhumi Airport (BKK), Pattaya, or Ayutthaya—with live ship-docking
                tracking and full-size luggage bays.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/?pickup=Laem+Chabang+Cruise+Port"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-black text-ink transition hover:bg-brand-hover"
                >
                  Book Cruise Port Transfer
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <a
                  href="#port-pickup-notes"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  <MapPin size={16} aria-hidden="true" />
                  Terminal A1 &amp; C0 pickup guide
                </a>
              </div>
            </div>

            {/* Right Port Berth Summary Card */}
            <div className="overflow-hidden rounded-[24px] border border-white/15 bg-white/10 backdrop-blur-sm">
              <div className="relative h-[196px]">
                <Image
                  src="/destinations/chonburi.webp"
                  alt="Laem Chabang Cruise Port and Chonburi coastline"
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
                    Bangkok&apos;s Deep-Sea Cruise Gateway
                  </p>
                  <p className="mt-0.5 text-[20px] font-black text-white">
                    Laem Chabang (130 km SE of Bangkok)
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 divide-x divide-white/15 p-4 text-center">
                <div className="px-2">
                  <p className="text-[11px] font-black uppercase tracking-wider text-brand-soft">
                    Terminal A1
                  </p>
                  <p className="mt-1 text-[13px] font-semibold text-white/90">
                    Primary cruise passenger berth &amp; customs hall
                  </p>
                </div>
                <div className="px-2">
                  <p className="text-[11px] font-black uppercase tracking-wider text-brand-soft">
                    Terminal C0
                  </p>
                  <p className="mt-1 text-[13px] font-semibold text-white/90">
                    Overflow berth for mega-ships &amp; dual port calls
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
      <section id="cruise-routes" className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Direct Disembarkation &amp; Shore Trips
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Popular Laem Chabang Port routes
            </h2>
            <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
              Skip crowded 45-seat cruise buses and overpriced pier touts. Step off the gangway into
              a chilled private car or VIP van going directly where your group wants to go.
            </p>
          </div>

          <div className="mt-9 grid gap-6 md:grid-cols-2">
            {CRUISE_PORT_ROUTES.map((route) => (
              <article
                key={route.id}
                className="group flex flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_6px_24px_rgba(33,23,38,.05)] transition hover:border-brand/70"
              >
                <div className="relative h-[196px] overflow-hidden bg-navy">
                  <Image
                    src={route.image}
                    alt={route.destination}
                    fill
                    unoptimized
                    className="object-cover transition duration-500 group-hover:scale-105"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy/85 via-navy/25 to-transparent"
                  />
                  <span className="absolute left-4 top-4 rounded-full bg-brand px-3 py-1 text-[11.5px] font-black uppercase tracking-wider text-ink">
                    {route.type}
                  </span>
                  <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-3">
                    <h3 className="text-[20px] font-black leading-tight text-white">
                      {route.destination}
                    </h3>
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-6">
                  <div className="flex flex-wrap gap-2 text-[12.5px] font-extrabold text-plum">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1">
                      <Clock3 size={14} className="text-brand-deep" aria-hidden="true" />
                      {route.duration}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1">
                      <Compass size={14} className="text-brand-deep" aria-hidden="true" />
                      {route.distance}
                    </span>
                  </div>

                  <p className="mt-3.5 text-[14.5px] leading-7 text-slate-600">{route.highlights}</p>

                  <div className="mt-auto pt-5">
                    <Link
                      href={route.href}
                      className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-brand px-6 text-[14.5px] font-black text-ink transition hover:bg-brand-hover"
                    >
                      Check fare &amp; book
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Ship-Docking Timing Guarantee & Port-Gate Pickup Notes */}
      <section id="port-pickup-notes" className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-[26px] border border-slate-200/90 bg-white p-6 shadow-xs sm:p-8">
              <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-brand-wash text-brand-deep">
                <ShieldCheck size={22} aria-hidden="true" />
              </span>
              <p className="mt-4 text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                Zero Missed Pickups
              </p>
              <h2 className="mt-1.5 text-[24px] font-black tracking-[-.025em] text-plum sm:text-[28px]">
                Ship-docking timing guarantee
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-7 text-slate-600">
                Cruise schedules shift with tide windows, customs clearance, and gangway queuing.
                Provide your ship name (e.g., Celebrity Solstice, Diamond Princess, Norwegian Spirit,
                Silver Nova) and our dispatch tracks live AIS berth arrival at Laem Chabang.
              </p>
              <ul className="mt-5 space-y-2.5 text-[14px] text-plum">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>Automatic pickup adjustment if port clearance opens late</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>For single-day shore trips, we plan a strict 90-minute buffer before ship all-aboard</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>Driver contact &amp; vehicle plate sent via WhatsApp the evening before docking</span>
                </li>
              </ul>
            </div>

            <div className="rounded-[26px] border border-slate-200/90 bg-white p-6 shadow-xs sm:p-8">
              <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-brand-wash text-brand-deep">
                <MapPin size={22} aria-hidden="true" />
              </span>
              <p className="mt-4 text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                Terminal A1 &amp; C0 Logistics
              </p>
              <h2 className="mt-1.5 text-[24px] font-black tracking-[-.025em] text-plum sm:text-[28px]">
                Clear port-gate pickup notes
              </h2>
              <p className="mt-2.5 text-[14.5px] leading-7 text-slate-600">
                Laem Chabang is Thailand&apos;s largest commercial deep-sea container and cruise port.
                Here is how pickup works smoothly without getting hassled by unauthorized taxis:
              </p>
              <ol className="mt-5 space-y-3 text-[14px] text-plum">
                <li className="flex items-start gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] font-black text-ink">
                    1
                  </span>
                  <span>
                    <strong>Terminal A1:</strong> Exit immigration/customs into the covered arrival
                    forecourt where permitted Waydidi drivers stage with your printed name sign.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] font-black text-ink">
                    2
                  </span>
                  <span>
                    <strong>Terminal C0:</strong> On multi-ship cargo days when port security restricts
                    quayside cars, hop the free 2-minute port shuttle to the main gate where your
                    driver waits immediately outside with your sign.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-[12px] font-black text-ink">
                    3
                  </span>
                  <span>
                    <strong>Zero port-taxi confusion:</strong> Confirm your driver&apos;s name and
                    plate number from your Waydidi WhatsApp message before loading trunks.
                  </span>
                </li>
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Large-Group Toyota Commuter & Luxury Alphard Showcase */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                Built for Cruise Luggage Trunks
              </p>
              <h2 className="mt-1.5 text-[28px] font-black tracking-[-.03em] text-plum sm:text-[35px]">
                Recommended vehicles for cruise passengers
              </h2>
              <p className="mt-2 text-[15px] leading-7 text-slate-600">
                14-night Asia voyages mean oversized trunks. Choose our Toyota Commuter VIP Van for
                families and cruise roll-call groups, or the Toyota Alphard for first-class comfort.
              </p>
            </div>
            <Link
              href="/fleet"
              className="inline-flex items-center gap-1.5 text-[14px] font-bold text-brand-deep hover:underline"
            >
              See full 6-class luggage matrix
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {CRUISE_VEHICLES.map((vehicle) => (
              <article
                key={vehicle.id}
                className="flex flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_6px_22px_rgba(33,23,38,.05)]"
              >
                <div className="bg-canvas px-5 py-6">
                  <span className="rounded-full bg-white px-3 py-1 text-[11.5px] font-extrabold uppercase tracking-wider text-plum shadow-xs">
                    {vehicle.tier}
                  </span>
                  <div className="mt-3 flex h-[142px] items-center justify-center">
                    <Image
                      src={vehicle.image}
                      alt={vehicle.title}
                      width={300}
                      height={168}
                      unoptimized
                      className="h-auto max-h-[132px] w-auto object-contain"
                    />
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-[19px] font-black text-plum">{vehicle.title}</h3>
                  <p className="mt-0.5 text-[13px] font-semibold text-slate-500">{vehicle.models}</p>
                  <div className="mt-3.5 flex flex-wrap gap-2 text-[12.5px] font-extrabold text-plum">
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-wash px-3 py-1 text-brand-deep">
                      <Users size={13} aria-hidden="true" />
                      Up to {vehicle.passengers} pax
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-3 py-1">
                      <Luggage size={13} className="text-brand-deep" aria-hidden="true" />
                      {vehicle.largeSuitcases28}× 28&quot; trunks
                    </span>
                  </div>
                  <p className="mt-3 text-[13.5px] leading-6 text-slate-600">{vehicle.tagline}</p>
                  <div className="mt-auto pt-5">
                    <Link
                      href={vehicle.bookHref}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-brand px-4 text-[14px] font-black text-ink transition hover:bg-brand-hover"
                    >
                      Book for Laem Chabang
                      <ArrowRight size={15} aria-hidden="true" />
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
        heading="Reserve your private port chauffeur before you sail."
        description="Lock in your Toyota Commuter VIP Van, Toyota Alphard, or Comfort SUV with AIS ship tracking and guaranteed fixed fares to Bangkok, Pattaya, or BKK Airport."
        primaryHref="/"
        primaryLabel="Get instant cruise fare"
        showWhatsApp
      />

      <ExploreMoreTransfersStrip currentPath={URL_PATH} />
      <PublicFooter />
    </main>
  );
}
