import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  MapPin,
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
  title: "Thailand Island Ferry Pier Private Transfers | Waydidi",
  description:
    "Private transfers from Bangkok, BKK, Phuket, and Krabi to mainland piers for Koh Chang, Koh Kood, Koh Samet, Koh Samui, and Koh Lanta car ferries.",
  alternates: { canonical: `${SITE_URL}${URL_PATH}` },
  openGraph: {
    title: "Thailand Island Ferry Pier Private Transfers | Waydidi",
    description:
      "Mainland pier door-to-door private transfers for Koh Chang, Koh Kood, Koh Samet, Koh Samui, and Koh Lanta with honest last-boat timing cutoffs.",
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
  { value: "Exact Pier", label: "Dropped directly at your speedboat or ferry check-in lane" },
  { value: "Last-Boat Safe", label: "Clear departure cutoff guidance before you book" },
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
    <main className="font-home bg-white text-[#15161C]">
      <JsonLd data={[breadcrumbSchema(crumbs), faqSchema([...ISLAND_FERRY_FAQ]), ferrySchema]} />

      {/* 1. Light/Canvas Split Hero */}
      <section className="border-b border-black/[0.06] bg-canvas py-10 sm:py-14">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <Breadcrumbs crumbs={crumbs} className="mb-5 text-[13px] text-[#5B616E]" />

          <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.9fr] lg:gap-12">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
                Mainland pier door-to-door transfers
              </p>
              <h1 className="mt-3 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
                Private Thailand island ferry pier transfers timed for your boat
              </h1>
              <p className="mt-4 max-w-xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
                Direct air-conditioned transfers from Bangkok, BKK, Phuket, and Krabi to the exact
                mainland piers for <strong className="text-[#15161C]">Koh Chang</strong>,{" "}
                <strong className="text-[#15161C]">Koh Kood</strong>,{" "}
                <strong className="text-[#15161C]">Koh Samet</strong>,{" "}
                <strong className="text-[#15161C]">Koh Samui</strong>, and{" "}
                <strong className="text-[#15161C]">Koh Lanta</strong>.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#pier-guides"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
                >
                  Explore 5 pier guides
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
                <a
                  href="#last-boat-cutoffs"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-black/15 bg-white px-6 py-3 text-[15px] font-semibold text-[#15161C] transition hover:bg-white/80"
                >
                  <Clock3 className="size-4 text-brand-deep" aria-hidden="true" />
                  Last-boat cutoff table
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-black/[0.08] bg-white p-5 shadow-[0_2px_12px_rgba(21,22,28,0.06)]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
                    Direct pier handoff
                  </p>
                  <p className="mt-0.5 text-[18px] font-semibold text-[#15161C]">
                    Door-to-pier &amp; car-ferry timing
                  </p>
                </div>
                <Image
                  src="/ferry-3d.webp"
                  alt="Thailand island ferry illustration"
                  width={56}
                  height={56}
                  unoptimized
                  className="size-14 shrink-0 object-contain"
                />
              </div>

              <div className="mt-4 grid gap-2.5 text-[13.5px]">
                <div className="rounded-xl border border-black/[0.06] bg-canvas px-4 py-3">
                  <p className="font-semibold text-[#15161C]">Mainland pier drop-off</p>
                  <p className="mt-0.5 text-[#4A4F5A]">
                    Koh Chang (Ao Thammachat), Koh Kood (Laem Sok), Koh Samet (Ban Phe), Koh Samui
                    (Donsak): dropped at your boat operator&apos;s check-in gate.
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200/80 bg-success-soft px-4 py-3">
                  <p className="font-semibold text-success">Vehicle-on-ferry crossing</p>
                  <p className="mt-0.5 text-[#4A4F5A]">
                    Koh Lanta (Ban Hua Hin Pier): stay inside your private SUV or Commuter Van right
                    onto the ferry and straight to your resort lobby.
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
      <section id="pier-guides" className="scroll-mt-24 py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Five mainland piers
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Exact pier locations &amp; boat connection advice
            </h2>
            <p className="mt-2.5 text-[15px] leading-[1.6] text-[#4A4F5A]">
              Each Thailand island uses specific mainland piers. Arriving at the wrong jetty can add
              30 to 60 minutes and risk missing your sailing. Our drivers know every boat terminal.
            </p>
          </div>

          <div className="mt-8 space-y-5">
            {ISLAND_FERRY_PIERS.map((pier) => (
              <article
                key={pier.id}
                className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white"
              >
                <div className="grid lg:grid-cols-[320px_1fr]">
                  <div className="relative min-h-[210px] bg-[#15161C]">
                    <Image
                      src={pier.image}
                      alt={`${pier.island} private transfer to ${pier.pierName}`}
                      fill
                      unoptimized
                      sizes="(max-width: 1024px) 100vw, 320px"
                      className="object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
                    />
                    <span
                      className={`absolute left-4 top-4 rounded-full px-3 py-0.5 text-[11.5px] font-semibold ${
                        pier.transferMode === "Direct Car-Ferry Crossing Available"
                          ? "bg-emerald-300 text-ink"
                          : "bg-brand text-ink"
                      }`}
                    >
                      {pier.transferMode}
                    </span>
                    <div className="absolute bottom-4 left-4 right-4 text-white">
                      <p className="text-[11.5px] font-medium uppercase tracking-wider text-[#FFB55A]">
                        {pier.province} Province
                      </p>
                      <h3 className="text-[20px] font-semibold text-white">{pier.island}</h3>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between p-6">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="inline-flex items-center gap-2 text-[16px] font-semibold text-[#15161C]">
                          <MapPin className="size-4 shrink-0 text-brand-deep" aria-hidden="true" />
                          {pier.pierName}
                        </p>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1 text-[12px] font-semibold text-warning ring-1 ring-amber-200">
                          <AlertTriangle className="size-3.5" aria-hidden="true" />
                          {pier.lastBoatWarning}
                        </span>
                      </div>

                      <dl className="mt-4 grid gap-3 rounded-xl bg-canvas p-4 sm:grid-cols-3">
                        <div>
                          <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-[#5B616E]">
                            From Bangkok / BKK
                          </dt>
                          <dd className="mt-1 text-[13.5px] font-semibold text-[#15161C]">
                            {pier.driveFromBangkok}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-[#5B616E]">
                            Nearest hub drive
                          </dt>
                          <dd className="mt-1 text-[13.5px] font-semibold text-[#15161C]">
                            {pier.driveFromNearestHub}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[11.5px] font-semibold uppercase tracking-wider text-[#5B616E]">
                            Boat crossing
                          </dt>
                          <dd className="mt-1 text-[13.5px] font-semibold text-[#15161C]">
                            {pier.ferryDuration}
                          </dd>
                        </div>
                      </dl>

                      <p className="mt-4 text-[14.5px] leading-[1.6] text-[#4A4F5A]">
                        <strong className="text-[#15161C]">Connection advice: </strong>
                        {pier.timingAdvice}
                      </p>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-4">
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-success">
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                        Sedan, Fortuner SUV &amp; 10-seater Commuter available
                      </span>
                      <Link
                        href={pier.href}
                        className="inline-flex min-h-tap items-center gap-2 rounded-full bg-brand px-5 text-[14px] font-semibold text-ink transition hover:bg-brand-hover"
                      >
                        Book {pier.island} pier transfer
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Last-Boat Cutoff Table */}
      <section id="last-boat-cutoffs" className="scroll-mt-24 border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Last-boat connection summary
            </p>
            <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
              Mainland drop-off vs. direct ferry crossing
            </h2>
          </div>

          <div className="mt-7 overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-black/[0.08] bg-canvas text-[12px] font-semibold uppercase tracking-wider text-[#5B616E]">
                    <th scope="col" className="px-5 py-3.5">Island</th>
                    <th scope="col" className="px-4 py-3.5">Mainland pier</th>
                    <th scope="col" className="px-4 py-3.5">Service type</th>
                    <th scope="col" className="px-4 py-3.5">Typical last boat</th>
                    <th scope="col" className="px-5 py-3.5">Nearest hub drive</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] text-[14px]">
                  {ISLAND_FERRY_PIERS.map((pier) => (
                    <tr key={pier.id} className="hover:bg-canvas/50">
                      <th scope="row" className="px-5 py-4 font-semibold text-[#15161C]">
                        {pier.island}
                      </th>
                      <td className="px-4 py-4 text-[#4A4F5A]">{pier.pierName}</td>
                      <td className="px-4 py-4">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${
                            pier.transferMode === "Direct Car-Ferry Crossing Available"
                              ? "bg-success-soft text-success"
                              : "bg-brand-wash text-brand-deep"
                          }`}
                        >
                          {pier.transferMode}
                        </span>
                      </td>
                      <td className="px-4 py-4 font-semibold text-warning">
                        {pier.lastBoatWarning}
                      </td>
                      <td className="px-5 py-4 text-[#4A4F5A]">{pier.driveFromNearestHub}</td>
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
        eyebrow="Timed to your boat schedule"
        heading="Plan your airport-to-pier connection."
        description="Unsure if your BKK or HKT flight lands early enough for the last Koh Kood, Koh Chang, or Donsak ferry? Message our team or book your private pier transfer now."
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
