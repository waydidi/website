import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  FileText,
  Headphones,
  Luggage,
  Mail,
  MapPinned,
  Percent,
  ReceiptText,
  Users,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { AgencyForm } from "@/components/agencies/agency-form";
import { NewsletterForm } from "@/components/agencies/newsletter-form";
import { Breadcrumbs, JsonLd, agenciesServiceSchema, breadcrumbSchema } from "@/components/seo";
import { VEHICLES } from "@/lib/vehicles";
import { SITE_URL } from "@/lib/public-content";
import { SUPPORT_EMAIL } from "@/lib/contact";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";

export const metadata: Metadata = {
  title: "Travel Agency Transfers & Partner Rates Thailand | Waydidi",
  description:
    "Partner with Waydidi to book fixed-price private airport and intercity transfers across Thailand for your clients, with PDF vouchers and tax invoices.",
  alternates: { canonical: `${SITE_URL}/agencies` },
};

const FACTS = [
  { value: "Fixed", label: "Price agreed before booking" },
  { value: `${FULL_REFUND_HOURS}h`, label: "Free cancellation window" },
  { value: "60 min", label: "Free waiting at airports" },
  { value: "Meet & Greet", label: "Name sign at arrivals" },
];

const CAPABILITIES = [
  {
    icon: MapPinned,
    title: "Thailand, door to door",
    text: "Airports, cities, beaches, and piers across Bangkok, Pattaya, Hua Hin, Phuket, Krabi, Chiang Mai, and Koh Chang.",
  },
  {
    icon: Percent,
    title: "Agreed partner rates",
    text: "Net partner pricing confirmed up front with fixed fares per vehicle and stated toll rules, so quotes stay predictable.",
  },
  {
    icon: ReceiptText,
    title: "PDF vouchers & tax invoices",
    text: "Written confirmations and passenger vouchers for every trip, plus Thai tax invoices with your saved agency details.",
  },
  {
    icon: Headphones,
    title: "Local operations desk",
    text: "Our Bangkok operations team tracks flights, handles schedule changes, and supports your travellers from landing to drop-off.",
  },
];

const STEPS = [
  {
    step: "1",
    title: "Apply online",
    text: "Share your agency profile, main Thailand corridors, and monthly transfer volume.",
  },
  {
    step: "2",
    title: "Confirm partner terms",
    text: "We agree on partner rates, invoice details, and your preferred confirmation format within 2 working days.",
  },
  {
    step: "3",
    title: "Book & track rides",
    text: "Send itineraries and receive fixed confirmations, Meet & Greet signs, and live day-of-travel support.",
  },
];

const FLEET = [
  {
    id: "economy_sedan",
    title: "Economy Sedan",
    models: "Toyota Altis or similar 4-door sedan",
    image: "/vehicle-economy-sedan.webp",
  },
  {
    id: "comfort_sedan",
    title: "Comfort Sedan",
    models: "Toyota Camry or similar mid-size sedan",
    image: "/vehicle-comfort-sedan.webp",
  },
  {
    id: "comfort_bmw",
    title: "Comfort BMW",
    models: "BMW executive sedan or similar",
    image: "/vehicle-comfort-bmw.webp",
  },
  {
    id: "comfort_suv",
    title: "Comfort SUV",
    models: "Spacious SUV for families and extra luggage",
    image: "/vehicle-comfort-suv.webp",
  },
  {
    id: "premium_minivan",
    title: "Premium Minivan (Toyota Commuter)",
    models: "High-roof van for up to 10 passengers",
    image: "/vehicle-premium-minivan.webp",
  },
  {
    id: "luxury_minivan",
    title: "Luxury Minivan (Toyota Alphard)",
    models: "Toyota Alphard captain-chair executive van",
    image: "/vehicle-luxury-minivan.webp",
  },
] as const;

