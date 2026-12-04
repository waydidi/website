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
  PlaneLanding,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import {
  AirportMeetingGuide,
  MeetGreetSignPreview,
} from "@/components/meet-and-greet/airport-meeting-guide";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { MEET_AND_GREET_FAQ } from "@/lib/meet-and-greet";
import { SITE_URL } from "@/lib/public-content";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

const URL_PATH = "/meet-and-greet";

export const metadata: Metadata = {
  title: "Airport Meet & Greet Meeting Points (BKK & DMK) | Waydidi",
  description:
    "Find your Waydidi Meet & Greet driver at Suvarnabhumi Airport (BKK Level 2, Gate 3) and Don Mueang Airport (DMK Terminal 1 Gate 5 & Terminal 2 Gate 11). Included free with 60 minutes waiting.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Airport Meet & Greet Meeting Points (BKK & DMK) | Waydidi",
    description:
      "Clear arrival meeting points for Waydidi private transfers at Suvarnabhumi (BKK) and Don Mueang (DMK) with name-sign Meet & Greet included.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const SERVICE_FACTS = [
  { value: "Included", label: "Name-sign Meet & Greet on every airport pickup" },
  { value: `${AIRPORT_FREE_WAIT_MINUTES} min`, label: "Free waiting from actual flight landing time" },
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
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...MEET_AND_GREET_FAQ]), serviceSchema]} />

      {/* 1. Hero with at-a-glance BKK & DMK gate cards */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_22%,rgba(255,138,5,0.28),transparent_54%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-5 grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-soft">
                <PlaneLanding size={14} aria-hidden="true" />
                Included with Airport Transfers
              </p>
              <h1 className="mt-4 text-[34px] font-black leading-[1.08] tracking-[-.035em] text-white sm:text-[46px]">
                Meet &amp; Greet at Bangkok Airports (BKK &amp; DMK)
              </h1>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-white/85 sm:text-[18px]">
                Skip the taxi queue. Your Waydidi driver waits inside the Arrivals Hall holding your name sign
                and helps with your luggage directly to your private car.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#meeting-points"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-bold text-ink transition hover:bg-brand-hover"
                >
                  Find my meeting point
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
                <Link
                  href="/airport-transfer"
                  className="inline-flex min-h-[50px] items-center rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  Book airport transfer
                </Link>
              </div>
            </div>

            {/* Quick at-a-glance BKK & DMK summary cards */}
            <div className="grid gap-3.5">
              <a
                href="#bkk"
                className="group rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-sm transition hover:border-brand/70 hover:bg-white/14"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-[.16em] text-brand-soft">
                      Suvarnabhumi Airport · BKK
                    </p>
                    <p className="mt-1 text-[22px] font-black tracking-[-.02em] text-white">
                      Level 2 · Gate 3
                    </p>
                    <p className="mt-1 text-[13.5px] text-white/80">
                      Arrivals Hall inside terminal (between Gate 3 &amp; Gate 4)
                    </p>
                  </div>
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-ink transition group-hover:translate-x-0.5">
                    <ArrowRight size={17} aria-hidden="true" />
                  </span>
                </div>
              </a>

              <a
                href="#dmk"
                className="group rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur-sm transition hover:border-brand/70 hover:bg-white/14"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-[.16em] text-brand-soft">
                      Don Mueang Airport · DMK
                    </p>
                    <p className="mt-1 text-[22px] font-black tracking-[-.02em] text-white">
                      T1 Gate 5 · T2 Gate 11
                    </p>
                    <p className="mt-1 text-[13.5px] text-white/80">
                      Level 1 Arrivals Hall · Terminal 1 (Intl) &amp; Terminal 2 (Domestic)
                    </p>
                  </div>
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-ink transition group-hover:translate-x-0.5">
                    <ArrowRight size={17} aria-hidden="true" />
                  </span>
                </div>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Key Meet & Greet Facts Strip */}
      <section aria-label="Meet and Greet highlights" className="border-b border-slate-200/70 bg-canvas">
        <div className="mx-auto grid max-w-[1160px] grid-cols-2 gap-4 px-4 py-7 sm:px-6 lg:grid-cols-4 lg:px-8">
          {SERVICE_FACTS.map((fact) => (
            <div
              key={fact.label}
              className="rounded-2xl bg-white px-4 py-3.5 shadow-[0_1px_4px_rgba(33,23,38,.04)]"
            >
              <p className="text-[22px] font-black tracking-[-.02em] text-plum sm:text-[26px]">
                {fact.value}
              </p>
              <p className="mt-0.5 text-[13px] leading-5 text-slate-600">{fact.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Interactive BKK & DMK Meeting Point Guide */}
      <AirportMeetingGuide />

      {/* 4. Name Sign Meet & Greet Showcase */}
      <section id="name-sign" className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-8 rounded-[28px] bg-white p-6 shadow-[0_6px_24px_rgba(33,23,38,.06)] sm:p-10 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                How Name-Sign Pickup Works
              </p>
              <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[34px]">
                Spot your name the moment you exit arrivals
              </h2>
              <p className="mt-3 text-[15px] leading-7 text-slate-600">
                Every Waydidi airport transfer includes complimentary Meet &amp; Greet service. Your driver
                monitors your flight number, adjusts pickup time if your plane lands early or late, and waits
                inside the terminal with a clear sign.
              </p>
              <ul className="mt-6 grid gap-3.5 text-[14.5px] text-plum">
                <li className="flex items-start gap-3">
                  <UserCheck size={19} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>Custom sign name:</strong> Choose your personal name, family name, or company name
                    under <em>Special requests</em> when booking.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <Clock3 size={19} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>{AIRPORT_FREE_WAIT_MINUTES} minutes free waiting:</strong> Starts when your flight
                    actually lands, covering immigration and baggage claim.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <BadgeCheck size={19} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>Verified driver details:</strong> Match your booking reference and confirmed driver
                    before heading to the car.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <ShieldCheck size={19} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                  <span>
                    <strong>Luggage assistance:</strong> Your driver guides you straight from the gate to your
                    air-conditioned private vehicle.
                  </span>
                </li>
              </ul>
            </div>

            <MeetGreetSignPreview />
          </div>
        </div>
      </section>

      {/* 5. Need Help at the Airport? */}
      <section id="help" className="py-14 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="rounded-[26px] border border-slate-200/90 bg-white p-6 shadow-[0_4px_20px_rgba(33,23,38,.05)] sm:p-9">
            <div className="grid items-center gap-6 lg:grid-cols-[1.2fr_1fr]">
              <div>
                <p className="inline-flex items-center gap-2 text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                  <Headphones size={15} aria-hidden="true" />
                  Live Arrival Support
                </p>
                <h2 className="mt-2 text-[26px] font-black leading-[1.15] tracking-[-.025em] text-plum sm:text-[32px]">
                  Cannot spot your driver right away?
                </h2>
                <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
                  Stay right at the designated meeting gate (<strong>Gate 3 at BKK</strong>;{" "}
                  <strong>Gate 5 or Gate 11 at DMK</strong>) and message our operations team with your booking
                  reference. We will connect you with your driver within minutes.
                </p>
              </div>

              <div className="grid gap-3">
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[52px] items-center justify-between gap-3 rounded-2xl bg-[#16A34A] px-5 text-[15px] font-bold text-white transition hover:bg-[#15803D]"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <MessageCircle size={19} aria-hidden="true" />
                    WhatsApp Support ({WHATSAPP})
                  </span>
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Link
                    href="/booking/manage"
                    className="flex min-h-tap items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 text-[14px] font-bold text-plum transition hover:border-brand hover:bg-brand-wash"
                  >
                    <CarFront size={16} className="text-brand-deep" aria-hidden="true" />
                    Check my booking
                  </Link>
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="flex min-h-tap items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 text-[14px] font-bold text-plum transition hover:border-brand hover:bg-brand-wash"
                  >
                    <Mail size={16} className="text-brand-deep" aria-hidden="true" />
                    Email support
                  </a>
                </div>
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
              Meet &amp; Greet questions
            </h2>
          </div>

          <div className="mt-8 space-y-3">
            {MEET_AND_GREET_FAQ.map((item) => (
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

      {/* 7. Bottom CTA */}
      <section className="py-14 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-6 rounded-[28px] bg-brand p-7 text-white sm:p-11 md:grid-cols-[1fr_auto]">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-white/80">
                Suvarnabhumi (BKK) &amp; Don Mueang (DMK)
              </p>
              <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] sm:text-[36px]">
                Book your Bangkok airport transfer with Meet &amp; Greet included.
              </h2>
              <p className="mt-2.5 max-w-2xl text-[16px] leading-7 text-white/90">
                Fixed upfront fares, confirmed vehicle size, and a driver waiting inside arrivals with your
                name sign.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/airport-transfer"
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-white px-7 text-[15px] font-black text-brand-darker transition hover:bg-brand-wash"
              >
                Book airport transfer
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link
                href="/airport-pickup-instructions"
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-white/15 px-6 text-[14px] font-bold text-white ring-1 ring-white/30 transition hover:bg-white/25"
              >
                <MapPin size={16} aria-hidden="true" />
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
