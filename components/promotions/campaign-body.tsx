import Link from "next/link";
import { Menu, Search } from "lucide-react";
import { RichText } from "@/components/blog/rich-text";
import { CopyCodeButton } from "@/components/promotions/copy-code-button";
import { WaydidiLogo } from "@/components/waydidi-logo";
import {
  isSafePromotionImageUrl,
  parsePromotionBody,
  promotionDate,
  type PromotionContent,
} from "@/lib/promotion-content";

export type CampaignBodyProps = {
  title: string;
  code: string;
  discount: string;
  startsAt: string | null;
  endsAt: string | null;
  terms: string[];
  content: PromotionContent;
  minFare?: number;
  service?: string;
  firstBookingOnly?: boolean;
  updatedAt?: string | null;
  preview?: boolean;
};

function formatMinFare(minFare?: number): string {
  return minFare && minFare > 0 ? `THB ${minFare.toLocaleString("en-US")}` : "No minimum";
}

function formatServiceLabel(service?: string): string {
  if (service === "transfer") return "Transfers";
  if (service === "hourly") return "By the hour";
  if (service === "return") return "Round trips";
  return "All rides";
}

function formatValidity(startsAt: string | null, endsAt: string | null): string {
  if (!startsAt && !endsAt) return "Ongoing";
  if (!startsAt && endsAt) return `Until ${promotionDate(endsAt)}`;
  return `${promotionDate(startsAt)} – ${promotionDate(endsAt)}`;
}

