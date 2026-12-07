import type { Metadata } from "next";
import { ChevronDown, Clock3, Gift, PlaneLanding, ShieldCheck, Sparkles } from "lucide-react";
import { GiftCardStudio } from "@/components/ecosystem/gift-card-studio";
import { PublicFooter } from "@/components/public-footer";
import { JsonLd, breadcrumbSchema, faqSchema } from "@/components/seo";
import { GIFT_CARD_DENOMINATIONS, GIFT_CARD_VALIDITY_DAYS } from "@/lib/modules/gift-cards";
import { SITE_URL } from "@/lib/public-content";

const URL_PATH = "/gift-cards";

export const metadata: Metadata = {
  title: "Waydidi Ride Gift Cards | Give Private Transfers Across Thailand",
  description:
    "Send a Waydidi digital Ride Gift Card (฿1,000, ฿2,500, ฿5,000, ฿10,000, or corporate bulk vouchers) for private airport pickups, intercity transfers, and hourly chauffeurs across Thailand.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
};

const HOW_IT_WORKS = [
  {
    step: "1",
    title: "Choose an amount & personalize",
    body: "Select ฿1,000, ฿2,500, ฿5,000, or ฿10,000 THB, add your recipient’s details, and write a personal note for their Thailand trip.",
  },
  {
    step: "2",
    title: "Receive a unique WDG voucher code",
    body: "Our server generates a cryptographically random WDG-XXXX-XXXX-XXXX voucher code and sends instant card or PromptPay settlement instructions.",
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
    a: "Yes. Remaining THB balance stays linked to the voucher code until fully redeemed or expired, and any fare above the voucher balance can be paid by card or PromptPay.",
  },
  {
    q: "Does checking a gift card balance show who bought it?",
    a: "No. Our balance checker only displays card status, remaining THB balance, and expiry date — never purchaser or recipient names, email addresses, or personal messages.",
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
    <main className="font-home bg-[#F4F6FA] text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(GIFT_FAQ)]} />

      {/* Warm Premium Hero */}
      <section className="relative overflow-hidden bg-[#1A130D] text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_78%_20%,rgba(255,152,36,0.34),transparent_50%),radial-gradient(circle_at_15%_90%,rgba(201,100,0,0.24),transparent_45%)]"
        />
        <div className="relative z-10 mx-auto max-w-[1160px] px-5 py-14 sm:px-6 sm:py-18 lg:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-2 rounded-full border border-[#FFE1A8]/30 bg-brand/20 px-3.5 py-1 text-[12px] font-bold uppercase tracking-wider text-[#FFE1A8]">
                <Gift size={14} aria-hidden="true" />
                Waydidi Ride Gift Cards
              </p>
              <h1 className="mt-4 text-[32px] font-bold leading-[1.12] tracking-[-.025em] sm:text-[46px]">
                Gift a calm, private arrival anywhere in Thailand.
              </h1>
              <p className="mt-3.5 text-[16px] leading-7 text-white/85">
                Perfect for honeymoons in Phuket, family holidays in Hua Hin, visiting parents at Suvarnabhumi Airport,
                or corporate client appreciation. Instant digital delivery in THB.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a
                href="#check-balance"
                className="inline-flex min-h-[46px] items-center justify-center rounded-full border border-white/25 bg-white/10 px-6 text-[14.5px] font-semibold text-white transition hover:bg-white/20"
              >
                Check card balance
              </a>
            </div>
          </div>

          <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px] font-semibold text-white/80">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles size={15} className="text-[#FFB55A]" aria-hidden="true" />
              ฿1,000 · ฿2,500 · ฿5,000 · ฿10,000 THB
            </span>
            <span className="inline-flex items-center gap-1.5">
              <PlaneLanding size={15} className="text-[#FFB55A]" aria-hidden="true" />
              Valid across all Thai airports &amp; resorts
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock3 size={15} className="text-[#FFB55A]" aria-hidden="true" />
              12-month validity
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={15} className="text-[#FFB55A]" aria-hidden="true" />
              Privacy-safe balance check
            </span>
          </div>
        </div>
      </section>

      {/* Interactive Studio: Live Gold Card Preview + Order + Balance Lookup */}
      <section className="mx-auto max-w-[1160px] px-5 py-12 sm:px-6 sm:py-16 lg:px-8">
        <GiftCardStudio denominations={denominationProps} />
      </section>

      {/* How Gifting Works */}
      <section className="bg-white py-14 sm:py-18">
        <div className="mx-auto max-w-[1160px] px-5 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-bold uppercase tracking-wider text-brand-deep">Simple gifting</p>
            <h2 className="mt-2 text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[32px]">
              How Waydidi Ride Gift Cards work
            </h2>
          </div>

          <ol className="mt-7 grid gap-5 md:grid-cols-3">
            {HOW_IT_WORKS.map((item) => (
              <li key={item.step} className="rounded-[22px] border border-[#E5E9F0] bg-[#F8FAFC] p-6">
                <span className="inline-grid size-9 place-items-center rounded-full bg-brand text-[15px] font-extrabold text-ink">
                  {item.step}
                </span>
                <h3 className="mt-4 text-[18px] font-bold text-[#15161C]">{item.title}</h3>
                <p className="mt-2 text-[14.5px] leading-6 text-[#4B5563]">{item.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-14">
        <div className="mx-auto max-w-[820px] px-5 sm:px-6 lg:px-8">
          <h2 className="text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[30px]">
            Gift card questions
          </h2>
          <div className="mt-5 divide-y divide-[#E4E8F0] rounded-[20px] bg-white px-5 sm:px-7">
            {GIFT_FAQ.map((item) => (
              <details key={item.q} className="group py-4">
                <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-bold text-[#15161C]">
                  {item.q}
                  <ChevronDown size={20} className="shrink-0 text-slate-500 transition group-open:rotate-180" />
                </summary>
                <p className="pb-1 pt-2 text-[15px] leading-7 text-[#4B5563]">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
