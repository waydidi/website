"use client";

import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  FileText,
  SendHorizontal,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

export type WhatsAppTemplateCategory = "utility" | "marketing";
export type WhatsAppTemplateLanguage = "en" | "th";

export type WhatsAppTemplateParamSpec = {
  key: string;
  label: string;
  placeholder: string;
};

export type WhatsAppTemplateDef = {
  name: string;
  label: string;
  category: WhatsAppTemplateCategory;
  languages: WhatsAppTemplateLanguage[];
  params: WhatsAppTemplateParamSpec[];
  preview: Record<WhatsAppTemplateLanguage, string>;
  complianceNote: string;
};

export type ServerWhatsAppTemplate = {
  name: string;
  label?: string | null;
  category?: string | null;
  languages?: string[] | null;
  params?: (string | { key: string; label?: string; placeholder?: string })[] | null;
  bodyPreview?: Partial<Record<WhatsAppTemplateLanguage, string>> | null;
  preview?: Partial<Record<WhatsAppTemplateLanguage, string>> | null;
  description?: string | null;
  complianceNote?: string | null;
};

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplateDef[] = [
  {
    name: "waydidi_booking_confirmed",
    label: "Booking Confirmed",
    category: "utility",
    languages: ["en", "th"],
    params: [
      { key: "booking_ref", label: "Booking reference", placeholder: "WD-2026-4812" },
      { key: "route", label: "Route", placeholder: "BKK Airport → Hilton Pattaya" },
      { key: "pickup_datetime", label: "Pickup date & time", placeholder: "12 Dec 2026 · 14:30" },
      { key: "vehicle", label: "Vehicle class", placeholder: "Toyota Commuter Van" },
    ],
    preview: {
      en: "Your Waydidi booking {{1}} is confirmed.\nRoute: {{2}}\nPickup: {{3}}\nVehicle: {{4}}\nReply here anytime if your flight or schedule changes.",
      th: "ยืนยันการจอง Waydidi หมายเลข {{1}} เรียบร้อยแล้วค่ะ\nเส้นทาง: {{2}}\nเวลารับ: {{3}}\nรถ: {{4}}\nหากเที่ยวบินหรือเวลาเปลี่ยน แจ้งในแชทนี้ได้ตลอดค่ะ",
    },
    complianceNote:
      "Utility template for confirmed bookings. Allowed past the 24-hour customer window.",
  },
  {
    name: "waydidi_driver_assigned",
    label: "Driver Assigned",
    category: "utility",
    languages: ["en", "th"],
    params: [
      { key: "booking_ref", label: "Booking reference", placeholder: "WD-2026-4812" },
      { key: "driver_name", label: "Driver name", placeholder: "Khun Somchai" },
      { key: "car_model_plate", label: "Car model & plate", placeholder: "Toyota Commuter · กข 4821" },
      { key: "meeting_info", label: "Meeting point / instructions", placeholder: "Arrival Hall Gate 3, Waydidi sign" },
    ],
    preview: {
      en: "Driver assigned for booking {{1}}.\nDriver: {{2}}\nVehicle: {{3}}\nMeeting point: {{4}}",
      th: "แจ้งข้อมูลคนขับสำหรับการจอง {{1}} ค่ะ\nคนขับ: {{2}}\nรถ / ทะเบียน: {{3}}\nจุดนัดพบ: {{4}}",
    },
    complianceNote:
      "Utility template for active dispatch updates. Allowed past the 24-hour customer window.",
  },
  {
    name: "waydidi_quote_ready",
    label: "Quote Ready",
    category: "utility",
    languages: ["en", "th"],
    params: [
      { key: "route", label: "Route", placeholder: "Suvarnabhumi Airport (BKK) → Pattaya" },
      { key: "price_thb", label: "Price (THB)", placeholder: "1,700" },
      { key: "quote_url", label: "Quote link", placeholder: "https://waydidi.com/quote/..." },
    ],
    preview: {
      en: "Your Waydidi transfer quote for {{1}} is ready.\nFixed all-inclusive total: THB {{2}}\nReview & confirm here: {{3}}",
      th: "ใบเสนอราคา Waydidi เส้นทาง {{1}} พร้อมแล้วค่ะ\nราคาเหมาจ่ายรวมทุกอย่าง: {{2}} บาท\nดูรายละเอียดและยืนยันการจอง: {{3}}",
    },
    complianceNote:
      "Utility template for delivering a requested trip quote after the 24-hour window.",
  },
  {
    name: "waydidi_support_reopen",
    label: "Support Follow-Up",
    category: "utility",
    languages: ["en", "th"],
    params: [
      { key: "customer_name", label: "Customer name", placeholder: "Marcus" },
      { key: "topic_summary", label: "Topic summary", placeholder: "your BKK airport pickup inquiry" },
    ],
    preview: {
      en: "Hi {{1}}, Waydidi support here following up on {{2}}. Reply to this message whenever you're ready to continue.",
      th: "สวัสดีคุณ {{1}} ทีมงาน Waydidi ขอติดตามเรื่อง {{2}} ค่ะ ตอบกลับข้อความนี้ได้เลยเมื่อสะดวกนะคะ",
    },
    complianceNote:
      "Utility template to reopen a paused support conversation outside the 24-hour window.",
  },
  {
    name: "waydidi_quote_followup",
    label: "Quote Reminder (Marketing)",
    category: "marketing",
    languages: ["en", "th"],
    params: [
      { key: "customer_name", label: "Customer name", placeholder: "Marcus" },
      { key: "route", label: "Route", placeholder: "BKK Airport → Hilton Pattaya" },
      { key: "quote_url", label: "Quote link", placeholder: "https://waydidi.com/quote/..." },
    ],
    preview: {
      en: "Hi {{1}}, still planning your ride for {{2}}? Your private Waydidi quote is ready whenever you need it: {{3}}\nReply STOP to opt out.",
      th: "สวัสดีคุณ {{1}} ยังวางแผนเดินทางเส้นทาง {{2}} อยู่ไหมคะ? จองรถส่วนตัวกับ Waydidi ได้ที่นี่: {{3}}\nพิมพ์ STOP หากไม่ต้องการรับข้อความ",
    },
    complianceNote:
      "Marketing template: subject to Meta per-user limits and strictly blocked for opted-out (STOP) contacts.",
  },
];

