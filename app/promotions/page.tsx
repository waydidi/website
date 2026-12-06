import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { WaydidiFooter } from "@/components/home/footer";
import { PromotionsBoardClient } from "@/components/promotions/promotions-board-client";
import { promotionDate } from "@/lib/promotion-content";
import {
  publicMonthlyPromotions,
  publishedPromotionPages,
} from "@/lib/promotion-pages";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Private transfer promotions and offers | Waydidi",
  description:
    "Discover current Waydidi promotion codes for private transfers and hourly drivers in Thailand. Copy active monthly discount codes and view offer terms before booking.",
  alternates: { canonical: `${SITE_URL}/promotions` },
  openGraph: {
    title: "Private transfer promotions and offers | Waydidi",
    description:
      "Copy active monthly Waydidi promo codes for private transfers, airport pickups, and hourly private drivers in Thailand.",
    type: "website",
    url: `${SITE_URL}/promotions`,
  },
};

function formatCampaignDiscount(p: {
  discount_type: string;
  discount_value: number;
  max_discount: number | null;
}) {
  if (p.discount_type === "percent") {
    return `${p.discount_value}% off${
      p.max_discount ? ` · up to THB ${p.max_discount.toLocaleString("en-US")}` : ""
    }`;
  }
  return `THB ${p.discount_value.toLocaleString("en-US")} off`;
}

export default async function PromotionsPage() {
  const [monthlyPromotions, campaignPages] = await Promise.all([
    publicMonthlyPromotions().catch(() => []),
    publishedPromotionPages().catch(() => []),
  ]);

  return (
    <main className="bg-white text-ink">
      <header className="border-b border-orange-100 bg-gradient-to-b from-[#FFF4E5] to-white px-5 py-12 text-center sm:py-16">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3.5 py-1 text-xs font-bold uppercase tracking-[.12em] text-brand-deep">
          <Sparkles size={13} aria-hidden="true" />
          Waydidi offers
        </p>
        <h1 className="mx-auto mt-4 max-w-2xl font-home text-3xl font-bold tracking-[-.02em] text-ink sm:text-5xl">
          More Thailand. Better deals.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-600">
          Copy an active monthly promo code for private transfers, round trips, or hourly
          private drivers, and apply it directly when you book.
        </p>
      </header>

      {/* Top section: LINE MAN-style Monthly Quick-Copy Code Board */}
      <PromotionsBoardClient promotions={monthlyPromotions} />

      {/* Bottom section: Published Campaign Cards */}
      <section
        aria-labelledby="published-campaigns-heading"
        className="border-t border-slate-100 bg-slate-50/70"
      >
        <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 md:py-14">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.12em] text-brand-deep">
                Featured campaigns
              </p>
              <h2
                id="published-campaigns-heading"
                className="mt-1 font-home text-2xl font-bold tracking-[-.02em] text-ink sm:text-[28px]"
              >
                Campaign details &amp; seasonal offers
              </h2>
            </div>
            {campaignPages.length > 0 && (
              <p className="text-sm tabular-nums text-slate-600">
                {campaignPages.length} {campaignPages.length === 1 ? "campaign" : "campaigns"}
              </p>
            )}
          </div>

          {campaignPages.length > 0 ? (
            <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {campaignPages.map((p) => (
                <Link
                  key={p.promo_id}
                  href={`/promotions/${p.slug}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-orange-100 bg-white shadow-xs transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-orange-50">
                    {p.image ? (
                      // eslint-disable-next-line @next/next/no-img-element -- dynamic uploaded campaign artwork from /api/promotion-images
                      <img
                        src={p.image}
                        alt={p.image_alt || p.title}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center bg-gradient-to-br from-orange-100 to-amber-50 p-6 text-center">
                        <span className="font-mono text-2xl font-bold tracking-widest text-brand-deep">
                          {p.code}
                        </span>
                      </div>
                    )}
                    <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-ink shadow-xs">
                      {p.code}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <p className="text-xs font-bold tabular-nums text-brand-deep">
                      {formatCampaignDiscount(p)}
                    </p>
                    <h3 className="mt-1.5 font-home text-lg font-semibold leading-snug text-ink group-hover:text-brand-deep">
                      {p.title}
                    </h3>
                    {p.excerpt && (
                      <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                        {p.excerpt}
                      </p>
                    )}
                    <div className="mt-auto flex items-center justify-between pt-4 text-xs text-slate-500">
                      <span className="tabular-nums">
                        {promotionDate(p.starts_at)} – {promotionDate(p.ends_at)}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-brand-deep">
                        View offer
                        <ArrowRight size={14} aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-6 rounded-2xl border border-slate-200 bg-white px-5 py-6 text-sm text-slate-600">
              No featured campaign pages are published yet — you can copy and use any active
              promo code from the monthly code board above right away.
            </p>
          )}
        </div>
      </section>

      <WaydidiFooter />
    </main>
  );
}
