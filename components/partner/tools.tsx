"use client";

import { Check, Copy, Globe, Link2, Printer, QrCode, Route, Tag } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

const POPULAR_ROUTE_PRESETS = [
  { label: "BKK → Pattaya", from: "Suvarnabhumi Airport (BKK)", to: "Pattaya" },
  { label: "HKT → Patong", from: "Phuket Airport (HKT)", to: "Patong" },
  { label: "BKK → Koh Chang", from: "Suvarnabhumi Airport (BKK)", to: "Koh Chang Ferry Pier" },
] as const;

const POPULAR_PAGE_PRESETS = [
  { label: "Airport transfers", path: "/airport-transfer" },
  { label: "BKK → Pattaya", path: "/transfers/bangkok-to-pattaya" },
  { label: "Phuket guide", path: "/destinations/phuket" },
] as const;

const ALLOWED_WAYDIDI_HOSTS = new Set(["waydidi.com", "www.waydidi.com"]);

export function sanitizeSubId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^[^a-z0-9]+/, "")
    .slice(0, 40)
    .replace(/[-_]+$/, "");
}

export function buildDeepLink(options: {
  mode: "route" | "page";
  slug: string;
  from?: string;
  to?: string;
  pageInput?: string;
  subId?: string;
}): { url: string | null; error: string | null; cleanSubId: string } {
  const cleanSubId = sanitizeSubId(options.subId ?? "");

  if (options.mode === "route") {
    const q = new URLSearchParams({ ref: options.slug });
    const from = (options.from ?? "").trim();
    const to = (options.to ?? "").trim();
    if (from || to) {
      q.set("rebook", "chat");
      if (from) q.set("pickup", from);
      if (to) q.set("dropoff", to);
    }
    if (cleanSubId) q.set("subid", cleanSubId);
    return { url: `https://waydidi.com/?${q.toString()}`, error: null, cleanSubId };
  }

  const raw = (options.pageInput ?? "").trim();
  if (!raw) {
    const q = new URLSearchParams({ ref: options.slug });
    if (cleanSubId) q.set("subid", cleanSubId);
    return { url: `https://waydidi.com/?${q.toString()}`, error: null, cleanSubId };
  }

  if (raw.startsWith("//") || /^javascript:/i.test(raw) || /^data:/i.test(raw)) {
    return {
      url: null,
      error: "Only Waydidi pages (https://waydidi.com/... or /path) are allowed.",
      cleanSubId,
    };
  }

  let parsed: URL;
  try {
    if (raw.startsWith("/")) {
      parsed = new URL(raw, "https://waydidi.com");
    } else if (/^https?:\/\//i.test(raw)) {
      parsed = new URL(raw);
    } else {
      return {
        url: null,
        error: "Start with / (e.g. /transfers/bangkok-to-pattaya) or https://waydidi.com/...",
        cleanSubId,
      };
    }
  } catch {
    return {
      url: null,
      error: "Enter a valid Waydidi URL or relative path.",
      cleanSubId,
    };
  }

  if (!ALLOWED_WAYDIDI_HOSTS.has(parsed.hostname.toLowerCase())) {
    return {
      url: null,
      error: "External domains are not allowed — paste a waydidi.com URL or relative path.",
      cleanSubId,
    };
  }

  const normalized = new URL(`${parsed.pathname}${parsed.search}`, "https://waydidi.com");
  normalized.hash = "";
  normalized.searchParams.set("ref", options.slug);
  if (cleanSubId) {
    normalized.searchParams.set("subid", cleanSubId);
  } else {
    normalized.searchParams.delete("subid");
  }
  return { url: normalized.toString(), error: null, cleanSubId };
}

