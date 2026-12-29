import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Globe2,
  Mail,
  MapPin,
  Palette,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { CopyTextButton } from "@/components/ecosystem/copy-text-button";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, breadcrumbSchema } from "@/components/seo";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { FULL_REFUND_HOURS } from "@/lib/refund-policy";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

const URL_PATH = "/press";

export const metadata: Metadata = {
  title: "Newsroom, Brand Facts & Media Press Resources | Waydidi",
  description:
    "Official Waydidi Travel newsroom with verified Thailand coverage facts, copyable editorial boilerplate, brand color standards, and press desk contacts.",
  robots: { index: false, follow: true },
};

const BRAND_BOILERPLATE = `About Waydidi Travel (waydidi.com)
Waydidi is a Thailand private transfer and chauffeur booking platform connecting international visitors, hotels, travel agencies, and corporate travelers with vetted local drivers across Thailand. From flight-tracked Meet & Greet pickups at Suvarnabhumi (BKK), Don Mueang (DMK), Phuket (HKT), Samui (USM), Krabi (KBV), and Chiang Mai (CNX) airports to door-to-door intercity rides, island pier connections, and hourly private drivers, Waydidi combines upfront fixed THB pricing with a dedicated Thailand operations desk.`;

const BRAND_FACTS = [
  { label: "Official brand name", value: "Waydidi (Waydidi Travel)" },
  { label: "Primary website", value: "https://waydidi.com" },
  { label: "Core market", value: "Thailand — major airports, cities, and island piers" },
  {
    label: "Primary services",
    value: "Airport transfers, intercity A-to-B rides, private day trips & hourly drivers",
  },
  {
    label: "Fleet classes",
    value:
      "Economy Sedan, Comfort Sedan, Comfort SUV, Premium Minivan (Toyota Commuter) & Luxury Minivan (Toyota Alphard)",
  },
  {
    label: "Customer policy",
    value: `Upfront fixed THB fares · ${AIRPORT_FREE_WAIT_MINUTES} min free airport waiting · Free cancellation >${FULL_REFUND_HOURS}h before pickup`,
  },
] as const;

const COVERAGE_HIGHLIGHTS = [
  {
    region: "Bangkok & Central",
    points:
      "Suvarnabhumi (BKK) & Don Mueang (DMK) Meet & Greet, Sukhumvit/Silom/Riverside hotels, Ayutthaya & Kanchanaburi day trips.",
  },
  {
    region: "Andaman & Southern Islands",
    points:
      "Phuket (HKT), Krabi (KBV), Khao Lak, Phang Nga, and ferry-coordinated pickups for Koh Samui, Koh Phangan & Koh Lanta.",
  },
  {
    region: "East Coast & Gulf Resorts",
    points:
      "Direct Bangkok motorway transfers to Pattaya, Jomtien, Hua Hin, Cha-am, Pranburi, and Trat piers for Koh Chang & Koh Kood.",
  },
  {
    region: "Hospitality & Creator Ecosystem",
    points:
      "Partner Hub portal for Thai hotels and villa managers, white-label quote widgets, B2B agency rates, and Travel Creators program.",
  },
] as const;

const BRAND_SWATCHES = [
  {
    name: "Waydidi Orange",
    hex: "#FF8A05",
    usage: "Primary brand accent and CTAs (always pair with Waydidi Ink #21140A text)",
  },
  {
    name: "Brand Deep",
    hex: "#B85E00",
    usage: "Accessible orange labels and links on white and canvas surfaces",
  },
  {
    name: "Waydidi Ink",
    hex: "#21140A",
    usage: "High-contrast text on orange surfaces (7.6:1 WCAG AAA)",
  },
  {
    name: "Operations Night",
    hex: "#15161C",
    usage: "Primary heading ink, developer code blocks, and footer surface",
  },
] as const;

