import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CarFront,
  Code2,
  Compass,
  Headphones,
  HeartHandshake,
  Mail,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, breadcrumbSchema } from "@/components/seo";
import { SUPPORT_EMAIL } from "@/lib/contact";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/careers";

export const metadata: Metadata = {
  title: "Careers in Thailand: Operations & Engineering | Waydidi",
  description:
    "Join Waydidi in Thailand across airport dispatch, bilingual guest support, hotel partnerships, software engineering, and our vetted driver network.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const TEAMS = [
  {
    team: "Operations & Live Dispatch",
    ctaLabel: "Apply for Operations",
    location: "Bangkok (Hybrid / Shift-based)",
    type: "Full-time · Bilingual Thai & English",
    summary:
      "Coordinate airport pickups at BKK, DMK, HKT, and regional hubs, monitor flight arrivals, support drivers via LINE, and resolve day-of-travel changes calmly.",
    skills: [
      "Fluent Thai and clear spoken/written English",
      "Calm problem-solving during real-time flight schedule changes",
      "Familiarity with Thai airports and major tourist corridors",
    ],
    Icon: Compass,
  },
  {
    team: "Bilingual Guest Support (TH / EN / ZH)",
    ctaLabel: "Apply for Guest Support",
    location: "Bangkok or Remote within Thailand",
    type: "Full-time / Rotational shifts",
    summary:
      "Guide international travelers before, during, and after their transfer across WhatsApp, LINE, email, and live website chat with clarity and warmth.",
    skills: [
      "Clear English and Thai (Mandarin Chinese is a strong plus)",
      "Hospitality, airline, or concierge desk experience",
      "Direct, helpful communication without rigid call-center scripts",
    ],
    Icon: Headphones,
  },
  {
    team: "Hotel, Villa & Agency Partnerships",
    ctaLabel: "Apply for Partnerships",
    location: "Bangkok · Phuket · Koh Samui",
    type: "Full-time · Field & Remote",
    summary:
      "Onboard resorts, boutique hotels, villa management portfolios, and travel agencies onto Waydidi Partner Hub and our white-label booking widget.",
    skills: [
      "Existing relationships in Thai hospitality or DMC travel",
      "Consultative B2B onboarding approach",
      "Reliable follow-through on commercial agreements",
    ],
    Icon: HeartHandshake,
  },
  {
    team: "Full-Stack & AI Systems Engineering",
    ctaLabel: "Apply for Engineering",
    location: "Bangkok / Thailand Remote",
    type: "Full-time · TypeScript / Cloudflare Edge",
    summary:
      "Build our Next.js and Cloudflare Workers platform, D1 ledger and dispatch automation, LINE LIFF driver tools, B2B APIs, and multilingual travel assistants.",
    skills: [
      "Strong TypeScript, React/Next.js, SQL, and API security habits",
      "Pragmatic testing and edge reliability discipline",
      "Focus on real operational users working on mobile phones",
    ],
    Icon: Code2,
  },
] as const;

const PRINCIPLES = [
  {
    title: "Real hospitality, not call-center scripts",
    body: "When a family's flight into Suvarnabhumi lands two hours late at 1 AM, clear human ownership matters more than any slide deck.",
  },
  {
    title: "Respect for Thai drivers",
    body: "Reliable passenger journeys start with clear driver instructions, fair transparent payouts, and practical mobile tools built around LINE.",
  },
  {
    title: "Direct communication & honest scope",
    body: "We work in small, high-trust teams who ship verified improvements every week instead of running bloated meetings or inflated job titles.",
  },
] as const;