export function CopyRow({
  label,
  value,
  shown,
  theme = "light",
}: {
  label: string;
  value: string;
  shown?: React.ReactNode;
  theme?: "light" | "partner-hub";
}) {
  const [done, setDone] = useState(false);
  const isHub = theme === "partner-hub";
  return (
    <div
      className={`flex min-w-0 items-center gap-2 rounded-xl border border-dashed px-3 py-2.5 text-[14px] ${
        isHub
          ? "border-brand/50 bg-[var(--ph-surface-subtle)] text-[var(--ph-text)]"
          : "border-[#F6B46E] bg-[#FFFAF4]"
      }`}
    >
      <span className="min-w-0 flex-1 truncate">
        {label ? <span className={isHub ? "text-[var(--ph-text-muted)]" : "text-slate-500"}>{label} </span> : null}
        {shown ?? <b className={isHub ? "text-[var(--ph-nav-active-text)]" : "text-brand-darker"}>{value}</b>}
      </span>
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard.writeText(value).then(() => {
            setDone(true);
            window.setTimeout(() => setDone(false), 1500);
          })
        }
        className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12.5px] font-semibold transition ${
          isHub
            ? "bg-[var(--ph-badge-bg)] text-[var(--ph-badge-text)] hover:opacity-90"
            : "bg-brand-tint text-brand-darker hover:opacity-90"
        }`}
      >
        {done ? (
          <>
            <Check size={14} />
            Copied
          </>
        ) : (
          <>
            <Copy size={14} />
            Copy
          </>
        )}
      </button>
    </div>
  );
}

/** Universal Deep-Link Builder: Route prefill link or Any Waydidi page link, with optional SubID campaign tracking. */
export function LinkBuilder({
  slug,
  theme = "light",
}: {
  slug: string;
  theme?: "light" | "partner-hub";
}) {
  const isHub = theme === "partner-hub";
  const [mode, setMode] = useState<"route" | "page">("route");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [pageInput, setPageInput] = useState("");
  const [subId, setSubId] = useState("");
  const [showQr, setShowQr] = useState(false);

  const built = buildDeepLink({ mode, slug, from, to, pageInput, subId });

  const field = isHub
    ? "h-11 w-full rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3 text-[14px] text-[var(--ph-text)] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
    : "h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-[14px] text-plum outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/25";
  const chipClass = isHub
    ? "cursor-pointer rounded-full border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] px-2.5 py-1 text-[12px] font-semibold text-[var(--ph-text)] transition hover:border-brand"
    : "cursor-pointer rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[12px] font-semibold text-slate-700 transition hover:border-brand hover:bg-brand-wash";
  const mutedClass = isHub ? "text-[var(--ph-text-muted)]" : "text-slate-500";

  return (
    <div className="grid gap-3" data-universal-link-builder="true">
      {/* Mode switcher tabs */}
      <div
        role="tablist"
        aria-label="Deep-link builder mode"
        className={`inline-flex w-fit rounded-full p-1 ${isHub ? "bg-[var(--ph-surface-subtle)]" : "bg-slate-100"}`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "route"}
          onClick={() => setMode("route")}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-bold transition ${
            mode === "route"
              ? "bg-brand text-ink shadow-2xs"
              : isHub
                ? "text-[var(--ph-text-muted)] hover:text-[var(--ph-text)]"
                : "text-slate-600 hover:text-plum"
          }`}
        >
          <Route size={14} aria-hidden="true" />
          Route link
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "page"}
          onClick={() => setMode("page")}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-bold transition ${
            mode === "page"
              ? "bg-brand text-ink shadow-2xs"
              : isHub
                ? "text-[var(--ph-text-muted)] hover:text-[var(--ph-text)]"
                : "text-slate-600 hover:text-plum"
          }`}
        >
          <Globe size={14} aria-hidden="true" />
          Any Waydidi page
        </button>
      </div>

      {mode === "route" ? (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`text-[12px] font-semibold ${mutedClass}`}>Quick routes:</span>
            {POPULAR_ROUTE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setFrom(preset.from);
                  setTo(preset.to);
                }}
                className={chipClass}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              placeholder="From, e.g. Phuket Airport"
              aria-label="From"
              className={field}
            />
            <input
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="To, e.g. Patong"
              aria-label="To"
              className={field}
            />
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`text-[12px] font-semibold ${mutedClass}`}>Popular pages:</span>
            {POPULAR_PAGE_PRESETS.map((preset) => (
              <button
                key={preset.path}
                type="button"
                onClick={() => setPageInput(preset.path)}
                className={chipClass}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="relative">
            <Link2
              size={15}
              aria-hidden="true"
              className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${mutedClass}`}
            />
            <input
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              placeholder="Paste waydidi.com URL or /transfers/bangkok-to-pattaya"
              aria-label="Waydidi page URL or path"
              className={`${field} pl-9`}
            />
          </div>
        </div>
      )}

      {/* Optional SubID / Campaign input */}
      <div className="grid gap-1">
        <div className="relative">
          <Tag
            size={14}
            aria-hidden="true"
            className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${mutedClass}`}
          />
          <input
            value={subId}
            onChange={(e) => setSubId(e.target.value)}
            placeholder="Campaign / SubID (optional, e.g. youtube-bkk or lobby-qr)"
            aria-label="Campaign or SubID"
            maxLength={60}
            className={`${field} pl-9`}
          />
        </div>
        {built.cleanSubId && (
          <p className={`text-[12px] ${mutedClass}`}>
            Tracking tag: <code className="font-mono font-semibold">subid={built.cleanSubId}</code>
          </p>
        )}
      </div>

      {built.error ? (
        <p
          role="alert"
          className="rounded-xl border border-red-300/60 bg-red-50 px-3 py-2 text-[13px] font-semibold text-red-700 [[data-partner-theme=dark]_&]:border-red-400/40 [[data-partner-theme=dark]_&]:bg-red-950/60 [[data-partner-theme=dark]_&]:text-red-200"
        >
          {built.error}
        </p>
      ) : built.url ? (
        <div className="grid gap-2">
          <CopyRow
            label=""
            value={built.url}
            theme={theme}
            shown={
              <span
                data-built-deep-link="true"
                className={`break-all font-mono text-[12.5px] ${isHub ? "text-[var(--ph-text)]" : "text-slate-700"}`}
              >
                {built.url}
              </span>
            }
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowQr((v) => !v)}
              aria-expanded={showQr}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition ${
                isHub
                  ? "border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] text-[var(--ph-text)] hover:border-brand"
                  : "border border-slate-200 bg-slate-50 text-plum hover:bg-slate-100"
              }`}
            >
              <QrCode size={14} aria-hidden="true" />
              {showQr ? "Hide QR for this link" : "Show QR for this link"}
            </button>
          </div>
          {showQr && <PartnerQr url={built.url} name="" code="" discount={0} compact theme={theme} />}
        </div>
      ) : null}
    </div>
  );
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Printable A4 poster with the partner's QR code (same style as the store posters). */
function printPoster(svg: string, url: string, name: string, code: string, discount: number) {
  const w = window.open("", "_blank", "width=800,height=1000");
  if (!w) return;
  w.document.write(`<!doctype html><html><head><title>${esc(name || "Waydidi")} · Waydidi QR poster</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#1F1726}
.p{width:210mm;height:297mm;display:flex;flex-direction:column}.top{background:#FF8A05;color:#21140A;padding:18mm 16mm 14mm;text-align:center}
.top img{width:62mm}.top h1{font-size:34pt;margin:10mm 0 3mm;line-height:1.05}.top p{font-size:15pt;margin:0;opacity:.9}
.mid{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6mm;padding:10mm}
.qr{width:120mm;height:120mm;padding:5mm;border:3px solid #FF8A05;border-radius:10mm}.qr svg{width:100%;height:100%}
.deal{font-size:22pt;font-weight:700;color:#15803D}.by{font-size:14pt;color:#6B6170}.url{font-size:11pt;color:#6B6170}
.bot{background:#FFF0DF;padding:7mm;text-align:center;font-size:13pt}</style></head><body><div class="p">
<div class="top"><img src="${location.origin}/waydidi-logo.png" alt="Waydidi"><h1>Scan to book<br>your private ride</h1><p>Airport transfers · City rides · Day trips in Thailand</p></div>
<div class="mid"><div class="qr">${svg}</div>${code && discount > 0 ? `<div class="deal">${discount}% off with code ${esc(code)}</div>` : ""}${name ? `<div class="by">Recommended by ${esc(name)}</div>` : ""}<div class="url">${esc(url.replace(/^https:\/\//, ""))}</div></div>
<div class="bot">Private driver · Fixed price · Confirmation by email and WhatsApp</div></div>
<script>setTimeout(function(){window.print()},600)</script></body></html>`);
  w.document.close();
}