export default function PressPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Press & Newsroom", path: URL_PATH },
  ];

  return (
    <main className="font-home overflow-x-clip bg-white text-[#15161C]">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      {/* Split Light/Canvas Newsroom Hero */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-start gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Waydidi Newsroom
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Brand facts, Thailand coverage highlights, and press resources
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Journalists, travel editors, podcast hosts, and industry analysts can use this page
                for verified facts about Waydidi&apos;s Thailand operations, official boilerplate
                copy, and direct media desk inquiries.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Press / Media Inquiry — Waydidi")}`}
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  <Mail className="size-4" aria-hidden="true" />
                  Contact Press Desk
                </a>
                <Link
                  href="/creators"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  Travel Creators Program
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 sm:p-6">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Direct media contact
              </p>
              <dl className="mt-3.5 space-y-3 text-[14px]">
                <div className="flex items-center gap-2.5">
                  <Mail className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <a
                    href={`mailto:${SUPPORT_EMAIL}?subject=Press%20Inquiry`}
                    className="font-semibold text-[#15161C] underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                </div>
                <div className="flex items-center gap-2.5">
                  <Phone className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <a
                    href={WHATSAPP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#4A4F5A] hover:text-[#15161C] hover:underline"
                  >
                    WhatsApp Media Desk ({WHATSAPP})
                  </a>
                </div>
              </dl>
              <p className="mt-4 flex items-center gap-2 border-t border-black/[0.06] pt-3.5 text-[12.5px] text-[#5B616E]">
                <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
                Media inquiries are answered within 1 Bangkok business day.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Brand Facts & Boilerplate */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] space-y-10 px-5 lg:px-8">
          {/* Brand Facts Sheet */}
          <div>
            <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              <BookOpen className="size-4" aria-hidden="true" />
              At a glance
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Verified Waydidi brand facts
            </h2>
            <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {BRAND_FACTS.map((fact) => (
                <div
                  key={fact.label}
                  className="rounded-2xl border border-black/[0.08] bg-canvas p-5"
                >
                  <dt className="text-[12px] font-semibold uppercase tracking-wider text-[#5B616E]">
                    {fact.label}
                  </dt>
                  <dd className="mt-1.5 text-[14.5px] font-semibold leading-[1.55] text-[#15161C]">
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Copyable Press Boilerplate */}
          <div className="rounded-2xl border border-brand/25 bg-brand-wash p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-xl">
                <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                  Approved editorial copy
                </p>
                <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[26px]">
                  Standard press boilerplate
                </h2>
              </div>
              <CopyTextButton
                text={BRAND_BOILERPLATE}
                label="Copy boilerplate"
                copiedLabel="Boilerplate copied!"
              />
            </div>
            <div className="mt-4 whitespace-pre-line rounded-xl border border-black/[0.08] bg-white p-5 text-[15px] leading-[1.65] text-[#15161C]">
              {BRAND_BOILERPLATE}
            </div>
          </div>
        </div>
      </section>

      {/* Thailand Coverage Highlights */}
      <section className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
            <Globe2 className="size-4" aria-hidden="true" />
            Thailand footprint
          </p>
          <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
            Coverage highlights &amp; story angles
          </h2>
          <div className="mt-7 grid gap-4 sm:grid-cols-2">
            {COVERAGE_HIGHLIGHTS.map((item) => (
              <article
                key={item.region}
                className="rounded-2xl border border-black/[0.08] bg-white p-6"
              >
                <h3 className="flex items-center gap-2 text-[18px] font-semibold text-[#15161C]">
                  <MapPin className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  {item.region}
                </h3>
                <p className="mt-2 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{item.points}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Visual Identity & Brand Assets */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
            <Palette className="size-4" aria-hidden="true" />
            Brand palette &amp; logo assets
          </p>
          <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
            Official colors &amp; wordmark
          </h2>
          <p className="mt-2 max-w-2xl text-[14.5px] leading-[1.6] text-[#4A4F5A]">
            Capitalize <strong className="text-[#15161C]">Waydidi</strong> as one word with a
            capital W. Official PNG and OpenGraph image assets are hosted at{" "}
            <a href="/waydidi-logo.png" className="font-semibold text-brand-deep underline">
              /waydidi-logo.png
            </a>{" "}
            and{" "}
            <a href="/og/waydidi.jpg" className="font-semibold text-brand-deep underline">
              /og/waydidi.jpg
            </a>
            .
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {BRAND_SWATCHES.map((swatch) => (
              <div
                key={swatch.hex}
                className="flex items-start gap-3 rounded-2xl border border-black/[0.08] bg-canvas p-4"
              >
                <span
                  className="mt-0.5 size-10 shrink-0 rounded-xl border border-black/10"
                  style={{ backgroundColor: swatch.hex }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-[#15161C]">{swatch.name}</p>
                  <p className="font-mono text-[12px] font-semibold text-[#5B616E]">{swatch.hex}</p>
                  <p className="mt-1 text-[12.5px] leading-[1.45] text-[#4A4F5A]">{swatch.usage}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
