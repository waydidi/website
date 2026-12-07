import type { Metadata } from "next";
import Link from "next/link";
import {
  BriefcaseBusiness,
  CarFront,
  Code2,
  Compass,
  Headphones,
  HeartHandshake,
  Mail,
  MapPin,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { JsonLd, breadcrumbSchema } from "@/components/seo";
import { SUPPORT_EMAIL } from "@/lib/contact";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/careers";

export const metadata: Metadata = {
  title: "Careers at Waydidi Thailand | Operations, Dispatch, Partnerships & Engineering",
  description:
    "Join the team building reliable private ground transport across Thailand. Explore open teams in Operations, Bilingual Dispatch, Hotel Partnerships, Engineering, and the Waydidi Chauffeur Academy.",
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
    skills: ["Fluent Thai & written/spoken English", "Calm problem-solving under real-time flight changes", "Familiarity with Thai airports & tourist corridors"],
    Icon: Compass,
  },
  {
    team: "Bilingual Guest Support (TH / EN / ZH)",
    ctaLabel: "Apply for Guest Support",
    location: "Bangkok or Remote within Thailand",
    type: "Full-time / Rotational shifts",
    summary:
      "Guide international travelers before, during, and after their transfer across WhatsApp, LINE, email, and live website chat with clarity and warmth.",
    skills: ["Clear English + Thai (Mandarin Chinese is a strong plus)", "Hospitality, airline, or concierge experience", "Zero-script, empathetic communication"],
    Icon: Headphones,
  },
  {
    team: "Hotel, Villa & Agency Partnerships",
    ctaLabel: "Apply for Partnerships",
    location: "Bangkok · Phuket · Koh Samui",
    type: "Full-time · Field & Remote",
    summary:
      "Onboard resorts, boutique hotels, villa management portfolios, and travel agencies onto Waydidi Partner Hub and our white-label booking widget.",
    skills: ["Existing relationships in Thai hospitality or DMC travel", "Consultative B2B onboarding mindset", "Clear follow-through on commercial agreements"],
    Icon: HeartHandshake,
  },
  {
    team: "Full-Stack & AI Systems Engineering",
    ctaLabel: "Apply for Engineering",
    location: "Bangkok / Thailand Remote",
    type: "Full-time · TypeScript / Cloudflare Edge",
    summary:
      "Build our Next.js / Cloudflare Workers platform, D1 ledger & dispatch automation, LINE LIFF driver tools, B2B APIs, and multilingual travel assistants.",
    skills: ["Strong TypeScript, React/Next.js, SQL & API security", "Pragmatic testing & edge reliability discipline", "Care for real operational users on mobile phones"],
    Icon: Code2,
  },
] as const;

const PRINCIPLES = [
  {
    title: "Real hospitality, not call-center scripts",
    body: "When a family’s flight into Suvarnabhumi lands two hours late at 1 AM, clear human ownership matters more than any slide deck.",
  },
  {
    title: "Respect for Thai drivers",
    body: "Reliable passenger journeys start with clear driver instructions, fair transparent payouts, and practical mobile tools built around LINE.",
  },
  {
    title: "Direct communication & honest scope",
    body: "We prefer small, high-trust teams who ship verified improvements every week over bloated meetings or exaggerated job promises.",
  },
] as const;