export function CampaignBody({
  title,
  code,
  discount,
  startsAt,
  endsAt,
  terms,
  content,
  minFare = 0,
  service = "any",
  firstBookingOnly = false,
  updatedAt = null,
  preview = false,
}: CampaignBodyProps) {
  const displayCode = code || "YOURCODE";
  const blocks = parsePromotionBody(content.body);
  const hasSafeCover = Boolean(content.image && isSafePromotionImageUrl(content.image));

  return (
    <article className="bg-white text-ink">
      {preview && (
        <div
          data-testid="preview-promotions-header"
          className="flex items-center justify-between border-b border-[#DEE2E4] bg-white px-4 py-3 text-ink"
        >
          <span className="inline-flex items-center gap-2 text-brand">
            <WaydidiLogo className="h-[24px] w-[64px]" />
            <span className="text-[11px] font-semibold text-[#6B7280]">Promotions</span>
          </span>
          <span className="flex items-center gap-2.5 text-[#3D4245]" aria-hidden="true">
            <Search size={15} />
            <Menu size={16} />
          </span>
        </div>
      )}

      <div className={preview ? "space-y-6 px-4 py-5" : "space-y-8 pb-12 pt-4"}>
        {/* Left-aligned LMWN Editorial Header */}
        <header>
          <h1
            className={`font-home font-extrabold leading-tight tracking-[-.02em] text-[#3D4245] ${
              preview ? "text-[23px]" : "text-[30px] sm:text-[36px]"
            }`}
          >
            {title || "Your next ride. A better deal."}
          </h1>
          <p className="mt-2.5 text-[13.5px] font-medium tabular-nums text-[#6B7280]">
            Valid: {formatValidity(startsAt, endsAt)}
            {updatedAt ? ` · Updated ${promotionDate(updatedAt)}` : ""}
          </p>
          {content.excerpt && (
            <p className="mt-4 text-[15.5px] leading-relaxed text-[#3D4245]">
              {content.excerpt}
            </p>
          )}
        </header>

        {/* Optional rounded cover picture */}
        {hasSafeCover && (
          <figure className="overflow-hidden rounded-2xl border border-slate-100 bg-[#FAFBFC]">
            {/* eslint-disable-next-line @next/next/no-img-element -- dynamic uploaded campaign artwork from /api/promotion-images */}
            <img
              src={content.image}
              alt={content.imageAlt || title || "Promotion artwork"}
              className="mx-auto max-h-[460px] w-full object-cover"
            />
          </figure>
        )}

        {/* Compact LMWN-style single-row orange-header offer summary table */}
        <section aria-label="Promotion code">
          {!preview && (
            <div className="hidden overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-brand text-ink">
                  <tr>
                    <th className="px-4 py-3.5 font-bold">Code</th>
                    <th className="px-4 py-3.5 font-bold">Discount</th>
                    <th className="px-4 py-3.5 font-bold">Minimum fare</th>
                    <th className="px-4 py-3.5 font-bold">Service</th>
                    <th className="px-4 py-3.5 font-bold">Validity</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-[#FFF9F2]">
                    <td className="px-4 py-4 align-middle">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-base font-extrabold tracking-wider text-[#21140a]">
                          {displayCode}
                        </span>
                        <CopyCodeButton code={displayCode} size="sm" preview={preview} />
                      </div>
                    </td>
                    <td className="px-4 py-4 align-middle font-bold tabular-nums text-brand-deep">
                      {discount}
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 align-middle tabular-nums text-[#3D4245]">
                      {formatMinFare(minFare)}
                    </td>
                    <td className="px-4 py-4 align-middle">
                      <div className="flex flex-wrap gap-1.5">
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-[#3D4245] ring-1 ring-[#E5E7EB]">
                          {formatServiceLabel(service)}
                        </span>
                        {firstBookingOnly && (
                          <span className="rounded-full bg-[#FFF0DF] px-2.5 py-0.5 text-xs font-semibold text-brand-deep">
                            New users
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 align-middle text-xs tabular-nums text-[#4B5563]">
                      {formatValidity(startsAt, endsAt)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Stacked summary card for mobile & live phone preview */}
          <div
            className={`overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-[#FFF9F2] ${
              preview ? "block" : "md:hidden"
            }`}
          >
            <div className="flex items-center justify-between gap-2 bg-brand px-4 py-2.5 text-ink">
              <span className="font-mono text-sm font-extrabold tracking-wider">
                {displayCode}
              </span>
              <span className="text-right text-xs font-bold tabular-nums">
                {discount}
              </span>
            </div>
            <div className="p-4">
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[#6B7280]">Minimum fare</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-[#3D4245]">
                    {formatMinFare(minFare)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#6B7280]">Service</dt>
                  <dd className="mt-0.5 font-semibold text-[#3D4245]">
                    {formatServiceLabel(service)}
                    {firstBookingOnly ? " · New users" : ""}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[#6B7280]">Validity</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-[#3D4245]">
                    {formatValidity(startsAt, endsAt)}
                  </dd>
                </div>
              </dl>
              <div className="mt-3.5">
                <CopyCodeButton
                  code={displayCode}
                  size="sm"
                  preview={preview}
                  className="w-full"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 flex justify-center">
            {preview ? (
              <span className="inline-flex min-h-11 items-center justify-center rounded-full bg-brand px-8 py-2.5 text-sm font-bold text-ink">
                Book your ride
              </span>
            ) : (
              <Link
                href={`/?promo=${encodeURIComponent(code)}`}
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-brand px-9 py-3 text-[15.5px] font-bold text-ink shadow-xs transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
              >
                Book your ride
              </Link>
            )}
          </div>
        </section>

        {/* Composable Story & Inline Picture Blocks (pure React JSX rendering) */}
        {blocks.length > 0 && (
          <div className="space-y-5">
            {blocks.map((block, index) => {
              switch (block.type) {
                case "heading":
                  return (
                    <h2
                      key={index}
                      className={`border-l-[6px] border-brand pl-[18px] pt-0.5 font-home font-bold leading-snug tracking-[-.015em] text-[#3D4245] ${
                        preview ? "text-[18px]" : "text-[22px] sm:text-[26px]"
                      }`}
                    >
                      {block.text}
                    </h2>
                  );
                case "paragraph":
                  return (
                    <p
                      key={index}
                      className="whitespace-pre-line text-[15.5px] leading-relaxed text-[#3D4245]"
                    >
                      <RichText text={block.text} />
                    </p>
                  );
                case "image":
                  if (!isSafePromotionImageUrl(block.src)) return null;
                  return (
                    <figure
                      key={index}
                      className="overflow-hidden rounded-2xl border border-slate-100 bg-white"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- allowlisted uploaded promotion image from /api/promotion-images */}
                      <img
                        src={block.src}
                        alt={block.alt || title || "Campaign picture"}
                        className="max-h-[520px] w-full object-cover"
                      />
                      {block.caption && (
                        <figcaption className="border-t border-slate-100 bg-[#FAFBFC] px-4 py-2.5 text-center text-xs text-[#6B7280]">
                          {block.caption}
                        </figcaption>
                      )}
                    </figure>
                  );
                case "list":
                  return (
                    <ul
                      key={index}
                      className="list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-[#3D4245]"
                    >
                      {block.items.map((item, itemIdx) => (
                        <li key={itemIdx}>
                          <RichText text={item} />
                        </li>
                      ))}
                    </ul>
                  );
                case "steps":
                  return (
                    <ol
                      key={index}
                      className="list-decimal space-y-2.5 pl-5 text-[15px] leading-relaxed text-[#3D4245]"
                    >
                      {block.items.map((item, itemIdx) => (
                        <li key={itemIdx}>
                          <RichText text={item} />
                        </li>
                      ))}
                    </ol>
                  );
                case "faq":
                  return (
                    <div
                      key={index}
                      className="space-y-5 rounded-[16px] bg-[#F5F7FA] p-5 sm:p-7"
                    >
                      {block.items.map((item, itemIdx) => (
                        <div key={itemIdx}>
                          <h3 className="text-[16px] font-bold leading-snug text-[#3D4245]">
                            {item.q}
                          </h3>
                          {item.a && (
                            <p className="mt-1.5 whitespace-pre-line text-[14.5px] leading-relaxed text-[#4B5563]">
                              <RichText text={item.a} />
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  );
              }
            })}
          </div>
        )}

        {/* Terms and conditions card */}
        <section
          aria-labelledby="promotion-terms-heading"
          className="rounded-[16px] bg-[#F5F7FA] p-5 sm:p-7"
        >
          <h2
            id="promotion-terms-heading"
            className="text-[16.5px] font-bold text-[#3D4245]"
          >
            Terms and conditions
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-[#4B5563]">
            {terms.map((term, index) => (
              <li key={index}>{term}</li>
            ))}
          </ul>
        </section>

        <p className="pb-2 text-center text-xs text-[#6B7280]">
          Waydidi · Private transfers and drivers in Thailand
        </p>
      </div>
    </article>
  );
}
