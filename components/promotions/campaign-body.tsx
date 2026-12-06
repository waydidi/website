import Link from "next/link";
import { RichText } from "@/components/blog/rich-text";
import { CopyCodeButton } from "@/components/promotions/copy-code-button";
import { promotionDate, type PromotionContent } from "@/lib/promotion-content";

export type CampaignBodyProps = {
  title: string;
  code: string;
  discount: string;
  startsAt: string | null;
  endsAt: string | null;
  terms: string[];
  content: PromotionContent;
  preview?: boolean;
};

export function CampaignBody({
  title,
  code,
  discount,
  startsAt,
  endsAt,
  terms,
  content,
  preview = false,
}: CampaignBodyProps) {
  const displayCode = code || "YOURCODE";
  const paragraphs = content.body.split(/\n\s*\n/).filter(Boolean);

  return (
    <article className="bg-white text-ink">
      {preview && (
        <div className="bg-brand px-5 py-4 text-base font-bold tracking-tight text-white">
          Waydidi <span className="text-xs font-normal text-white/90">/ Promotions</span>
        </div>
      )}
      <header className="bg-gradient-to-b from-[#FFF1DF] to-white px-6 py-9 text-center">
        <p className="mb-3 text-xs font-bold uppercase tracking-[.15em] text-brand-deep">
          Waydidi offers
        </p>
        <h1 className="font-home text-3xl font-bold leading-tight tracking-[-.02em] text-ink sm:text-4xl">
          {title || "Your next ride. A better deal."}
        </h1>
        {content.excerpt && (
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-slate-600">
            {content.excerpt}
          </p>
        )}
        <p className="mt-4 text-xs font-medium tabular-nums text-slate-500">
          Valid: {promotionDate(startsAt)} – {promotionDate(endsAt)}
        </p>
      </header>

      {content.image && (
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          {/* eslint-disable-next-line @next/next/no-img-element -- dynamic uploaded campaign artwork from /api/promotion-images */}
          <img
            src={content.image}
            alt={content.imageAlt || title || "Promotion artwork"}
            className="mx-auto max-h-[460px] w-full rounded-2xl object-contain"
          />
        </div>
      )}

      <div className="mx-auto max-w-2xl space-y-7 px-6 py-8">
        <section
          aria-label="Promotion code"
          className="rounded-2xl border border-orange-200 bg-orange-50/70 p-6 text-center"
        >
          <p className="text-2xl font-bold tabular-nums text-brand-deep">{discount}</p>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-slate-600">
            Promotion code
          </p>
          <p className="my-3 break-all rounded-xl border-2 border-dashed border-orange-400 bg-white px-4 py-3 font-mono text-2xl font-bold tracking-widest text-ink">
            {displayCode}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <CopyCodeButton code={displayCode} preview={preview} />
            {preview ? (
              <span className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand px-7 text-sm font-bold text-white">
                Book your ride
              </span>
            ) : (
              <Link
                href={`/?promo=${encodeURIComponent(code)}`}
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand px-7 text-sm font-bold text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
              >
                Book your ride
              </Link>
            )}
          </div>
        </section>

        {paragraphs.length > 0 && (
          <div className="space-y-4">
            {paragraphs.map((paragraph, index) =>
              paragraph.startsWith("## ") ? (
                <h2 key={index} className="pt-2 font-home text-xl font-bold text-ink">
                  {paragraph.slice(3)}
                </h2>
              ) : (
                <p
                  key={index}
                  className="whitespace-pre-line text-base leading-relaxed text-slate-700"
                >
                  <RichText text={paragraph} />
                </p>
              ),
            )}
          </div>
        )}

        <section
          aria-labelledby="promotion-terms-heading"
          className="rounded-2xl border border-slate-200/80 bg-slate-50 p-5"
        >
          <h2 id="promotion-terms-heading" className="text-base font-semibold text-ink">
            Terms and conditions
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-600">
            {terms.map((term, index) => (
              <li key={index}>{term}</li>
            ))}
          </ul>
        </section>

        <p className="pb-4 text-center text-xs text-slate-500">
          Waydidi · Private transfers and drivers in Thailand
        </p>
      </div>
    </article>
  );
}
