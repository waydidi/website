import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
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
import { Breadcrumbs, JsonLd, breadcrumbSchema } from "@/components/seo";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/developers";

export const metadata: Metadata = {
  title: "B2B Transfer API, Webhooks & Embed Widget Docs | Waydidi",
  description:
    "Integrate Waydidi private Thailand transfers into your hotel PMS or booking site with REST quotes, HMAC-SHA256 webhooks, and our embed quote widget.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const ARCHITECTURE_ITEMS = [
  {
    Icon: Cpu,
    title: "Edge-native latency",
    text: "Served globally from Cloudflare Workers with smart D1 placement near Thailand.",
  },
  {
    Icon: Lock,
    title: "Zero client-trusted fares",
    text: "Server computes all fares from verified Google Routes and published pricing bands.",
  },
  {
    Icon: Webhook,
    title: "HMAC-SHA256 webhooks",
    text: "Constant-time signature checks plus replay window enforcement on every event.",
  },
  {
    Icon: Code2,
    title: "Drop-in iframe widget",
    text: "Chromeless /embed/quote widget preserves 30-day partner attribution cleanly.",
  },
] as const;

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
    description:
      "Controls widget surface palette to match light hospitality sites or dark concierge portals.",
  },
] as const;

const ERROR_CODES = [
  { status: "200 / 201", code: "OK", meaning: "Request validated and processed cleanly." },
  {
    status: "400",
    code: "VALIDATION_ERROR",
    meaning: "Strict Zod schema rejected missing, malformed, or unexpected fields.",
  },
  {
    status: "401 / 403",
    code: "FORBIDDEN",
    meaning: "Invalid Bearer token, missing Origin header, or non-JSON content type.",
  },
  {
    status: "422",
    code: "MANUAL_REVIEW",
    meaning: "Remote route or island transfer requires a manual operations quote.",
  },
  {
    status: "429",
    code: "RATE_LIMITED",
    meaning: "IP or partner quota exceeded; respect retry backoff before retrying.",
  },
] as const;

export default function DevelopersPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Developers & B2B API", path: URL_PATH },
  ];

  return (
    <main className="font-home overflow-x-clip bg-white text-[#15161C]">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      {/* Split Light/Canvas Developer Hero */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Waydidi Platform API · v1
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                B2B transfer API, signed webhooks, and embed quote widget
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Connect Thailand airport pickups, contracted agency pricing, and real-time dispatch
                events into your booking engine, hotel PMS, or travel app with strict JSON schemas,
                integer-satang pricing, and signed webhooks.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#request-key"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  <KeyRound className="size-4" aria-hidden="true" />
                  Request API Partner Key
                </a>
                <Link
                  href="/embed/quote?partner=demo-hotel&origin=Phuket%20International%20Airport%20(HKT)&theme=light"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  <LayoutTemplate className="size-4 text-brand-deep" aria-hidden="true" />
                  Open live embed widget
                </Link>
              </div>
            </div>

            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-[0_2px_12px_rgba(21,22,28,0.06)] sm:p-6">
              <div className="flex items-center justify-between border-b border-black/[0.06] pb-3">
                <span className="text-[12.5px] font-semibold text-[#15161C]">
                  Base URL &amp; Security Posture
                </span>
                <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-success">
                  TLS 1.3 · Edge D1
                </span>
              </div>
              <dl className="mt-4 space-y-2.5 text-[13px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[#5B616E]">Production Base</dt>
                  <dd className="font-mono font-semibold text-brand-deep">https://waydidi.com</dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[#5B616E]">Currency Units</dt>
                  <dd className="font-mono text-[#15161C]">THB (integer satang on /api/v1)</dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[#5B616E]">Timezone</dt>
                  <dd className="font-mono text-[#15161C]">Asia/Bangkok (UTC+07:00)</dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[#5B616E]">Webhook Signing</dt>
                  <dd className="font-mono text-[#15161C]">HMAC-SHA256 (X-Waydidi-Signature)</dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-[#5B616E]">Embed Endpoint</dt>
                  <dd className="font-mono text-success">/embed/quote?partner=&amp;theme=</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture Highlights (proper H2 -> H3 hierarchy) */}
      <section className="border-b border-black/[0.06] bg-white py-12 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Platform architecture
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
              Server-verified pricing and signed dispatch events
            </h2>
          </div>

          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ARCHITECTURE_ITEMS.map(({ Icon, title, text }) => (
              <article
                key={title}
                className="rounded-2xl border border-black/[0.08] bg-canvas p-5"
              >
                <div className="flex items-center gap-2">
                  <Icon className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <h3 className="text-[17px] font-semibold leading-[1.3] text-[#15161C]">
                    {title}
                  </h3>
                </div>
                <p className="mt-2 text-[13.5px] leading-[1.55] text-[#4A4F5A]">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Main Documentation Portal (dark styling preserved strictly on code blocks) */}
      <section className="bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] space-y-10 px-5 lg:px-8">
          <DevelopersPortal />

          {/* Embed Widget Query Params Matrix */}
          <section
            aria-labelledby="widget-spec-heading"
            className="rounded-2xl border border-black/[0.08] bg-white p-5 sm:p-8"
          >
            <div className="max-w-2xl">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Embeddable White-Label Widget Spec
              </p>
              <h2
                id="widget-spec-heading"
                className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]"
              >
                <code className="font-mono text-[22px] sm:text-[26px]">GET /embed/quote</code> query
                parameters
              </h2>
              <p className="mt-2 text-[14.5px] leading-[1.6] text-[#4A4F5A]">
                Embed a chromeless quote form directly on hotel, villa, or travel blog pages. Want a
                visual configurator instead? Use the{" "}
                <Link
                  href="/hotels#widget-builder"
                  className="inline-flex items-center gap-1 font-semibold text-brand-deep underline"
                >
                  Live Widget Builder on /hotels
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
                .
              </p>
            </div>

            <div className="mt-6 overflow-x-auto rounded-xl border border-black/[0.08]">
              <table className="w-full min-w-[540px] border-collapse text-left text-[13.5px]">
                <thead className="bg-canvas text-[11.5px] font-semibold uppercase tracking-wider text-[#5B616E]">
                  <tr>
                    <th className="px-4 py-3">Query param</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Default</th>
                    <th className="px-4 py-3">Behavior</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] bg-white">
                  {WIDGET_PARAMS.map((row) => (
                    <tr key={row.param}>
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-[#15161C]">
                        {row.param}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[12.5px] text-brand-deep">
                        {row.type}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[12.5px] text-[#5B616E]">
                        {row.defaultVal}
                      </td>
                      <td className="px-4 py-3 text-[#4A4F5A]">{row.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* HTTP Status & Error Contract */}
          <section
            aria-labelledby="errors-heading"
            className="rounded-2xl border border-black/[0.08] bg-white p-5 sm:p-8"
          >
            <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              <ShieldCheck className="size-4" aria-hidden="true" />
              Error &amp; Rate-Limit Contract
            </p>
            <h2
              id="errors-heading"
              className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]"
            >
              Standard HTTP status codes
            </h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {ERROR_CODES.map((err) => (
                <div
                  key={err.code}
                  className="rounded-xl border border-black/[0.08] bg-canvas p-4"
                >
                  <span className="font-mono text-[13px] font-semibold text-brand-deep">
                    {err.status}
                  </span>
                  <p className="mt-1 font-mono text-[12px] font-semibold text-[#15161C]">
                    {err.code}
                  </p>
                  <p className="mt-1.5 text-[12.5px] leading-[1.5] text-[#4A4F5A]">{err.meaning}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
