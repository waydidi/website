import Link from "next/link";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { OpenWebsiteChat } from "@/components/website-chat";
import type { PublicPage } from "@/lib/public-content";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, marketingPageSchemas } from "@/components/seo";

export function MarketingPage({
  page,
  hideHero = false,
}: {
  page: PublicPage;
  hideHero?: boolean;
}) {
  const Wrapper = hideHero ? "div" : "main";

  return (
    <Wrapper className="font-home bg-white text-[#15161C]">
      <JsonLd data={marketingPageSchemas(page)} />

      {!hideHero && (
        <section className="border-b border-black/[0.06] bg-canvas py-12 sm:py-16">
          <div className="mx-auto max-w-[1120px] px-5">
            <Breadcrumbs
              crumbs={[
                { name: "Home", path: "/" },
                { name: page.eyebrow, path: `/${page.slug}` },
              ]}
              className="mb-4 text-[13px] text-[#5B616E]"
            />
            <div className="max-w-3xl">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                {page.eyebrow}
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                {page.title}
              </h1>
              <p className="mt-4 max-w-2xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                {page.intro}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href="/#booking-search"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Book a ride <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <OpenWebsiteChat className="inline-flex min-h-tap items-center justify-center rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80">
                  Ask Waydidi
                </OpenWebsiteChat>
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="mx-auto max-w-[1120px] px-5 py-12 sm:py-14">
        <div className="grid gap-4 md:grid-cols-3">
          {page.highlights.map((item) => {
            const Icon = item.icon;
            return (
              <article
                key={item.title}
                className="rounded-2xl border border-black/[0.08] bg-white p-6 shadow-[0_1px_2px_rgba(21,22,28,0.04)]"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="size-5 shrink-0 text-brand-deep" aria-hidden="true" />
                  <p className="text-[18px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#15161C]">
                    {item.title}
                  </p>
                </div>
                <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{item.text}</p>
              </article>
            );
          })}
        </div>
      </section>

      {page.sections.length > 0 && (
        <section className="mx-auto max-w-[920px] px-5 pb-14">
          <div className="divide-y divide-black/[0.08] border-y border-black/[0.08]">
            {page.sections.map((section) => (
              <article key={section.title} className="py-7 sm:py-8">
                <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
                  {section.title}
                </h2>
                <p className="mt-3 text-[15px] leading-[1.7] text-[#4A4F5A] sm:text-[16px]">
                  {section.body}
                </p>
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="mt-4 space-y-2.5">
                    {section.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="flex items-start gap-2.5 text-[15px] leading-[1.6] text-[#15161C]"
                      >
                        <Check
                          className="mt-1 size-4 shrink-0 text-brand-deep"
                          aria-hidden="true"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {page.faq && page.faq.length > 0 && (
        <section className="border-y border-black/[0.06] bg-canvas py-12 sm:py-14">
          <div className="mx-auto max-w-[920px] px-5">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Common questions
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Frequently asked questions
            </h2>
            <div className="mt-6 space-y-3">
              {page.faq.map((item) => (
                <details
                  key={item.q}
                  className="group rounded-2xl border border-black/[0.08] bg-white px-5 py-1"
                >
                  <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 py-3 text-[16px] font-semibold leading-[1.4] text-[#15161C] [&::-webkit-details-marker]:hidden">
                    <span>{item.q}</span>
                    <ChevronDown
                      className="size-4 shrink-0 text-[#5B616E] transition-transform duration-200 group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="border-t border-black/[0.06] pb-4 pt-3 text-[15px] leading-[1.65] text-[#4A4F5A]">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="mx-auto max-w-[1120px] px-5 py-12 sm:py-14">
        <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-brand/25 bg-brand-wash px-6 py-8 sm:flex-row sm:items-center sm:px-8">
          <div className="max-w-xl">
            <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
              Ready when your route is.
            </h2>
            <p className="mt-2 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Enter your pickup, destination, and travel time to check upfront fixed vehicle fares.
            </p>
          </div>
          <Link
            href={hideHero ? "#booking-search" : "/#booking-search"}
            className="inline-flex min-h-tap shrink-0 items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
          >
            Search vehicles <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      <PublicFooter />
    </Wrapper>
  );
}
