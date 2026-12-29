import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CalendarRange,
  ChevronDown,
  FileSpreadsheet,
  Headphones,
  Leaf,
  Lock,
  ReceiptText,
  SlidersHorizontal,
  UserCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
import { SITE_URL } from "@/lib/public-content";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";
import { CorporatePortalForm } from "./corporate-portal-form";

const URL_PATH = "/corporate";

export const metadata: Metadata = {
  title: "Waydidi for Business: Corporate Accounts & VAT | Waydidi",
  description:
    "Corporate private transfers in Thailand with consolidated monthly 7% Thai VAT invoices, Net 30 billing, delegated bookings, and EV/Hybrid options.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Waydidi for Business: Corporate Accounts & VAT | Waydidi",
    description:
      "Consolidated monthly Thai 7% VAT billing, delegated EA bookings with hidden passenger fares, and priority EV/Hybrid fleets across Thailand.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const CORPORATE_STATS = [
  { value: "7% VAT", label: "Consolidated monthly Thai Tax Invoices (ภ.พ. 20)" },
  { value: "Net 30", label: "Approved corporate credit terms in THB" },
  { value: `${AIRPORT_FREE_WAIT_MINUTES} min`, label: "Flight-tracked BKK & DMK arrival wait included" },
  { value: "EV / Hybrid", label: "Priority low-emission fleet & ESG reporting" },
];

const CORPORATE_CAPABILITIES = [
  {
    title: "Consolidated Monthly Thai VAT Invoices",
    description:
      "Replace scattered taxi receipts with one monthly consolidated Thai Tax Invoice showing your 13-digit Tax ID, branch code, pre-VAT and 7% VAT breakdown, and CSV/JSON exports.",
    Icon: ReceiptText,
  },
  {
    title: "Cost-Center & PO Tagging",
    description:
      "Attach department cost centers (such as CC-BKK-EXEC) or PO numbers on every trip so finance teams reconcile client billbacks and audits without manual matching.",
    Icon: FileSpreadsheet,
  },
  {
    title: "Executive Assistant Delegated Booking",
    description:
      "Book on behalf of executives, board directors, or visiting clients. Keep billing with the assistant while hiding fare totals on the passenger's live tracking link.",
    Icon: UserCheck,
  },
  {
    title: "Thai-Translated Driver Preferences",
    description:
      "Set cabin temperature (20°C / 23°C / 25°C), quiet-ride mode, cold water, USB-C charger, and arrival name sign, sent automatically in clear Thai to your assigned driver.",
    Icon: SlidersHorizontal,
  },
  {
    title: "Dedicated Account Manager & 24/7 Desk",
    description:
      "Priority WhatsApp and LINE operations desk covering Bangkok CBD, Suvarnabhumi (BKK), Don Mueang (DMK), EEC Chonburi–Rayong estates, Phuket, and Chiang Mai.",
    Icon: Headphones,
  },
  {
    title: "EV / Hybrid Priority & ESG Reporting",
    description:
      "Request EV or Hybrid vehicles per trip or account-wide (BYD, Camry Hybrid, Alphard Hybrid) and receive monthly low-emission ride share figures.",
    Icon: Leaf,
  },
];

const CLIENT_SEGMENTS = [
  {
    badge: "Bangkok CBD",
    title: "Silom, Sathorn, Wireless & Asoke Offices",
    points: [
      "Daily airport Meet & Greet for visiting executives at BKK Gate 3 and DMK",
      "Multi-stop hourly drivers for investor and client roadshows",
      "Fixed upfront fares with no surge pricing during rain or rush hour",
    ],
  },
  {
    badge: "Diplomatic Missions",
    title: "Embassies, Consulates & International Agencies",
    points: [
      "Vetted drivers with verified Thai licensing and commercial insurance",
      "Delegated passenger privacy with fare hidden on tracking links",
      "Protocol arrival name signs and multi-vehicle convoy support",
    ],
  },
  {
    badge: "Regional HQs",
    title: "EEC Industrial Estates & Cross-Province Operations",
    points: [
      "Fixed-fare transfers to Amata City, Laem Chabang, and Map Ta Phut",
      "Intercity coverage across Phuket, Chiang Mai, Hua Hin, and Pattaya",
      "One consolidated THB monthly invoice across all Thailand branches",
    ],
  },
];

