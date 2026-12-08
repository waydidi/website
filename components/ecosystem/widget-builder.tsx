"use client";

import { Check, Code2, Copy, ExternalLink, Globe, Moon, SlidersHorizontal, Sun } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmbedQuoteWidget } from "@/components/ecosystem/embed-quote-widget";
import {
  WIDGET_HUBS,
  buildEmbedIframeSnippet,
  buildEmbedUrl,
  sanitizePartnerSlug,
  type WidgetLang,
  type WidgetTheme,
} from "@/components/ecosystem/widget-config";

const LANG_OPTIONS: readonly { id: WidgetLang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "th", label: "ไทย" },
  { id: "zh", label: "中文" },
];

type WidgetBuilderProps = {
  defaultPartner?: string;
  defaultOrigin?: string;
  defaultTheme?: WidgetTheme;
  heading?: string;
  subheading?: string;
};

export function WidgetBuilder({
  defaultPartner = "andaman-resort",
  defaultOrigin = "Phuket International Airport (HKT)",
  defaultTheme = "light",
  heading = "Live White-Label Embed Widget Builder",
  subheading = "Configure your property code, pickup airport, and color theme. Paste one iframe snippet onto your booking confirmation page, pre-arrival email landing page, or concierge portal.",
}: WidgetBuilderProps) {
  const [partnerInput, setPartnerInput] = useState(defaultPartner);
  const [origin, setOrigin] = useState(defaultOrigin);
  const [theme, setTheme] = useState<WidgetTheme>(defaultTheme);
  const [lang, setLang] = useState<WidgetLang>("en");
  const [height, setHeight] = useState<number>(500);
  const [copied, setCopied] = useState(false);

  const safePartner = sanitizePartnerSlug(partnerInput);
  const snippet = buildEmbedIframeSnippet({
    partner: safePartner || "YOUR_CODE",
    origin,
    theme,
    lang,
    height,
  });
  const previewPath = buildEmbedUrl({
    partner: safePartner || "YOUR_CODE",
    origin,
    theme,
    lang,
    baseUrl: "",
  });

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-[28px] border border-[#E2E6EE] bg-white p-5 shadow-[0_8px_28px_rgba(15,23,42,0.05)] sm:p-8">
      <div className="max-w-2xl">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
          <Code2 size={14} aria-hidden="true" />
          Zero-code iframe integration
        </p>
        <h2 className="mt-3 text-[24px] font-bold leading-[1.2] tracking-[-.02em] text-[#15161C] sm:text-[32px]">
          {heading}
        </h2>
        <p className="mt-2.5 text-[15px] leading-6 text-[#4B5563]">{subheading}</p>
      </div>

      <div className="mt-7 grid items-start gap-7 lg:grid-cols-[1fr_1.05fr]">
        {/* Left: Controls + Snippet */}
        <div className="min-w-0 space-y-5">
          <div className="rounded-[20px] border border-[#E5E9F0] bg-[#F8FAFC] p-5">
            <p className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wider text-[#4B5563]">
              <SlidersHorizontal size={14} className="text-brand-deep" aria-hidden="true" />
              Widget configuration
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="grid min-w-0 gap-1.5 text-[13.5px] font-bold text-[#15161C]">
                Partner / Property Code
                <input
                  type="text"
                  value={partnerInput}
                  onChange={(e) => setPartnerInput(e.target.value)}
                  maxLength={40}
                  placeholder="your-hotel-slug"
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE1EA] bg-white px-3.5 text-[14.5px] font-medium text-[#15161C] outline-none transition focus:border-brand-deep focus:ring-2 focus:ring-brand/20"
                />
                <span className="text-[12px] font-normal text-[#5B616E]">
                  Clean attribution slug:{" "}
                  <code className="rounded bg-[#EEF1F6] px-1.5 py-0.5 font-mono text-[11.5px] text-[#15161C]">
                    {safePartner || "YOUR_CODE"}
                  </code>
                </span>
              </label>

              <label className="grid min-w-0 gap-1.5 text-[13.5px] font-bold text-[#15161C]">
                Default pickup airport / hub
                <select
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE1EA] bg-white px-3 text-[14px] font-medium text-[#15161C] outline-none transition focus:border-brand-deep focus:ring-2 focus:ring-brand/20"
                >
                  {WIDGET_HUBS.map((hub) => (
                    <option key={hub.id} value={hub.label}>
                      {hub.label}
                    </option>
                  ))}
                </select>
                <span className="text-[12px] font-normal text-[#5B616E]">
                  Pre-selects the closest airport for your guests.
                </span>
              </label>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <span className="block text-[13.5px] font-bold text-[#15161C]">Color theme</span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTheme("light")}
                    className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border text-[13.5px] font-bold transition ${
                      theme === "light"
                        ? "border-brand bg-brand-wash text-brand-deep"
                        : "border-[#DCE1EA] bg-white text-[#4B5563] hover:border-slate-300"
                    }`}
                  >
                    <Sun size={15} aria-hidden="true" />
                    Light
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme("dark")}
                    className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border text-[13.5px] font-bold transition ${
                      theme === "dark"
                        ? "border-[#15161C] bg-[#15161C] text-white"
                        : "border-[#DCE1EA] bg-white text-[#4B5563] hover:border-slate-300"
                    }`}
                  >
                    <Moon size={15} aria-hidden="true" />
                    Dark
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-[13.5px] font-bold text-[#15161C]">Embed height</span>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {[
                    { label: "Compact (460px)", value: 460 },
                    { label: "Standard (500px)", value: 500 },
                  ].map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setHeight(preset.value)}
                      className={`min-h-[42px] rounded-xl border px-2 text-[12.5px] font-bold transition ${
                        height === preset.value
                          ? "border-brand bg-brand-wash text-brand-deep"
                          : "border-[#DCE1EA] bg-white text-[#4B5563] hover:border-slate-300"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4">
              <span className="flex items-center gap-1.5 text-[13.5px] font-bold text-[#15161C]">
                <Globe size={14} className="text-brand-deep" aria-hidden="true" />
                Widget language
              </span>
              <div
                role="group"
                aria-label="Widget language"
                className="mt-1.5 grid grid-cols-3 gap-2"
              >
                {LANG_OPTIONS.map((opt) => {
                  const active = lang === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setLang(opt.id)}
                      className={`min-h-[40px] cursor-pointer rounded-xl border px-3 text-[13px] font-bold transition ${
                        active
                          ? "border-brand bg-brand text-ink shadow-2xs"
                          : "border-[#DCE1EA] bg-white text-[#4B5563] hover:border-slate-300"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Generated Embed Code */}
          <div className="rounded-[20px] border border-[#1E222D] bg-[#14161D] p-4 text-white sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wider text-white/70">
                HTML iframe snippet
              </span>
              <div className="flex items-center gap-2">
                <Link
                  href={previewPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 text-[12px] font-semibold text-white/90 transition hover:bg-white/15"
                >
                  Open standalone
                  <ExternalLink size={13} aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-brand px-3.5 text-[12.5px] font-bold text-ink transition hover:bg-brand-hover"
                >
                  {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                  {copied ? "Copied!" : "Copy snippet"}
                </button>
              </div>
            </div>

            <pre className="mt-3 overflow-x-auto rounded-xl bg-[#0C0E13] p-3.5 font-mono text-[12px] leading-relaxed text-[#E7ECF5]">
              <code>{snippet}</code>
            </pre>

            <p className="mt-3 text-[12px] leading-5 text-white/65">
              Every guest click passes <code className="text-[#FFB55A]">?ref={safePartner || "YOUR_CODE"}</code> to
              Waydidi, automatically crediting your Partner Hub for 30 days.
            </p>
          </div>
        </div>

        {/* Right: Live Interactive Preview */}
        <div className="min-w-0 rounded-[22px] border border-[#DCE1EA] bg-[#F4F6FA] p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#E2E6EE] pb-3">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-[#F87171]" aria-hidden="true" />
              <span className="size-2.5 rounded-full bg-[#FBBF24]" aria-hidden="true" />
              <span className="size-2.5 rounded-full bg-[#34D399]" aria-hidden="true" />
              <span className="ml-2 truncate font-mono text-[11.5px] text-[#5B616E]">
                /embed/quote?partner={safePartner || "YOUR_CODE"}&amp;theme={theme}
                {lang !== "en" ? `&lang=${lang}` : ""}
              </span>
            </div>
            <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
              Live preview
            </span>
          </div>

          <div
            className={`rounded-2xl p-3 transition-colors sm:p-4 ${
              theme === "dark" ? "bg-[#0E0F14]" : "bg-[#EAEFF6]"
            }`}
          >
            <EmbedQuoteWidget
              partner={safePartner || "YOUR_CODE"}
              origin={origin}
              theme={theme}
              lang={lang}
              standalone={false}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
