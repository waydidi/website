"use client";

import { Languages, MessageSquare, SendHorizontal, Sparkles } from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { useState, type FormEvent } from "react";
import type { ArrivalQuickChip, TripChatMessage } from "@/lib/modules/trip-chat";
import { tripApiQuery } from "@/lib/trip-api-query";

const DEFAULT_CHIPS: readonly ArrivalQuickChip[] = [
  { id: "just_landed", label: "Just landed", thai: "เครื่องเพิ่งลงจอดครับ/ค่ะ กำลังเดินออกจากเครื่อง" },
  { id: "baggage_claim", label: "At baggage claim", thai: "กำลังรอรับกระเป๋าอยู่ที่สายพานครับ/ค่ะ" },
  { id: "walking_exit", label: "Walking to exit gate now", thai: "กำลังเดินไปที่ประตูทางออกตอนนี้แล้วครับ/ค่ะ" },
  {
    id: "immigration_queue",
    label: "In immigration queue (~20 min)",
    thai: "กำลังต่อคิวตรวจคนเข้าเมืองอยู่ครับ/ค่ะ ประมาณ 20 นาที",
  },
  { id: "at_meeting_point", label: "Outside at meeting point", thai: "ออกมาถึงจุดนัดพบด้านนอกแล้วครับ/ค่ะ" },
];

