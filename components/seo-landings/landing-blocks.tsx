import Link from "next/link";
import {
  Anchor,
  ArrowRight,
  Baby,
  CarFront,
  ChevronDown,
  Flag,
  MessageCircle,
  PlaneLanding,
  Ship,
  Users,
} from "lucide-react";
import { WHATSAPP, WHATSAPP_URL } from "@/lib/contact";

export interface HighlightMetric {
  value: string;
  label: string;
}

export function TrustHighlightsStrip({
  label,
  items,
}: {
  label: string;
  items: readonly HighlightMetric[];
}) {
  return (
    <section aria-label={label} className="border-b border-slate-200/80 bg-canvas">
      <div className="mx-auto grid max-w-[1160px] grid-cols-2 gap-3.5 px-4 py-7 sm:px-6 lg:grid-cols-4 lg:gap-4 lg:px-8">
        {items.map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-slate-200/60 bg-white px-4 py-4 shadow-[0_1px_4px_rgba(33,23,38,.04)]"
          >
            <p className="text-[21px] font-black tracking-[-.025em] text-plum sm:text-[25px]">
              {item.value}
            </p>
            <p className="mt-1 text-[13px] leading-5 text-slate-600">{item.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export function FaqAccordion({
  eyebrow = "FAQ",
  heading,
  items,
  id = "faq",
}: {
  eyebrow?: string;
  heading: string;
  items: readonly { q: string; a: string }[];
  id?: string;
}) {
  return (
    <section id={id} className="bg-canvas py-14 sm:py-20">
      <div className="mx-auto max-w-[900px] px-4 sm:px-6 lg:px-8">
        <div className="text-center">
          <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
            {eyebrow}
          </p>
          <h2 className="mt-2 text-[28px] font-black tracking-[-.03em] text-plum sm:text-[36px]">
            {heading}
          </h2>
        </div>

        <div className="mt-8 space-y-3">
          {items.map((item, idx) => (
            <details
              key={item.q}
              open={idx === 0}
              className="group rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-[0_1px_4px_rgba(33,23,38,.03)]"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15.5px] font-bold text-plum sm:text-[16px]">
                <span>{item.q}</span>
                <ChevronDown
                  size={19}
                  className="shrink-0 text-slate-400 transition group-open:rotate-180 group-open:text-brand-deep"
                  aria-hidden="true"
                />
              </summary>
              <p className="mt-3 text-[14.5px] leading-7 text-slate-600">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function BookingCtaBanner({
  eyebrow,
  heading,
  description,
  primaryHref,
  primaryLabel,
  secondaryHref,
  secondaryLabel,
  showWhatsApp = false,
}: {
  eyebrow: string;
  heading: string;
  description: string;
  primaryHref: string;
  primaryLabel: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  showWhatsApp?: boolean;
}) {
  return (
    <section className="py-14 sm:py-16">
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-[28px] bg-navy p-7 text-white shadow-[0_14px_40px_rgba(15,41,77,.18)] sm:p-11">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_88%_18%,rgba(255,138,5,0.28),transparent_50%)]"
          />
          <div className="relative grid items-center gap-6 lg:grid-cols-[minmax(360px,1fr)_auto]">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-soft">
                {eyebrow}
              </p>
              <h2 className="mt-2 text-[26px] font-black leading-[1.12] tracking-[-.03em] text-white sm:text-[35px]">
                {heading}
              </h2>
              <p className="mt-2.5 max-w-2xl text-[15.5px] leading-7 text-white/85">
                {description}
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href={primaryHref}
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-brand px-7 text-[15px] font-black text-ink transition hover:bg-brand-hover"
              >
                {primaryLabel}
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              {secondaryHref && secondaryLabel ? (
                <Link
                  href={secondaryHref}
                  className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-white/12 px-6 text-[14.5px] font-bold text-white ring-1 ring-white/25 transition hover:bg-white/20"
                >
                  {secondaryLabel}
                </Link>
              ) : null}
              {showWhatsApp ? (
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-[#16A34A] px-6 text-[14.5px] font-bold text-white transition hover:bg-[#15803D]"
                >
                  <MessageCircle size={17} aria-hidden="true" />
                  WhatsApp {WHATSAPP}
                </a>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const RELATED_HUBS = [
  {
    path: "/fleet",
    title: "Fleet & Luggage Matrix",
    description: "Compare all 6 classes—Sedans, SUV, Commuter Van & Alphard.",
    icon: CarFront,
  },
  {
    path: "/airports",
    title: "7 Thailand Airport Guides",
    description: "Gate pickup maps & Taxi vs. Grab comparisons for BKK, DMK, HKT, CNX, KBV, USM & UTP.",
    icon: PlaneLanding,
  },
  {
    path: "/cruise-port-transfers",
    title: "Laem Chabang Cruise Port",
    description: "Terminals A1 & C0 ship-tracked transfers to Bangkok, Pattaya & BKK.",
    icon: Anchor,
  },
  {
    path: "/island-ferry-transfers",
    title: "Island Ferry Pier Transfers",
    description: "Timed mainland rides to Koh Chang, Koh Kood, Koh Samet, Samui & Koh Lanta piers.",
    icon: Ship,
  },
  {
    path: "/golf-transfers",
    title: "Thailand Golf Transfers",
    description: "Interactive golf-bag vehicle recommender for Bangkok, Pattaya, Hua Hin & Phuket.",
    icon: Flag,
  },
  {
    path: "/family-car-seat-transfers",
    title: "Family & Car Seat Transfers",
    description: "Private airport & resort rides with infant, toddler & booster seats plus stroller room.",
    icon: Baby,
  },
  {
    path: "/group-van-transfers",
    title: "Group Minivan Transfers",
    description: "Fixed per-vehicle Toyota Commuter (up to 10 pax) & Luxury Alphard group transfers.",
    icon: Users,
  },
] as const;

export function ExploreMoreTransfersStrip({ currentPath }: { currentPath: string }) {
  const hubs = RELATED_HUBS.filter((hub) => hub.path !== currentPath);

  return (
    <section aria-label="Explore more Thailand transfer guides" className="border-t border-slate-200/80 bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[12px] font-black uppercase tracking-[.16em] text-brand-deep">
              Plan Your Thailand Transfer
            </p>
            <h2 className="mt-1.5 text-[24px] font-black tracking-[-.025em] text-plum sm:text-[28px]">
              Explore more specialist transfer guides
            </h2>
          </div>
          <Link
            href="/meet-and-greet"
            className="inline-flex items-center gap-1.5 text-[14px] font-bold text-brand-deep hover:underline"
          >
            See BKK &amp; DMK Meet &amp; Greet Guide
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {hubs.map((hub) => {
            const Icon = hub.icon;
            return (
              <Link
                key={hub.path}
                href={hub.path}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-canvas/60 p-5 transition hover:border-brand hover:bg-brand-wash/60"
              >
                <div>
                  <span className="inline-flex size-10 items-center justify-center rounded-xl bg-white text-brand-deep shadow-[0_1px_3px_rgba(33,23,38,.08)]">
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <h3 className="mt-3.5 text-[16px] font-extrabold text-plum group-hover:text-brand-deep">
                    {hub.title}
                  </h3>
                  <p className="mt-1.5 text-[13.5px] leading-6 text-slate-600">{hub.description}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-brand-deep">
                  Explore guide
                  <ArrowRight
                    size={14}
                    className="transition group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
