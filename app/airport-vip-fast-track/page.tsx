import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CarFront,
  Check,
  ChevronDown,
  Clock3,
  Luggage,
  MessageCircle,
  PlaneLanding,
  ShieldCheck,
  Wifi,
  Zap,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
import {
  RETURN_BUNDLE_DISCOUNT_PCT,
  THAI_ESIM_THB,
  VIP_BUGGY_ADDON_THB,
  VIP_BUGGY_MAX_PAX_PER_CART,
  VIP_FAST_TRACK_THB,
} from "@/lib/addons";
import { WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/airport-vip-fast-track";

export const metadata: Metadata = {
  title: "Bangkok BKK & Phuket HKT Airport VIP Fast-Track | Waydidi",
  description:
    "Skip 45 to 90 minute immigration queues at Suvarnabhumi (BKK) and Phuket (HKT) with a gate hostess, optional BKK electric buggy, and private car pickup.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Bangkok BKK & Phuket HKT Airport VIP Fast-Track | Waydidi",
    description:
      "Gate-to-curb VIP Fast-Track immigration escort at BKK and HKT from ฿1,600/passenger with optional BKK electric buggy and private car handoff.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const VIP_FAQ = [
  {
    q: "Where does my VIP Fast-Track hostess meet me at Suvarnabhumi (BKK) and Phuket (HKT)?",
    a: "For arrivals, your uniformed VIP airport concierge meets you at the aerobridge exit gate holding your personalised name board (or at the main concourse connector for remote bus gates) and escorts you to the dedicated Priority / Fast-Track Immigration lane.",
  },
  {
    q: "How much time does VIP Immigration Fast-Track save?",
    a: "During peak international arrival waves at Suvarnabhumi (BKK) and Phuket (HKT) (11:00–16:00 and 20:00–01:00), regular passport control queues often take 45 to 90 minutes. Fast-Track guests usually clear immigration in 5 to 10 minutes.",
  },
  {
    q: "When should I add the BKK electric terminal buggy?",
    a: `Suvarnabhumi's outer piers (Concourses E, F, G and the SAT-1 satellite connector) can mean a 15–20 minute walk after a long-haul flight. Our private electric buggy (+฿${VIP_BUGGY_ADDON_THB.toLocaleString()} per cart, seating up to ${VIP_BUGGY_MAX_PAX_PER_CART} passengers) operates at BKK and drives you from the gate to Fast-Track Immigration.`,
  },
  {
    q: "What if my flight lands early or is delayed?",
    a: "We track your flight number live. Both your airport VIP hostess and your Waydidi private driver adjust automatically to your actual landing time with no extra waiting charge.",
  },
  {
    q: "Does VIP Fast-Track include Visa on Arrival (VOA) assistance?",
    a: "Our hostess guides visa-exempt, e-Visa, and pre-approved passport holders through the priority immigration channel. If you need Visa on Arrival counter escort, share your passport nationality when booking so we assign a VOA-licensed agent.",
  },
  {
    q: "Can I add an 8-day 5G Thai eSIM and my return airport transfer?",
    a: `Yes. Add an 8-day unlimited 5G Thai eSIM for ฿${THAI_ESIM_THB} (delivered via QR before departure) and save ${RETURN_BUNDLE_DISCOUNT_PCT}% when booking your return airport transfer.`,
  },
] as const;

const JOURNEY_STEPS = [
  {
    step: "1",
    title: "Aerobridge gate greeting",
    detail:
      "Your uniformed VIP hostess meets you at the arrival gate with your name sign as you step off the aircraft.",
  },
  {
    step: "2",
    title: "Optional BKK electric buggy",
    detail:
      "Ride across Suvarnabhumi's long international concourses instead of walking 15 to 20 minutes after a long-haul flight.",
  },
  {
    step: "3",
    title: "Priority Fast-Track immigration",
    detail:
      "Clear passport control via Thailand's priority lane in roughly 5 to 10 minutes rather than waiting 45 to 90 minutes.",
  },
  {
    step: "4",
    title: "Baggage porterage & curbside pickup",
    detail:
      "Your hostess assists at the baggage carousel and walks you straight to your waiting Waydidi private car.",
  },
] as const;

const FLEET_PAIRINGS = [
  {
    name: "Luxury Minivan (Toyota Alphard)",
    subtitle: "Reclining captain chairs · Up to 4 passengers + 4 large bags",
    image: "/vehicle-luxury-minivan.webp",
    href: "/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&vehicle=luxury_minivan&upsell=vip_fast_track#booking-search",
  },
  {
    name: "Comfort Sedan",
    subtitle: "Executive midsize sedan · Up to 3 passengers and 2 large suitcases",
    image: "/vehicle-comfort-sedan.webp",
    href: "/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&vehicle=comfort_sedan&upsell=vip_fast_track#booking-search",
  },
  {
    name: "Comfort SUV",
    subtitle: "Spacious family cabin · Up to 4 passengers + 4 large bags",
    image: "/vehicle-comfort-suv.webp",
    href: "/?rebook=again&pickup=Phuket+International+Airport+(HKT)&dropoff=Patong+Beach,+Phuket&vehicle=comfort_suv&upsell=vip_fast_track#booking-search",
  },
] as const;

export default function AirportVipFastTrackPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Airport transfer", path: "/airport-transfer" },
    { name: "VIP Immigration Fast-Track (BKK & HKT)", path: URL_PATH },
  ];

  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Waydidi Airport VIP Immigration Fast-Track (BKK & HKT)",
    provider: { "@type": "Organization", name: "Waydidi Travel", url: SITE_URL },
    areaServed: [
      { "@type": "Airport", name: "Suvarnabhumi Airport", iataCode: "BKK" },
      { "@type": "Airport", name: "Phuket International Airport", iataCode: "HKT" },
    ],
    serviceType: "Airport VIP Immigration Fast-Track & Private Chauffeur Handoff",
    url: `${SITE_URL}${URL_PATH}`,
    hasOfferCatalog: {
      "@type": "OfferCatalog",
      name: "Thailand Airport VIP & Connectivity Upgrades",
      itemListElement: [
        {
          "@type": "Offer",
          name: "BKK / HKT VIP Immigration Fast-Track Escort",
          price: VIP_FAST_TRACK_THB,
          priceCurrency: "THB",
        },
        {
          "@type": "Offer",
          name: "Suvarnabhumi (BKK) Electric Terminal Buggy",
          price: VIP_BUGGY_ADDON_THB,
          priceCurrency: "THB",
        },
        {
          "@type": "Offer",
          name: "8-Day Unlimited 5G Thailand eSIM (QR)",
          price: THAI_ESIM_THB,
          priceCurrency: "THB",
        },
      ],
    },
  };

  return (
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...VIP_FAQ]), serviceSchema]} />

      {/* 1. Split Light/Canvas Hero with Real BKK Airport Photo */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Suvarnabhumi (BKK) &amp; Phuket (HKT) · Arrival &amp; Departure
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Skip 60-minute airport immigration queues in Thailand
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Meet a uniformed VIP hostess at the aerobridge gate, clear priority passport control
                in around 5 to 10 minutes, add an optional BKK electric buggy, and walk straight out
                to your waiting Waydidi private car.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&upsell=vip_fast_track#booking-search"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Book transfer + VIP Fast-Track
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <a
                  href="#pricing"
                  className="inline-flex min-h-tap items-center justify-center rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  View fixed pricing
                </a>
              </div>

              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13.5px] font-medium text-[#4A4F5A]">
                <span className="inline-flex items-center gap-1.5">
                  <BadgeCheck className="size-4 text-brand-deep" aria-hidden="true" />
                  Live flight tracking
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <BadgeCheck className="size-4 text-brand-deep" aria-hidden="true" />
                  Priority immigration lane
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <BadgeCheck className="size-4 text-brand-deep" aria-hidden="true" />
                  Direct handoff to your Waydidi driver
                </span>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/10] w-full">
                <Image
                  src="/hero-suvarnabhumi-airport.webp"
                  alt="Suvarnabhumi Airport (BKK) terminal arrival concourse in Bangkok"
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
              </div>
              <div className="grid grid-cols-2 divide-x divide-black/[0.08] border-t border-black/[0.08] p-4 text-center">
                <div>
                  <p className="text-[12px] font-medium text-[#5B616E]">Standard peak queue</p>
                  <p className="mt-0.5 text-[17px] font-semibold text-[#5B616E] line-through">
                    45–90 min
                  </p>
                </div>
                <div>
                  <p className="text-[12px] font-medium text-brand-deep">Priority Fast-Track</p>
                  <p className="mt-0.5 text-[17px] font-semibold text-[#15161C]">~5–10 min</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Compact Pricing Strip */}
      <section aria-label="VIP Fast-Track highlights" className="border-b border-black/[0.06] bg-white">
        <div className="mx-auto grid max-w-[1160px] grid-cols-2 gap-x-6 gap-y-4 px-5 py-5 lg:grid-cols-4 lg:divide-x lg:divide-black/[0.08] lg:px-8">
          <div>
            <p className="text-[20px] font-semibold text-[#15161C]">
              ฿{VIP_FAST_TRACK_THB.toLocaleString()}
            </p>
            <p className="mt-0.5 text-[13px] text-[#4A4F5A]">Per passenger · BKK &amp; HKT Fast-Track</p>
          </div>
          <div className="lg:pl-6">
            <p className="text-[20px] font-semibold text-[#15161C]">
              +฿{VIP_BUGGY_ADDON_THB.toLocaleString()}
            </p>
            <p className="mt-0.5 text-[13px] text-[#4A4F5A]">
              BKK electric buggy (up to {VIP_BUGGY_MAX_PAX_PER_CART} guests)
            </p>
          </div>
          <div className="lg:pl-6">
            <p className="text-[20px] font-semibold text-[#15161C]">฿{THAI_ESIM_THB}</p>
            <p className="mt-0.5 text-[13px] text-[#4A4F5A]">8-day unlimited 5G Thai eSIM via QR</p>
          </div>
          <div className="lg:pl-6">
            <p className="text-[20px] font-semibold text-brand-deep">
              {RETURN_BUNDLE_DISCOUNT_PCT}% off
            </p>
            <p className="mt-0.5 text-[13px] text-[#4A4F5A]">Savings when adding return transfer</p>
          </div>
        </div>
      </section>

      {/* 3. How Gate-to-Car Clearance Works */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Arrival sequence
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Four steps from aircraft gate to hotel car
            </h2>
          </div>

          <ol className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {JOURNEY_STEPS.map((item) => (
              <li
                key={item.step}
                className="rounded-2xl border border-black/[0.08] bg-canvas p-5"
              >
                <span className="inline-flex size-7 items-center justify-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-deep">
                  {item.step}
                </span>
                <h3 className="mt-3.5 text-[17px] font-semibold leading-[1.3] text-[#15161C]">
                  {item.title}
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#4A4F5A]">{item.detail}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 4. Fixed Pricing Tiers */}
      <section id="pricing" className="scroll-mt-24 border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Fixed THB rates
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Choose your VIP arrival tier
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Fixed Thai Baht rates with no hidden airport surcharges. Pair any tier with your
              Waydidi private airport transfer on one confirmation.
            </p>
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-3">
            {/* Tier 1 */}
            <article className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-6">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#5B616E]">
                  Suvarnabhumi (BKK) &amp; Phuket (HKT)
                </p>
                <h3 className="mt-2 text-[20px] font-semibold text-[#15161C]">
                  VIP Immigration Fast-Track
                </h3>
                <p className="mt-1.5 text-[14px] leading-[1.55] text-[#4A4F5A]">
                  Gate-to-curb priority immigration escort with luggage carousel assistance.
                </p>
                <div className="mt-5 flex items-baseline gap-1.5 border-y border-black/[0.08] py-4">
                  <span className="text-[30px] font-semibold tracking-[-0.02em] text-[#15161C]">
                    ฿{VIP_FAST_TRACK_THB.toLocaleString()}
                  </span>
                  <span className="text-[14px] text-[#5B616E]">/ passenger</span>
                </div>
                <ul className="mt-5 space-y-2.5 text-[14px] text-[#4A4F5A]">
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    Hostess meets you at the arrival gate with your name sign
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    Dedicated VIP Fast-Track immigration lane
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    Luggage carousel support and direct walk to your driver
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    Available for international arrivals and departures at BKK and HKT
                  </li>
                </ul>
              </div>
              <Link
                href="/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&upsell=vip_fast_track#booking-search"
                className="mt-6 inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-5 py-3 text-[14.5px] font-semibold text-[#15161C] transition hover:bg-canvas"
              >
                Book with transfer
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </article>

            {/* Tier 2: Most popular */}
            <article className="relative flex flex-col justify-between rounded-2xl border-2 border-brand bg-brand-wash p-6">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
                  Most popular at Suvarnabhumi (BKK)
                </p>
                <h3 className="mt-2 text-[20px] font-semibold text-[#15161C]">
                  VIP Fast-Track + Electric Buggy
                </h3>
                <p className="mt-1.5 text-[14px] leading-[1.55] text-[#4A4F5A]">
                  Skip the long terminal walk from distant BKK piers plus Fast-Track clearance and
                  porterage.
                </p>
                <div className="mt-5 border-y border-brand/20 py-4">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-[30px] font-semibold tracking-[-0.02em] text-[#15161C]">
                      ฿{VIP_FAST_TRACK_THB.toLocaleString()}
                    </span>
                    <span className="text-[14px] text-[#4A4F5A]">/ pax</span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[12.5px] font-semibold text-brand-deep ring-1 ring-brand/25">
                      + ฿{VIP_BUGGY_ADDON_THB.toLocaleString()} buggy
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] text-[#4A4F5A]">
                    Seats up to {VIP_BUGGY_MAX_PAX_PER_CART} guests per cart (2 guests = ฿
                    {(VIP_FAST_TRACK_THB * 2 + VIP_BUGGY_ADDON_THB).toLocaleString()} total)
                  </p>
                </div>
                <ul className="mt-5 space-y-2.5 text-[14px] text-[#15161C]">
                  <li className="flex items-start gap-2.5">
                    <Zap className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    Private electric cart waiting directly outside your BKK arrival gate
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    Priority Fast-Track immigration lane for every passenger in your group
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    Luggage porter from baggage belt straight to curbside vehicle
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                    Well suited to families with children, seniors, and long-haul flights
                  </li>
                </ul>
              </div>
              <Link
                href="/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&upsell=vip_buggy#booking-search"
                className="mt-6 inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-brand px-5 py-3 text-[14.5px] font-semibold text-ink transition hover:bg-brand-hover"
              >
                Book BKK VIP + buggy
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </article>

            {/* Tier 3 */}
            <article className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-6">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#5B616E]">
                  Optional add-ons
                </p>
                <h3 className="mt-2 text-[20px] font-semibold text-[#15161C]">
                  5G Thai eSIM &amp; Return Bundle
                </h3>
                <p className="mt-1.5 text-[14px] leading-[1.55] text-[#4A4F5A]">
                  Get online immediately after landing and save automatically on your return trip.
                </p>
                <div className="mt-5 space-y-2.5 border-y border-black/[0.08] py-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[14px] font-medium text-[#15161C]">
                      <Wifi className="size-4 text-brand-deep" aria-hidden="true" />
                      8-day unlimited 5G Thai eSIM
                    </span>
                    <strong className="text-[18px] font-semibold text-[#15161C]">
                      ฿{THAI_ESIM_THB}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[14px] font-medium text-[#15161C]">
                      <CarFront className="size-4 text-brand-deep" aria-hidden="true" />
                      Return airport transfer
                    </span>
                    <strong className="rounded-full bg-success-soft px-2.5 py-0.5 text-[13px] font-semibold text-success">
                      Save {RETURN_BUNDLE_DISCOUNT_PCT}%
                    </strong>
                  </div>
                </div>
                <ul className="mt-5 space-y-2.5 text-[14px] text-[#4A4F5A]">
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                    QR code delivered by email so you can install before boarding
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                    Unlimited Thai 5G data for WhatsApp, maps, and live driver tracking
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                    {RETURN_BUNDLE_DISCOUNT_PCT}% return discount applied right from confirmation
                  </li>
                </ul>
              </div>
              <Link
                href="/?rebook=again&pickup=Phuket+International+Airport+(HKT)&dropoff=Patong+Beach,+Phuket&upsell=vip_fast_track#booking-search"
                className="mt-6 inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-[#15161C] px-5 py-3 text-[14.5px] font-semibold text-white transition hover:bg-black"
              >
                Start airport transfer booking
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </article>
          </div>
        </div>
      </section>

      {/* 5. BKK vs HKT Gate Coverage & Executive Fleet Pairings */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              BKK &amp; HKT airport gateways
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Coordinated gate-to-curb handoff at both airports
            </h2>
          </div>

          <div className="mt-7 grid gap-5 md:grid-cols-2">
            <article className="rounded-2xl border border-black/[0.08] bg-canvas p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-brand-deep">
                  <PlaneLanding className="size-4" aria-hidden="true" />
                  BKK · Bangkok
                </span>
                <span className="text-[12.5px] font-medium text-[#5B616E]">Buggy + Fast-Track</span>
              </div>
              <h3 className="mt-3 text-[20px] font-semibold text-[#15161C]">
                Suvarnabhumi International Airport (BKK)
              </h3>
              <p className="mt-2 text-[14.5px] leading-[1.65] text-[#4A4F5A]">
                Covers Main Terminal concourses and the SAT-1 midfield satellite. After priority
                immigration and baggage assistance, your hostess escorts you past Level 2 Gate 3 to
                your waiting Toyota Alphard, Comfort Sedan, or private minivan for Sukhumvit, Silom,
                Riverside, Pattaya, or Hua Hin.
              </p>
            </article>

            <article className="rounded-2xl border border-black/[0.08] bg-canvas p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-brand-deep">
                  <PlaneLanding className="size-4" aria-hidden="true" />
                  HKT · Phuket
                </span>
                <span className="text-[12.5px] font-medium text-[#5B616E]">Fast-Track + Porter</span>
              </div>
              <h3 className="mt-3 text-[20px] font-semibold text-[#15161C]">
                Phuket International Airport (HKT)
              </h3>
              <p className="mt-2 text-[14.5px] leading-[1.65] text-[#4A4F5A]">
                Bypass high-season charter and evening arrival queues inside Phuket&apos;s
                International Terminal. Your escort guides you through the priority passport desk,
                assists with bags on a trolley, and walks you out to your air-conditioned car bound
                for Patong, Kata, Bang Tao, Laguna, or Khao Lak.
              </p>
            </article>
          </div>

          <div className="mt-12 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Curbside handoff fleet
              </p>
              <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
                Pair VIP Fast-Track with your private vehicle
              </h2>
            </div>
            <Link
              href="/meet-and-greet"
              className="inline-flex min-h-tap items-center gap-1.5 text-[14px] font-semibold text-brand-deep hover:underline"
            >
              Standard BKK/DMK Meet &amp; Greet guide
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {FLEET_PAIRINGS.map((car) => (
              <article
                key={car.name}
                className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white"
              >
                <div className="relative h-44 bg-surface">
                  <Image
                    src={car.image}
                    alt={car.name}
                    fill
                    unoptimized
                    sizes="(max-width: 767px) 100vw, 33vw"
                    className="object-contain p-5"
                  />
                </div>
                <div className="p-5">
                  <h3 className="text-[18px] font-semibold text-[#15161C]">{car.name}</h3>
                  <p className="mt-1 text-[13.5px] text-[#4A4F5A]">{car.subtitle}</p>
                  <Link
                    href={car.href}
                    className="mt-4 inline-flex min-h-tap items-center gap-1.5 text-[14px] font-semibold text-brand-deep hover:underline"
                  >
                    Book with VIP Fast-Track
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-7 grid gap-4 rounded-2xl border border-black/[0.08] bg-canvas p-6 sm:grid-cols-3">
            <div className="flex items-start gap-3">
              <Clock3 className="mt-0.5 size-5 shrink-0 text-brand-deep" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[#15161C]">Single-record coordination</p>
                <p className="mt-1 text-[13.5px] leading-[1.55] text-[#4A4F5A]">
                  Your hostess coordinates directly by phone with your Waydidi driver as you clear
                  baggage.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Luggage className="mt-0.5 size-5 shrink-0 text-brand-deep" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[#15161C]">Porterage to the trunk</p>
                <p className="mt-1 text-[13.5px] leading-[1.55] text-[#4A4F5A]">
                  Practical support for families, golf bags, strollers, and multi-week luggage.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand-deep" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[#15161C]">Verified airport-pass staff</p>
                <p className="mt-1 text-[13.5px] leading-[1.55] text-[#4A4F5A]">
                  Authorised AOT airside escorts at BKK and HKT backed by 24/7 WhatsApp operations.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. FAQ */}
      <section id="faq" className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[900px] px-5 lg:px-8">
          <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
            FAQ
          </p>
          <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
            VIP Fast-Track questions
          </h2>

          <div className="mt-6 space-y-3">
            {VIP_FAQ.map((item) => (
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

      {/* 7. Bottom CTA */}
      <section className="py-12 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-brand/25 bg-brand-wash p-7 sm:flex-row sm:items-center sm:p-9">
            <div className="max-w-xl">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Suvarnabhumi (BKK) &amp; Phuket (HKT)
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
                Book your airport transfer and VIP Fast-Track together
              </h2>
              <p className="mt-2 text-[15px] leading-[1.6] text-[#4A4F5A]">
                Reserve your private vehicle first, then add VIP Immigration Fast-Track, BKK
                electric buggy, or 5G Thai eSIM directly on your booking.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&upsell=vip_fast_track#booking-search"
                className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
              >
                Book transfer + VIP
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-5 py-3 text-[14.5px] font-semibold text-[#15161C] transition hover:bg-canvas"
              >
                <MessageCircle className="size-4 text-brand-deep" aria-hidden="true" />
                Concierge ({WHATSAPP})
              </a>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
