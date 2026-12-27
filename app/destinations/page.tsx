import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CarFront, ChevronDown, Headphones, ShieldCheck } from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, breadcrumbSchema, faqSchema, SHARE_IMAGE } from "@/components/seo";
import { destinationRegions, destinations, SITE_URL } from "@/lib/public-content";

const crumbs = [
  { name: "Home", path: "/" },
  { name: "Destinations", path: "/destinations" },
];

const faq = [
  {
    q: "Where in Thailand does Waydidi operate?",
    a: "Waydidi arranges private transfers around Bangkok, Pattaya, Hua Hin, Ayutthaya, Kanchanaburi, Phuket, Krabi, Koh Chang, and Koh Kood, including airport pickups and intercity routes between regions.",
  },
  {
    q: "Is the vehicle shared with other passengers?",
    a: "No. Every Waydidi booking is one private vehicle for your group only, from your pickup to your drop-off.",
  },
  {
    q: "Can I travel between two cities in one booking?",
    a: "Yes. Search your exact pickup and drop-off, such as a Bangkok hotel and a Pattaya resort, and one car covers the whole journey.",
  },
  {
    q: "How is the price calculated?",
    a: "The price depends on your route and vehicle class. You see the fixed fare before you confirm, and it stays attached to your booking reference.",
  },
];

export const metadata: Metadata = {
  title: "Private Transfers & Airport Taxi in Thailand | Waydidi",
  description:
    "Explore Waydidi private transfers across Bangkok, Phuket, Krabi, Pattaya, Kanchanaburi, Koh Chang, Koh Kood, Ayutthaya, and Hua Hin in Thailand.",
  alternates: { canonical: `${SITE_URL}/destinations` },
  openGraph: {
    title: "Private Transfers & Airport Taxi in Thailand | Waydidi",
    url: `${SITE_URL}/destinations`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

export default function DestinationsPage() {
  const list = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: destinations.map((d, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: `${d.name} private transfers`,
      url: `${SITE_URL}/destinations/${d.slug}`,
    })),
  };

  return (
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), list, faqSchema(faq)]} />

      {/* 1. Clean Light/Canvas Split Hero with Real Photo */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Waydidi destinations
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Private transfers across Thailand
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Start at an airport, hotel, condo, or ferry pier. Choose your destination below to
                check common routes, pickup tips, and fixed private vehicle fares.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href="/#booking-search"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Search your route
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/airports"
                  className="inline-flex min-h-tap items-center justify-center rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  7 airport guides
                </Link>
              </div>
            </div>

            <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <Image
                src="/hero-driver-customer.webp"
                alt="Waydidi private driver assisting passengers in Thailand"
                fill
                priority
                unoptimized
                sizes="(max-width: 1024px) 100vw, 44vw"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Regional Destination Grids (H2 24->28px > H3 18->20px) */}
      <section className="mx-auto max-w-[1160px] px-5 py-12 sm:py-16 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
            Choose a destination
          </p>
          <p className="mt-2 text-[15px] leading-[1.6] text-[#4A4F5A]">
            Open any destination guide to view airport links, popular door-to-door corridors, and
            local pickup notes.
          </p>
        </div>

        {destinationRegions.map((region) => (
          <div key={region} className="mt-10 first:mt-7">
            <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
              {region}
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {destinations
                .filter((d) => d.region === region)
                .map((d) => (
                  <Link
                    href={`/destinations/${d.slug}`}
                    key={d.slug}
                    className="group relative flex min-h-[240px] flex-col overflow-hidden rounded-2xl border border-black/[0.08] p-6 text-white"
                    style={{ backgroundColor: d.color }}
                  >
                    {d.image ? (
                      <>
                        <Image
                          src={d.image}
                          alt={`${d.name}, Thailand`}
                          fill
                          unoptimized
                          sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                          className="object-cover transition duration-500 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />
                      </>
                    ) : null}
                    <div className="relative flex h-full flex-col">
                      <span className="text-[12px] font-medium uppercase tracking-[0.12em] text-white/80">
                        {d.kicker}
                      </span>
                      <h3 className="mt-2 text-[20px] font-semibold leading-[1.25] text-white">
                        {d.name}
                      </h3>
                      <p className="mt-2 max-w-sm text-[14px] leading-[1.55] text-white/85">
                        {d.intro}
                      </p>
                      <span className="mt-auto inline-flex items-center gap-1.5 pt-6 text-[14px] font-semibold text-[#FFB55A]">
                        Explore transfers
                        <ArrowRight
                          className="size-4 transition group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </Link>
                ))}
            </div>
          </div>
        ))}
      </section>

      {/* 3. Trust Strip */}
      <section className="border-y border-black/[0.06] bg-canvas py-12">
        <div className="mx-auto grid max-w-[1160px] gap-4 px-5 md:grid-cols-3 lg:px-8">
          <Trust
            icon={CarFront}
            title="One private vehicle"
            text="No shared shuttle and no unnecessary vehicle changes between cities."
          />
          <Trust
            icon={ShieldCheck}
            title="Clear booking record"
            text="Route, schedule, luggage capacity, and fixed total stay attached to your reference."
          />
          <Trust
            icon={Headphones}
            title="Local operations support"
            text="Help with pickups, schedule adjustments, and active rides when you need it."
          />
        </div>
      </section>

      {/* 4. FAQ */}
      <section className="mx-auto max-w-[880px] px-5 py-12 sm:py-16 lg:px-8">
        <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
          Thailand transfer FAQ
        </h2>
        <div className="mt-6 space-y-3">
          {faq.map((f) => (
            <details
              key={f.q}
              className="group rounded-2xl border border-black/[0.08] bg-canvas px-5 py-1"
            >
              <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 py-3 text-[15.5px] font-semibold text-[#15161C] [&::-webkit-details-marker]:hidden">
                <span>{f.q}</span>
                <ChevronDown
                  className="size-4 shrink-0 text-[#5B616E] transition-transform duration-200 group-open:rotate-180 group-open:text-brand-deep"
                  aria-hidden="true"
                />
              </summary>
              <p className="border-t border-black/[0.06] pb-4 pt-3 text-[14.5px] leading-[1.65] text-[#4A4F5A]">
                {f.a}
              </p>
            </details>
          ))}
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}

function Trust({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof CarFront;
  title: string;
  text: string;
}) {
  return (
    <article className="rounded-2xl border border-black/[0.08] bg-white p-6">
      <div className="flex items-center gap-2.5">
        <Icon className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
        <h3 className="text-[17.5px] font-semibold text-[#15161C]">{title}</h3>
      </div>
      <p className="mt-2 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{text}</p>
    </article>
  );
}