export default function CareersPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Careers in Thailand", path: URL_PATH },
  ];

  return (
    <main className="font-home overflow-x-clip bg-white text-[#15161C]">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      {/* Split Light/Canvas Hero with Real Waydidi Photography */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Careers · Waydidi Thailand
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Build dependable private travel across Thailand
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                We are a hands-on Thailand operations, hospitality partnerships, and software
                engineering team making airport and intercity transfers clear for travelers and fair
                for local drivers.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#open-teams"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Explore Thailand teams
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <Link
                  href="/drivers"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  <CarFront className="size-4 text-brand-deep" aria-hidden="true" />
                  Join as a Chauffeur
                </Link>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/10] w-full">
                <Image
                  src="/hero-driver-customer.webp"
                  alt="Waydidi driver welcoming passengers for a private transfer in Thailand"
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
              </div>
              <div className="grid grid-cols-2 divide-x divide-black/[0.08] border-t border-black/[0.08] p-4">
                <div className="pr-3">
                  <p className="text-[12px] font-medium text-[#5B616E]">Locations</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    Bangkok · Phuket · Samui
                  </p>
                </div>
                <div className="pl-4">
                  <p className="text-[12px] font-medium text-[#5B616E]">Hiring process</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    Direct to team leads
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Operating Principles */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              How we work
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Grounded in real Thailand ground operations
            </h2>
          </div>

          <div className="mt-7 grid gap-4 md:grid-cols-3">
            {PRINCIPLES.map((item) => (
              <article
                key={item.title}
                className="rounded-2xl border border-black/[0.08] bg-canvas p-6"
              >
                <h3 className="text-[18px] font-semibold leading-[1.3] text-[#15161C]">
                  {item.title}
                </h3>
                <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Open Teams */}
      <section
        id="open-teams"
        className="scroll-mt-24 border-y border-black/[0.06] bg-canvas py-12 sm:py-16"
      >
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Teams hiring &amp; talent pool
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Where you can contribute at Waydidi
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              We hire selectively based on operational volume and team fit. Send a concise note
              about your experience with no multi-month recruiting portals.
            </p>
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-2">
            {TEAMS.map(({ team, ctaLabel, location, type, summary, skills, Icon }) => (
              <article
                key={team}
                className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-6"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-deep">
                      <Icon className="size-4" aria-hidden="true" />
                      {type}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#5B616E]">
                      <MapPin className="size-3.5 text-brand-deep" aria-hidden="true" />
                      {location}
                    </span>
                  </div>
                  <h3 className="mt-3 text-[19px] font-semibold leading-[1.3] text-[#15161C]">
                    {team}
                  </h3>
                  <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{summary}</p>
                  <ul className="mt-4 space-y-1.5 text-[13.5px] leading-[1.55] text-[#4A4F5A]">
                    {skills.map((skill) => (
                      <li key={skill}>• {skill}</li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 border-t border-black/[0.06] pt-4">
                  <a
                    href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Career Application — ${team}`)}`}
                    className="inline-flex min-h-tap items-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-ink transition hover:bg-brand-hover"
                  >
                    <Mail className="size-4" aria-hidden="true" />
                    {ctaLabel}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Chauffeur Network & Direct Application Guide */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto grid max-w-[1160px] gap-6 px-5 lg:grid-cols-2 lg:px-8">
          <div className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-canvas p-6 sm:p-8">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Waydidi Chauffeur Academy
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[26px]">
                Professional Thai drivers &amp; licensed fleet partners
              </h2>
              <p className="mt-3 text-[14.5px] leading-[1.65] text-[#4A4F5A]">
                Own a clean sedan, SUV, VIP minivan, or Toyota Alphard with valid Thai
                public/commercial passenger licensing and insurance? Join our vetted driver network
                with clear route payouts, LINE dispatch, and airport Meet &amp; Greet training.
              </p>
            </div>
            <div className="mt-6">
              <Link
                href="/drivers"
                className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 text-[14.5px] font-semibold text-ink transition hover:bg-brand-hover"
              >
                Apply to drive with Waydidi
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-6 sm:p-8">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                How to apply directly
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[26px]">
                Send your profile straight to our hiring leads
              </h2>
              <p className="mt-3 text-[14.5px] leading-[1.65] text-[#4A4F5A]">
                Email{" "}
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=Waydidi%20Thailand%20Careers`}
                  className="font-semibold text-brand-deep underline"
                >
                  {SUPPORT_EMAIL}
                </a>{" "}
                with the role title in the subject line. Include:
              </p>
              <ol className="mt-3.5 space-y-2 text-[14px] leading-[1.55] text-[#4A4F5A]">
                <li>1. Your CV, LinkedIn, or GitHub / portfolio link</li>
                <li>2. Your current city in Thailand and languages spoken</li>
                <li>
                  3. A short note on one real hospitality, operations, or engineering problem you
                  solved
                </li>
              </ol>
            </div>
            <p className="mt-6 flex items-center gap-2 border-t border-black/[0.06] pt-4 text-[13px] text-[#5B616E]">
              <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
              Waydidi never charges candidates application or onboarding fees.
            </p>
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
