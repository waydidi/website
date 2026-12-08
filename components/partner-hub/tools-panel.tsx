"use client";

import {
  BarChart3,
  Check,
  Code2,
  Copy,
  Link2,
  QrCode,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  buildEmbedIframeSnippet,
  sanitizePartnerSlug,
  type WidgetTheme,
} from "@/components/ecosystem/widget-config";
import { ContentKit } from "@/components/partner/content-kit";
import { CopyRow, LinkBuilder, PartnerQr } from "@/components/partner/tools";
import type { PartnerMeDto } from "@/lib/partner-hub";
import { PARTNER_DEFAULT_DISCOUNT_PERCENT } from "@/lib/partner-hub-rules";

type SubIdMetric = {
  subId: string;
  bookings: number;
  commissionMinor: number;
};

type ToolsApiResponse = {
  ok?: boolean;
  partner?: {
    id: string;
    businessName: string;
    category: string;
    referralCode: string;
    refSlug: string;
    commissionPercent: number;
    discountPercent: number;
  };
  kitPrices?: Record<string, number>;
  subIds?: SubIdMetric[];
};

const thb = (n: number) => `฿${n.toLocaleString("en-US")}`;

export function PartnerToolsPanel({ initialPartner }: { initialPartner: PartnerMeDto }) {
  const fallbackSlug = sanitizePartnerSlug(initialPartner.referralCode) || initialPartner.id.slice(0, 12);

  const [businessName, setBusinessName] = useState(initialPartner.businessName);
  const [referralCode, setReferralCode] = useState(initialPartner.referralCode);
  const [refSlug, setRefSlug] = useState(fallbackSlug);
  const [commissionPercent, setCommissionPercent] = useState(initialPartner.commissionPercent);
  const [discountPercent, setDiscountPercent] = useState(
    typeof initialPartner.discountPercent === "number"
      ? initialPartner.discountPercent
      : PARTNER_DEFAULT_DISCOUNT_PERCENT,
  );
  const [kitPrices, setKitPrices] = useState<Record<string, number>>({});
  const [subIds, setSubIds] = useState<SubIdMetric[]>([]);
  const [widgetTheme, setWidgetTheme] = useState<WidgetTheme>("light");
  const [copiedWidget, setCopiedWidget] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/partner-hub/tools", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ToolsApiResponse | null) => {
        if (!active || !data) return;
        if (data.partner) {
          setBusinessName(data.partner.businessName || initialPartner.businessName);
          setReferralCode(data.partner.referralCode || initialPartner.referralCode);
          if (data.partner.refSlug) setRefSlug(data.partner.refSlug);
          if (typeof data.partner.commissionPercent === "number") {
            setCommissionPercent(data.partner.commissionPercent);
          }
          if (typeof data.partner.discountPercent === "number") {
            setDiscountPercent(data.partner.discountPercent);
          }
        }
        if (data.kitPrices && typeof data.kitPrices === "object") {
          setKitPrices(data.kitPrices);
        }
        if (Array.isArray(data.subIds)) {
          setSubIds(data.subIds);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [initialPartner.businessName, initialPartner.referralCode]);

  const refUrl = `https://waydidi.com/?ref=${refSlug}`;
  const shortRefUrl = `https://waydidi.com/go/${refSlug}`;
  const iframeSnippet = buildEmbedIframeSnippet({ partner: refSlug, theme: widgetTheme });
  const card =
    "min-w-0 rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-5 shadow-[var(--ph-shadow)] sm:p-6";

  function copyWidgetSnippet() {
    void navigator.clipboard.writeText(iframeSnippet).then(() => {
      setCopiedWidget(true);
      window.setTimeout(() => setCopiedWidget(false), 1600);
    });
  }

  return (
    <div className="space-y-6" data-partner-hub-tools="true">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-black tracking-[-.03em] text-[var(--ph-text)] sm:text-[32px]">
            Tools &amp; Kit
          </h1>
          <p className="mt-1 text-[14px] text-[var(--ph-text-muted)]">
            Share your link, lobby QR poster, embeddable quote widget, and ready-made guest posts.
          </p>
        </div>
        <span className="inline-flex items-center rounded-full bg-brand px-3.5 py-1.5 text-[12.5px] font-bold text-ink">
          Earn {commissionPercent}% · Guests get {discountPercent}% off
        </span>
      </header>

      {/* 1. Referral Link, Promo Code & Lobby QR Poster */}
      <section aria-label="Referral link, code and QR poster" className={card}>
        <div className="flex items-center gap-2">
          <QrCode size={18} className="shrink-0 text-[var(--ph-nav-active-text)]" aria-hidden="true" />
          <h2 className="text-[17px] font-bold text-[var(--ph-text)]">
            Your referral link, promo code &amp; lobby QR
          </h2>
        </div>
        <p className="mt-1 text-[13.5px] text-[var(--ph-text-muted)]">
          Guests clicking your link are attributed to {businessName} for 30 days. Sharing your promo code also gives
          guests {discountPercent}% off automatically.
        </p>

        <div className="mt-4 grid gap-2.5">
          <CopyRow
            label=""
            value={shortRefUrl}
            theme="partner-hub"
            shown={
              <>
                <span className="text-[var(--ph-text-muted)]">Short link · waydidi.com/go/</span>
                <b className="text-[var(--ph-nav-active-text)]">{refSlug}</b>
              </>
            }
          />
          <CopyRow
            label=""
            value={refUrl}
            theme="partner-hub"
            shown={
              <>
                <span className="text-[var(--ph-text-muted)]">waydidi.com/?ref=</span>
                <b className="text-[var(--ph-nav-active-text)]">{refSlug}</b>
              </>
            }
          />
          <CopyRow
            label=""
            value={referralCode}
            theme="partner-hub"
            shown={
              <>
                <span className="text-[var(--ph-text-muted)]">Code </span>
                <b className="text-[var(--ph-nav-active-text)]">{referralCode}</b>
                <span className="text-[var(--ph-text-muted)]"> · {discountPercent}% off for guests</span>
              </>
            }
          />
        </div>

        <div className="mt-4">
          <PartnerQr
            url={refUrl}
            name={businessName}
            code={referralCode}
            discount={discountPercent}
            theme="partner-hub"
          />
        </div>
      </section>

      {/* 2. Universal Deep-Link Builder with SubID Tracking */}
      <section aria-label="Universal deep-link builder" className={card}>
        <div className="flex items-center gap-2">
          <Link2 size={18} className="shrink-0 text-[var(--ph-nav-active-text)]" aria-hidden="true" />
          <h2 className="text-[17px] font-bold text-[var(--ph-text)]">Universal deep-link builder</h2>
        </div>
        <p className="mb-4 mt-1 text-[13.5px] text-[var(--ph-text-muted)]">
          Pre-fill a guest&apos;s pickup &amp; drop-off route or link to any Waydidi page, and tag placements with a
          Campaign / SubID (like <code className="font-mono">lobby-qr</code> or{" "}
          <code className="font-mono">pre-arrival-email</code>).
        </p>
        <LinkBuilder slug={refSlug} theme="partner-hub" />
      </section>

      {/* 3. Embeddable Quote Widget Snippet */}
      <section aria-label="Embeddable quote widget" className={card} data-partner-widget-card="true">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Code2 size={18} className="shrink-0 text-[var(--ph-nav-active-text)]" aria-hidden="true" />
              <h2 className="text-[17px] font-bold text-[var(--ph-text)]">Embeddable quote widget</h2>
            </div>
            <p className="mt-1 text-[13.5px] text-[var(--ph-text-muted)]">
              Paste this iframe onto your hotel Directions page or guest confirmation email portal — bookings carry{" "}
              <code className="font-mono">?ref={refSlug}</code> automatically.
            </p>
          </div>
          <div
            role="group"
            aria-label="Widget preview theme"
            className="inline-flex rounded-full border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] p-0.5"
          >
            {(["light", "dark"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={widgetTheme === t}
                onClick={() => setWidgetTheme(t)}
                className={`cursor-pointer rounded-full px-3 py-1 text-[12px] font-bold capitalize transition ${
                  widgetTheme === t
                    ? "bg-brand text-ink"
                    : "text-[var(--ph-text-muted)] hover:text-[var(--ph-text)]"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <pre className="mt-4 overflow-x-auto rounded-xl border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] p-3.5 font-mono text-[12px] leading-5 text-[var(--ph-text)]">
          <code>{iframeSnippet}</code>
        </pre>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[12.5px] text-[var(--ph-text-muted)]">
            Responsive 100% width · lazy-loaded · zero cookies inside iframe
          </span>
          <button
            type="button"
            onClick={copyWidgetSnippet}
            className="inline-flex min-h-tap cursor-pointer items-center gap-1.5 rounded-full bg-brand px-5 text-[13.5px] font-bold text-ink transition hover:bg-brand-hover"
          >
            {copiedWidget ? (
              <>
                <Check size={15} aria-hidden="true" />
                Copied iframe
              </>
            ) : (
              <>
                <Copy size={15} aria-hidden="true" />
                Copy iframe code
              </>
            )}
          </button>
        </div>
      </section>

      {/* 4. Campaign / SubID Breakdown */}
      <section aria-label="Campaign SubID performance" className={card} data-partner-subid-card="true">
        <div className="flex items-center gap-2">
          <BarChart3 size={18} className="shrink-0 text-[var(--ph-nav-active-text)]" aria-hidden="true" />
          <h2 className="text-[17px] font-bold text-[var(--ph-text)]">Campaign / SubID performance</h2>
        </div>

        {subIds.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] p-4 text-[13.5px] leading-relaxed text-[var(--ph-text-muted)]">
            No tagged campaign bookings yet. Add <code className="font-mono font-bold text-[var(--ph-text)]">&amp;subid=lobby-qr</code>,{" "}
            <code className="font-mono font-bold text-[var(--ph-text)]">&amp;subid=instagram</code>, or{" "}
            <code className="font-mono font-bold text-[var(--ph-text)]">&amp;subid=welcome-email</code> using the
            Deep-Link Builder above to see which placements convert best.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-[13.5px]">
              <thead className="border-b border-[var(--ph-border)] text-[12px] text-[var(--ph-text-muted)]">
                <tr>
                  <th className="py-2 pr-3">Campaign (SubID)</th>
                  <th className="px-3 py-2">Bookings</th>
                  <th className="py-2 pl-3 text-right">Commission</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ph-border)]">
                {subIds.map((row) => (
                  <tr key={row.subId}>
                    <td className="py-2.5 pr-3 font-mono text-[13px] font-bold text-[var(--ph-text)]">
                      {row.subId}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-[var(--ph-text)]">{row.bookings}</td>
                    <td className="py-2.5 pl-3 text-right font-bold tabular-nums text-[var(--ph-nav-active-text)]">
                      {thb(Math.round(row.commissionMinor / 100))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 5. Ready-to-Post 3-Language Content Kit */}
      <section aria-label="Ready-to-post content kit" className={card}>
        <div className="flex items-center gap-2">
          <Sparkles size={18} className="shrink-0 text-[var(--ph-nav-active-text)]" aria-hidden="true" />
          <h2 className="text-[17px] font-bold text-[var(--ph-text)]">Content kit (EN / TH / ZH)</h2>
        </div>
        <p className="mb-4 mt-1 text-[13.5px] text-[var(--ph-text-muted)]">
          Downloadable mobile JPEG photos, 9:16 Instagram/TikTok Story QR cards, and ready-made guest captions with
          your promo code and tracked link filled in.
        </p>
        <ContentKit
          slug={refSlug}
          code={referralCode}
          discount={discountPercent}
          prices={kitPrices}
          theme="partner-hub"
        />
      </section>
    </div>
  );
}
