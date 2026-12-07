import type { Metadata } from "next";
import Link from "next/link";
import {
  Braces,
  Code2,
  Cpu,
  KeyRound,
  LayoutTemplate,
  Lock,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import { DevelopersPortal } from "@/components/ecosystem/developers-portal";
import { PublicFooter } from "@/components/public-footer";
import { JsonLd, breadcrumbSchema } from "@/components/seo";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/developers";

export const metadata: Metadata = {
  title: "Waydidi Developers | B2B Transfer API, Webhooks & White-Label Widget Docs",
  description:
    "Integrate Waydidi private Thailand transfers into your hotel PMS, OTA, or travel platform. Explore REST schemas for /api/fare-quote, embed widget query parameters, and HMAC-SHA256 webhook verification.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const WIDGET_PARAMS = [
  {
    param: "partner",
    type: "string (slug)",
    defaultVal: "optional",
    description:
      "Your sanitized Waydidi Partner Hub or affiliate slug ([a-z0-9-], max 40 chars). Forwarded as ?ref=<partner> on checkout to set the 30-day attribution cookie.",
  },
  {
    param: "origin",
    type: "string",
    defaultVal: "Suvarnabhumi Airport (BKK)",
    description:
      "Pre-selects the pickup airport or hub (bkk, dmk, hkt, usm, kbv, pattaya, hua-hin, or full label).",
  },
  {
    param: "theme",
    type: '"light" | "dark"',
    defaultVal: '"light"',
    description: "Controls widget surface palette to match light hospitality sites or dark concierge portals.",
  },
] as const;

const ERROR_CODES = [
  { status: "200 / 201", code: "OK", meaning: "Request validated and processed cleanly." },
  { status: "400", code: "VALIDATION_ERROR", meaning: "Strict Zod schema rejected missing, malformed, or unexpected fields." },
  { status: "401 / 403", code: "FORBIDDEN", meaning: "Invalid Bearer token, missing Origin header, or non-JSON content type." },
  { status: "422", code: "MANUAL_REVIEW", meaning: "Remote route or island transfer requires a manual operations quote." },
  { status: "429", code: "RATE_LIMITED", meaning: "IP or partner quota exceeded; respect retry backoff before retrying." },
] as const;

export default function DevelopersPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Developers & B2B API", path: URL_PATH },
  ];

  return (
    <main className="font-home bg-[#F4F6FA] text-[#15161C]">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      {/* Developer Hero */}
      <section className="relative overflow-hidden bg-[#12141B] text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_20%,rgba(255,138,5,0.22),transparent_48%),radial-gradient(circle_at_15%_85%,rgba(16,185,129,0.12),transparent_45%)]"
        />
        <div className="relative z-10 mx-auto max-w-[1160px] px-5 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/15 px-3.5 py-1 font-mono text-[12px] font-bold uppercase tracking-wider text-[#FFB55A]">
                <Braces size={14} aria-hidden="true" />
                Waydidi Platform API · v1
              </p>
              <h1 className="mt-4 text-[32px] font-bold leading-[1.12] tracking-[-.025em] sm:text-[44px]">
                B2B Transfer API, Signed Webhooks &amp; Embeddable Quote Widget
              </h1>
              <p className="mt-4 max-w-2xl text-[16px] leading-7 text-white/80">
                Build Thailand airport pickups, contracted agency pricing, and real-time dispatch events directly into
                your booking engine, hotel PMS, or travel app — with strict JSON schemas, integer-satang pricing, and
                cryptographically verified webhooks.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href="#request-key"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-bold text-ink shadow-[0_8px_24px_rgba(255,138,5,0.3)] transition hover:bg-brand-hover"
                >
                  <KeyRound size={16} aria-hidden="true" />
                  Request API Partner Key
                </a>
                <Link
                  href="/embed/quote?partner=demo-hotel&origin=Phuket%20International%20Airport%20(HKT)&theme=dark"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-white/20 bg-white/5 px-6 text-[15px] font-semibold text-white transition hover:bg-white/15"
                >
                  <LayoutTemplate size={16} aria-hidden="true" />
                  Open live embed widget
                </Link>
              </div>
            </div>

            <div className="rounded-[24px] border border-white/10 bg-[#1A1D27] p-5 font-mono text-[12.5px] leading-6 text-[#DCE4F2] shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3 text-[11.5px] text-white/60">
                <span>Base URL &amp; Security Posture</span>
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-sans font-bold text-emerald-300">
                  TLS 1.3 · Edge D1
                </span>
              </div>
              <dl className="mt-4 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-white/55">Production Base</dt>
                  <dd className="font-bold text-[#FFB55A]">https://waydidi.com</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-white/55">Currency Units</dt>
                  <dd>THB (integer satang on /api/v1)</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-white/55">Timezone</dt>
                  <dd>Asia/Bangkok (UTC+07:00)</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-white/55">Webhook Signing</dt>
                  <dd>HMAC-SHA256 (X-Waydidi-Signature)</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-white/55">Embed Endpoint</dt>
                  <dd className="text-emerald-300">/embed/quote?partner=&amp;theme=</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture Highlights */}
      <section className="border-b border-[#E2E6EE] bg-white py-10">
        <div className="mx-auto grid max-w-[1160px] gap-4 px-5 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
          {[
            { icon: Cpu, title: "Edge-native latency", text: "Served globally from Cloudflare Workers with smart D1 placement near Thailand." },
            { icon: Lock, title: "Zero client-trusted fares", text: "Server computes all fares from verified Google Routes + published pricing bands." },
            { icon: Webhook, title: "HMAC-SHA256 webhooks", text: "Constant-time signature checks plus replay window enforcement on every event." },
            { icon: Code2, title: "Drop-in iframe widget", text: "Chromeless /embed/quote widget preserves 30-day partner attribution cleanly." },
          ].map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-[20px] bg-[#F8FAFC] p-4 ring-1 ring-[#E5E9F0]">
              <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand-deep">
                <Icon size={18} aria-hidden="true" />
              </span>
              <h2 className="mt-3 text-[15px] font-bold text-[#15161C]">{title}</h2>
              <p className="mt-1 text-[13px] leading-5 text-[#4B5563]">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Main Documentation Portal */}
      <div className="mx-auto max-w-[1160px] space-y-12 px-5 py-12 sm:px-6 sm:py-16 lg:px-8">
        <DevelopersPortal />

        {/* Embed Widget Query Params Matrix */}
        <section
          aria-labelledby="widget-spec-heading"
          className="rounded-[28px] border border-[#E2E6EE] bg-white p-5 shadow-[0_8px_28px_rgba(15,23,42,0.05)] sm:p-8"
        >
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
                <LayoutTemplate size={14} aria-hidden="true" />
                Embeddable White-Label Widget Spec
              </p>
              <h2 id="widget-spec-heading" className="mt-3 text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[30px]">
                <code className="font-mono text-[22px] sm:text-[26px]">GET /embed/quote</code> query parameters
              </h2>
              <p className="mt-2 text-[14.5px] leading-6 text-[#4B5563]">
                Embed a chromeless quote form directly on hotel, villa, or travel blog pages. Want a visual configurator
                instead? Use the interactive{" "}
                <Link href="/hotels#widget-builder" className="font-bold text-brand-deep underline">
                  Live Widget Builder on /hotels
                </Link>
                .
              </p>
            </div>
          </div>

          <div className="mt-6 overflow-x-auto rounded-[20px] border border-[#E5E9F0]">
            <table className="w-full min-w-[540px] border-collapse text-left text-[13.5px]">
              <thead className="bg-[#F4F6FA] text-[11.5px] font-bold uppercase tracking-wider text-[#5B616E]">
                <tr>
                  <th className="px-4 py-3">Query param</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Default</th>
                  <th className="px-4 py-3">Behavior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F6] bg-white">
                {WIDGET_PARAMS.map((row) => (
                  <tr key={row.param}>
                    <td className="whitespace-nowrap px-4 py-3 font-mono font-bold text-[#15161C]">{row.param}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[12.5px] text-brand-deep">{row.type}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[12.5px] text-[#5B616E]">{row.defaultVal}</td>
                    <td className="px-4 py-3 text-[#4B5563]">{row.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* HTTP Status & Error Contract */}
        <section
          aria-labelledby="errors-heading"
          className="rounded-[28px] border border-[#E2E6EE] bg-white p-5 shadow-[0_8px_28px_rgba(15,23,42,0.05)] sm:p-8"
        >
          <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
            <ShieldCheck size={15} aria-hidden="true" />
            Error &amp; Rate-Limit Contract
          </div>
          <h2 id="errors-heading" className="mt-2 text-[22px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[26px]">
            Standard HTTP status codes
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {ERROR_CODES.map((err) => (
              <div key={err.code} className="rounded-2xl border border-[#E5E9F0] bg-[#F8FAFC] p-4">
                <span className="font-mono text-[13px] font-extrabold text-brand-deep">{err.status}</span>
                <p className="mt-1 font-mono text-[12px] font-bold text-[#15161C]">{err.code}</p>
                <p className="mt-1.5 text-[12.5px] leading-5 text-[#4B5563]">{err.meaning}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <PublicFooter />
    </main>
  );
}
