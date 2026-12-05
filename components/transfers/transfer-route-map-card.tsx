"use client";

import { ArrowLeftRight, Clock3 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RouteMapPanel, type CleanMapQuote } from "@/components/home/route-map-panel";

export function TransferRouteMapCard({
  pickupName,
  dropoffName,
  fromLat,
  fromLng,
  toLat,
  toLng,
  distanceKm,
  durationMinutes,
  durationText,
}: {
  pickupName: string;
  dropoffName: string;
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  distanceKm: number;
  durationMinutes: number;
  durationText: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fetchedKeyRef = useRef("");
  const routeKey = `${pickupName}|${dropoffName}`;
  const [routePoly, setRoutePoly] = useState<{ key: string; polyline: string }>({
    key: "",
    polyline: "",
  });

  // Zero Google API calls during SSR: fetch the real driving polyline once when the map card enters the viewport.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const controller = new AbortController();

    const loadPolyline = () => {
      if (fetchedKeyRef.current === routeKey) return;
      fetchedKeyRef.current = routeKey;
      fetch("/api/routes/compute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: { address: pickupName },
          destination: { address: dropoffName },
        }),
        signal: controller.signal,
        cache: "no-store",
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { encodedPolyline?: string } | null) => {
          if (!controller.signal.aborted && data?.encodedPolyline) {
            setRoutePoly({ key: routeKey, polyline: data.encodedPolyline });
          }
        })
        .catch(() => undefined);
    };

    if (typeof IntersectionObserver === "undefined") {
      loadPolyline();
      return () => controller.abort();
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          loadPolyline();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [pickupName, dropoffName, routeKey]);

  const encodedPolyline = routePoly.key === routeKey ? routePoly.polyline : "";

  const quote: CleanMapQuote = {
    distanceMeters: Math.round(distanceKm * 1000),
    durationSeconds: Math.round(durationMinutes * 60),
    pickup: { latitude: fromLat, longitude: fromLng },
    dropoff: { latitude: toLat, longitude: toLng },
    ...(encodedPolyline ? { encodedPolyline } : {}),
  };

  return (
    <div
      ref={containerRef}
      className="mt-6 overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-xs"
    >
      <RouteMapPanel
        pickup={pickupName}
        dropoff={dropoffName}
        quote={quote}
        className="h-[260px] w-full rounded-none sm:h-[310px]"
      />
      <div className="grid grid-cols-2 divide-x divide-white/15 bg-ink px-5 py-4 text-white">
        <div className="pr-4">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[.08em] text-white/65">
            <ArrowLeftRight size={13} aria-hidden="true" />
            <span>Total distance</span>
          </p>
          <p className="mt-1 text-[17px] font-bold tabular-nums text-white sm:text-[18px]">
            {distanceKm} km
          </p>
        </div>
        <div className="pl-5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[.08em] text-white/65">
            <Clock3 size={13} aria-hidden="true" />
            <span>Estimated time</span>
          </p>
          <p className="mt-1 text-[17px] font-bold tabular-nums text-white sm:text-[18px]">
            {durationText}
          </p>
        </div>
      </div>
    </div>
  );
}
