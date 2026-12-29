import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CarFront,
  Check,
  Clock3,
  Headphones,
  Luggage,
  MapPin,
  Plane,
  Route,
  ShieldCheck,
} from "lucide-react";
import { BookingFlow } from "@/components/home/booking-flow";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE } from "@/components/seo";
import { SITE_URL } from "@/lib/public-content";
import { VEHICLES } from "@/lib/vehicles";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

export const metadata: Metadata = {
  title: "Suvarnabhumi Airport (BKK) Private Transfers | Waydidi",
  description:
    `Pre-book a fixed-price private transfer from Suvarnabhumi Airport (BKK) to Bangkok, Pattaya, Ayutthaya, and Hua Hin with ${AIRPORT_FREE_WAIT_MINUTES}-minute flight wait.`,
  alternates: { canonical: `${SITE_URL}/airport-transfer` },
  openGraph: {
    title: "Suvarnabhumi Airport (BKK) Private Transfers | Waydidi",
    description:
      "Private airport pickup with clear meeting instructions, fixed pricing, and confirmed vehicle capacity for your group.",
    url: `${SITE_URL}/airport-transfer`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const transferCards = [
  {
    title: "Bangkok city transfer",
    text: "A private ride from BKK to Sukhumvit, Silom, Sathorn, riverside hotels, and other Bangkok districts.",
    href: "/destinations/bangkok",
    icon: MapPin,
  },
  {
    title: "Pattaya transfer",
    text: "Travel directly from the airport to Pattaya, Jomtien, or your Eastern Seaboard hotel.",
    href: "/destinations/pattaya",
    icon: Route,
  },
  {
    title: "Long-distance transfer",
    text: "Continue from Suvarnabhumi to Hua Hin, Ayutthaya, Kanchanaburi, or another Thai destination.",
    href: "/long-journeys",
    icon: CarFront,
  },
];

const trips = [
  {
    name: "Bangkok",
    note: "Hotels, condos, and business districts",
    href: "/destinations/bangkok",
    image: "/destinations/bangkok.webp",
  },
  {
    name: "Pattaya",
    note: "Beachfront hotels and Jomtien",
    href: "/destinations/pattaya",
    image: "/destinations/pattaya.webp",
  },
  {
    name: "Ayutthaya",
    note: "Historic temples and riverside stays",
    href: "/destinations/ayutthaya",
    image: "/destinations/ayutthaya.webp",
  },
  {
    name: "Hua Hin",
    note: "Direct ride to the Gulf coast",
    href: "/destinations/hua-hin",
    image: "/destinations/hua-hin.webp",
  },
];

const guides = [
  {
    title: "Meet & Greet (BKK & DMK)",
    text: "Exact arrival hall meeting points for Suvarnabhumi (Level 2, Gate 3) and Don Mueang (T1 Gate 5 & T2 Gate 11).",
    href: "/meet-and-greet",
    icon: MapPin,
  },
  {
    title: "Airport pickup instructions",
    text: "Follow the arrival checklist and find your confirmed meeting gate.",
    href: "/airport-pickup-instructions",
    icon: Plane,
  },
  {
    title: "Luggage policy",
    text: "Match your suitcases and carry-ons to the right vehicle capacity.",
    href: "/luggage-policy",
    icon: Luggage,
  },
  {
    title: "Frequently asked questions",
    text: "Read practical answers about waiting, flight delays, changes, and payment.",
    href: "/faq",
    icon: Headphones,
  },
];

const vehicles = (
  [
    ["economy_sedan", "/vehicle-economy-sedan.webp"],
    ["comfort_suv", "/vehicle-comfort-suv.webp"],
    ["premium_minivan", "/vehicle-premium-minivan.webp"],
  ] as const
).map(([id, image]) => ({
  name: VEHICLES[id].name,
  capacity: `Up to ${VEHICLES[id].passengers} passengers · ${VEHICLES[id].bags} bags`,
  image,
}));

export default function SuvarnabhumiAirportPage() {
  const schema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Suvarnabhumi Airport private transfer",
    provider: { "@type": "Organization", name: "Waydidi", url: SITE_URL },
    areaServed: { "@type": "Country", name: "Thailand" },
    serviceType: "Private airport transfer",
    url: `${SITE_URL}/airport-transfer`,
  };

  return (
    <BookingFlow
      hero={{
        title: "Private airport transfers in Thailand",
        subtitle:
          "Pre-book your airport pickup or drop-off with a fixed price, a confirmed vehicle, and a driver who meets you at arrivals.",
        image: "/hero-suvarnabhumi-airport.webp",
        top: (
          <Breadcrumbs
            crumbs={[
              { name: "Home", path: "/" },
              { name: "Airport transfer", path: "/airport-transfer" },
            ]}
            className="text-white"
          />
        ),
      }}
    >
      <div className="font-home bg-white text-[#15161C]">
        <JsonLd data={schema} />

        <nav
          aria-label="Suvarnabhumi Airport page sections"
          className="sticky top-[70px] z-30 border-y border-black/[0.08] bg-white/95 backdrop-blur sm:top-[76px]"
        >
          <div className="mx-auto flex max-w-[1160px] gap-7 overflow-x-auto px-5 py-3.5 text-[14.5px] font-semibold lg:px-8">
            <a href="#transfer-service" className="whitespace-nowrap text-brand-deep">
              Transfer service
            </a>
            <a
              href="#trips"
              className="whitespace-nowrap text-[#4A4F5A] transition hover:text-[#15161C]"
            >
              Onward destinations
            </a>
            <a
              href="#guides"
              className="whitespace-nowrap text-[#4A4F5A] transition hover:text-[#15161C]"
            >
              Pickup guides
            </a>
            <a
              href="#transport"
              className="whitespace-nowrap text-[#4A4F5A] transition hover:text-[#15161C]"
            >
              Vehicles
            </a>
          </div>
        </nav>

        <section
          id="transfer-service"
          className="scroll-mt-40 mx-auto max-w-[1160px] px-5 py-12 sm:py-16 lg:px-8"
        >
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Transfer service
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Book your airport ride before you fly
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.65] text-[#4A4F5A]">
              Choose your pickup terminal, destination, travel time, passengers, and luggage.
              Waydidi displays matching vehicles and fixed fares before checkout.
            </p>
          </div>

          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {transferCards.map(({ title, text, href, icon: Icon }) => (
              <Link
                key={title}
                href={href}
                className="group flex flex-col rounded-2xl border border-black/[0.08] bg-canvas p-6 transition hover:border-brand hover:bg-white"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <h3 className="text-[18px] font-semibold text-[#15161C]">{title}</h3>
                </div>
                <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{text}</p>
                <span className="mt-auto inline-flex items-center gap-1.5 pt-5 text-[14px] font-semibold text-brand-deep">
                  View route
                  <ArrowRight
                    className="size-4 transition group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            ))}
          </div>

          <div className="mt-6 grid gap-3 rounded-2xl border border-brand/20 bg-brand-wash p-5 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                [ShieldCheck, "Licensed local driver"],
                [Clock3, `${AIRPORT_FREE_WAIT_MINUTES}-min free airport wait`],
                [BadgeCheck, "Fixed upfront fare"],
                [Headphones, "24/7 WhatsApp support"],
              ] as const
            ).map(([Icon, label]) => (
              <div
                key={label}
                className="flex items-center gap-2.5 text-[14px] font-semibold text-[#15161C]"
              >
                <Icon className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                <span>{label}</span>
              </div>
            ))}
          </div>
        </section>

        <section id="trips" className="scroll-mt-40 border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
          <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                  Onward from Suvarnabhumi Airport
                </p>
                <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                  Popular onward destinations
                </h2>
              </div>
              <Link
                href="/destinations"
                className="inline-flex min-h-tap items-center gap-1.5 text-[14px] font-semibold text-brand-deep hover:underline"
              >
                All destinations
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {trips.map((t) => (
                <Link
                  key={t.name}
                  href={t.href}
                  className="group overflow-hidden rounded-2xl border border-black/[0.08] bg-white transition hover:border-brand/70"
                >
                  <div className="relative h-44 overflow-hidden bg-surface">
                    <Image
                      src={t.image}
                      alt={`${t.name} transfer from Suvarnabhumi Airport`}
                      fill
                      unoptimized
                      sizes="(max-width: 639px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      className="object-cover transition duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-4">
                    <h3 className="text-[18px] font-semibold text-[#15161C]">{t.name}</h3>
                    <p className="mt-1 text-[13.5px] leading-[1.5] text-[#4A4F5A]">{t.note}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section
          id="guides"
          className="scroll-mt-40 mx-auto max-w-[1160px] px-5 py-12 sm:py-16 lg:px-8"
        >
          <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
            Arrival guides
          </p>
          <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
            Arrive knowing exactly where to meet your driver
          </h2>
          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {guides.map(({ title, text, href, icon: Icon }) => (
              <Link
                href={href}
                key={title}
                className="flex flex-col rounded-2xl border border-black/[0.08] bg-white p-5 transition hover:border-brand"
              >
                <div className="flex items-center gap-2">
                  <Icon className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <h3 className="text-[17px] font-semibold text-[#15161C]">{title}</h3>
                </div>
                <p className="mt-2.5 text-[14px] leading-[1.55] text-[#4A4F5A]">{text}</p>
                <span className="mt-auto pt-4 text-[13.5px] font-semibold text-brand-deep">
                  Read guide →
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section id="transport" className="scroll-mt-40 border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
          <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                  Private vehicles
                </p>
                <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                  A vehicle sized for your passengers and bags
                </h2>
              </div>
              <Link
                href="/fleet"
                className="inline-flex min-h-tap items-center gap-1.5 text-[14px] font-semibold text-brand-deep hover:underline"
              >
                Compare all 5 classes
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="mt-7 grid gap-5 md:grid-cols-3">
              {vehicles.map((v) => (
                <div
                  key={v.name}
                  className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white"
                >
                  <div className="relative h-44 bg-surface">
                    <Image
                      src={v.image}
                      alt={v.name}
                      fill
                      unoptimized
                      sizes="(max-width: 767px) 100vw, 33vw"
                      className="object-contain p-5"
                    />
                  </div>
                  <div className="p-5">
                    <h3 className="text-[18px] font-semibold text-[#15161C]">{v.name}</h3>
                    <p className="mt-1 text-[14px] text-[#4A4F5A]">{v.capacity}</p>
                    <div className="mt-4 flex items-center gap-2 text-[13.5px] font-medium text-brand-deep">
                      <Check className="size-4 shrink-0" aria-hidden="true" />
                      Shown when suitable for your group
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1160px] px-5 py-12 sm:py-14 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-brand/25 bg-brand-wash p-7 sm:flex-row sm:items-center sm:p-9">
            <div className="max-w-xl">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Ready to travel?
              </p>
              <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
                Search your Suvarnabhumi transfer
              </h2>
              <p className="mt-2 text-[15px] leading-[1.6] text-[#4A4F5A]">
                Enter your airport terminal and hotel destination above to see available vehicles
                and fixed fares.
              </p>
            </div>
            <a
              href="#booking-search"
              className="inline-flex min-h-tap shrink-0 items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
            >
              Search transfers
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          </div>
        </section>

        <PublicFooter />
      </div>
    </BookingFlow>
  );
}
