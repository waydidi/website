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
    <section aria-labelledby="more-routes-heading" className="bg-white py-12 lg:pt-5 lg:pb-20">
      <div className="mx-auto max-w-[1200px] px-4 lg:px-5">
        <div className="mb-10 flex flex-wrap items-center gap-2 lg:gap-4">
          <h2
            id="more-routes-heading"
            className="font-home text-[28px] font-medium leading-[30.8px] tracking-[-0.25px] text-[#171D21] lg:text-[36px] lg:leading-[39.6px]"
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
                className={`inline-flex h-8 cursor-pointer items-center rounded-full px-2.5 text-[14px] font-normal leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 ${
                  tab === "from"
                    ? "bg-brand text-white"
                    : "border border-brand-deep bg-white text-brand-deep hover:bg-brand-wash"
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
                className={`inline-flex h-8 cursor-pointer items-center rounded-full px-2.5 text-[14px] font-normal leading-none transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 ${
                  tab === "to"
                    ? "bg-brand text-white"
                    : "border border-brand-deep bg-white text-brand-deep hover:bg-brand-wash"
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
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6"
        >
          {activeList.map((item) => (
            <Link
              key={item.slug}
              href={`/transfers/${item.slug}`}
              className="group block rounded-[8px] p-1 -m-1 transition hover:bg-brand-wash/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
            >
              <span className="block text-[14px] font-medium leading-[18.6px] text-brand-deep group-hover:underline">
                {item.title}
              </span>
              <span className="mt-0.5 block text-[12px] font-medium leading-[16px] tabular-nums text-[#878D96]">
                Thailand · {item.distanceKm} km · {item.durationText}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