function formatBkkClock(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

function buildDemoCustomerMessage(input: {
  reference: string;
  lang: string;
  text: string;
  translatedText: string;
}): TripChatMessage {
  return {
    id: `demo-${crypto.randomUUID()}`,
    bookingReference: input.reference,
    senderRole: "customer",
    originalLang: input.lang || "en",
    originalText: input.text,
    translatedLang: "th",
    translatedText: input.translatedText,
    createdAt: new Date().toISOString(),
  };
}

export function TranslatedTripChat({
  reference,
  query,
  lang,
  messages,
  quickChips,
  canChat,
  driverName,
  demoMode = false,
  onMessageSent,
}: {
  reference: string;
  query: string;
  lang: string;
  messages: TripChatMessage[];
  quickChips?: readonly ArrivalQuickChip[];
  canChat: boolean;
  driverName?: string | null;
  demoMode?: boolean;
  onMessageSent: (message: TripChatMessage) => void;
}) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chips = quickChips && quickChips.length > 0 ? quickChips : DEFAULT_CHIPS;

  async function sendText(rawText: string, presetThai?: string) {
    const clean = rawText.trim();
    if (!clean || sending || !canChat) return;
    setSending(true);
    setError(null);

    if (demoMode) {
      const demoMessage = buildDemoCustomerMessage({
        reference,
        lang,
        text: clean,
        translatedText:
          presetThai ||
          chips.find((c) => c.label.toLowerCase() === clean.toLowerCase())?.thai ||
          `ข้อความจากผู้โดยสาร (${(lang || "en").toUpperCase()}): ${clean}`,
      });
      onMessageSent(demoMessage);
      setDraft("");
      setSending(false);
      return;
    }

    try {
      const response = await fetch(
        `/api/trip/${encodeURIComponent(reference)}/messages${tripApiQuery(query)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: clean, lang: lang || "auto" }),
        },
      );
      const data = (await response.json().catch(() => null)) as { ok?: boolean; message?: TripChatMessage; error?: string } | null;
      if (!response.ok || !data?.ok || !data.message) {
        setError(data?.error ?? "Could not send your message. Please try again.");
        return;
      }
      onMessageSent(data.message);
      setDraft("");
    } catch {
      setError("Connection interrupted. Please try sending again.");
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendText(draft);
  }

  return (
    <section
      aria-labelledby="trip-chat-heading"
      className="rounded-[26px] border border-stone-200/80 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.14em] text-brand-deep">
            <Languages size={14} aria-hidden="true" />
            Auto-Translated Chauffeur Chat
          </p>
          <h2 id="trip-chat-heading" className="mt-1 text-lg font-black text-ink">
            Message {driverName ? driverName.split(" ")[0] : "your driver"} in your language
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-3 py-1 text-xs font-extrabold text-brand-deep">
          <Sparkles size={12} aria-hidden="true" />
          {(lang || "EN").toUpperCase()} ↔ ไทย
        </span>
      </div>

      <p className="mt-1.5 text-xs leading-5 text-slate-600">
        Write in English, 中文, 한국어, Русский, or your own language — we automatically translate every message
        into polite Thai for your driver.
      </p>

      {/* Quick-send arrival chips */}
      {canChat && (
        <div className="mt-3.5" aria-label="Quick arrival updates">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">One-Tap Arrival Updates</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                disabled={sending}
                onClick={() => void sendText(chip.label, chip.thai)}
                className="inline-flex min-h-9 items-center rounded-full border border-amber-300/80 bg-[#FFF8EF] px-3.5 py-1.5 text-xs font-bold text-ink transition hover:border-brand hover:bg-brand-soft disabled:opacity-50"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Message thread */}
      <div
        className="mt-4 max-h-72 space-y-3 overflow-y-auto rounded-2xl border border-stone-200/70 bg-[#FAF9F7] p-3.5"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-6 text-center">
            <span className="grid size-10 place-items-center rounded-full bg-brand-soft text-brand-deep">
              <MessageSquare size={18} aria-hidden="true" />
            </span>
            <p className="mt-2.5 text-sm font-bold text-ink">No messages yet</p>
            <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">
              Tap a quick arrival chip once you touch down so your chauffeur meets you right at the exit gate.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isCustomer = msg.senderRole === "customer";
            const primaryText = isCustomer ? msg.originalText : msg.translatedText;
            const secondaryText = isCustomer ? msg.translatedText : msg.originalText;
            const secondaryLabel = isCustomer
              ? `Translated to Thai (${msg.translatedLang.toUpperCase()}) for driver`
              : `Original (${msg.originalLang.toUpperCase()})`;
            return (
              <div key={msg.id} className={`flex flex-col ${isCustomer ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm shadow-2xs ${
                    isCustomer
                      ? "rounded-br-sm border border-amber-200/90 bg-[#FFF2E2] text-ink"
                      : "rounded-bl-sm border border-stone-200 bg-white text-ink"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-[11px] font-bold text-slate-500">
                    <span>{isCustomer ? "You" : msg.senderRole === "ops" ? "Waydidi Ops" : driverName || "Chauffeur"}</span>
                    <span>{formatBkkClock(msg.createdAt)} BKK</span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap font-semibold leading-5 text-ink">{primaryText}</p>
                  {secondaryText && secondaryText !== primaryText && (
                    <div className="mt-2 border-t border-black/10 pt-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {secondaryLabel}
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap text-xs leading-5 text-slate-700">{secondaryText}</p>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Composer */}
      {canChat ? (
        <form onSubmit={handleSubmit} className="mt-3.5 flex items-center gap-2">
          <label htmlFor="trip-chat-input" className="sr-only">
            Message your driver
          </label>
          <input
            id="trip-chat-input"
            type="text"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={500}
            placeholder="e.g., Wearing a blue jacket, walking to Gate 3..."
            className="min-h-11 flex-1 rounded-full border border-stone-300 bg-stone-50 px-4 text-sm text-ink placeholder:text-slate-400 focus:border-brand focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand px-4 font-extrabold text-ink transition hover:bg-brand-hover disabled:opacity-50"
          >
            {sending ? (
              <FadeArc className="size-4 text-current" aria-hidden="true" />
            ) : (
              <SendHorizontal size={16} aria-hidden="true" />
            )}
            <span className="text-sm">Send</span>
          </button>
        </form>
      ) : (
        <p className="mt-3 text-xs font-semibold text-slate-500">
          Direct driver chat is available to the booking owner for active transfers.
        </p>
      )}

      {error && (
        <p role="alert" className="mt-2 text-xs font-bold text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
