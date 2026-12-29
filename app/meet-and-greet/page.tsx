import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CarFront,
  ChevronDown,
  Clock3,
  Headphones,
  Mail,
  MapPin,
  MessageCircle,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import {
  AirportMeetingGuide,
  MeetGreetSignPreview,
} from "@/components/meet-and-greet/airport-meeting-guide";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
import { TrustHighlightsStrip } from "@/components/seo-landings/landing-blocks";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { MEET_AND_GREET_FAQ } from "@/lib/meet-and-greet";
import { SITE_URL } from "@/lib/public-content";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

const URL_PATH = "/meet-and-greet";

export const metadata: Metadata = {
  title: "Bangkok Airport Meet & Greet (BKK & DMK Gates) | Waydidi",
  description:
    `Find your Waydidi driver at Suvarnabhumi (BKK Level 2 Gate 3) and Don Mueang (DMK T1 Gate 5 & T2 Gate 11), included free with ${AIRPORT_FREE_WAIT_MINUTES}-min flight wait.`,
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Bangkok Airport Meet & Greet (BKK & DMK Gates) | Waydidi",
    description:
      "Clear arrival meeting points for Waydidi private transfers at Suvarnabhumi (BKK) and Don Mueang (DMK) with name-sign Meet & Greet included.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const SERVICE_FACTS = [
  { value: "Included", label: "Name-sign Meet & Greet on every airport pickup" },
  { value: `${AIRPORT_FREE_WAIT_MINUTES} min`, label: "Free waiting from actual flight landing" },
  { value: "BKK · DMK", label: "Indoor air-conditioned arrival hall meeting points" },
  { value: "Live help", label: "Direct WhatsApp operations support if delayed" },
];

