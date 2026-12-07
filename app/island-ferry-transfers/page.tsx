import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Compass,
  MapPin,
  Ship,
} from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, SHARE_IMAGE, breadcrumbSchema, faqSchema } from "@/components/seo";
import {
  BookingCtaBanner,
  ExploreMoreTransfersStrip,
  FaqAccordion,
  TrustHighlightsStrip,
} from "@/components/seo-landings/landing-blocks";
import { SITE_URL } from "@/lib/public-content";
import { ISLAND_FERRY_FAQ, ISLAND_FERRY_PIERS } from "@/lib/seo-landing-data";

const URL_PATH = "/island-ferry-transfers";

export const metadata: Metadata = {
  title: "Thailand Island Ferry Pier Transfers (Koh Chang, Koh Kood, Koh Samet, Samui & Koh Lanta) | Waydidi",
  description:
    "Private door-to-pier transfers from Bangkok, BKK, Phuket & Krabi to Ao Thammachat (Koh Chang), Laem Sok (Koh Kood), Ban Phe (Koh Samet), Donsak (Koh Samui), and Ban Hua Hin car ferry (Koh Lanta). Timed accurately so you never miss the last boat.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Thailand Island Ferry Pier Private Transfers | Waydidi",
    description:
      "Mainland pier door-to-door private transfers for Koh Chang, Koh Kood, Koh Samet, Koh Samui & Koh Lanta with honest last-boat timing cutoffs.",
    url: `${SITE_URL}${URL_PATH}`,
    type: "website",
    images: [
      {
        url: `${SITE_URL}/destinations/koh-chang.webp`,
        width: 1200,
        height: 630,
        alt: "Private mainland pier transfers to Thailand island ferries",
      },
      SHARE_IMAGE,
    ],
  },
};

const FERRY_METRICS = [
  { value: "5 Island Hubs", label: "Koh Chang, Koh Kood, Koh Samet, Koh Samui & Koh Lanta" },
  { value: "Exact Pier", label: "Dropped right at your speedboat or ferry check-in lane" },
  { value: "Last-Boat Safe", label: "Honest departure cutoff guidance before you book" },
  { value: "Direct Ferry", label: "Stay inside your private vehicle across to Koh Lanta" },
] as const;

