"use client";

import { ArrowLeftRight } from "lucide-react";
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
      className="mt-8 overflow-hidden rounded-[16px] bg-[#F2F4F8]"
    >
      <RouteMapPanel
        pickup={pickupName}
        dropoff={dropoffName}
        quote={quote}
        className="h-[293px] w-full rounded-none lg:h-[353px]"
      />
      <div className="flex items-center gap-6 bg-[#171D21] px-6 py-4 text-white">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-white/65">
            Total distance
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[15px] font-semibold tabular-nums text-white">
            <ArrowLeftRight size={14} aria-hidden="true" />
            <span>{distanceKm} km</span>
          </p>
        </div>
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-white/65">
            Estimated time
          </p>
          <p className="mt-0.5 text-[15px] font-semibold tabular-nums text-white">
            {durationText}
          </p>
        </div>
      </div>
    </div>
  );
}
