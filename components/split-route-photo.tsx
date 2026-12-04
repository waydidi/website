"use client";

import { useState } from "react";
import { nextSplitExpandState, type SplitExpandState } from "@/lib/popular-showcase";

export function SplitRoutePhoto({
  originPhoto,
  destinationPhoto,
  originName,
  destinationName,
  aspectClass = "aspect-square",
}: {
  originPhoto: string;
  destinationPhoto: string;
  originName: string;
  destinationName: string;
  aspectClass?: string;
}) {
  const [expanded, setExpanded] = useState<SplitExpandState>("split");

  const originWidth =
    expanded === "origin" ? "100%" : expanded === "destination" ? "0%" : "50%";
  const destinationWidth =
    expanded === "destination" ? "100%" : expanded === "origin" ? "0%" : "50%";
  const dividerLeft =
    expanded === "origin" ? "100%" : expanded === "destination" ? "0%" : "50%";

  return (
    <div
      className={`@container relative flex ${aspectClass} w-full overflow-hidden rounded-[18px] bg-brand-tint select-none`}
      data-split-state={expanded}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse") return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (rect.width <= 0) return;
        const ratio = (event.clientX - rect.left) / rect.width;
        if (expanded === "split") {
          setExpanded(ratio < 0.5 ? "origin" : "destination");
        } else if (expanded === "origin" && ratio > 0.72) {
          setExpanded("destination");
        } else if (expanded === "destination" && ratio < 0.28) {
          setExpanded("origin");
        }
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setExpanded("split");
      }}
    >
      <button
        type="button"
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setExpanded("origin");
        }}
        onClick={() => setExpanded((current) => nextSplitExpandState(current, "origin"))}
        aria-pressed={expanded === "origin"}
        aria-label={
          expanded === "origin"
            ? `Show split photo of ${originName} and ${destinationName}`
            : `Expand ${originName} photo`
        }
        style={{ width: originWidth }}
        className="relative h-full shrink-0 cursor-pointer overflow-hidden border-0 p-0 text-left transition-[width] duration-300 ease-out focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand motion-reduce:transition-none"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- local optimized .webp asset */}
        <img
          src={originPhoto}
          alt={originName}
          loading="lazy"
          className="pointer-events-none absolute inset-y-0 left-0 h-full w-[100cqw] max-w-none object-cover"
        />
        <span
          className={`pointer-events-none absolute bottom-2 left-1.5 max-w-[calc(100%-12px)] truncate rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs transition-opacity duration-300 motion-reduce:transition-none sm:left-2 sm:px-2.5 sm:text-[11px] ${
            expanded === "destination" ? "opacity-0" : "opacity-100"
          }`}
        >
          {originName}
        </span>
      </button>

      <span
        aria-hidden="true"
        style={{ left: dividerLeft }}
        className={`pointer-events-none absolute inset-y-0 z-10 w-[3px] -translate-x-1/2 bg-white transition-[left,opacity] duration-300 ease-out motion-reduce:transition-none ${
          expanded === "split" ? "opacity-100" : "opacity-0"
        }`}
      />

      <button
        type="button"
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setExpanded("destination");
        }}
        onClick={() => setExpanded((current) => nextSplitExpandState(current, "destination"))}
        aria-pressed={expanded === "destination"}
        aria-label={
          expanded === "destination"
            ? `Show split photo of ${originName} and ${destinationName}`
            : `Expand ${destinationName} photo`
        }
        style={{ width: destinationWidth }}
        className="relative h-full shrink-0 cursor-pointer overflow-hidden border-0 p-0 text-left transition-[width] duration-300 ease-out focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand motion-reduce:transition-none"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- local optimized .webp asset */}
        <img
          src={destinationPhoto}
          alt={destinationName}
          loading="lazy"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-[100cqw] max-w-none object-cover"
        />
        <span
          className={`pointer-events-none absolute right-1.5 bottom-2 max-w-[calc(100%-12px)] truncate rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs transition-opacity duration-300 motion-reduce:transition-none sm:right-2 sm:px-2.5 sm:text-[11px] ${
            expanded === "origin" ? "opacity-0" : "opacity-100"
          }`}
        >
          {destinationName}
        </span>
      </button>
    </div>
  );
}