export default function IslandFerryTransfersPage() {
  const crumbs = [
    { name: "Home", path: "/" },
    { name: "Island Ferry Pier Transfers", path: URL_PATH },
  ];

  const ferrySchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: "Thailand Island Ferry Pier Private Transfers",
    serviceType: "Island Ferry Pier Ground Transfer",
    provider: { "@type": "Organization", name: "Waydidi", url: SITE_URL },
    areaServed: ISLAND_FERRY_PIERS.map((pier) => ({
      "@type": "Place",
      name: `${pier.island} — ${pier.pierName}, ${pier.province}, Thailand`,
    })),
    url: `${SITE_URL}${URL_PATH}`,
  };

  return (
    <main className="font-home bg-white text-plum">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...ISLAND_FERRY_FAQ]), ferrySchema]} />

      {/* 1. Hero */}
      <section className="relative overflow-hidden bg-navy text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_20%,rgba(255,138,5,0.28),transparent_52%),linear-gradient(135deg,#0f294d_0%,#15161c_100%)]"
        />
        <div className="relative mx-auto max-w-[1160px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
          <Breadcrumbs crumbs={crumbs} className="text-white/80" />

          <div className="mt-5 grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-bold uppercase tracking-wider text-brand-soft">
                <Ship size={14} aria-hidden="true" />
                Mainland Pier Door-to-Door Transfers
              </p>
              <h1 className="mt-4 text-[33px] font-black leading-[1.07] tracking-[-.035em] text-white sm:text-[47px]">
                Private Thailand Island Ferry Pier Transfers—Never Miss the Last Boat.
              </h1>
              <p className="mt-4 max-w-xl text-[16px] leading-7 text-white/85 sm:text-[18px]">
                Direct air-conditioned private transfers from Bangkok, BKK, Phuket, and Krabi
                straight to the exact mainland piers for <strong>Koh Chang</strong>,{" "}
                <strong>Koh Kood</strong>, <strong>Koh Samet</strong>, <strong>Koh Samui</strong>,
                and <strong>Koh Lanta</strong>.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#pier-guides"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-black text-ink transition hover:bg-brand-hover"
                >
                  Explore 5 Island Pier Guides
                  <ArrowRight size={17} aria-hidden="true" />
                </a>
                <a
                  href="#last-boat-cutoffs"
                  className="inline-flex min-h-[50px] items-center gap-2 rounded-full bg-white/12 px-6 text-[15px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  <Clock3 size={16} aria-hidden="true" />
                  Last-boat cutoff table
                </a>
              </div>
            </div>

            <div className="overflow-hidden rounded-[24px] border border-white/15 bg-white/10 p-5 backdrop-blur-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[.16em] text-brand-soft">
                    Stress-Free Pier Handoff
                  </p>
                  <p className="mt-0.5 text-[20px] font-black text-white">
                    Door-to-Pier &amp; Car-Ferry Timing
                  </p>
                </div>
                <Image
                  src="/ferry-3d.webp"
                  alt="Thailand island ferry illustration"
                  width={64}
                  height={64}
                  unoptimized
                  className="h-16 w-16 shrink-0 object-contain"
                />
              </div>

              <div className="mt-4 grid gap-2.5 text-[13.5px]">
                <div className="rounded-xl bg-white/10 px-4 py-3">
                  <p className="font-extrabold text-brand-soft">Mainland Pier Drop-Off</p>
                  <p className="mt-0.5 text-white/85">
                    Koh Chang (Ao Thammachat), Koh Kood (Laem Sok), Koh Samet (Ban Phe), Koh Samui
                    (Donsak) — dropped right at your boat operator&apos;s pier gate.
                  </p>
                </div>
                <div className="rounded-xl bg-white/10 px-4 py-3">
                  <p className="font-extrabold text-emerald-300">Direct Vehicle-on-Ferry Crossing</p>
                  <p className="mt-0.5 text-white/85">
                    Koh Lanta (Ban Hua Hin Pier) — stay comfortably in your private SUV or Commuter
                    Van right onto the ferry and straight to your resort lobby.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Highlights */}
      <TrustHighlightsStrip label="Island ferry pier guarantees" items={FERRY_METRICS} />

      {/* 3. All 5 Island Ferry Pier Cards */}
      <section id="pier-guides" className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              5 Essential Mainland Piers
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[36px]">
              Exact pier locations &amp; connection advice
            </h2>
            <p className="mt-2.5 text-[15px] leading-7 text-slate-600">
              Each Thailand island has multiple piers—getting dropped at the wrong jetty adds 30–60
              minutes and risks missing your sailing. Our drivers know every boat terminal by name.
            </p>
          </div>

          <div className="mt-9 space-y-6">
            {ISLAND_FERRY_PIERS.map((pier) => (
              <article
                key={pier.id}
                className="overflow-hidden rounded-[26px] border border-slate-200/90 bg-white shadow-[0_6px_26px_rgba(33,23,38,.05)]"
              >
                <div className="grid lg:grid-cols-[340px_1fr]">
                  <div className="relative min-h-[220px] bg-navy">
                    <Image
                      src={pier.image}
                      alt={`${pier.island} private transfer to ${pier.pierName}`}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy/85 via-navy/20 to-transparent"
                    />
                    <span
                      className={`absolute left-4 top-4 rounded-full px-3 py-1 text-[11.5px] font-black uppercase tracking-wider ${
                        pier.transferMode === "Direct Car-Ferry Crossing Available"
                          ? "bg-emerald-300 text-ink"
                          : "bg-brand text-ink"
                      }`}
                    >
                      {pier.transferMode}
                    </span>
                    <div className="absolute bottom-4 left-4 right-4">
                      <p className="text-[12px] font-bold uppercase tracking-wider text-brand-soft">
                        {pier.province} Province
                      </p>
                      <h3 className="text-[25px] font-black text-white">{pier.island}</h3>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between p-6 sm:p-7">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="inline-flex items-center gap-2 text-[16px] font-extrabold text-plum">
                          <MapPin size={18} className="shrink-0 text-brand-deep" aria-hidden="true" />
                          {pier.pierName}
                        </p>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[12px] font-extrabold text-amber-900 ring-1 ring-amber-200">
                          <AlertTriangle size={13} aria-hidden="true" />
                          {pier.lastBoatWarning}
                        </span>
                      </div>

                      <dl className="mt-4 grid gap-3 rounded-2xl bg-canvas p-4 sm:grid-cols-3">
                        <div>
                          <dt className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                            From Bangkok / BKK
                          </dt>
                          <dd className="mt-1 text-[13.5px] font-bold text-plum">
                            {pier.driveFromBangkok}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                            Nearest Hub Drive
                          </dt>
                          <dd className="mt-1 text-[13.5px] font-bold text-plum">
                            {pier.driveFromNearestHub}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                            Boat Crossing
                          </dt>
                          <dd className="mt-1 text-[13.5px] font-bold text-plum">
                            {pier.ferryDuration}
                          </dd>
                        </div>
                      </dl>

                      <p className="mt-4 text-[14.5px] leading-7 text-slate-700">
                        <strong className="text-plum">Connection timing advice: </strong>
                        {pier.timingAdvice}
                      </p>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-emerald-800">
                        <CheckCircle2 size={15} aria-hidden="true" />
                        Private car, Fortuner SUV &amp; 10-seater Commuter available
                      </span>
                      <Link
                        href={pier.href}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-brand px-6 text-[14px] font-black text-ink transition hover:bg-brand-hover"
                      >
                        Book {pier.island} Pier Transfer
                        <ArrowRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Quick Last-Boat Safety Comparison Table */}
      <section id="last-boat-cutoffs" className="bg-canvas py-14 sm:py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              <Compass size={14} aria-hidden="true" />
              Last-Boat Connection Cheat Sheet
            </p>
            <h2 className="mt-2 text-[28px] font-black leading-[1.12] tracking-[-.03em] text-plum sm:text-[35px]">
              Mainland drop-off vs. direct ferry crossing at a glance
            </h2>
          </div>

          <div className="mt-8 overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-navy text-[12px] font-extrabold uppercase tracking-wider text-white">
                    <th scope="col" className="px-5 py-4">Island</th>
                    <th scope="col" className="px-4 py-4">Mainland Pier</th>
                    <th scope="col" className="px-4 py-4">Service Type</th>
                    <th scope="col" className="px-4 py-4">Typical Last Boat</th>
                    <th scope="col" className="px-5 py-4">Safe Departure Window</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-[14px]">
                  {ISLAND_FERRY_PIERS.map((pier) => (
                    <tr key={pier.id} className="hover:bg-brand-wash/40">
                      <th scope="row" className="px-5 py-4 font-extrabold text-plum">
                        {pier.island}
                      </th>
                      <td className="px-4 py-4 font-semibold text-slate-700">{pier.pierName}</td>
                      <td className="px-4 py-4">
                        <span
                          className={`inline-block rounded-full px-2.5 py-1 text-[12px] font-extrabold ${
                            pier.transferMode === "Direct Car-Ferry Crossing Available"
                              ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                              : "bg-brand-wash text-brand-deep"
                          }`}
                        >
                          {pier.transferMode}
                        </span>
                      </td>
                      <td className="px-4 py-4 font-bold text-amber-900">{pier.lastBoatWarning}</td>
                      <td className="px-5 py-4 text-slate-700">{pier.driveFromNearestHub}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <FaqAccordion heading="Island ferry pier transfer questions" items={ISLAND_FERRY_FAQ} />

      <BookingCtaBanner
        eyebrow="Timed to Your Boat Schedule"
        heading="Plan a seamless airport-to-pier connection."
        description="Unsure if your BKK or HKT flight lands early enough for the last Koh Kood, Koh Chang, or Donsak ferry? Message our team or lock in your private pier transfer now."
        primaryHref="/"
        primaryLabel="Book pier transfer"
        secondaryHref="/fleet"
        secondaryLabel="Check luggage capacity"
        showWhatsApp
      />

      <ExploreMoreTransfersStrip currentPath={URL_PATH} />
      <PublicFooter />
    </main>
  );
}
