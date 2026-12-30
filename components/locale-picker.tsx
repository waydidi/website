"use client";

import { ChevronDown, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useI18n } from "@/components/i18n-provider";
import { SITE_LANGS, type SiteLang } from "@/lib/site-languages";
import { siteLang } from "@/components/site-translator";
import { chooseLanguageNavigation } from "@/lib/language-urls";

type Language = (typeof SITE_LANGS)[number];

// Every language the site can be shown in. Thai and Chinese homepages have hand-checked pages
// (/th, /zh); everything else is translated by AI in the page (components/site-translator.tsx).
// Flags are the square SVGs from flag-icons (MIT), copied to /public/flags.
export const LANGUAGES: Language[] = SITE_LANGS;

const CURRENCIES: [string, string][] = [
  ["THB", "Thai Baht"], ["USD", "US Dollar"], ["AUD", "Australian Dollar"], ["SGD", "Singapore Dollar"], ["CNY", "Chinese Yuan"],
];
const CURRENCY_SYMBOLS: Record<string, string> = {
  THB: "฿",
  USD: "$",
  AUD: "A$",
  SGD: "S$",
  CNY: "¥",
};
const TOP_CURRENCIES = ["THB"];

const CURRENCY_COOKIE = "waydidi_currency";
// Shared with the rest of the i18n code so untranslated pages can follow later.
const LOCALE_COOKIE = "waydidi-lang";

function readCurrency() {
  try {
    const value = document.cookie.split("; ").find((c) => c.startsWith(`${CURRENCY_COOKIE}=`))?.slice(CURRENCY_COOKIE.length + 1);
    return CURRENCIES.some(([code]) => code === value) ? value! : "THB";
  } catch {
    return "THB";
  }
}

