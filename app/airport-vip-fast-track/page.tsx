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
  Sparkles,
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
  title: "Bangkok (BKK) & Phuket (HKT) Airport VIP Immigration Fast-Track | Waydidi",
  description:
    "Bypass 60-minute immigration queues at Suvarnabhumi (BKK) and Phuket (HKT). Uniformed VIP hostess gate escort, optional BKK electric terminal buggy, baggage porterage, and seamless curbside handoff to your private Toyota Alphard or BMW.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Airport VIP Immigration Fast-Track (BKK & HKT) | Waydidi",
    description:
      "Gate-to-curb VIP Fast-Track immigration escort at Suvarnabhumi (BKK) & Phuket (HKT) from ฿1,600/passenger with electric buggy and Alphard/BMW private transfer handoff.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const VIP_FAQ = [
  {
    q: "Where does my VIP Fast-Track hostess meet me at Suvarnabhumi (BKK) and Phuket (HKT)?",
    a: "For arrivals, your uniformed VIP airport concierge meets you right at the aerobridge exit gate holding your personalised name board (or at the main concourse connector for remote bus gates). They escort you directly to the dedicated Priority / Fast-Track Immigration lane.",
  },
  {
    q: "How much time does VIP Immigration Fast-Track actually save?",
    a: "During peak international waves at Suvarnabhumi (BKK) and Phuket (HKT) (11:00–16:00 and 20:00–01:00), regular passport control queues frequently take 45 to 90 minutes. Fast-Track guests typically clear immigration in 5 to 10 minutes.",
  },
  {
    q: "When should I add the BKK electric terminal buggy?",
    a: `Suvarnabhumi's long international piers (Concourses E, F, G and the SAT-1 satellite connector) can involve a 15–20 minute walk after a long-haul flight. Our private electric buggy (+฿${VIP_BUGGY_ADDON_THB.toLocaleString()} per cart, seating up to ${VIP_BUGGY_MAX_PAX_PER_CART} passengers) is available exclusively at BKK and glides you straight from the gate to Fast-Track Immigration.`,
  },
  {
    q: "What if my flight lands early or is delayed?",
    a: "We track your flight number live. Both your airport VIP hostess and your Waydidi private chauffeur automatically adjust to your actual touchdown time at no extra waiting charge.",
  },
  {
    q: "Does VIP Fast-Track include Visa on Arrival (VOA) or Thailand Digital Arrival Card assistance?",
    a: "Our hostess guides visa-exempt, e-Visa, and pre-approved passport holders directly through the dedicated priority channel. If you require Visa on Arrival counter escort, let us know your passport nationality when booking so we assign a VOA-licensed agent.",
  },
  {
    q: "Can I bundle an 8-day 5G Thai eSIM and my return airport transfer?",
    a: `Yes. Add an 8-day unlimited 5G Thai eSIM for ฿${THAI_ESIM_THB} (delivered instantly via QR before departure) and save ${RETURN_BUNDLE_DISCOUNT_PCT}% immediately when booking your return airport transfer.`,
  },
] as const;

const JOURNEY_STEPS = [
  {
    step: "01",
    title: "Aerobridge Gate Welcome",
    detail: "Your uniformed VIP hostess greets you at the arrival gate with your name sign the moment you step off the aircraft.",
  },
  {
    step: "02",
    title: "Optional BKK Electric Buggy",
    detail: "Glide effortlessly down Suvarnabhumi's long international concourses without a 20-minute post-flight walk.",
  },
  {
    step: "03",
    title: "Priority Fast-Track Immigration",
    detail: "Bypass standard 45–90 minute queues through Thailand's dedicated priority passport control lane in ~5–10 minutes.",
  },
  {
    step: "04",
    title: "Baggage Porterage & Alphard / BMW Handoff",
    detail: "Your hostess assists with luggage collection and hands you seamlessly to your private Waydidi chauffeur waiting curbside.",
  },
] as const;