export default function MeetAndGreetPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Airport transfer", path: "/airport-transfer" },
    { name: "Meet & Greet (BKK & DMK)", path: URL_PATH },
  ];

  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Waydidi Airport Meet & Greet (BKK & DMK)",
    provider: { "@type": "Organization", name: "Waydidi", url: SITE_URL },
    areaServed: [
      { "@type": "Airport", name: "Suvarnabhumi Airport", iataCode: "BKK" },
      { "@type": "Airport", name: "Don Mueang International Airport", iataCode: "DMK" },
    ],
    serviceType: "Airport transfer Meet & Greet",
    url: `${SITE_URL}${URL_PATH}`,
  };

  return (
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...MEET_AND_GREET_FAQ]), serviceSchema]} />

      {/* 1. Light/Canvas Split Hero with At-a-Glance BKK & DMK Gate Cards */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.95fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Included with Bangkok airport transfers
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Meet &amp; Greet at Bangkok airports (BKK &amp; DMK)
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Skip the taxi rank queue. Your Waydidi driver waits inside the Arrivals Hall holding
                your name sign and walks with you to your air-conditioned private vehicle.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#meeting-points"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Find my meeting point
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <Link
                  href="/airport-transfer"
                  className="inline-flex min-h-tap items-center justify-center rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  Book airport transfer
                </Link>
              </div>
            </div>

            <div className="grid gap-3.5">
              <a
                href="#bkk"
                className="group rounded-2xl border border-black/[0.08] bg-white p-5 transition hover:border-brand"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
                      Suvarnabhumi Airport · BKK
                    </p>
                    <p className="mt-1 text-[21px] font-semibold tracking-[-0.02em] text-[#15161C]">
                      Level 2 · Gate 3
                    </p>
                    <p className="mt-1 text-[13.5px] text-[#4A4F5A]">
                      Arrivals Hall inside terminal (between Gate 3 &amp; Gate 4)
                    </p>
                  </div>
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-ink transition group-hover:translate-x-0.5">
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </span>
                </div>
              </a>

              <a
                href="#dmk"
                className="group rounded-2xl border border-black/[0.08] bg-white p-5 transition hover:border-brand"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
                      Don Mueang Airport · DMK
                    </p>
                    <p className="mt-1 text-[21px] font-semibold tracking-[-0.02em] text-[#15161C]">
                      T1 Gate 5 · T2 Gate 11
                    </p>
                    <p className="mt-1 text-[13.5px] text-[#4A4F5A]">
                      Level 1 Arrivals Hall · Terminal 1 (Intl) &amp; Terminal 2 (Domestic)
                    </p>
                  </div>
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-ink transition group-hover:translate-x-0.5">
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </span>
                </div>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Compact Facts Strip */}
      <TrustHighlightsStrip label="Meet and Greet highlights" items={SERVICE_FACTS} />

      {/* 3. Interactive BKK & DMK Meeting Point Guide */}
      <AirportMeetingGuide />

      {/* 4. Name Sign Meet & Greet Showcase */}
      <section id="name-sign" className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-8 rounded-2xl border border-black/[0.08] bg-white p-6 sm:p-9 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                How name-sign pickup works
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                Spot your name the moment you exit arrivals
              </h2>
              <p className="mt-3 text-[15px] leading-[1.65] text-[#4A4F5A]">
                Every Waydidi airport transfer includes complimentary Meet &amp; Greet service. Your
                driver monitors your flight number, adjusts pickup time if your plane lands early or
                late, and waits inside the terminal with a clear sign.
              </p>
              <ul className="mt-5 grid gap-3 text-[14.5px] text-[#15161C]">
                <li className="flex items-start gap-2.5">
                  <UserCheck className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>Custom sign name:</strong> Set your personal name, family name, or
                    company name under <em>Special requests</em> when booking.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Clock3 className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>{AIRPORT_FREE_WAIT_MINUTES} minutes free waiting:</strong> Starts when
                    your flight lands, covering immigration and baggage claim.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <BadgeCheck className="mt-0.5 size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>Verified driver details:</strong> Match your booking reference and
                    confirmed driver before walking to the vehicle.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck
                    className="mt-0.5 size-4 shrink-0 text-brand-deep"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>Luggage assistance:</strong> Your driver guides you directly from the
                    gate to your air-conditioned private car.
                  </span>
                </li>
              </ul>
            </div>

            <MeetGreetSignPreview />
          </div>
        </div>
      </section>

      {/* 5. Need Help at the Airport? */}
      <section id="help" className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-black/[0.08] bg-white p-6 sm:p-8">
            <div className="grid items-center gap-6 lg:grid-cols-[1.2fr_1fr]">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                  <Headphones className="size-4" aria-hidden="true" />
                  Live arrival support
                </p>
                <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
                  Cannot spot your driver right away?
                </h2>
                <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
                  Stay at the designated meeting gate (<strong>Gate 3 at BKK</strong>;{" "}
                  <strong>Gate 5 or Gate 11 at DMK</strong>) and message our operations team with
                  your booking reference. We connect you with your driver promptly.
                </p>
              </div>

              <div className="grid gap-3">
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-tap items-center justify-between gap-3 rounded-xl bg-[#15803D] px-5 py-3 text-[15px] font-semibold text-white transition hover:bg-[#166534]"
                >
                  <span className="inline-flex items-center gap-2">
                    <MessageCircle className="size-4" aria-hidden="true" />
                    WhatsApp Support ({WHATSAPP})
                  </span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Link
                    href="/booking/manage"
                    className="flex min-h-tap items-center justify-center gap-2 rounded-xl border border-black/15 bg-canvas px-4 text-[14px] font-semibold text-[#15161C] transition hover:border-brand"
                  >
                    <CarFront className="size-4 text-brand-deep" aria-hidden="true" />
                    Check my booking
                  </Link>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="flex min-h-tap items-center justify-center gap-2 rounded-xl border border-black/15 bg-canvas px-4 text-[14px] font-semibold text-[#15161C] transition hover:border-brand"
                  >
                    <Mail className="size-4 text-brand-deep" aria-hidden="true" />
                    Email support
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. FAQ */}
      <section id="faq" className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[900px] px-4 sm:px-6 lg:px-8">
          <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
            FAQ
          </p>
          <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
            Meet &amp; Greet questions
          </h2>

          <div className="mt-6 space-y-3">
            {MEET_AND_GREET_FAQ.map((item) => (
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

      {/* 7. Bottom CTA (WCAG AAA bg-brand text-ink, zero white-on-orange!) */}
      <section className="py-12 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-brand/25 bg-brand-wash p-7 sm:flex-row sm:items-center sm:p-9">
            <div className="max-w-xl">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Suvarnabhumi (BKK) &amp; Don Mueang (DMK)
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
                Book your Bangkok airport transfer with Meet &amp; Greet included.
              </h2>
              <p className="mt-2 text-[15px] leading-[1.6] text-[#4A4F5A]">
                Fixed upfront fares, confirmed vehicle capacity, and a driver waiting inside
                arrivals with your name sign.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/airport-transfer"
                className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
              >
                Book airport transfer
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/airport-pickup-instructions"
                className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-5 py-3 text-[14.5px] font-semibold text-[#15161C] transition hover:bg-canvas"
              >
                <MapPin className="size-4 text-brand-deep" aria-hidden="true" />
                Pickup checklist
              </Link>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
