import type { Metadata } from "next";
import Link from "next/link";
import {
  BookOpen,
  Building2,
  Globe2,
  Mail,
  MapPin,
  Newspaper,
  Palette,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { CopyTextButton } from "@/components/ecosystem/copy-text-button";
import { PublicFooter } from "@/components/public-footer";
import { JsonLd, breadcrumbSchema } from "@/components/seo";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { SITE_URL } from "@/lib/public-content";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";

const URL_PATH = "/press";

export const metadata: Metadata = {
  title: "Waydidi Newsroom & Press Kit | Brand Facts & Media Contact",
  description:
    "Official Waydidi Travel newsroom, Thailand coverage facts, copyable brand boilerplate, brand color standards, and direct press & media contacts.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const BRAND_BOILERPLATE = `About Waydidi Travel (waydidi.com)
Waydidi is a Thailand private transfer and chauffeur booking platform connecting international visitors, hotels, travel agencies, and corporate travelers with vetted local drivers across Thailand. From flight-tracked Meet & Greet pickups at Suvarnabhumi (BKK), Don Mueang (DMK), Phuket (HKT), Samui (USM), Krabi (KBV), and Chiang Mai (CNX) airports to door-to-door intercity rides, island pier connections, and hourly private drivers, Waydidi combines upfront fixed THB pricing with a dedicated Thailand operations desk.`;

const BRAND_FACTS = [
  { label: "Official brand name", value: "Waydidi (Waydidi Travel)" },
  { label: "Primary website", value: "https://waydidi.com" },
  { label: "Core market", value: "Thailand — all 77 provinces, major airports & island piers" },
  { label: "Primary services", value: "Airport transfers, intercity A-to-B rides, private day trips & hourly drivers" },
  { label: "Fleet classes", value: "Economy Sedan, Comfort Sedan, Comfort BMW, Family SUV, 10-Seat VIP Minivan & Toyota Alphard" },
  { label: "Customer policy", value: `Upfront fixed THB fares · 60 min free airport waiting · Free cancellation >${FULL_REFUND_HOURS}h before pickup` },
] as const;

const COVERAGE_HIGHLIGHTS = [
  {
    region: "Bangkok & Central",
    points: "Suvarnabhumi (BKK) & Don Mueang (DMK) Meet & Greet, Sukhumvit/Silom/Riverside hotels, Ayutthaya & Kanchanaburi day trips.",
  },
  {
    region: "Andaman & Southern Islands",
    points: "Phuket (HKT), Krabi (KBV), Khao Lak, Phang Nga, and ferry-coordinated pickups for Koh Samui, Koh Phangan & Koh Lanta.",
  },
  {
    region: "East Coast & Gulf Resorts",
    points: "Direct Bangkok motorway transfers to Pattaya, Jomtien, Hua Hin, Cha-am, Pranburi, and Trat piers for Koh Chang & Koh Kood.",
  },
  {
    region: "Hospitality & Creator Ecosystem",
    points: "Partner Hub portal for Thai hotels and villa managers, white-label quote widgets, B2B agency rates, and Travel Creators program.",
  },
] as const;

const BRAND_SWATCHES = [
  { name: "Waydidi Orange", hex: "#FF8A05", usage: "Primary brand accent & CTAs (pair with Ink #21140A text)" },
  { name: "Brand Deep", hex: "#B85E00", usage: "Accessible orange typography on white & warm stone surfaces" },
  { name: "Waydidi Ink", hex: "#21140A", usage: "High-contrast text on orange backgrounds (7.6:1 WCAG AAA)" },
  { name: "Operations Night", hex: "#15161C", usage: "Enterprise dark headers, developer docs & footer contrast" },
] as const;

export default function PressPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Press & Newsroom", path: URL_PATH },
  ];

  return (
    <main className="font-home bg-[#F4F6FA] text-[#15161C]">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      {/* Hero */}
      <section className="bg-[#15161C] text-white">
        <div className="mx-auto max-w-[1160px] px-5 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/15 px-3.5 py-1 text-[12px] font-bold uppercase tracking-wider text-[#FFB55A]">
              <Newspaper size={14} aria-hidden="true" />
              Waydidi Newsroom
            </p>
            <h1 className="mt-4 text-[32px] font-bold leading-[1.12] tracking-[-.025em] sm:text-[44px]">
              Brand facts, Thailand coverage highlights &amp; press resources.
            </h1>
            <p className="mt-4 text-[16px] leading-7 text-white/80">
              Journalists, travel editors, podcast hosts, and industry analysts can use this page for verified facts
              about Waydidi’s Thailand operations, official boilerplate copy, and direct spokesperson inquiries.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Press / Media Inquiry — Waydidi")}`}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-bold text-ink transition hover:bg-brand-hover"
              >
                <Mail size={16} aria-hidden="true" />
                Contact Press Desk
              </a>
              <Link
                href="/creators"
                className="inline-flex min-h-[48px] items-center rounded-full border border-white/25 bg-white/10 px-6 text-[15px] font-semibold text-white transition hover:bg-white/20"
              >
                Travel Creators Program
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1160px] space-y-10 px-5 py-12 sm:px-6 sm:py-16 lg:px-8">
        {/* Brand Facts Sheet */}
        <section className="rounded-[28px] border border-[#E2E6EE] bg-white p-6 shadow-[0_6px_22px_rgba(15,23,42,0.04)] sm:p-8">
          <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
            <BookOpen size={15} aria-hidden="true" />
            At a glance
          </div>
          <h2 className="mt-2 text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[30px]">
            Verified Waydidi brand facts
          </h2>
          <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BRAND_FACTS.map((fact) => (
              <div key={fact.label} className="rounded-[18px] border border-[#E5E9F0] bg-[#F8FAFC] p-4">
                <dt className="text-[12px] font-bold uppercase tracking-wider text-[#5B616E]">{fact.label}</dt>
                <dd className="mt-1.5 text-[14.5px] font-semibold leading-6 text-[#15161C]">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Copyable Press Boilerplate */}
        <section className="rounded-[28px] border border-[#F3D5B5] bg-[#FFF8EF] p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">
                Approved editorial copy
              </p>
              <h2 className="mt-1.5 text-[22px] font-bold text-[#15161C] sm:text-[26px]">
                Standard press boilerplate
              </h2>
            </div>
            <CopyTextButton text={BRAND_BOILERPLATE} label="Copy boilerplate" copiedLabel="Boilerplate copied!" />
          </div>
          <div className="mt-4 whitespace-pre-line rounded-2xl border border-[#EED7BC] bg-white p-5 text-[15px] leading-7 text-[#211726]">
            {BRAND_BOILERPLATE}
          </div>
        </section>

        {/* Thailand Coverage Highlights */}
        <section className="rounded-[28px] border border-[#E2E6EE] bg-white p-6 shadow-[0_6px_22px_rgba(15,23,42,0.04)] sm:p-8">
          <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
            <Globe2 size={15} aria-hidden="true" />
            Thailand footprint
          </div>
          <h2 className="mt-2 text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[30px]">
            Coverage highlights &amp; story angles
          </h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {COVERAGE_HIGHLIGHTS.map((item) => (
              <article key={item.region} className="rounded-[20px] border border-[#E5E9F0] bg-[#F8FAFC] p-5">
                <h3 className="flex items-center gap-2 text-[17px] font-bold text-[#15161C]">
                  <MapPin size={17} className="text-brand-deep" aria-hidden="true" />
                  {item.region}
                </h3>
                <p className="mt-2 text-[14px] leading-6 text-[#4B5563]">{item.points}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Visual Identity & Media Contact */}
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <section className="rounded-[28px] border border-[#E2E6EE] bg-white p-6 sm:p-8">
            <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
              <Palette size={15} aria-hidden="true" />
              Brand palette &amp; logo assets
            </div>
            <h2 className="mt-2 text-[22px] font-bold text-[#15161C]">Official colors &amp; wordmark</h2>
            <p className="mt-2 text-[14px] leading-6 text-[#4B5563]">
              Always capitalize <strong className="text-[#15161C]">Waydidi</strong> as one word with a capital W. Official
              PNG/OG assets are available directly at{" "}
              <a href="/waydidi-logo.png" className="font-bold text-brand-deep underline">
                /waydidi-logo.png
              </a>{" "}
              and{" "}
              <a href="/og/waydidi.jpg" className="font-bold text-brand-deep underline">
                /og/waydidi.jpg
              </a>
              .
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {BRAND_SWATCHES.map((swatch) => (
                <div key={swatch.hex} className="flex items-start gap-3 rounded-2xl border border-[#E5E9F0] p-3.5">
                  <span
                    className="mt-0.5 size-10 shrink-0 rounded-xl border border-black/10"
                    style={{ backgroundColor: swatch.hex }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[#15161C]">{swatch.name}</p>
                    <p className="font-mono text-[12px] font-semibold text-[#5B616E]">{swatch.hex}</p>
                    <p className="mt-0.5 text-[12px] leading-4 text-[#4B5563]">{swatch.usage}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="flex flex-col justify-between rounded-[28px] bg-[#15161C] p-6 text-white sm:p-8">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/20 px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-[#FFB55A]">
                <Building2 size={14} aria-hidden="true" />
                Media &amp; Press Inquiries
              </span>
              <h2 className="mt-3 text-[22px] font-bold">Direct newsroom contact</h2>
              <p className="mt-2 text-[14px] leading-6 text-white/80">
                For interviews, Thailand tourism commentary, high-resolution photography, or fact-checking, reach our
                communications desk directly.
              </p>

              <dl className="mt-5 space-y-3 text-[14px]">
                <div className="flex items-center gap-2.5">
                  <Mail size={16} className="text-brand" aria-hidden="true" />
                  <a href={`mailto:${SUPPORT_EMAIL}?subject=Press%20Inquiry`} className="font-bold underline">
                    {SUPPORT_EMAIL}
                  </a>
                </div>
                <div className="flex items-center gap-2.5">
                  <Phone size={16} className="text-brand" aria-hidden="true" />
                  <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-white/90 hover:underline">
                    WhatsApp Media Desk ({WHATSAPP})
                  </a>
                </div>
              </dl>
            </div>

            <p className="mt-6 flex items-center gap-2 border-t border-white/15 pt-4 text-[12.5px] text-white/70">
              <ShieldCheck size={15} className="shrink-0 text-emerald-400" aria-hidden="true" />
              We reply to media inquiries within 1 Bangkok business day.
            </p>
          </section>
        </div>
      </div>

      <PublicFooter />
    </main>
  );
}