export default function CareersPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Careers in Thailand", path: URL_PATH },
  ];

  return (
    <main className="font-home bg-[#F4F6FA] text-[#15161C]">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      {/* Hero */}
      <section className="bg-[#15161C] text-white">
        <div className="mx-auto max-w-[1160px] px-5 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/15 px-3.5 py-1 text-[12px] font-bold uppercase tracking-wider text-[#FFB55A]">
              <BriefcaseBusiness size={14} aria-hidden="true" />
              Careers · Waydidi Thailand
            </p>
            <h1 className="mt-4 text-[32px] font-bold leading-[1.12] tracking-[-.025em] sm:text-[46px]">
              Build calm, dependable travel across Thailand.
            </h1>
            <p className="mt-4 text-[16px] leading-7 text-white/85 sm:text-[18px]">
              We are a hands-on Thailand operations, hospitality partnerships, and software engineering team making
              private airport and intercity transfers effortless for travelers and fair for local chauffeurs.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href="#open-teams"
                className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-brand px-7 text-[15px] font-bold text-ink transition hover:bg-brand-hover"
              >
                Explore Thailand teams
              </a>
              <Link
                href="/drivers"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-white/25 bg-white/10 px-6 text-[15px] font-semibold text-white transition hover:bg-white/20"
              >
                <CarFront size={17} aria-hidden="true" />
                Join as a Chauffeur
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Operating Values */}
      <section className="bg-white py-14 sm:py-18">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">How we work</p>
            <h2 className="mt-2 text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[32px]">
              Grounded in real Thailand ground operations
            </h2>
          </div>

          <div className="mt-7 grid gap-5 md:grid-cols-3">
            {PRINCIPLES.map((item) => (
              <article key={item.title} className="rounded-[22px] border border-[#E5E9F0] bg-[#F8FAFC] p-6">
                <h3 className="text-[18px] font-bold text-[#15161C]">{item.title}</h3>
                <p className="mt-2 text-[14.5px] leading-6 text-[#4B5563]">{item.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Open Teams */}
      <section id="open-teams" className="scroll-mt-24 py-14 sm:py-18">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">Teams hiring &amp; talent pool</p>
            <h2 className="mt-2 text-[26px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[34px]">
              Where you can contribute at Waydidi
            </h2>
            <p className="mt-2 text-[15px] leading-6 text-[#4B5563]">
              We hire selectively based on operational volume and team fit. Send a concise note about your experience —
              no bloated multi-month recruiting portals.
            </p>
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-2">
            {TEAMS.map(({ team, ctaLabel, location, type, summary, skills, Icon }) => (
              <article
                key={team}
                className="flex flex-col justify-between rounded-[24px] border border-[#E2E6EE] bg-white p-6 shadow-[0_6px_20px_rgba(15,23,42,0.04)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-deep">
                      <Icon size={21} aria-hidden="true" />
                    </span>
                    <span className="rounded-full bg-[#F4F6FA] px-3 py-1 text-[12px] font-semibold text-[#4B5563]">
                      {type}
                    </span>
                  </div>
                  <h3 className="mt-4 text-[20px] font-bold text-[#15161C]">{team}</h3>
                  <p className="mt-1 flex items-center gap-1.5 text-[13px] font-semibold text-brand-deep">
                    <MapPin size={14} aria-hidden="true" />
                    {location}
                  </p>
                  <p className="mt-3 text-[14.5px] leading-6 text-[#4B5563]">{summary}</p>
                  <ul className="mt-4 space-y-1.5 text-[13.5px] text-[#4B5563]">
                    {skills.map((skill) => (
                      <li key={skill}>• {skill}</li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 border-t border-[#EEF1F6] pt-4">
                  <a
                    href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Career Application — ${team}`)}`}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-brand px-5 text-[13.5px] font-bold text-ink transition hover:bg-brand-hover"
                  >
                    <Mail size={15} aria-hidden="true" />
                    {ctaLabel}
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Chauffeur Academy + Direct Application Guide */}
      <section className="bg-white py-14 sm:py-18">
        <div className="mx-auto grid max-w-[1160px] gap-6 px-5 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div className="rounded-[26px] border border-[#F3D5B5] bg-[#FFF8EF] p-6 sm:p-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-ink">
              <CarFront size={14} aria-hidden="true" />
              Waydidi Chauffeur Academy
            </span>
            <h2 className="mt-3 text-[22px] font-bold text-[#15161C] sm:text-[26px]">
              Professional Thai drivers &amp; licensed fleet partners
            </h2>
            <p className="mt-2.5 text-[14.5px] leading-6 text-[#4B5563]">
              Own a clean sedan, SUV, VIP minivan, or Toyota Alphard with valid Thai public/commercial passenger
              licensing and insurance? Join our vetted driver network with clear route payouts, LINE dispatch, and
              airport Meet &amp; Greet training.
            </p>
            <div className="mt-6">
              <Link
                href="/drivers"
                className="inline-flex min-h-[46px] items-center justify-center rounded-full bg-[#15161C] px-6 text-[14.5px] font-bold text-white transition hover:bg-[#2A2D39]"
              >
                Apply to drive with Waydidi →
              </Link>
            </div>
          </div>

          <div className="rounded-[26px] bg-[#15161C] p-6 text-white sm:p-8">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-[#FFB55A]">
              <Users size={14} aria-hidden="true" />
              How to apply directly
            </span>
            <h2 className="mt-3 text-[22px] font-bold sm:text-[26px]">
              Send your profile straight to our hiring leads
            </h2>
            <p className="mt-2.5 text-[14.5px] leading-6 text-white/80">
              Email{" "}
              <a href={`mailto:${SUPPORT_EMAIL}?subject=Waydidi%20Thailand%20Careers`} className="font-bold text-[#FFB55A] underline">
                {SUPPORT_EMAIL}
              </a>{" "}
              with the role title in the subject line. Include:
            </p>
            <ul className="mt-3.5 space-y-2 text-[14px] text-white/85">
              <li>1. Your CV, LinkedIn, or GitHub / portfolio link</li>
              <li>2. Your current city in Thailand and languages spoken</li>
              <li>3. A short note on one real hospitality, operations, or engineering problem you solved</li>
            </ul>
            <p className="mt-5 flex items-center gap-2 border-t border-white/15 pt-4 text-[12.5px] text-white/70">
              <ShieldCheck size={15} className="shrink-0 text-emerald-400" aria-hidden="true" />
              Waydidi never charges candidates application or onboarding fees.
            </p>
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