function remember(name: string, value: string) {
  document.cookie = `${name}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

function LanguageIcon({ language, size = 40 }: { language: Language; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- tiny local SVG; next/image adds nothing here
  return <img src={`/flags/${language.flag}.svg`} alt="" width={size} height={size} style={{ width: size, height: size }} className="shrink-0 rounded-full object-cover ring-1 ring-black/10" />;
}

export function LocalePicker({ className = "", variant = "compact", languagesOnly = false, languages, current, onChoose }: {
  className?: string;
  /** "compact" renders the single combined button; "split" renders inline Language and Currency triggers side by side. */
  variant?: "compact" | "split";
  /** Language only: no currency on the button and no Currency tab (e.g. trip and driver links). */
  languagesOnly?: boolean;
  /** Limit the list (pages with their own hand-written translations). */
  languages?: SiteLang[];
  /** The page's own language and how to switch it, instead of the site-wide language cookie. */
  current?: SiteLang;
  onChoose?: (code: SiteLang) => void;
}) {
  const [open, setOpen] = useState(false);
  // Opened by tap/click (not keyboard): don't hand focus back to the button
  // on close, which would draw its focus ring on touch screens.
  const openedByPointer = useRef(false);
  const [tab, setTab] = useState<"languages" | "currency">("languages");
  const [currency, setCurrency] = useState("THB");
  const { locale, t } = useI18n();

  const [chosen, setChosen] = useState<SiteLang>(locale);
  useEffect(() => {
    // The saved currency and language live in cookies, only readable after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrency(readCurrency());
    // The language cookie says which language the AI translator shows.
    setChosen(locale !== "en" ? locale : siteLang());
  }, [locale]);

  const list = languages ? LANGUAGES.filter((l) => languages.includes(l.code)) : LANGUAGES;
  const active = current ?? chosen;
  const language = LANGUAGES.find((l) => l.code === active) ?? LANGUAGES[0];
  function chooseLanguage(code: SiteLang) {
    if (onChoose) { setOpen(false); if (code !== active) onChoose(code); return; }
    remember(LOCALE_COOKIE, code);
    setOpen(false);
    if (code === chosen) return;
    // Every page is English underneath; the AI translator (Haiku) shows it in the chosen language.
    // Always a full page load: the translator reads the language once when the page loads.
    const nav = chooseLanguageNavigation({
      pathname: window.location.pathname,
      search: window.location.search,
      hash: window.location.hash,
      code,
      urlLanguage: document.documentElement.dataset.urlLanguage,
      urlLanguages: document.documentElement.dataset.urlLanguages,
    });
    const currentFull = window.location.pathname + window.location.search + window.location.hash;
    if (nav.mode === "assign" && nav.url !== currentFull) {
      window.location.assign(nav.url);
    } else {
      window.location.reload();
    }
  }
  function chooseCurrency(code: string) {
    remember(CURRENCY_COOKIE, code);
    setCurrency(code);
    window.dispatchEvent(new Event("waydidi:currency"));
    setOpen(false);
  }

  const row = (selected: boolean) => `flex w-full items-center gap-4 rounded-xl px-3 text-left text-base transition ${selected ? "bg-[#F5F7FA] font-medium text-[#3264FF]" : "text-navy hover:bg-[#F5F7FA]"}`;
  const tabClass = (active: boolean) => `relative pb-4 text-lg leading-none transition ${active ? "font-bold text-navy after:absolute after:inset-x-0 after:-bottom-px after:h-[2px] after:rounded-full after:bg-navy" : "text-[#8592A6] hover:text-navy"}`;

  const currencyDisplay = `${CURRENCY_SYMBOLS[currency] ?? currency} - ${currency}`;
  const hasCustomTextSize = /\btext-\[|\btext-(?:xs|sm|base|lg|xl|\d+xl)\b/.test(className);
  const splitTextSize = hasCustomTextSize ? "" : "text-[14px]";
  const compactTextSize = hasCustomTextSize ? "" : "text-[13.5px]";

  return <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
    {variant === "split" ? (
      <div className="flex shrink-0 items-center gap-5" data-locale-variant="split">
        <button
          type="button"
          data-locale-trigger="language"
          onPointerDown={() => { openedByPointer.current = true; }}
          onKeyDown={() => { openedByPointer.current = false; }}
          onClick={() => { setTab("languages"); setOpen(true); }}
          aria-label={`${t("locale.languages")}: ${language.label}`}
          className={`flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-1 py-1 ${splitTextSize} font-medium text-[#171D21] transition hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${className}`}
        >
          <LanguageIcon language={language} size={20} />
          <span>{language.code.toUpperCase()}</span>
          <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
        </button>
        {!languagesOnly && (
          <button
            type="button"
            data-locale-trigger="currency"
            onPointerDown={() => { openedByPointer.current = true; }}
            onKeyDown={() => { openedByPointer.current = false; }}
            onClick={() => { setTab("currency"); setOpen(true); }}
            aria-label={`${t("locale.currency")}: ${currency}`}
            className={`flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-1 py-1 ${splitTextSize} font-medium text-[#171D21] transition hover:text-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep ${className}`}
          >
            <span>{currencyDisplay}</span>
            <ChevronDown size={14} strokeWidth={1.8} aria-hidden="true" />
          </button>
        )}
      </div>
    ) : (
      <DialogPrimitive.Trigger asChild>
        <button type="button" onPointerDown={() => { openedByPointer.current = true; }} onKeyDown={() => { openedByPointer.current = false; }} aria-label={languagesOnly ? `${t("locale.languages")}: ${language.label}` : t("locale.button", { language: language.label, currency })} className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full py-1 pl-0.5 pr-1 ${compactTextSize} font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current ${className}`}>
          <LanguageIcon language={language} size={22.5} />
          {!languagesOnly && <><span className="hidden h-[18px] w-px bg-current opacity-40 min-[300px]:block" aria-hidden />
          <span className="hidden min-[300px]:inline">{currency}</span></>}
        </button>
      </DialogPrimitive.Trigger>
    )}
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
      <DialogPrimitive.Content
        // Focus the sheet itself on open rather than the first tab, so no
        // focus ring appears around "Languages" on touch devices.
        onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}
        onCloseAutoFocus={(event) => { if (openedByPointer.current) event.preventDefault(); }}
        className="fixed inset-x-0 bottom-0 z-[81] flex max-h-[92dvh] flex-col rounded-t-[20px] bg-white text-navy shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom sm:inset-x-auto sm:left-1/2 sm:w-[520px] sm:-translate-x-1/2">
        <div className="flex items-end justify-between border-b border-[#EEF1F6] px-6 pt-6 sm:px-8">
          <div className="flex gap-8" role="tablist">
            <button role="tab" aria-selected={tab === "languages"} onClick={() => setTab("languages")} className={tabClass(tab === "languages")}>{t("locale.languages")}</button>
            {!languagesOnly && <button role="tab" aria-selected={tab === "currency"} onClick={() => setTab("currency")} className={tabClass(tab === "currency")}>{t("locale.currency")}</button>}
          </div>
          <DialogPrimitive.Close className="mb-3 grid size-9 place-items-center rounded-full text-navy hover:bg-slate-100" aria-label={t("locale.close")}><X size={24} strokeWidth={2} /></DialogPrimitive.Close>
        </div>
        <DialogPrimitive.Title className="sr-only">{tab === "languages" ? t("locale.languages") : t("locale.currency")}</DialogPrimitive.Title>
        <DialogPrimitive.Description className="sr-only">{t("locale.remembered")}</DialogPrimitive.Description>
        <div className="flex-1 overflow-y-auto px-6 pb-8 pt-5 sm:px-8">
          {tab === "languages" || languagesOnly ? <>
            <h3 className="mb-2 text-base font-bold">{t("locale.allLanguages")}</h3>
            <ul className="grid">{list.map((l) => <li key={l.code}><button lang={l.htmlLang} onClick={() => chooseLanguage(l.code)} aria-current={l.code === active || undefined} className={`${row(l.code === active)} min-h-14`}><LanguageIcon language={l} size={32} />{l.label}</button></li>)}</ul>
          </> : <>
            <h3 className="mb-2 text-base font-bold">{t("locale.topCurrencies")}</h3>
            <ul className="grid">{CURRENCIES.filter(([c]) => TOP_CURRENCIES.includes(c)).map(([code, name]) => <li key={code}><button onClick={() => chooseCurrency(code)} aria-current={code === currency || undefined} className={`${row(code === currency)} min-h-12`}><span><strong className="font-bold">{code}</strong> - {name}</span></button></li>)}</ul>
            <h3 className="mb-2 mt-6 text-base font-bold">{t("locale.allCurrencies")}</h3>
            <ul className="grid">{CURRENCIES.map(([code, name]) => <li key={code}><button onClick={() => chooseCurrency(code)} aria-current={code === currency || undefined} className={`${row(code === currency)} min-h-12`}><span><strong className="font-bold">{code}</strong> - {name}</span></button></li>)}</ul>
          </>}
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  </DialogPrimitive.Root>;
}
