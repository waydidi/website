import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Building2,
  CalendarRange,
  ChevronDown,
  FileSpreadsheet,
  Globe2,
  Headphones,
  Leaf,
  Lock,
  ReceiptText,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
import { SITE_URL } from "@/lib/public-content";
import { CorporatePortalForm } from "./corporate-portal-form";

const URL_PATH = "/corporate";

export const metadata: Metadata = {
  title: "Waydidi for Business — Corporate Chauffeur Accounts & Monthly Thai VAT Invoices",
  description:
    "Executive corporate mobility across Bangkok CBD, Embassies, and Regional HQs in Thailand. Consolidated monthly Thai 7% VAT tax invoices, Cost-Center/PO tagging, Executive Assistant delegated booking, and EV/Hybrid ESG reporting.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Waydidi for Business — Corporate Chauffeur Accounts & Monthly Thai VAT Invoices",
    description:
      "Consolidated monthly Thai VAT billing, delegated EA bookings with hidden passenger fares, and priority EV/Hybrid fleets across Thailand.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

const CORPORATE_STATS = [
  { value: "7% VAT", label: "Consolidated monthly Thai Tax Invoices (ภ.พ. 20)" },
  { value: "Net 30", label: "Approved corporate credit terms in THB" },
  { value: "60 min", label: "Flight-tracked BKK & DMK arrival wait included" },
  { value: "EV / Hybrid", label: "Priority low-emission fleet & ESG reporting" },
];

const CORPORATE_CAPABILITIES = [
  {
    title: "Consolidated Monthly Thai VAT Invoices",
    description:
      "Eliminate scattered taxi slips. Receive one monthly consolidated Thai Tax Invoice with your 13-digit Tax ID, branch code, pre-VAT & 7% VAT breakdown, and accounting-ready CSV/JSON exports.",
    Icon: ReceiptText,
  },
  {
    title: "Cost-Center & PO Tagging",
    description:
      "Attach department cost centers (e.g. CC-BKK-EXEC) or PO numbers on every trip so finance reconciles client billbacks and audit trails effortlessly.",
    Icon: FileSpreadsheet,
  },
  {
    title: "Executive Assistant Delegated Booking",
    description:
      "Book on behalf of C-suite leaders, board directors, or VIP visitors. Keep receipts and billing with the assistant while hiding fare totals on the passenger’s live tracking link.",
    Icon: UserCheck,
  },
  {
    title: "Thai-Translated Chauffeur Preferences",
    description:
      "Set cabin temperature (20°C / 23°C / 25°C), quiet-ride mode, cold water, USB-C charger, and custom arrival board — automatically sent in clear Thai to your assigned driver.",
    Icon: Sparkles,
  },
  {
    title: "Dedicated Account Manager & 24/7 Desk",
    description:
      "Priority WhatsApp and LINE operations desk covering Bangkok CBD, Suvarnabhumi (BKK), Don Mueang (DMK), EEC Chonburi–Rayong industrial estates, Phuket, and Chiang Mai.",
    Icon: Headphones,
  },
  {
    title: "EV / Hybrid Priority & ESG Reporting",
    description:
      "Flag EV/Hybrid preferred on individual rides or company-wide policies (BYD, Camry Hybrid, Alphard Hybrid) and receive monthly low-emission ride share metrics.",
    Icon: Leaf,
  },
];

const CLIENT_SEGMENTS = [
  {
    badge: "Bangkok CBD",
    title: "Silom, Sathorn, Wireless & Asoke Offices",
    points: [
      "Daily airport Meet & Greet for visiting executives at BKK Gate 3 & DMK",
      "Multi-stop hourly chauffeurs for investor and client roadshows",
      "Zero surge pricing during rainy rush hours or major summits",
    ],
  },
  {
    badge: "Diplomatic Missions",
    title: "Embassies, Consulates & International Agencies",
    points: [
      "Discreet, vetted chauffeurs with verified Thai licensing and insurance",
      "Delegated passenger privacy with price hidden from tracking links",
      "Protocol-ready arrival name boards and multi-vehicle convoy support",
    ],
  },
  {
    badge: "Regional HQs",
    title: "EEC Industrial Estates & Cross-Province Operations",
    points: [
      "Fixed-fare executive transfers to Amata City, Laem Chabang, and Map Ta Phut",
      "Inter-city coverage across Phuket, Chiang Mai, Hua Hin, and Pattaya",
      "Single consolidated THB monthly billing across all Thailand branches",
    ],
  },
];

const SAMPLE_STATEMENT_ROWS = [
  {
    date: "2026-12-03",
    ref: "WD-89412",
    passenger: "Dr. Ananya S. (EA Booked)",
    costCenter: "CC-BKK-EXEC",
    route: "BKK Airport → Park Hyatt Wireless Rd",
    ev: true,
    preVat: "1,401.87",
    vat7: "98.13",
    total: "1,500.00",
  },
  {
    date: "2026-12-07",
    ref: "WD-89548",
    passenger: "M. Takahashi (VIP Guest)",
    costCenter: "PO-2026-412",
    route: "Sathorn Square → Amata City Chonburi",
    ev: true,
    preVat: "2,616.82",
    vat7: "183.18",
    total: "2,800.00",
  },
  {
    date: "2026-12-12",
    ref: "WD-89703",
    passenger: "Board Roadshow (Alphard)",
    costCenter: "CC-IR-Q4",
    route: "Silom Complex · 6h Bangkok Chauffeur",
    ev: false,
    preVat: "4,485.98",
    vat7: "314.02",
    total: "4,800.00",
  },
];

const CORPORATE_FAQ = [
  {
    q: "How do consolidated monthly Thai VAT invoices work?",
    a: "Every confirmed corporate ride during the calendar month is compiled into one full Thai Tax Invoice (ใบกำกับภาษีเต็มรูป) showing your legal company name, 13-digit Tax ID, branch number, Cost Center / PO tags, pre-VAT subtotal, and 7% VAT. We deliver PDF and formula-safe CSV exports by the 3rd business day of the following month.",
  },
  {
    q: "Can our Executive Assistants book rides without showing prices to VIP guests?",
    a: "Yes. Toggle 'Booking for someone else' during booking, enter the passenger's name and WhatsApp number, and check 'Hide fare price on passenger tracking link'. The executive sees live driver ETA, vehicle plate, and airport gate, while fare totals and tax invoices stay strictly with the booker and finance team.",
  },
  {
    q: "Can we prioritize EV and Hybrid vehicles for corporate ESG goals?",
    a: "Yes. Bookers can toggle 'EV / Hybrid Vehicle Preferred' on any ride, or request an account-level EV/Hybrid dispatch preference. Monthly invoice exports include EV/Hybrid ride counts and percentage share for sustainability reporting.",
  },
  {
    q: "Is there a minimum monthly spend or onboarding fee?",
    a: "No onboarding fee and no mandatory monthly retainer. Corporate Net 30 billing is available for registered Thai entities, embassies, and regional offices running 10 or more rides per month, while smaller teams can start immediately with corporate card checkout plus monthly VAT summaries.",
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
    <main className="font-home overflow-x-clip bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema(CORPORATE_FAQ), serviceSchema]} />

      {/* 1. Executive Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_84%_18%,rgba(255,138,5,0.28),transparent_52%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-6 grid items-center gap-10 lg:grid-cols-[1.15fr_0.95fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-[.12em] text-brand-soft">
                <Briefcase size={14} aria-hidden="true" />
                Waydidi for Business · Thailand
              </p>
              <h1 className="mt-4 text-[32px] font-black leading-[1.08] tracking-[-.035em] text-white sm:text-[46px]">
                Corporate Chauffeurs &amp; Consolidated Thai VAT Billing
              </h1>
              <p className="mt-4 max-w-xl text-[15.5px] leading-7 text-white/85 sm:text-[17.5px]">
                Built for Bangkok CBD headquarters, diplomatic missions, and regional operations teams.
                Delegate VIP bookings in seconds, tag every trip with Cost Centers, prioritize EV/Hybrid
                fleets, and settle one clean monthly Thai tax invoice.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#apply-corporate"
                  className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-brand px-7 text-[15.5px] font-black text-ink shadow-[0_8px_24px_rgba(255,138,5,0.3)] transition hover:bg-brand-hover"
                >
                  Open a Corporate Account
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
                <a
                  href="#billing-preview"
                  className="inline-flex min-h-[52px] items-center rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  Monthly VAT Preview
                </a>
              </div>

              <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-[13px] font-semibold text-white/80">
                <span className="inline-flex items-center gap-1.5">
                  <BadgeCheck size={15} className="text-brand" aria-hidden="true" />
                  Silom · Sathorn · Wireless Rd
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock size={15} className="text-brand" aria-hidden="true" />
                  Fare hidden on VIP tracking links
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Leaf size={15} className="text-emerald-300" aria-hidden="true" />
                  ESG EV / Hybrid reporting
                </span>
              </div>
            </div>

            {/* Executive Monthly VAT & Control Snapshot */}
            <div className="rounded-[26px] border border-white/15 bg-white/10 p-5 backdrop-blur-md sm:p-6">
              <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-4">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[.16em] text-brand-soft">
                    Consolidated Monthly Statement
                  </p>
                  <p className="mt-1 font-mono text-[17px] font-bold text-white">
                    WD-VAT-202612-CORP
                  </p>
                </div>
                <span className="rounded-full bg-emerald-400/20 px-3 py-1 text-[11.5px] font-bold text-emerald-200 ring-1 ring-emerald-300/30">
                  Net 30 · 7% VAT
                </span>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-white/10 p-3.5">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-white/65">
                    Monthly Rides
                  </dt>
                  <dd className="mt-1 text-[22px] font-black text-white">48 trips</dd>
                  <p className="text-[12px] text-white/75">3 Cost Centers tagged</p>
                </div>
                <div className="rounded-2xl bg-white/10 p-3.5">
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-white/65">
                    EV / Hybrid Share
                  </dt>
                  <dd className="mt-1 flex items-center gap-1.5 text-[22px] font-black text-emerald-300">
                    64%
                    <Leaf size={17} aria-hidden="true" />
                  </dd>
                  <p className="text-[12px] text-white/75">ESG CSV ready</p>
                </div>
              </dl>

              <div className="mt-4 space-y-2 rounded-2xl bg-[#0B1E38]/80 p-4 text-[13px]">
                <div className="flex items-center justify-between text-white/75">
                  <span>Pre-VAT Subtotal (THB)</span>
                  <span className="font-mono font-semibold text-white">฿84,112.15</span>
                </div>
                <div className="flex items-center justify-between text-white/75">
                  <span>Thai VAT 7% (ภ.พ. 20)</span>
                  <span className="font-mono font-semibold text-white">฿5,887.85</span>
                </div>
                <div className="flex items-center justify-between border-t border-white/15 pt-2.5 text-[14.5px] font-black text-white">
                  <span>Consolidated Total</span>
                  <span className="font-mono text-brand-soft">฿90,000.00</span>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[12px] text-white/75">
                <span>Exports: JSON API · Formula-safe Excel CSV</span>
                <Link
                  href="/events"
                  className="inline-flex items-center gap-1 font-bold text-brand-soft hover:underline"
                >
                  Planning a summit?
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Key Facts Strip */}
      <section aria-label="Corporate account highlights" className="border-b border-slate-200/70 bg-canvas">
        <div className="mx-auto grid max-w-[1160px] grid-cols-2 gap-3.5 px-4 py-7 sm:px-6 lg:grid-cols-4 lg:gap-4 lg:px-8">
          {CORPORATE_STATS.map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-slate-200/70 bg-white px-4 py-4 shadow-[0_1px_4px_rgba(33,23,38,.04)]"
            >
              <p className="text-[22px] font-black tracking-[-.02em] text-plum sm:text-[26px]">
                {stat.value}
              </p>
              <p className="mt-1 text-[13px] leading-5 text-slate-600">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Corporate Capabilities Grid */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Built for Finance &amp; Executive Assistants
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Everything your Thailand mobility program needs in one account
            </h2>
            <p className="mt-3 text-[15.5px] leading-7 text-slate-600">
              From a single VIP Suvarnabhumi pickup to 200 monthly regional rides, Waydidi combines
              white-glove Thai hospitality with strict corporate accounting controls.
            </p>
          </div>

          <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
            {CORPORATE_CAPABILITIES.map(({ title, description, Icon }) => (
              <article
                key={title}
                className="flex flex-col rounded-[22px] border border-[#E6E4DF] bg-canvas/70 p-6 transition hover:border-brand/50 hover:bg-white hover:shadow-[0_6px_22px_rgba(33,23,38,.05)]"
              >
                <span className="grid size-12 place-items-center rounded-2xl bg-white text-brand-deep shadow-[0_2px_8px_rgba(15,23,42,0.06)]">
                  <Icon size={23} aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-[18px] font-black leading-snug text-plum">{title}</h3>
                <p className="mt-2 text-[14.5px] leading-6 text-slate-600">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Who We Serve: Bangkok CBD, Embassies & Regional HQs */}
      <section className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-1.5 text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                <Globe2 size={14} aria-hidden="true" />
                Thailand Business Corridors
              </p>
              <h2 className="mt-2 text-[26px] font-black leading-[1.14] tracking-[-.03em] text-plum sm:text-[34px]">
                Trusted across Bangkok CBD, Diplomatic Missions &amp; Regional HQs
              </h2>
            </div>
            <Link
              href="/events"
              className="inline-flex min-h-tap items-center gap-2 rounded-full border border-slate-300 bg-white px-5 text-[14px] font-bold text-plum transition hover:border-brand hover:bg-brand-wash"
            >
              <CalendarRange size={16} className="text-brand-deep" aria-hidden="true" />
              Need multi-vehicle event fleets?
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-3">
            {CLIENT_SEGMENTS.map((segment) => (
              <div
                key={segment.badge}
                className="flex flex-col rounded-[24px] border border-[#E6E4DF] bg-white p-6 shadow-[0_2px_12px_rgba(33,23,38,.04)]"
              >
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[11.5px] font-black uppercase tracking-[.1em] text-brand-deep">
                  <Building2 size={13} aria-hidden="true" />
                  {segment.badge}
                </span>
                <h3 className="mt-3.5 text-[19px] font-black leading-snug text-plum">
                  {segment.title}
                </h3>
                <ul className="mt-4 space-y-2.5 text-[14px] leading-6 text-slate-600">
                  {segment.points.map((point) => (
                    <li key={point} className="flex items-start gap-2.5">
                      <BadgeCheck size={16} className="mt-1 shrink-0 text-success" aria-hidden="true" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Monthly Thai VAT Statement & ESG Export Preview */}
      <section id="billing-preview" className="scroll-mt-24 py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="rounded-[28px] border border-[#E6E4DF] bg-white p-5 shadow-[0_6px_26px_rgba(33,23,38,.06)] sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
                  Audit-Ready Monthly Billing
                </p>
                <h2 className="mt-1.5 text-[24px] font-black tracking-[-.025em] text-plum sm:text-[30px]">
                  Sample Consolidated Thai VAT Statement
                </h2>
                <p className="mt-1.5 max-w-2xl text-[14.5px] leading-6 text-slate-600">
                  Every ride includes Cost Center / PO reference, delegated passenger audit trail, EV/Hybrid
                  ESG tag, and exact 7% Thai VAT split in THB satang precision.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3.5 py-1.5 text-[12.5px] font-bold text-success">
                <FileSpreadsheet size={15} aria-hidden="true" />
                SAP · Xero · PeakAccount CSV
              </span>
            </div>

            {/* Mobile-friendly stacked statement cards */}
            <div className="mt-6 grid gap-3 md:hidden">
              {SAMPLE_STATEMENT_ROWS.map((row) => (
                <div
                  key={row.ref}
                  className="rounded-2xl border border-slate-200 bg-canvas/60 p-4 text-[13.5px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-plum">
                      {row.date} · <span className="font-mono text-[12px] text-slate-500">{row.ref}</span>
                    </span>
                    <span className="rounded-lg bg-brand-soft px-2 py-0.5 font-mono text-[11.5px] font-bold text-brand-deep">
                      {row.costCenter}
                    </span>
                  </div>
                  <p className="mt-2 font-bold text-plum">{row.passenger}</p>
                  <p className="text-[12.5px] text-slate-600">{row.route}</p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5">
                    {row.ev ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-[11.5px] font-bold text-success">
                        <Leaf size={12} aria-hidden="true" />
                        EV / Hybrid
                      </span>
                    ) : (
                      <span className="text-[12px] text-slate-500">Executive ICE</span>
                    )}
                    <span className="text-right font-mono text-[12.5px] text-slate-600">
                      VAT ฿{row.vat7} · <strong className="text-[14px] text-plum">฿{row.total}</strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop consolidated statement table */}
            <div className="mt-6 hidden overflow-x-auto rounded-2xl border border-slate-200 md:block">
              <table className="w-full min-w-[740px] border-collapse text-left text-[13.5px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-canvas text-[11.5px] font-black uppercase tracking-wider text-slate-600">
                    <th className="px-4 py-3">Date &amp; Ref</th>
                    <th className="px-4 py-3">Passenger / Route</th>
                    <th className="px-4 py-3">Cost Center</th>
                    <th className="px-4 py-3">ESG Fleet</th>
                    <th className="px-4 py-3 text-right">Pre-VAT (฿)</th>
                    <th className="px-4 py-3 text-right">VAT 7% (฿)</th>
                    <th className="px-4 py-3 text-right">Total (฿)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {SAMPLE_STATEMENT_ROWS.map((row) => (
                    <tr key={row.ref} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3.5 align-top">
                        <span className="block font-bold text-plum">{row.date}</span>
                        <span className="font-mono text-[12px] text-slate-500">{row.ref}</span>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span className="block font-bold text-plum">{row.passenger}</span>
                        <span className="text-[12.5px] text-slate-600">{row.route}</span>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span className="inline-flex rounded-lg bg-brand-soft px-2.5 py-1 font-mono text-[12px] font-bold text-brand-deep">
                          {row.costCenter}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        {row.ev ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-[12px] font-bold text-success">
                            <Leaf size={12} aria-hidden="true" />
                            EV / Hybrid
                          </span>
                        ) : (
                          <span className="text-[12.5px] text-slate-500">Executive ICE</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right align-top font-mono text-slate-700">
                        {row.preVat}
                      </td>
                      <td className="px-4 py-3.5 text-right align-top font-mono text-slate-700">
                        {row.vat7}
                      </td>
                      <td className="px-4 py-3.5 text-right align-top font-mono font-bold text-plum">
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
      <section id="apply-corporate" className="scroll-mt-24 bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[880px] px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              2-Minute Corporate Onboarding
            </p>
            <h2 className="mt-2 text-[28px] font-black tracking-[-.03em] text-plum sm:text-[36px]">
              Activate your Waydidi Corporate Account
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-[15px] leading-6 text-slate-600">
              Share your company&apos;s 13-digit Thai Tax ID and estimated ride volume. Our Bangkok corporate
              desk sets up Net 30 monthly VAT invoicing and Executive Assistant onboarding within 1 business day.
            </p>
          </div>
          <div className="mt-8">
            <CorporatePortalForm />
          </div>
        </div>
      </section>

      {/* 7. Corporate FAQ */}
      <section className="py-14 sm:py-16">
        <div className="mx-auto max-w-[880px] px-4 sm:px-6 lg:px-8">
          <h2 className="text-center text-[26px] font-black tracking-[-.03em] text-plum sm:text-[32px]">
            Corporate billing &amp; account questions
          </h2>
          <div className="mt-7 space-y-3">
            {CORPORATE_FAQ.map((item) => (
              <details
                key={item.q}
                className="group rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-[0_1px_4px_rgba(33,23,38,.03)]"
              >
                <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 text-[15.5px] font-bold text-plum">
                  <span>{item.q}</span>
                  <ChevronDown
                    size={19}
                    className="shrink-0 text-slate-400 transition group-open:rotate-180 group-open:text-brand-deep"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-2.5 text-[14.5px] leading-7 text-slate-600">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 8. Bottom Cross-Link CTA */}
      <section className="pb-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-6 rounded-[28px] bg-navy p-7 text-white sm:p-11 md:grid-cols-[1fr_auto]">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-soft">
                Conferences · Roadshows · Weddings
              </p>
              <h2 className="mt-2 text-[26px] font-black leading-[1.15] tracking-[-.03em] sm:text-[34px]">
                Coordinating 5 to 100+ vehicles for a Thailand event?
              </h2>
              <p className="mt-2.5 max-w-2xl text-[15.5px] leading-7 text-white/80">
                Use our interactive Event Fleet Builder for QSNCC, BITEC, IMPACT, and destination resort
                convoys with dedicated staging leads.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/events"
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-brand px-7 text-[15px] font-black text-ink transition hover:bg-brand-hover"
              >
                Explore Event Fleets
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link
                href="/"
                className="inline-flex min-h-[52px] items-center justify-center rounded-full bg-white/12 px-6 text-[14.5px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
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