// Illustrative monthly statement format grounded in live Thailand D1 THB fares.
const SAMPLE_STATEMENT_ROWS = [
  {
    date: "2026-12-03",
    ref: "WD-89412",
    passenger: "Dr. Ananya S. (EA Booked)",
    costCenter: "CC-BKK-EXEC",
    route: "BKK Airport → Park Hyatt Wireless Rd (Comfort Sedan)",
    ev: true,
    preVat: "747.66",
    vat7: "52.34",
    total: "800.00",
  },
  {
    date: "2026-12-07",
    ref: "WD-89548",
    passenger: "M. Takahashi (VIP Guest)",
    costCenter: "PO-2026-412",
    route: "Sathorn Square → Laem Chabang EEC (Comfort SUV)",
    ev: true,
    preVat: "2,242.99",
    vat7: "157.01",
    total: "2,400.00",
  },
  {
    date: "2026-12-12",
    ref: "WD-89703",
    passenger: "Board Roadshow (Toyota Alphard)",
    costCenter: "CC-IR-Q4",
    route: "6h Bangkok Chauffeur · Toyota Alphard (900 THB/hr)",
    ev: false,
    preVat: "5,046.73",
    vat7: "353.27",
    total: "5,400.00",
  },
];

const CORPORATE_FAQ = [
  {
    q: "How do consolidated monthly Thai VAT invoices work?",
    a: "Every confirmed corporate ride during the calendar month is compiled into one full Thai Tax Invoice (ใบกำกับภาษีเต็มรูป) showing your legal company name, 13-digit Tax ID, branch number, Cost Center / PO tags, pre-VAT subtotal, and 7% VAT. We deliver PDF and formula-safe CSV exports by the 3rd business day of the following month.",
  },
  {
    q: "Can our Executive Assistants book rides without showing prices to guests?",
    a: "Yes. Book through your Corporate Account or our WhatsApp concierge (or include guest contact details in the booking Notes box), and our dispatch team can hide fare totals on the guest tracking link. The passenger sees live driver ETA, plate number, and airport gate, while fare totals and tax invoices stay with your booker and finance team.",
  },
  {
    q: "Can we prioritize EV and Hybrid vehicles for corporate ESG goals?",
    a: "Yes. Bookers can select 'EV / Hybrid Vehicle Preferred' on any ride or request an account-level dispatch preference. Monthly invoice exports include EV/Hybrid ride counts and percentage share.",
  },
  {
    q: "Is there a minimum monthly spend or onboarding fee?",
    a: "No onboarding fee and no mandatory monthly retainer. Corporate Net 30 billing is available for registered Thai entities, embassies, and regional offices running 10 or more rides per month; smaller teams can book immediately with Thai bank transfer / PromptPay, Wise, or Revolut plus monthly VAT summaries.",
  },
];

