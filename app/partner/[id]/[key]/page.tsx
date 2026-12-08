import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TIERS, affiliateForDashboard, kitPrices, partnerDashboard } from "@/lib/affiliates";
import { AnalyticsPanel } from "@/components/partner/analytics-panel";
import { ContentKit } from "@/components/partner/content-kit";
import { PayoutProfileCard } from "@/components/partner/payout-profile-card";
import { CopyRow, LinkBuilder, PartnerQr } from "@/components/partner/tools";
import { WaydidiLogo } from "@/components/waydidi-logo";
import { WHATSAPP } from "@/lib/contact";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Partner dashboard · Waydidi",
  robots: { index: false, follow: false },
};

type SubIdRow = {
  subId: string;
  clicks: number;
  bookings: number;
  commission: number;
};

type ExtendedPartnerDashboard = Awaited<ReturnType<typeof partnerDashboard>> & {
  readyToPay?: number;
  inHold?: number;
  minPayoutThb?: number;
  meetsThreshold?: boolean;
  subIds?: SubIdRow[];
};

const thb = (n: number) => `฿${n.toLocaleString("en-US")}`;
// Only the first part of an address (e.g. "Suvarnabhumi Airport", "Patong"): no customer details.
const short = (place: string) => place.split(",")[0].replace(/\s*\([A-Z]{3}\)$/, "").slice(0, 40);
const STATE: Record<string, [string, string]> = {
  pending: ["Pending", "bg-amber-50 text-amber-800"],
  owed: ["Earned", "bg-brand-tint text-brand-darker"],
  paid: ["Paid", "bg-emerald-50 text-emerald-700"],
  cancelled: ["Cancelled", "bg-slate-100 text-slate-500 line-through"],
};

