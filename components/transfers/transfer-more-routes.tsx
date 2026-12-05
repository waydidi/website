"use client";

import Link from "next/link";
import { useRef, useState } from "react";

export type RelatedRouteLink = {
  slug: string;
  title: string;
  distanceKm: number;
  durationText: string;
};

export function TransferMoreRoutes({
  fromName,
  toName,
  fromOrigin,
  toDestination,
}: {
  fromName: string;
  toName: string;
  fromOrigin: RelatedRouteLink[];
  toDestination: RelatedRouteLink[];
}) {
  const hasFrom = fromOrigin.length > 0;
  const hasTo = toDestination.length > 0;
  const [tab, setTab] = useState<"from" | "to">(hasFrom ? "from" : "to");
  const fromRef = useRef<HTMLButtonElement>(null);
  const toRef = useRef<HTMLButtonElement>(null);

  if (!hasFrom && !hasTo) return null;

  const activeList = tab === "from" ? fromOrigin : toDestination;

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!hasFrom || !hasTo) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft" || event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const next =
        event.key === "Home"
          ? "from"
          : event.key === "End"
            ? "to"
            : tab === "from"
              ? "to"
              : "from";
      setTab(next);
      (next === "from" ? fromRef : toRef).current?.focus();
    }
  };

  return (
    <section aria-labelledby="more-routes-heading" className="border-t border-[#EAECEF] bg-white py-12">
      <div className="mx-auto max-w-[1160px] px-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2
            id="more-routes-heading"
            className="font-home text-[22px] font-semibold tracking-[-.02em] text-ink sm:text-[26px]"
          >
            More routes
          </h2>
          <div role="tablist" aria-label="Related private transfer routes" className="flex flex-wrap items-center gap-2">
            {hasFrom && (
              <button
                ref={fromRef}
                id="more-routes-tab-from"
                type="button"
                role="tab"
                tabIndex={tab === "from" ? 0 : -1}
                aria-selected={tab === "from"}
                aria-controls="more-routes-panel"
                onClick={() => setTab("from")}
                onKeyDown={onKeyDown}
                className={`min-h-tap cursor-pointer rounded-full px-4 text-[14px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 ${
                  tab === "from"
                    ? "bg-brand text-white"
                    : "border border-[#D5DAE1] bg-white text-ink hover:border-brand/60"
                }`}
              >
                From {fromName}
              </button>
            )}
            {hasTo && (
              <button
                ref={toRef}
                id="more-routes-tab-to"
                type="button"
                role="tab"
                tabIndex={tab === "to" ? 0 : -1}
                aria-selected={tab === "to"}
                aria-controls="more-routes-panel"
                onClick={() => setTab("to")}
                onKeyDown={onKeyDown}
                className={`min-h-tap cursor-pointer rounded-full px-4 text-[14px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 ${
                  tab === "to"
                    ? "bg-brand text-white"
                    : "border border-[#D5DAE1] bg-white text-ink hover:border-brand/60"
                }`}
              >
                To {toName}
              </button>
            )}
          </div>
        </div>

        <div
          id="more-routes-panel"
          role="tabpanel"
          aria-labelledby={tab === "from" ? "more-routes-tab-from" : "more-routes-tab-to"}
          className="mt-6 grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {activeList.map((item) => (
            <Link
              key={item.slug}
              href={`/transfers/${item.slug}`}
              className="group block rounded-xl p-1.5 -m-1.5 transition hover:bg-brand-wash/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
            >
              <span className="block text-[14.5px] font-semibold leading-snug text-brand-deep group-hover:underline">
                {item.title}
              </span>
              <span className="mt-0.5 block text-[12.5px] tabular-nums text-slate-500">
                Thailand · {item.distanceKm} km · {item.durationText}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