/** QR code for a partner link, with a download and a printable poster. */
export function PartnerQr({
  url,
  name,
  code,
  discount,
  compact,
  theme = "light",
}: {
  url: string;
  name: string;
  code: string;
  discount: number;
  compact?: boolean;
  theme?: "light" | "partner-hub";
}) {
  const isHub = theme === "partner-hub";
  const [svg, setSvg] = useState("");
  useEffect(() => {
    void QRCode.toString(url, {
      type: "svg",
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#1F1726", light: "#ffffff" },
    }).then(setSvg);
  }, [url]);
  const download = () => {
    const a = document.createElement("a");
    a.href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    a.download = "waydidi-qr.svg";
    a.click();
  };
  return (
    <div
      className={`flex items-center gap-4 ${
        compact
          ? ""
          : isHub
            ? "rounded-xl border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] p-3"
            : "rounded-xl bg-slate-50 p-3"
      }`}
    >
      {/* SVG made by the qrcode library from our own URL */}
      <div
        className={`${compact ? "size-[84px]" : "size-[112px]"} shrink-0 rounded-lg border border-slate-200 bg-white p-1 [&_svg]:h-full [&_svg]:w-full`}
        dangerouslySetInnerHTML={{ __html: svg }}
        aria-label="QR code"
        role="img"
      />
      <div className="grid gap-1.5">
        <button
          type="button"
          disabled={!svg}
          onClick={() => printPoster(svg, url, name, code, discount)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-brand px-3.5 py-1.5 text-[13px] font-bold text-ink transition hover:bg-brand-hover disabled:opacity-50"
        >
          <Printer size={15} />
          Print A4 poster
        </button>
        <button
          type="button"
          disabled={!svg}
          onClick={download}
          className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition disabled:opacity-50 ${
            isHub
              ? "text-[var(--ph-nav-active-text)] hover:bg-[var(--ph-badge-bg)]"
              : "text-brand-darker hover:bg-brand-tint"
          }`}
        >
          Download QR
        </button>
      </div>
    </div>
  );
}