// A partner's own dashboard, opened from the private link Waydidi sends them.
export default async function PartnerDashboard({
  params,
}: {
  params: Promise<{ id: string; key: string }>;
}) {
  const { id, key } = await params;
  const a = await affiliateForDashboard(id, key);
  if (!a) notFound();
  const [rawDashboard, prices] = await Promise.all([partnerDashboard(a), kitPrices()]);
  const d = rawDashboard as ExtendedPartnerDashboard;
  const tierBonus = Math.max(0, d.rate - a.commission_percent);
  const hasHoldDetails = typeof d.readyToPay === "number" || typeof d.inHold === "number";
  const readyToPay = d.readyToPay ?? 0;
  const inHold = d.inHold ?? 0;
  const minPayoutThb = d.minPayoutThb ?? 1000;
  const meetsThreshold = d.meetsThreshold ?? readyToPay >= minPayoutThb;
  const thresholdProgress = minPayoutThb > 0 ? Math.min(100, Math.round((readyToPay / minPayoutThb) * 100)) : 100;
  const subIds = Array.isArray(d.subIds) ? d.subIds : [];
  const autoApplyDiscount = Boolean(
    (a as { auto_apply_discount?: number | boolean }).auto_apply_discount,
  );

  const TIER_ROWS = TIERS.map((t) => [
    t.name,
    t.rides ? `${t.rides}+ rides · ${a.commission_percent + t.bonus}%` : `0–9 rides · ${a.commission_percent}%`,
  ]);
  const card = "min-w-0 rounded-2xl bg-white p-4 shadow-[0_2px_12px_rgba(33,23,38,.06)] sm:p-5";

  return (
    <main className="font-home min-h-dvh bg-[#F4F5F8] text-plum">
      <div className="bg-[linear-gradient(180deg,#251B2E,#18121E)] px-4 pb-20 pt-[calc(18px+env(safe-area-inset-top))] text-white">
        <div className="mx-auto max-w-[720px]">
          <WaydidiLogo className="h-[34px] w-auto text-brand" />
          <p className="mt-6 text-[14px] text-white/85">
            Hi {a.name} · Waydidi partner{a.status === "paused" ? " (paused)" : ""}
          </p>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
            <h1 className="text-[26px] font-bold text-white">Partner dashboard</h1>
            <span className="inline-flex items-center rounded-full bg-brand px-3 py-1 text-[12.5px] font-bold text-ink">
              {d.tier} · {d.rate}% commission
            </span>
          </div>
        </div>
      </div>

      <div className="mx-auto -mt-14 grid max-w-[720px] grid-cols-1 gap-4 px-4 pb-12">
        {a.status === "paused" && (
          <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[14px] text-amber-900">
            Your link and code are paused at the moment. Please contact Waydidi.
          </p>
        )}

        <section className={`${card} space-y-5`}>
          <div>
            <h2 className="text-[12.5px] font-bold uppercase tracking-wider text-slate-500">
              This month ({d.monthName})
            </h2>
            <div className="mt-2.5 grid grid-cols-2 gap-3">
              {[
                ["Link clicks", String(d.month.clicks)],
                ["Bookings", String(d.month.bookings)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-slate-50 p-3.5">
                  <p className="text-[12.5px] text-slate-600">{k}</p>
                  <p className="mt-1 text-[24px] font-bold text-plum">{v}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h2 className="text-[12.5px] font-bold uppercase tracking-wider text-slate-500">
              Commission balance (all time)
            </h2>
            <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Earned — to be paid", thb(d.owed), "text-[#1E6A5C]"],
                ["Pending — upcoming rides", thb(d.pending), "text-amber-800"],
                ["Paid to date", thb(d.paid), "text-plum"],
                ["Completed rides", String(d.completedRides), "text-plum"],
              ].map(([k, v, c]) => (
                <div key={k} className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[12px] text-slate-600">{k}</p>
                  <p className={`mt-1 text-[22px] font-bold ${c}`}>{v}</p>
                </div>
              ))}
            </div>

            {hasHoldDetails && (
              <div
                data-partner-hold-breakdown="true"
                className="mt-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-[13px] shadow-2xs">
                    <span className="text-slate-600">Ready to pay (past 14d hold)</span>
                    <span className="font-bold text-emerald-700">{thb(readyToPay)}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-[13px] shadow-2xs">
                    <span className="text-slate-600">In 14-day refund hold</span>
                    <span className="font-bold text-amber-800">{thb(inHold)}</span>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <span className="font-semibold text-slate-700">
                      Minimum payout threshold ({thb(minPayoutThb)})
                    </span>
                    <span
                      className={`font-bold ${
                        meetsThreshold ? "text-emerald-700" : "text-slate-600"
                      }`}
                    >
                      {meetsThreshold
                        ? "Threshold met — ready for monthly payout"
                        : `${thb(Math.max(0, minPayoutThb - readyToPay))} more ready to reach minimum`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-slate-200">
                    <div
                      className={`h-2 rounded-full transition-all ${
                        meetsThreshold ? "bg-emerald-600" : "bg-brand"
                      }`}
                      style={{ width: `${Math.max(readyToPay > 0 ? 6 : 0, thresholdProgress)}%` }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className={card}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[18px] font-bold">{d.tier} partner</h2>
            <p className="text-[15px] font-semibold text-brand-darker">You earn {d.rate}%</p>
          </div>
          {d.next ? (
            <>
              <p className="mt-1 text-[14px] text-slate-600">
                {d.next.ridesToNext} more completed {d.next.ridesToNext === 1 ? "ride" : "rides"} to
                reach <b>{d.next.name} · {d.next.rate}%</b>
              </p>
              <div className="mt-3 h-2.5 rounded-full bg-slate-100">
                <div
                  className="h-2.5 rounded-full bg-brand"
                  style={{ width: `${Math.max(4, Math.min(100, d.next.progress))}%` }}
                />
              </div>
            </>
          ) : (
            <p className="mt-1 text-[14px] text-slate-600">
              You&apos;re at the top tier. Thank you for sending us so many travellers!
            </p>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[12.5px]">
            {TIER_ROWS.map(([n, r]) => (
              <div
                key={n}
                className={`rounded-xl p-2 ${n === d.tier ? "border border-brand bg-brand-tint font-semibold text-brand-darker" : "bg-slate-50 text-slate-600"}`}
              >
                {n}
                <br />
                {r}
              </div>
            ))}
          </div>
        </section>

        {/* Performance Analytics Funnel & Monthly CSV Statement */}
        <AnalyticsPanel
          analyticsEndpoint={`/api/partner/${a.id}/${key}/analytics`}
          statementEndpoint={`/api/partner/${a.id}/${key}/statement`}
          theme="light"
        />

        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[18px] font-bold">Your link and code</h2>
            {autoApplyDiscount && (
              <span
                data-auto-discount-badge="true"
                className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[12px] font-bold text-emerald-700"
              >
                Auto-discount active
              </span>
            )}
          </div>
          <p className="mt-1 text-[14px] text-slate-600">
            You earn <b>{d.rate}%</b>
            {tierBonus > 0 ? ` (base ${a.commission_percent}% + ${tierBonus}% tier bonus)` : ""} of
            what the customer pays when the ride is completed. With your code, your customers get{" "}
            <b>{a.discount_percent}% off</b>.
          </p>
          <div className="mt-3 grid gap-2">
            <CopyRow
              label=""
              value={`https://waydidi.com/go/${a.slug}`}
              shown={
                <>
                  <span className="text-slate-500">Short link · waydidi.com/go/</span>
                  <b className="text-brand-darker">{a.slug}</b>
                </>
              }
            />
            <CopyRow
              label=""
              value={`https://waydidi.com/?ref=${a.slug}`}
              shown={
                <>
                  <span className="text-slate-500">waydidi.com/?ref=</span>
                  <b className="text-brand-darker">{a.slug}</b>
                </>
              }
            />
            <CopyRow
              label=""
              value={a.code}
              shown={
                <>
                  <span className="text-slate-500">Code </span>
                  <b className="text-brand-darker">{a.code}</b>
                  <span className="text-slate-500"> · {a.discount_percent}% off for your customers</span>
                </>
              }
            />
          </div>
          <div className="mt-3">
            <PartnerQr
              url={`https://waydidi.com/?ref=${a.slug}`}
              name={a.name}
              code={a.code}
              discount={a.discount_percent}
            />
          </div>
          <h3 className="mt-5 text-[15px] font-bold">Universal deep-link builder</h3>
          <p className="mb-3 text-[13px] text-slate-500">
            Pre-fill a route or link to any Waydidi page, and optionally tag your video or blog post
            with a Campaign / SubID.
          </p>
          <LinkBuilder slug={a.slug} />
        </section>

        {subIds.length > 0 && (
          <section className={card} data-creator-subid-card="true">
            <h2 className="text-[18px] font-bold">Campaigns (SubID)</h2>
            <p className="mt-1 text-[13.5px] text-slate-600">
              Performance by <code className="font-mono">subid</code> tag across your tracked links.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-[13.5px]">
                <thead className="border-b border-slate-100 text-[12px] text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Campaign (SubID)</th>
                    <th className="px-2 py-2">Clicks</th>
                    <th className="px-2 py-2">Bookings</th>
                    <th className="py-2 pl-2 text-right">Commission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {subIds.map((row) => (
                    <tr key={row.subId}>
                      <td className="py-2.5 pr-3 font-mono text-[13px] font-semibold text-plum">
                        {row.subId}
                      </td>
                      <td className="px-2 py-2.5 tabular-nums text-slate-700">{row.clicks}</td>
                      <td className="px-2 py-2.5 tabular-nums text-slate-700">{row.bookings}</td>
                      <td className="py-2.5 pl-2 text-right font-bold tabular-nums text-[#1E6A5C]">
                        {thb(row.commission)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Self-Serve Payout & Tax Profile */}
        <PayoutProfileCard endpoint={`/api/partner/${a.id}/${key}/payout-profile`} theme="light" />

        <section className={card}>
          <h2 className="text-[18px] font-bold">Content kit</h2>
          <p className="mb-4 mt-1 text-[14px] text-slate-600">
            Photos and ready-made captions in English, Thai and Chinese, already with your code and
            your link (route filled in). Copy, paste, post.
          </p>
          <ContentKit slug={a.slug} code={a.code} discount={a.discount_percent} prices={prices} />
        </section>

        <section className={card}>
          <h2 className="text-[18px] font-bold">Recent bookings</h2>
          {d.recent.length === 0 ? (
            <p className="mt-2 text-[14px] text-slate-500">
              No bookings yet. Share your link or code to get started.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100">
              {d.recent.map((r, i) => (
                <li key={i} className="flex items-center gap-3 py-3 text-[14px]">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">
                      {short(r.from)} → {short(r.to)}
                    </span>
                    <span className="text-[12.5px] text-slate-500">
                      {r.date} · via {r.via === "code" ? "code" : "link"}
                    </span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold ${STATE[r.state][1]}`}>
                    {thb(r.commission)} {STATE[r.state][0].toLowerCase()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <p className="text-center text-[12.5px] text-slate-500">
          Commission is earned when the ride is completed; cancelled rides earn nothing. Payments
          are made monthly. Questions? WhatsApp {WHATSAPP}.
          <br />
          Keep this page link private: it opens your dashboard without a password.
        </p>
      </div>
    </main>
  );
}