const FALLBACK_BY_NAME = new Map(DEFAULT_WHATSAPP_TEMPLATES.map((t) => [t.name, t]));

function humanizeParamKey(key: string): string {
  return key
    .replaceAll("_", " ")
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export function normalizeTemplateCatalog(
  serverTemplates?: ServerWhatsAppTemplate[] | null,
): WhatsAppTemplateDef[] {
  if (!Array.isArray(serverTemplates) || serverTemplates.length === 0) {
    return DEFAULT_WHATSAPP_TEMPLATES;
  }

  return serverTemplates.map((raw) => {
    const fallback = FALLBACK_BY_NAME.get(raw.name);
    const category: WhatsAppTemplateCategory =
      raw.category === "marketing" || raw.category === "utility"
        ? raw.category
        : (fallback?.category ?? "utility");
    const languages: WhatsAppTemplateLanguage[] =
      Array.isArray(raw.languages) && raw.languages.length > 0
        ? (raw.languages.filter((l): l is WhatsAppTemplateLanguage => l === "en" || l === "th")
            .length > 0
            ? raw.languages.filter((l): l is WhatsAppTemplateLanguage => l === "en" || l === "th")
            : ["en", "th"])
        : (fallback?.languages ?? ["en", "th"]);

    const params: WhatsAppTemplateParamSpec[] =
      Array.isArray(raw.params) && raw.params.length > 0
        ? raw.params.map((p) => {
            if (typeof p === "string") {
              const fbParam = fallback?.params.find((f) => f.key === p);
              return fbParam ?? { key: p, label: humanizeParamKey(p), placeholder: humanizeParamKey(p) };
            }
            const fbParam = fallback?.params.find((f) => f.key === p.key);
            return {
              key: p.key,
              label: p.label?.trim() || fbParam?.label || humanizeParamKey(p.key),
              placeholder:
                p.placeholder?.trim() || fbParam?.placeholder || humanizeParamKey(p.key),
            };
          })
        : (fallback?.params ?? []);

    const defaultEn = params.map((p, idx) => `${p.label}: {{${idx + 1}}}`).join("\n");
    const enPreview = raw.bodyPreview?.en || raw.preview?.en || fallback?.preview.en || defaultEn;
    const thPreview =
      raw.bodyPreview?.th ||
      raw.preview?.th ||
      fallback?.preview.th ||
      raw.bodyPreview?.en ||
      raw.preview?.en ||
      defaultEn;
    return {
      name: raw.name,
      label: raw.label?.trim() || fallback?.label || humanizeParamKey(raw.name),
      category,
      languages,
      params,
      preview: {
        en: enPreview,
        th: thPreview,
      },
      complianceNote:
        raw.description?.trim() ||
        raw.complianceNote?.trim() ||
        fallback?.complianceNote ||
        (category === "marketing"
          ? "Marketing template: blocked for opted-out customers and subject to Meta limits."
          : "Utility template approved for post-24h service updates."),
    };
  });
}

export function prefillTemplateParams(
  template: WhatsAppTemplateDef,
  context: {
    customerName?: string | null;
    topic?: string | null;
  },
): string[] {
  const cleanName = context.customerName?.trim() || "";
  const cleanTopic = context.topic?.trim() || "";
  const topicLooksLikeRoute = /→|->|\bto\b/i.test(cleanTopic);

  return template.params.map((spec) => {
    if (spec.key === "customer_name" && cleanName) return cleanName;
    if (spec.key === "topic_summary" && cleanTopic) return cleanTopic;
    if (spec.key === "route" && topicLooksLikeRoute) return cleanTopic;
    return "";
  });
}

export function renderTemplatePreview(
  template: WhatsAppTemplateDef,
  language: WhatsAppTemplateLanguage,
  values: string[],
): string {
  const body = template.preview[language] || template.preview.en;
  return body.replace(/\{\{(\d+)\}\}/g, (_match, rawIdx: string) => {
    const idx = Number(rawIdx) - 1;
    const val = values[idx]?.trim();
    if (val) return val;
    const spec = template.params[idx];
    return spec ? `[${spec.label}]` : `{{${rawIdx}}}`;
  });
}

export function evaluateTemplateSendGuard(input: {
  template: WhatsAppTemplateDef;
  optedOut: boolean;
  activePaidBookingOverride: boolean;
  params: string[];
}): { allowed: boolean; blockedReason: string | null } {
  if (input.optedOut && input.template.category === "marketing") {
    return {
      allowed: false,
      blockedReason: "Blocked · Customer opted out via STOP",
    };
  }
  if (
    input.optedOut &&
    input.template.category === "utility" &&
    !input.activePaidBookingOverride
  ) {
    return {
      allowed: false,
      blockedReason: "Confirm active paid booking update before sending",
    };
  }
  if (input.params.length < input.template.params.length || input.params.some((v) => !v.trim())) {
    return {
      allowed: false,
      blockedReason: "Fill in every required template field to send",
    };
  }
  return { allowed: true, blockedReason: null };
}

export function formatMetaTemplateError(message: string): string {
  if (/\b132001\b/.test(message)) {
    return `Meta rejected this template (132001 — template not yet approved or language not found in Meta Business Manager). ${message}`;
  }
  if (/\b131026\b/.test(message)) {
    return `Meta could not deliver to this WhatsApp number (131026). ${message}`;
  }
  return message;
}

export function WhatsAppTemplateDrawer({
  conversationId,
  customerName,
  topic,
  optedOut,
  serverTemplates,
  onClose,
  onSent,
}: {
  conversationId: string;
  customerName?: string | null;
  topic?: string | null;
  optedOut: boolean;
  serverTemplates?: ServerWhatsAppTemplate[] | null;
  onClose: () => void;
  onSent: () => Promise<void> | void;
}) {
  const catalog = normalizeTemplateCatalog(serverTemplates);
  const initialTemplate =
    (optedOut ? catalog.find((t) => t.category === "utility") : catalog[0]) ?? catalog[0];

  const [selectedName, setSelectedName] = useState(initialTemplate.name);
  const [language, setLanguage] = useState<WhatsAppTemplateLanguage>("en");
  const [params, setParams] = useState<string[]>(() =>
    prefillTemplateParams(initialTemplate, { customerName, topic }),
  );
  const [overrideChecked, setOverrideChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const activeTemplate = catalog.find((t) => t.name === selectedName) ?? catalog[0];
  const isMarketingBlocked = optedOut && activeTemplate.category === "marketing";
  const guard = evaluateTemplateSendGuard({
    template: activeTemplate,
    optedOut,
    activePaidBookingOverride: overrideChecked,
    params,
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  function selectTemplate(tpl: WhatsAppTemplateDef) {
    setSelectedName(tpl.name);
    if (!tpl.languages.includes(language)) {
      setLanguage(tpl.languages[0] ?? "en");
    }
    setParams(prefillTemplateParams(tpl, { customerName, topic }));
    setOverrideChecked(false);
    setError("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || !guard.allowed) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_template",
          id: conversationId,
          templateName: activeTemplate.name,
          language,
          params: params.map((p) => p.trim()),
          activePaidBookingOverride: optedOut ? overrideChecked : false,
        }),
      });
      const out = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        code?: string | number;
      };
      if (!res.ok || out.ok === false) {
        const raw = out.error ?? (out.code ? `Meta error ${out.code}` : "Template could not be sent.");
        throw new Error(formatMetaTemplateError(raw));
      }
      await onSent();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? formatMetaTemplateError(err.message)
          : "Template could not be sent. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  const previewText = renderTemplatePreview(activeTemplate, language, params);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-template-drawer-title"
      data-whatsapp-template-drawer="true"
      className="fixed inset-0 z-[90] flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-[480px] flex-col bg-white shadow-2xl">
        {/* Drawer header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText size={17} className="shrink-0 text-brand-deep" aria-hidden="true" />
              <h2 id="wa-template-drawer-title" className="text-[16px] font-bold text-slate-900">
                Send Approved Template
              </h2>
            </div>
            <p className="mt-0.5 text-[12.5px] text-slate-500">
              Meta-approved WhatsApp templates for post-24h or structured updates.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close template drawer"
            className="grid size-8 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable form body */}
        <form id="wa-template-form" onSubmit={handleSubmit} className="min-h-0 flex-1 overflow-y-auto px-5 py-3.5">
          {optedOut && (
            <div
              data-template-optout-banner="true"
              className="mb-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] leading-snug text-red-800"
            >
              <ShieldAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                <strong>Customer opted out via STOP.</strong> Marketing templates are locked. Only
                Utility updates for an active paid booking may be sent with confirmation.
              </span>
            </div>
          )}

          {/* Template selector list */}
          <fieldset>
            <legend className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
              Select Meta template
            </legend>
            <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {catalog.map((tpl) => {
                const blocked = optedOut && tpl.category === "marketing";
                const selected = tpl.name === activeTemplate.name;
                return (
                  <button
                    key={tpl.name}
                    type="button"
                    disabled={blocked}
                    data-template-option={tpl.name}
                    aria-pressed={selected}
                    onClick={() => selectTemplate(tpl)}
                    className={`flex flex-col gap-0.5 rounded-xl border px-3 py-2 text-left transition ${
                      tpl.category === "marketing" ? "sm:col-span-2" : ""
                    } ${
                      blocked
                        ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-75"
                        : selected
                          ? "border-brand bg-orange-50/60 ring-1 ring-brand"
                          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-[13px] font-semibold text-slate-900">{tpl.label}</span>
                      <div className="flex flex-wrap items-center gap-1">
                        {tpl.category === "utility" ? (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-800">
                            Utility
                          </span>
                        ) : (
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900">
                            Marketing
                          </span>
                        )}
                        {blocked && (
                          <span
                            data-marketing-blocked-badge="true"
                            className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700"
                          >
                            <Ban size={10} aria-hidden="true" />
                            Blocked · Customer opted out via STOP
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="truncate font-mono text-[10.5px] text-slate-500">{tpl.name}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Meta compliance callout */}
          <p
            className={`mt-2.5 rounded-xl border px-3 py-1.5 text-[11.5px] leading-snug ${
              activeTemplate.category === "marketing"
                ? "border-amber-200 bg-amber-50/80 text-amber-950"
                : "border-slate-200 bg-slate-50 text-slate-700"
            }`}
          >
            {activeTemplate.complianceNote}
          </p>

          {/* Language toggle */}
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-[11.5px] font-bold uppercase tracking-wide text-slate-500">
              Template language
            </span>
            <div
              role="group"
              aria-label="Template language"
              className="inline-flex rounded-full border border-slate-200 bg-slate-100 p-0.5"
            >
              {(["en", "th"] as const).map((lang) => {
                const supported = activeTemplate.languages.includes(lang);
                const active = language === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    disabled={!supported || busy}
                    onClick={() => setLanguage(lang)}
                    className={`rounded-full px-3.5 py-1 text-[12px] font-bold transition ${
                      active
                        ? "bg-brand text-ink shadow-xs"
                        : "text-slate-600 hover:text-slate-900 disabled:opacity-40"
                    }`}
                  >
                    {lang === "en" ? "EN" : "TH"}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Template parameters */}
          <div className="mt-3 space-y-2.5">
            <span className="block text-[11.5px] font-bold uppercase tracking-wide text-slate-500">
              Parameters ({activeTemplate.params.length})
            </span>
            {activeTemplate.params.map((spec, idx) => (
              <label key={spec.key} className="block">
                <span className="mb-1 flex items-center justify-between text-[12px] font-semibold text-slate-700">
                  <span>{spec.label}</span>
                  <span className="font-mono text-[11px] font-normal text-slate-400">
                    {`{{${idx + 1}}}`}
                  </span>
                </span>
                <input
                  type="text"
                  required
                  disabled={busy || isMarketingBlocked}
                  value={params[idx] ?? ""}
                  onChange={(e) => {
                    const next = [...params];
                    next[idx] = e.target.value;
                    setParams(next);
                  }}
                  placeholder={spec.placeholder}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13.5px] text-slate-900 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:bg-slate-50"
                />
              </label>
            ))}
          </div>

          {/* Live WhatsApp preview bubble */}
          <div className="mt-3.5">
            <span className="mb-1 flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wide text-slate-500">
              <Sparkles size={13} className="text-brand-deep" aria-hidden="true" />
              Live WhatsApp preview ({language.toUpperCase()})
            </span>
            <div
              data-template-live-preview="true"
              className="rounded-2xl rounded-tr-sm border border-emerald-200 bg-[#E7F8ED] p-3 text-[13px] leading-relaxed text-slate-900 shadow-xs"
            >
              <p className="whitespace-pre-wrap break-words">{previewText}</p>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-emerald-900/70">
                <span className="font-mono">{activeTemplate.name}</span>
                <span>Approved template</span>
              </div>
            </div>
          </div>

          {/* Opt-out explicit Utility override confirmation */}
          {optedOut && activeTemplate.category === "utility" && (
            <label
              data-template-override-checkbox="true"
              className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2.5 text-[12.5px] font-semibold text-red-900"
            >
              <input
                type="checkbox"
                checked={overrideChecked}
                disabled={busy}
                onChange={(e) => setOverrideChecked(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-red-700"
              />
              <span>Confirm: active paid booking update only</span>
            </label>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-[12.5px] leading-snug text-red-800"
            >
              <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </form>

        {/* Sticky footer */}
        <div className="border-t border-slate-200 bg-slate-50/80 px-5 py-3.5">
          {!guard.allowed && guard.blockedReason && (
            <p className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-slate-600">
              <CheckCircle2 size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
              <span>{guard.blockedReason}</span>
            </p>
          )}
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="h-10 rounded-full border border-slate-300 bg-white px-4 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="wa-template-form"
              disabled={busy || !guard.allowed}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-brand px-5 text-[13.5px] font-bold text-ink transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              <SendHorizontal size={15} aria-hidden="true" />
              <span>{busy ? "Sending template…" : "Send template"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