export default async function AgenciesPage({
  searchParams,
}: {
  searchParams: Promise<{ partner?: string }>;
}) {
  const hostAgency = (await searchParams).partner === "host-agency";
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Travel Agencies", path: "/agencies" },
  ];

  return (
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), agenciesServiceSchema()]} />

      {/* 1. Split Light/Canvas Hero with Real Photo */}
      <section className="border-b border-black/[0.06] bg-canvas py-8 sm:py-11">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                {hostAgency ? "Host agencies & consortia" : "Travel agency partners"}
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                {hostAgency
                  ? "Private Thailand transfers for host agencies and consortia"
                  : "Private Thailand transfers for travel agencies"}
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Offer your clients licensed airport pickups, city-to-city rides, and pier transfers
                across Thailand with upfront partner rates, written confirmations, and local
                operations support.
              </p>

              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href="#apply"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Apply for agency rates
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=Travel%20agency%20partnership`}
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  <Mail className="size-4 text-brand-deep" aria-hidden="true" />
                  Email partnerships
                </a>
              </div>

              <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-black/[0.08] pt-6 sm:grid-cols-4">
                {FACTS.map((fact) => (
                  <div key={fact.label}>
                    <dt className="text-[12.5px] text-[#5B616E]">{fact.label}</dt>
                    <dd className="mt-0.5 text-[18px] font-semibold text-[#15161C]">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <Image
                src="/partners/hero.webp"
                alt="Waydidi private driver greeting arriving travellers in Thailand"
                fill
                priority
                unoptimized
                sizes="(max-width: 1024px) 100vw, 42vw"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Why Partner + How It Works + Partnerships Desk */}
      <section className="py-10 sm:py-12" aria-labelledby="why-heading">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Agency program
            </p>
            <h2
              id="why-heading"
              className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]"
            >
              Built for travel advisors and tour operators
            </h2>
            <p className="mt-3 text-[15px] leading-[1.65] text-[#4A4F5A]">
              Book sedans, SUVs, and minivans under one local partner with flight tracking, name-sign
              Meet &amp; Greet, and clear billing for every itinerary.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map(({ icon: Icon, title, text }) => (
              <article
                key={title}
                className="rounded-2xl border border-black/[0.08] bg-canvas p-5"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <h3 className="text-[17px] font-semibold leading-[1.3] text-[#15161C]">
                    {title}
                  </h3>
                </div>
                <p className="mt-2.5 text-[14px] leading-[1.6] text-[#4A4F5A]">{text}</p>
              </article>
            ))}
          </div>

          <div className="mt-10 grid items-center gap-8 rounded-2xl border border-black/[0.08] bg-white p-6 sm:p-8 lg:grid-cols-[1.1fr_0.9fr]">
            <div>
              <h3 className="text-[18px] font-semibold text-[#15161C] sm:text-[20px]">
                How onboarding works
              </h3>
              <ol className="mt-5 space-y-4">
                {STEPS.map((item) => (
                  <li key={item.step} className="flex items-start gap-3.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-deep">
                      {item.step}
                    </span>
                    <div>
                      <p className="text-[15.5px] font-semibold text-[#15161C]">{item.title}</p>
                      <p className="mt-0.5 text-[14px] leading-[1.55] text-[#4A4F5A]">{item.text}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-black/[0.08] pt-5 text-[13.5px] text-[#4A4F5A]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#15161C]">
                  <Check className="size-4 text-brand-deep" aria-hidden="true" />
                  Reply within 2 working days
                </span>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=Travel%20agency%20partnership`}
                  className="font-semibold text-brand-deep hover:underline"
                >
                  {SUPPORT_EMAIL}
                </a>
              </div>
            </div>

            <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-black/[0.08] bg-canvas">
              <Image
                src="/hero-driver-customer.webp"
                alt="Waydidi private driver and passenger during a Bangkok transfer"
                fill
                unoptimized
                sizes="(max-width: 1024px) 100vw, 40vw"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 3. Compact 6-Class Fleet Grid */}
      <section className="border-y border-black/[0.06] bg-canvas py-10 sm:py-12" aria-labelledby="fleet-heading">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Licensed Thailand fleet
              </p>
              <h2
                id="fleet-heading"
                className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]"
              >
                Six vehicle classes for individuals and groups
              </h2>
            </div>
            <Link
              href="/fleet"
              className="inline-flex min-h-tap items-center gap-1.5 text-[14px] font-semibold text-brand-deep hover:underline"
            >
              View full luggage matrix
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>

          <ul className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FLEET.map((v) => {
              const spec = VEHICLES[v.id];
              return (
                <li
                  key={v.id}
                  className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white"
                >
                  <div className="grid h-32 place-items-center bg-surface px-5">
                    <Image
                      src={v.image}
                      alt={v.title}
                      width={260}
                      height={140}
                      unoptimized
                      className="max-h-24 w-auto object-contain"
                    />
                  </div>
                  <div className="p-4">
                    <h3 className="text-[17px] font-semibold text-[#15161C]">{v.title}</h3>
                    <p className="mt-1 text-[13.5px] leading-[1.5] text-[#4A4F5A]">{v.models}</p>
                    <p className="mt-3 flex gap-5 text-[13.5px] font-semibold text-[#15161C]">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="size-4 text-[#5B616E]" aria-hidden="true" />
                        {spec.passengers} pax
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Luggage className="size-4 text-[#5B616E]" aria-hidden="true" />
                        {spec.bags} bags
                      </span>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* 4. Partner Application Form */}
      <section id="apply" className="scroll-mt-24 py-10 sm:py-12" aria-labelledby="apply-heading">
        <div className="mx-auto max-w-[920px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Partner application
            </p>
            <h2
              id="apply-heading"
              className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]"
            >
              Apply for a travel agency account
            </h2>
            <p className="mb-7 mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Tell us about your agency and routes. Our partnerships team replies within 2 working
              days.
            </p>
          </div>
          <AgencyForm partnerType={hostAgency ? "host-agency" : "travel-agent"} />
          <p className="mt-5 flex items-center gap-2 text-[13.5px] text-[#4A4F5A]">
            <FileText className="size-4 text-[#5B616E]" aria-hidden="true" />
            Need help first?{" "}
            <Link href="/contact" className="font-semibold text-brand-deep hover:underline">
              Contact our support desk
            </Link>
          </p>
        </div>
      </section>

      {/* 5. Compact Newsletter Strip */}
      <section className="border-t border-black/[0.06] bg-canvas py-9" aria-labelledby="newsletter-heading">
        <div className="mx-auto max-w-[920px] px-5 lg:px-8">
          <div className="rounded-2xl bg-[#15161C] p-6 text-white sm:p-7">
            <h2
              id="newsletter-heading"
              className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-white sm:text-[28px]"
            >
              Agency route notes and seasonal updates
            </h2>
            <p className="mt-2 text-[14.5px] leading-[1.6] text-white/75">
              New Thailand corridors, airport pickup changes, and partner announcements.
            </p>
            <NewsletterForm source="agencies" />
            <p className="mt-4 text-[12px] leading-[1.5] text-white/60">
              By subscribing, you agree to our{" "}
              <Link href="/privacy" className="underline hover:text-white">
                privacy policy
              </Link>
              . Unsubscribe at any time.
            </p>
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