const FLEET_PAIRINGS = [
  {
    name: "Toyota Alphard Executive",
    subtitle: "Reclining captain chairs · Up to 4 pax + 4 large bags",
    image: "/vehicle-luxury-minivan.webp",
    href: "/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&vehicle=luxury_minivan&upsell=vip_fast_track#booking-search",
  },
  {
    name: "BMW 5 Series Comfort",
    subtitle: "Executive saloon · Up to 3 pax + 2 large bags",
    image: "/vehicle-comfort-bmw.webp",
    href: "/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&vehicle=comfort_bmw&upsell=vip_fast_track#booking-search",
  },
  {
    name: "Executive SUV",
    subtitle: "Spacious family comfort · Up to 4 pax + 4 bags",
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
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...VIP_FAQ]), serviceSchema]} />

      {/* 1. Executive Dark Navy Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_18%,rgba(255,138,5,0.32),transparent_52%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1180px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-6 grid items-center gap-10 lg:grid-cols-[1.15fr_0.95fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-soft ring-1 ring-white/15">
                <Sparkles size={14} aria-hidden="true" />
                Suvarnabhumi (BKK) &amp; Phuket (HKT) · VIP Arrival &amp; Departure
              </p>
              <h1 className="mt-4 text-[34px] font-black leading-[1.06] tracking-[-.035em] text-white sm:text-[48px]">
                Skip 60-Minute Airport Immigration Queues in Thailand.
              </h1>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-white/85 sm:text-[18px]">
                Step off your flight to a uniformed VIP hostess at the aerobridge gate. Glide past passport control via
                the priority Fast-Track lane with optional BKK electric buggy, baggage porterage, and seamless curbside
                handoff straight into your private Toyota Alphard or BMW.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&upsell=vip_fast_track#booking-search"
                  className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-brand px-7 text-[15px] font-black text-ink transition hover:bg-brand-hover"
                >
                  Book Transfer + VIP Fast-Track
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <a
                  href="#pricing"
                  className="inline-flex min-h-[52px] items-center rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  See transparent pricing
                </a>
              </div>

              <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px] font-semibold text-white/80">
                <span className="inline-flex items-center gap-1.5">
                  <BadgeCheck size={16} className="text-brand" aria-hidden="true" />
                  Live flight tracking included
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <BadgeCheck size={16} className="text-brand" aria-hidden="true" />
                  Official priority immigration lane
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <BadgeCheck size={16} className="text-brand" aria-hidden="true" />
                  100% coordinated with your Waydidi driver
                </span>
              </div>
            </div>

            {/* Gate-to-car timeline comparison card */}
            <div className="rounded-[28px] border border-white/15 bg-white/10 p-6 backdrop-blur-md sm:p-7">
              <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-4">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[.16em] text-brand-soft">
                    Gate-to-Car Clearance
                  </p>
                  <p className="mt-1 text-[22px] font-black text-white">~10 Minutes vs. 60+ Min</p>
                </div>
                <span className="rounded-full bg-brand px-3.5 py-1.5 text-[12px] font-black text-ink">
                  From ฿{VIP_FAST_TRACK_THB.toLocaleString()}
                </span>
              </div>

              <ol className="mt-5 space-y-4">
                {JOURNEY_STEPS.map((item) => (
                  <li key={item.step} className="flex items-start gap-3.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand/20 text-[12px] font-black text-brand-soft ring-1 ring-brand/40">
                      {item.step}
                    </span>
                    <div>
                      <p className="text-[15px] font-black text-white">{item.title}</p>
                      <p className="mt-0.5 text-[13px] leading-5 text-white/75">{item.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="mt-6 grid grid-cols-2 gap-3 rounded-2xl bg-black/25 p-3.5 text-center">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-white/60">Standard Queue</p>
                  <p className="mt-0.5 text-[18px] font-black text-white/75 line-through">45 – 90 min</p>
                </div>
                <div className="border-l border-white/15">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-brand-soft">Waydidi VIP</p>
                  <p className="mt-0.5 text-[18px] font-black text-brand">~5 – 10 min</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Key Pricing & Value Strip */}
      <section aria-label="VIP Fast-Track highlights" className="border-b border-slate-200/80 bg-canvas">
        <div className="mx-auto grid max-w-[1180px] grid-cols-2 gap-4 px-4 py-7 sm:px-6 lg:grid-cols-4 lg:px-8">
          <div className="rounded-2xl bg-white px-4 py-4 shadow-[0_1px_4px_rgba(33,23,38,.05)]">
            <p className="text-[24px] font-black tracking-[-.02em] text-plum sm:text-[28px]">
              ฿{VIP_FAST_TRACK_THB.toLocaleString()}
            </p>
            <p className="mt-0.5 text-[13px] leading-5 text-slate-600">Per passenger · BKK &amp; HKT VIP Fast-Track</p>
          </div>
          <div className="rounded-2xl bg-white px-4 py-4 shadow-[0_1px_4px_rgba(33,23,38,.05)]">
            <p className="text-[24px] font-black tracking-[-.02em] text-plum sm:text-[28px]">
              +฿{VIP_BUGGY_ADDON_THB.toLocaleString()}
            </p>
            <p className="mt-0.5 text-[13px] leading-5 text-slate-600">
              BKK electric terminal buggy (up to {VIP_BUGGY_MAX_PAX_PER_CART} guests)
            </p>
          </div>
          <div className="rounded-2xl bg-white px-4 py-4 shadow-[0_1px_4px_rgba(33,23,38,.05)]">
            <p className="text-[24px] font-black tracking-[-.02em] text-plum sm:text-[28px]">฿{THAI_ESIM_THB}</p>
            <p className="mt-0.5 text-[13px] leading-5 text-slate-600">8-day unlimited 5G Thai eSIM via instant QR</p>
          </div>
          <div className="rounded-2xl bg-white px-4 py-4 shadow-[0_1px_4px_rgba(33,23,38,.05)]">
            <p className="text-[24px] font-black tracking-[-.02em] text-brand-deep sm:text-[28px]">
              {RETURN_BUNDLE_DISCOUNT_PCT}% Off
            </p>
            <p className="mt-0.5 text-[13px] leading-5 text-slate-600">Instant savings when bundling return transfer</p>
          </div>
        </div>
      </section>

      {/* 3. Transparent Pricing Cards */}
      <section id="pricing" className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1180px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Transparent Fixed Pricing
            </p>
            <h2 className="mt-2 text-[30px] font-black leading-[1.1] tracking-[-.03em] text-plum sm:text-[38px]">
              Choose your VIP arrival tier
            </h2>
            <p className="mt-3 text-[15.5px] leading-7 text-slate-600">
              All rates are fixed in Thai Baht with zero hidden airport surcharges. Pair any tier directly with your
              Waydidi private airport transfer for single-record coordination.
            </p>
          </div>

          <div className="mt-9 grid gap-6 lg:grid-cols-3">
            {/* Tier 1: VIP Immigration Fast-Track */}
            <article className="flex flex-col justify-between rounded-[28px] border border-slate-200 bg-white p-7 shadow-[0_4px_20px_rgba(33,23,38,.05)]">
              <div>
                <p className="text-[12px] font-black uppercase tracking-[.15em] text-slate-500">
                  Suvarnabhumi (BKK) &amp; Phuket (HKT)
                </p>
                <h3 className="mt-2 text-[24px] font-black text-plum">VIP Immigration Fast-Track</h3>
                <p className="mt-2 text-[14px] leading-6 text-slate-600">
                  Direct gate-to-curb priority immigration escort with luggage carousel assistance.
                </p>
                <div className="mt-5 flex items-baseline gap-1.5 border-y border-slate-100 py-4">
                  <span className="text-[36px] font-black tracking-[-.03em] text-plum">
                    ฿{VIP_FAST_TRACK_THB.toLocaleString()}
                  </span>
                  <span className="text-[14px] font-bold text-slate-500">/ passenger</span>
                </div>
                <ul className="mt-5 space-y-3 text-[14px] text-slate-700">
                  <li className="flex items-start gap-2.5">
                    <Check size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    Personal hostess meets you at the arrival gate with your name sign
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    Dedicated VIP Fast-Track immigration lane (skip 45–90 min lines)
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    Luggage carousel support &amp; direct walk to your Waydidi chauffeur
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    Available for international arrivals &amp; departures at BKK and HKT
                  </li>
                </ul>
              </div>
              <Link
                href="/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&upsell=vip_fast_track#booking-search"
                className="mt-7 inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full border-2 border-plum bg-white px-6 text-[14.5px] font-black text-plum transition hover:bg-plum hover:text-white"
              >
                Book with Transfer
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </article>

            {/* Tier 2: Featured BKK Fast-Track + Electric Buggy */}
            <article className="relative flex flex-col justify-between rounded-[28px] border-2 border-brand bg-brand-wash/60 p-7 shadow-[0_12px_32px_rgba(255,138,5,.14)]">
              <span className="absolute -top-3.5 left-7 rounded-full bg-brand px-3.5 py-1 text-[11px] font-black uppercase tracking-[.14em] text-ink">
                Most Popular at BKK
              </span>
              <div>
                <p className="text-[12px] font-black uppercase tracking-[.15em] text-brand-deep">
                  Suvarnabhumi Airport (BKK)
                </p>
                <h3 className="mt-2 text-[24px] font-black text-plum">VIP Fast-Track + Electric Buggy</h3>
                <p className="mt-2 text-[14px] leading-6 text-slate-700">
                  Zero terminal walking from distant concourses plus Fast-Track clearance and porterage.
                </p>
                <div className="mt-5 border-y border-orange-200/80 py-4">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-[36px] font-black tracking-[-.03em] text-plum">
                      ฿{VIP_FAST_TRACK_THB.toLocaleString()}
                    </span>
                    <span className="text-[14px] font-bold text-slate-600">/ pax</span>
                    <span className="ml-1 rounded-full bg-white px-2.5 py-0.5 text-[13px] font-black text-brand-deep ring-1 ring-orange-200">
                      + ฿{VIP_BUGGY_ADDON_THB.toLocaleString()} buggy
                    </span>
                  </div>
                  <p className="mt-1 text-[12.5px] font-semibold text-slate-600">
                    Each BKK electric buggy seats up to {VIP_BUGGY_MAX_PAX_PER_CART} passengers (e.g., 2 guests = ฿
                    {(VIP_FAST_TRACK_THB * 2 + VIP_BUGGY_ADDON_THB).toLocaleString()} total)
                  </p>
                </div>
                <ul className="mt-5 space-y-3 text-[14px] text-plum">
                  <li className="flex items-start gap-2.5">
                    <Zap size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    Private electric golf cart waiting directly outside your BKK arrival gate
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    Priority Fast-Track immigration lane for every passenger in your party
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    Dedicated luggage porter from baggage belt straight to curbside car
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={17} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    Ideal for families with children, seniors, and long-haul arrivals
                  </li>
                </ul>
              </div>
              <Link
                href="/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&upsell=vip_buggy#booking-search"
                className="mt-7 inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-[14.5px] font-black text-ink transition hover:bg-brand-hover"
              >
                Book BKK VIP + Buggy
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </article>

            {/* Tier 3: Thai 5G eSIM & Return Bundle Add-Ons */}
            <article className="flex flex-col justify-between rounded-[28px] border border-slate-200 bg-white p-7 shadow-[0_4px_20px_rgba(33,23,38,.05)]">
              <div>
                <p className="text-[12px] font-black uppercase tracking-[.15em] text-emerald-700">
                  Instant Post-Booking Add-Ons
                </p>
                <h3 className="mt-2 text-[24px] font-black text-plum">5G Thai eSIM &amp; Return Bundle</h3>
                <p className="mt-2 text-[14px] leading-6 text-slate-600">
                  Stay online the second your wheels touch down and save automatically on your return trip.
                </p>
                <div className="mt-5 space-y-2 border-y border-slate-100 py-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[14px] font-bold text-plum">
                      <Wifi size={16} className="text-brand-deep" aria-hidden="true" />
                      8-Day Unlimited 5G Thai eSIM
                    </span>
                    <strong className="text-[20px] font-black text-plum">฿{THAI_ESIM_THB}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[14px] font-bold text-plum">
                      <CarFront size={16} className="text-brand-deep" aria-hidden="true" />
                      Return Airport Transfer Bundle
                    </span>
                    <strong className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[14px] font-black text-emerald-800">
                      Save {RETURN_BUNDLE_DISCOUNT_PCT}%
                    </strong>
                  </div>
                </div>
                <ul className="mt-5 space-y-3 text-[14px] text-slate-700">
                  <li className="flex items-start gap-2.5">
                    <Check size={17} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
                    Instant QR code sent to your email — activate before boarding
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={17} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
                    Unlimited high-speed Thai 5G data for WhatsApp, Grab, maps &amp; live tracking
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check size={17} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden="true" />
                    One-tap {RETURN_BUNDLE_DISCOUNT_PCT}% discount pre-filled on your confirmation page
                  </li>
                </ul>
              </div>
              <Link
                href="/?rebook=again&pickup=Phuket+International+Airport+(HKT)&dropoff=Patong+Beach,+Phuket&upsell=vip_fast_track#booking-search"
                className="mt-7 inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-plum px-6 text-[14.5px] font-black text-white transition hover:bg-navy"
              >
                Start Airport Transfer Booking
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </article>
          </div>
        </div>
      </section>

      {/* 4. BKK vs HKT Airport Coverage */}
      <section className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1180px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Thailand International Gateways
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Seamless tarmac-to-hotel coordination at BKK &amp; HKT
            </h2>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <article className="rounded-[26px] border border-slate-200/80 bg-white p-7 shadow-[0_2px_12px_rgba(33,23,38,.04)]">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1 text-[12px] font-black text-brand-deep">
                  <PlaneLanding size={15} aria-hidden="true" />
                  BKK · Bangkok
                </span>
                <span className="text-[12.5px] font-bold text-slate-500">Buggy + Fast-Track</span>
              </div>
              <h3 className="mt-4 text-[23px] font-black text-plum">Suvarnabhumi International Airport (BKK)</h3>
              <p className="mt-2.5 text-[14.5px] leading-7 text-slate-600">
                Covering all Main Terminal concourses and the SAT-1 midfield satellite. After priority immigration and
                porter-assisted baggage claim, your hostess escorts you directly past Level 2 Gate 3 to your waiting
                Toyota Alphard, BMW 5 Series, or private minivan for Sukhumvit, Silom, Riverside, Pattaya, or Hua Hin.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 text-[12.5px] font-bold text-plum">
                <span className="rounded-full bg-slate-100 px-3 py-1">Electric buggy optional</span>
                <span className="rounded-full bg-slate-100 px-3 py-1">Baggage porterage</span>
                <span className="rounded-full bg-slate-100 px-3 py-1">Arrival &amp; Departure VIP</span>
              </div>
            </article>

            <article className="rounded-[26px] border border-slate-200/80 bg-white p-7 shadow-[0_2px_12px_rgba(33,23,38,.04)]">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 rounded-full bg-navy/10 px-3 py-1 text-[12px] font-black text-navy">
                  <PlaneLanding size={15} aria-hidden="true" />
                  HKT · Phuket
                </span>
                <span className="text-[12.5px] font-bold text-slate-500">Fast-Track + Porter</span>
              </div>
              <h3 className="mt-4 text-[23px] font-black text-plum">Phuket International Airport (HKT)</h3>
              <p className="mt-2.5 text-[14.5px] leading-7 text-slate-600">
                Skip high-season charter and evening wide-body congestion inside Phuket&apos;s International Terminal.
                Your concierge guides you through the priority passport desk, collects your luggage with a trolley, and
                hands you straight to your chilled private car bound for Patong, Kata, Bang Tao, Laguna, or Khao Lak.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 text-[12.5px] font-bold text-plum">
                <span className="rounded-full bg-slate-100 px-3 py-1">Priority immigration lane</span>
                <span className="rounded-full bg-slate-100 px-3 py-1">Trolley luggage assistance</span>
                <span className="rounded-full bg-slate-100 px-3 py-1">Direct resort / marina handoff</span>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* 5. Curbside Executive Fleet Handoff */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1180px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                Seamless Curbside Handoff
              </p>
              <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
                Paired directly with our private Alphard &amp; BMW fleet
              </h2>
            </div>
            <Link
              href="/meet-and-greet"
              className="inline-flex items-center gap-1.5 text-[14px] font-black text-brand-deep hover:underline"
            >
              See standard BKK/DMK Meet &amp; Greet guide
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {FLEET_PAIRINGS.map((car) => (
              <article
                key={car.name}
                className="group overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-[0_2px_12px_rgba(33,23,38,.05)] transition hover:border-brand/60"
              >
                <div className="relative h-48 overflow-hidden bg-surface">
                  <Image
                    src={car.image}
                    alt={car.name}
                    fill
                    unoptimized
                    loading="eager"
                    sizes="(max-width: 767px) 100vw, 33vw"
                    style={{ objectFit: "contain" }}
                    className="p-5 transition duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="p-5">
                  <h3 className="text-[19px] font-black text-plum">{car.name}</h3>
                  <p className="mt-1 text-[13.5px] text-slate-600">{car.subtitle}</p>
                  <Link
                    href={car.href}
                    className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-black text-brand-deep hover:underline"
                  >
                    Book {car.name.split(" ")[0]} + VIP Fast-Track
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-8 grid gap-4 rounded-[24px] bg-canvas p-6 sm:grid-cols-3">
            <div className="flex items-start gap-3">
              <Clock3 size={20} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
              <div>
                <p className="font-black text-plum">Zero double-coordination</p>
                <p className="mt-0.5 text-[13.5px] leading-6 text-slate-600">
                  Your airport hostess stays in direct phone contact with your Waydidi driver as you clear baggage.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Luggage size={20} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
              <div>
                <p className="font-black text-plum">Porterage to the trunk</p>
                <p className="mt-0.5 text-[13.5px] leading-6 text-slate-600">
                  Ideal for families, golf bags, strollers, and multi-week Thailand itineraries.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck size={20} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
              <div>
                <p className="font-black text-plum">Verified airport-pass staff</p>
                <p className="mt-0.5 text-[13.5px] leading-6 text-slate-600">
                  Official AOT airside escorts at BKK &amp; HKT with 24/7 Waydidi WhatsApp operations backup.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. FAQ */}
      <section id="faq" className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[900px] px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">FAQ</p>
            <h2 className="mt-2 text-[28px] font-black tracking-[-.03em] text-plum sm:text-[36px]">
              VIP Fast-Track questions
            </h2>
          </div>

          <div className="mt-8 space-y-3">
            {VIP_FAQ.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-[0_1px_4px_rgba(33,23,38,.03)]"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-bold text-plum">
                  <span>{item.q}</span>
                  <ChevronDown
                    size={19}
                    className="shrink-0 text-slate-400 transition group-open:rotate-180 group-open:text-brand-deep"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-3 text-[14.5px] leading-7 text-slate-600">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Bottom Brand CTA */}
      <section className="py-14 sm:py-16">
        <div className="mx-auto max-w-[1180px] px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-6 rounded-[28px] bg-brand p-7 text-ink sm:p-11 md:grid-cols-[1fr_auto]">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-ink/75">
                Suvarnabhumi (BKK) &amp; Phuket (HKT)
              </p>
              <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-ink sm:text-[36px]">
                Arrive in Thailand like a VIP — from gate to hotel lobby.
              </h2>
              <p className="mt-2.5 max-w-2xl text-[16px] leading-7 text-ink/85">
                Book your private airport transfer now and attach VIP Immigration Fast-Track, BKK electric buggy, or 5G
                Thai eSIM in one tap right on your confirmation screen.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/?rebook=again&pickup=Suvarnabhumi+Airport+(BKK)&dropoff=Bangkok+City+Hotel&upsell=vip_fast_track#booking-search"
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-plum px-7 text-[15px] font-black text-white transition hover:bg-navy"
              >
                Book Transfer + VIP
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-white px-6 text-[14px] font-black text-ink ring-1 ring-ink/15 transition hover:bg-brand-wash"
              >
                <MessageCircle size={16} aria-hidden="true" />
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
