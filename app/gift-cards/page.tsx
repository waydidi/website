import type { Metadata } from "next";
import Image from "next/image";
import { ArrowRight, ChevronDown, Clock3, PlaneLanding, ShieldCheck } from "lucide-react";
import { GiftCardStudio } from "@/components/ecosystem/gift-card-studio";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, breadcrumbSchema, faqSchema } from "@/components/seo";
import { GIFT_CARD_DENOMINATIONS, GIFT_CARD_VALIDITY_DAYS } from "@/lib/modules/gift-cards";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/gift-cards";

export const metadata: Metadata = {
  title: "Thailand Private Transfer Gift Cards in THB | Waydidi",
  description:
    "Send a Waydidi digital Ride Gift Card in THB for private airport pickups, intercity transfers, and hourly chauffeurs across Thailand. Valid 12 months.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const HOW_IT_WORKS = [
  {
    step: "1",
    title: "Choose an amount & personalize",
    body: "Select ฿1,000, ฿2,500, ฿5,000, or ฿10,000 THB, add your recipient's details, and write a personal note for their Thailand trip.",
  },
  {
    step: "2",
    title: "Receive a unique WDG voucher code",
    body: "Our server generates a cryptographically random WDG-XXXX-XXXX-XXXX voucher code and sends Thai bank transfer / PromptPay, Wise, or Revolut settlement instructions.",
  },
  {
    step: "3",
    title: "Redeem on any Thailand route",
    body: "Once active, your recipient applies the voucher credit toward airport pickups, beach resort transfers, or hourly private drivers across all 77 provinces.",
  },
] as const;

const GIFT_FAQ = [
  {
    q: "How long is a Waydidi Ride Gift Card valid?",
    a: `Every Waydidi Ride Gift Card is valid for ${GIFT_CARD_VALIDITY_DAYS} days (12 months) from the date of issue.`,
  },
  {
    q: "Which services can the gift card be used for?",
    a: "Recipients can apply their THB balance toward Suvarnabhumi (BKK), Don Mueang (DMK), Phuket (HKT), Samui (USM), Krabi (KBV), or Chiang Mai (CNX) airport transfers, city-to-city rides, and hourly private drivers.",
  },
  {
    q: "Can a gift card cover part of a larger transfer or multiple smaller rides?",
    a: "Yes. Remaining THB balance stays linked to the voucher code until fully redeemed or expired, and any fare above the voucher balance can be paid by Thai bank transfer / PromptPay, Wise, or Revolut.",
  },
  {
    q: "Does checking a gift card balance show who bought it?",
    a: "No. Our balance checker only displays card status, remaining THB balance, and expiry date, never purchaser or recipient names, email addresses, or personal messages.",
  },
];

export default function GiftCardsPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Ride Gift Cards", path: URL_PATH },
  ];

  const denominationProps = GIFT_CARD_DENOMINATIONS.map((d) => ({
    amountThb: d.amountThb,
    label: d.label,
    tagline: d.tagline,
    idealFor: d.idealFor,
  }));

  return (
    <main className="font-home overflow-x-clip bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(GIFT_FAQ)]} />

      {/* Split Light/Canvas Hero with Real Phuket Photography */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Waydidi Ride Gift Cards
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Gift a calm, private arrival anywhere in Thailand
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Ideal for honeymoons in Phuket, family holidays in Hua Hin, visiting parents at
                Suvarnabhumi Airport, or corporate client appreciation. Instant digital voucher
                delivery in THB.
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#gift-studio"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Choose an amount
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <a
                  href="#check-balance"
                  className="inline-flex min-h-tap items-center justify-center rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  Check card balance
                </a>
              </div>

              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13.5px] font-medium text-[#4A4F5A]">
                <span className="inline-flex items-center gap-1.5">
                  <PlaneLanding className="size-4 text-brand-deep" aria-hidden="true" />
                  All Thai airports &amp; resorts
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock3 className="size-4 text-brand-deep" aria-hidden="true" />
                  12-month validity
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="size-4 text-success" aria-hidden="true" />
                  Privacy-safe balance check
                </span>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/10] w-full">
                <Image
                  src="/destinations/phuket.webp"
                  alt="Phuket coastline destination served by Waydidi private airport transfers"
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover"
                />
              </div>
              <div className="grid grid-cols-2 divide-x divide-black/[0.08] border-t border-black/[0.08] p-4">
                <div className="pr-3">
                  <p className="text-[12px] font-medium text-[#5B616E]">Amounts in THB</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    ฿1,000 – ฿10,000
                  </p>
                </div>
                <div className="pl-4">
                  <p className="text-[12px] font-medium text-[#5B616E]">Settlement</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    PromptPay · Wise · Revolut
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Studio: Live Gift Card Preview + Order + Balance Lookup */}
      <section id="gift-studio" className="scroll-mt-24 bg-white py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <GiftCardStudio denominations={denominationProps} />
        </div>
      </section>

      {/* How Gifting Works */}
      <section className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Simple gifting
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              How Waydidi Ride Gift Cards work
            </h2>
          </div>

          <ol className="mt-7 grid gap-4 md:grid-cols-3">
            {HOW_IT_WORKS.map((item) => (
              <li
                key={item.step}
                className="rounded-2xl border border-black/[0.08] bg-white p-6"
              >
                <span className="inline-flex size-7 items-center justify-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-deep">
                  {item.step}
                </span>
                <h3 className="mt-4 text-[18px] font-semibold leading-[1.3] text-[#15161C]">
                  {item.title}
                </h3>
                <p className="mt-2 text-[14.5px] leading-[1.6] text-[#4A4F5A]">{item.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[880px] px-5 lg:px-8">
          <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
            Gift card questions
          </h2>
          <div className="mt-6 space-y-3">
            {GIFT_FAQ.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-black/[0.08] bg-canvas px-5 py-1"
              >
                <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 py-3 text-[15.5px] font-semibold text-[#15161C] [&::-webkit-details-marker]:hidden">
                  <span>{item.q}</span>
                  <ChevronDown
                    className="size-4 shrink-0 text-[#5B616E] transition-transform duration-200 group-open:rotate-180 group-open:text-brand-deep"
                    aria-hidden="true"
                  />
                </summary>
                <p className="border-t border-black/[0.06] pb-4 pt-3 text-[14.5px] leading-[1.65] text-[#4A4F5A]">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