export default function CorporatePage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Waydidi for Business", path: URL_PATH },
  ];

  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Waydidi for Business — Corporate Chauffeur & Monthly VAT Billing",
    provider: { "@type": "Organization", name: "Waydidi", url: SITE_URL },
    areaServed: "Thailand",
    serviceType: "Corporate ground transportation and executive chauffeur service",
    url: `${SITE_URL}${URL_PATH}`,
  };

  return (
    <main className="font-home overflow-x-clip bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(CORPORATE_FAQ), serviceSchema]} />

      {/* 1. Split Light/Canvas Hero with Real Executive Photography */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Waydidi for Business · Thailand
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Corporate chauffeurs and consolidated Thai VAT billing
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Built for Bangkok CBD headquarters, diplomatic missions, and regional operations
                teams. Delegate executive bookings, tag trips with Cost Centers, prioritize
                EV/Hybrid vehicles, and settle one monthly Thai 7% VAT invoice.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#apply-corporate"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Open a corporate account
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <a
                  href="#billing-preview"
                  className="inline-flex min-h-tap items-center justify-center rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  Monthly VAT format
                </a>
              </div>

              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[13.5px] font-medium text-[#4A4F5A]">
                <span className="inline-flex items-center gap-1.5">
                  <BadgeCheck className="size-4 text-brand-deep" aria-hidden="true" />
                  Silom · Sathorn · Wireless Rd
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="size-4 text-brand-deep" aria-hidden="true" />
                  Fare hidden on guest links
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Leaf className="size-4 text-success" aria-hidden="true" />
                  EV / Hybrid ride tracking
                </span>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="relative aspect-[16/10] w-full">
                <Image
                  src="/hero-hourly.webp"
                  alt="Waydidi chauffeur welcoming executive guests into a private Toyota Alphard"
                  fill
                  priority
                  unoptimized
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  className="object-cover object-right"
                />
              </div>
              <div className="grid grid-cols-2 divide-x divide-black/[0.08] border-t border-black/[0.08] p-4">
                <div className="pr-3">
                  <p className="text-[12px] font-medium text-[#5B616E]">Executive fleet</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    Comfort Sedan &amp; Alphard
                  </p>
                </div>
                <div className="pl-4">
                  <p className="text-[12px] font-medium text-[#5B616E]">Accounting exports</p>
                  <p className="mt-0.5 text-[15px] font-semibold text-[#15161C]">
                    7% VAT PDF + Excel CSV
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Key Facts Strip */}
      <section aria-label="Corporate account highlights" className="border-b border-black/[0.06] bg-white">
        <div className="mx-auto grid max-w-[1160px] grid-cols-2 gap-x-6 gap-y-4 px-5 py-5 lg:grid-cols-4 lg:divide-x lg:divide-black/[0.08] lg:px-8">
          {CORPORATE_STATS.map((stat, idx) => (
            <div key={stat.label} className={idx > 0 ? "lg:pl-6" : undefined}>
              <p className="text-[19px] font-semibold text-[#15161C]">{stat.value}</p>
              <p className="mt-0.5 text-[13px] leading-[1.45] text-[#4A4F5A]">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Corporate Capabilities Grid */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Finance &amp; executive assistant controls
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Everything your Thailand corporate travel desk needs
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              From a single Suvarnabhumi executive pickup to 200 monthly regional rides, Waydidi
              combines licensed Thai drivers with clean corporate accounting controls.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CORPORATE_CAPABILITIES.map(({ title, description, Icon }) => (
              <article
                key={title}
                className="rounded-2xl border border-black/[0.08] bg-canvas p-5"
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                  <h3 className="text-[17px] font-semibold leading-[1.3] text-[#15161C]">
                    {title}
                  </h3>
                </div>
                <p className="mt-2.5 text-[14px] leading-[1.6] text-[#4A4F5A]">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Business Corridors + Executive Vehicle Pairings */}
      <section className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Thailand business corridors
              </p>
              <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
                Bangkok CBD, diplomatic missions, and regional operations
              </h2>
            </div>
            <Link
              href="/events"
              className="inline-flex min-h-tap items-center gap-2 rounded-full border border-black/15 bg-white px-5 text-[14px] font-semibold text-[#15161C] transition hover:border-brand"
            >
              <CalendarRange className="size-4 text-brand-deep" aria-hidden="true" />
              Need event fleets?
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-7 grid gap-5 lg:grid-cols-3">
            {CLIENT_SEGMENTS.map((segment) => (
              <div
                key={segment.badge}
                className="rounded-2xl border border-black/[0.08] bg-white p-6"
              >
                <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
                  {segment.badge}
                </p>
                <h3 className="mt-2 text-[18px] font-semibold leading-[1.3] text-[#15161C]">
                  {segment.title}
                </h3>
                <ul className="mt-3.5 space-y-2 text-[14px] leading-[1.55] text-[#4A4F5A]">
                  {segment.points.map((point) => (
                    <li key={point} className="flex items-start gap-2">
                      <BadgeCheck
                        className="mt-0.5 size-4 shrink-0 text-success"
                        aria-hidden="true"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="flex items-center gap-5 rounded-2xl border border-black/[0.08] bg-white p-5">
              <Image
                src="/vehicle-comfort-sedan.webp"
                alt="Waydidi Comfort Sedan executive sedan"
                width={180}
                height={100}
                unoptimized
                className="h-20 w-32 shrink-0 object-contain"
              />
              <div>
                <h3 className="text-[17px] font-semibold text-[#15161C]">Comfort Sedan</h3>
                <p className="mt-1 text-[13.5px] leading-[1.5] text-[#4A4F5A]">
                  Up to 3 passengers and 2 large suitcases. BKK Airport to central Bangkok from
                  ฿800 fixed.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-5 rounded-2xl border border-black/[0.08] bg-white p-5">
              <Image
                src="/vehicle-luxury-minivan.webp"
                alt="Waydidi Toyota Alphard executive minivan"
                width={180}
                height={100}
                unoptimized
                className="h-20 w-32 shrink-0 object-contain"
              />
              <div>
                <h3 className="text-[17px] font-semibold text-[#15161C]">
                  Toyota Alphard (Luxury Minivan)
                </h3>
                <p className="mt-1 text-[13.5px] leading-[1.5] text-[#4A4F5A]">
                  Up to 4 passengers and 4 large bags with captain chairs. Hourly Bangkok charter at
                  ฿900/hr (4h min).
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Illustrative Monthly Thai VAT Statement Format */}
      <section id="billing-preview" className="scroll-mt-24 py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="rounded-2xl border border-black/[0.08] bg-white p-5 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                  Illustrative monthly billing format
                </p>
                <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
                  Example consolidated Thai VAT statement
                </h2>
                <p className="mt-2 max-w-2xl text-[14.5px] leading-[1.6] text-[#4A4F5A]">
                  Illustrative example using live Thailand reference fares (Comfort Sedan BKK→Wireless
                  Rd ฿800; Comfort SUV Bangkok→Laem Chabang ฿2,400; 6h Alphard charter at
                  ฿900/hr). Includes Cost Center / PO reference, ESG tag, and exact 7% Thai VAT
                  split.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3.5 py-1.5 text-[12.5px] font-semibold text-success">
                <FileSpreadsheet className="size-4" aria-hidden="true" />
                SAP · Xero · PeakAccount CSV
              </span>
            </div>

            {/* Mobile stacked cards */}
            <div className="mt-6 grid gap-3 md:hidden">
              {SAMPLE_STATEMENT_ROWS.map((row) => (
                <div
                  key={row.ref}
                  className="rounded-xl border border-black/[0.08] bg-canvas p-4 text-[13.5px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#15161C]">
                      {row.date} · <span className="font-mono text-[12px] text-[#5B616E]">{row.ref}</span>
                    </span>
                    <span className="rounded-md bg-brand-soft px-2 py-0.5 font-mono text-[11.5px] font-semibold text-brand-deep">
                      {row.costCenter}
                    </span>
                  </div>
                  <p className="mt-2 font-semibold text-[#15161C]">{row.passenger}</p>
                  <p className="text-[13px] text-[#4A4F5A]">{row.route}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.08] pt-2.5">
                    {row.ev ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-success">
                        <Leaf className="size-3" aria-hidden="true" />
                        EV / Hybrid
                      </span>
                    ) : (
                      <span className="text-[12px] text-[#5B616E]">Executive ICE</span>
                    )}
                    <span className="font-mono text-[12.5px] text-[#4A4F5A]">
                      VAT ฿{row.vat7} · <strong className="text-[14px] text-[#15161C]">฿{row.total}</strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="mt-6 hidden overflow-x-auto rounded-xl border border-black/[0.08] md:block">
              <table className="w-full min-w-[740px] border-collapse text-left text-[13.5px]">
                <thead>
                  <tr className="border-b border-black/[0.08] bg-canvas text-[11.5px] font-semibold uppercase tracking-wider text-[#5B616E]">
                    <th className="px-4 py-3">Date &amp; Ref</th>
                    <th className="px-4 py-3">Passenger / Route</th>
                    <th className="px-4 py-3">Cost Center</th>
                    <th className="px-4 py-3">ESG Fleet</th>
                    <th className="px-4 py-3 text-right">Pre-VAT (฿)</th>
                    <th className="px-4 py-3 text-right">VAT 7% (฿)</th>
                    <th className="px-4 py-3 text-right">Total (฿)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {SAMPLE_STATEMENT_ROWS.map((row) => (
                    <tr key={row.ref} className="hover:bg-canvas/50">
                      <td className="px-4 py-3.5 align-top">
                        <span className="block font-semibold text-[#15161C]">{row.date}</span>
                        <span className="font-mono text-[12px] text-[#5B616E]">{row.ref}</span>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span className="block font-semibold text-[#15161C]">{row.passenger}</span>
                        <span className="text-[13px] text-[#4A4F5A]">{row.route}</span>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span className="inline-flex rounded-md bg-brand-soft px-2.5 py-0.5 font-mono text-[12px] font-semibold text-brand-deep">
                          {row.costCenter}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        {row.ev ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-[12px] font-semibold text-success">
                            <Leaf className="size-3" aria-hidden="true" />
                            EV / Hybrid
                          </span>
                        ) : (
                          <span className="text-[12.5px] text-[#5B616E]">Executive ICE</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right align-top font-mono text-[#4A4F5A]">
                        {row.preVat}
                      </td>
                      <td className="px-4 py-3.5 text-right align-top font-mono text-[#4A4F5A]">
                        {row.vat7}
                      </td>
                      <td className="px-4 py-3.5 text-right align-top font-mono font-semibold text-[#15161C]">
                        {row.total}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Live Corporate Onboarding Form */}
      <section id="apply-corporate" className="scroll-mt-24 border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[880px] px-5 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Corporate onboarding
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Activate your Waydidi Corporate Account
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Share your company&apos;s 13-digit Thai Tax ID and estimated ride volume. Our Bangkok
              corporate desk sets up monthly VAT invoicing and onboarding within 1 business day.
            </p>
          </div>
          <div className="mt-7">
            <CorporatePortalForm />
          </div>
        </div>
      </section>

      {/* 7. Corporate FAQ */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-[880px] px-5 lg:px-8">
          <h2 className="text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
            Corporate billing and account questions
          </h2>
          <div className="mt-6 space-y-3">
            {CORPORATE_FAQ.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-black/[0.08] bg-white px-5 py-1"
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

      {/* 8. Bottom Cross-Link CTA */}
      <section className="pb-14">
        <div className="mx-auto max-w-[1160px] px-5 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-[#15161C] p-7 text-white sm:flex-row sm:items-center sm:p-9">
            <div className="max-w-xl">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-[#FFB55A]">
                Conferences · Roadshows · Weddings
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-white sm:text-[28px]">
                Coordinating 5 to 100+ vehicles for a Thailand event?
              </h2>
              <p className="mt-2 text-[15px] leading-[1.6] text-white/80">
                Use our Event Fleet Builder for QSNCC, BITEC, IMPACT, and destination resort
                convoys with dedicated staging leads.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/events"
                className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
              >
                Explore event fleets
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/"
                className="inline-flex min-h-tap items-center justify-center rounded-full border border-white/25 px-5 py-3 text-[14.5px] font-semibold text-white transition hover:bg-white/10"
              >
                Book single ride
              </Link>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
