import Link from "next/link";
import {
  Anchor,
  ArrowRight,
  CarFront,
  ChevronDown,
  Flag,
  MessageCircle,
  PlaneLanding,
  Ship,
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
    <section aria-label={label} className="border-b border-black/[0.06] bg-white">
      <div className="mx-auto grid max-w-[1160px] grid-cols-2 gap-x-6 gap-y-4 px-4 py-5 sm:px-6 lg:grid-cols-4 lg:divide-x lg:divide-black/[0.08] lg:px-8">
        {items.map((item, idx) => (
          <div key={item.label} className={idx > 0 ? "lg:pl-6" : undefined}>
            <p className="text-[18px] font-semibold leading-[1.2] tracking-[-0.015em] text-[#15161C] sm:text-[20px]">
              {item.value}
            </p>
            <p className="mt-1 text-[13px] leading-[1.45] text-[#4A4F5A]">{item.label}</p>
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
    <section id={id} className="border-y border-black/[0.06] bg-canvas py-12 sm:py-16">
      <div className="mx-auto max-w-[900px] px-4 sm:px-6 lg:px-8">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
            {eyebrow}
          </p>
          <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[30px]">
            {heading}
          </h2>
        </div>

        <div className="mt-7 space-y-3">
          {items.map((item, idx) => (
            <details
              key={item.q}
              open={idx === 0}
              className="group rounded-2xl border border-black/[0.08] bg-white px-5 py-1 shadow-[0_1px_2px_rgba(21,22,28,0.03)]"
            >
              <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-4 py-3 text-[15.5px] font-semibold leading-[1.4] text-[#15161C] sm:text-[16px] [&::-webkit-details-marker]:hidden">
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
    <section className="py-12 sm:py-14">
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl bg-[#15161C] p-7 text-white sm:p-10">
          <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-[#FFB55A]">
                {eyebrow}
              </p>
              <h2 className="mt-2 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-white sm:text-[30px]">
                {heading}
              </h2>
              <p className="mt-2.5 max-w-2xl text-[15px] leading-[1.6] text-white/80">
                {description}
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href={primaryHref}
                className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 py-3 text-[15px] font-semibold text-ink transition hover:bg-brand-hover"
              >
                {primaryLabel}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              {secondaryHref && secondaryLabel ? (
                <Link
                  href={secondaryHref}
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full border border-white/25 px-6 py-3 text-[14.5px] font-semibold text-white transition hover:bg-white/10"
                >
                  {secondaryLabel}
                </Link>
              ) : null}
              {showWhatsApp ? (
                <a
                  href={WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-[#15803D] px-6 py-3 text-[14.5px] font-semibold text-white transition hover:bg-[#166534]"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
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
    description: "Compare all 6 vehicle classes: Sedans, SUV, Commuter Van, and Alphard.",
    icon: CarFront,
  },
  {
    path: "/airports",
    title: "7 Thailand Airport Guides",
    description: "Gate pickup maps and Taxi vs. Grab comparisons for BKK, DMK, HKT, CNX, KBV, USM, and UTP.",
    icon: PlaneLanding,
  },
  {
    path: "/cruise-port-transfers",
    title: "Laem Chabang Cruise Port",
    description: "Terminals A1 and C0 ship-tracked transfers to Bangkok, Pattaya, and BKK.",
    icon: Anchor,
  },
  {
    path: "/island-ferry-transfers",
    title: "Island Ferry Pier Transfers",
    description: "Timed mainland rides to Koh Chang, Koh Kood, Koh Samet, Samui, and Koh Lanta piers.",
    icon: Ship,
  },
  {
    path: "/golf-transfers",
    title: "Thailand Golf Transfers",
    description: "Golf-bag vehicle recommender for Bangkok, Pattaya, Hua Hin, and Phuket courses.",
    icon: Flag,
  },
] as const;

export function ExploreMoreTransfersStrip({ currentPath }: { currentPath: string }) {
  const hubs = RELATED_HUBS.filter((hub) => hub.path !== currentPath);

  return (
    <section
      aria-label="Explore more Thailand transfer guides"
      className="border-t border-black/[0.06] bg-white py-12 sm:py-14"
    >
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-brand-deep">
              Plan your transfer
            </p>
            <h2 className="mt-1.5 text-[24px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[28px]">
              More Thailand transfer guides
            </h2>
          </div>
          <Link
            href="/meet-and-greet"
            className="inline-flex min-h-tap items-center gap-1.5 text-[14px] font-semibold text-brand-deep hover:underline"
          >
            BKK &amp; DMK Meet &amp; Greet Guide
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {hubs.map((hub) => {
            const Icon = hub.icon;
            return (
              <Link
                key={hub.path}
                href={hub.path}
                className="group flex flex-col justify-between rounded-2xl border border-black/[0.08] bg-canvas p-5 transition hover:border-brand hover:bg-white"
              >
                <div>
                  <div className="flex items-center gap-2 text-brand-deep">
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <h3 className="text-[16.5px] font-semibold leading-[1.3] text-[#15161C] group-hover:text-brand-deep">
                      {hub.title}
                    </h3>
                  </div>
                  <p className="mt-2 text-[13.5px] leading-[1.55] text-[#4A4F5A]">
                    {hub.description}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-deep">
                  Read guide
                  <ArrowRight
                    className="size-3.5 transition group-hover:translate-x-0.5"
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
