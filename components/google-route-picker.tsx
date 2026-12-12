"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import {
  attachPlaceAutocomplete,
  fetchPlaceSuggestions,
  loadMaps,
  resolveQueryPlace,
  type PlaceSuggestionItem,
  type SelectedPlace,
} from "@/lib/google-places";
import {
  decodeEncodedPolyline,
  formatRouteDistance,
  formatRouteDuration,
} from "@/lib/route-compute";
import { ArrowRight, Building2, MapPin, Plane, Route, X } from "lucide-react";
import Link from "next/link";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";

const POPULAR_DESTINATIONS: {
  name: string;
  subtitle: string;
  query: string;
  kind: "airport" | "city";
  location: { lat: number; lng: number };
}[] = [
  {
    name: "Suvarnabhumi Airport (BKK)",
    subtitle: "Bangkok, Thailand",
    query: "Suvarnabhumi Airport, Bangkok, Thailand",
    kind: "airport",
    location: { lat: 13.69, lng: 100.7501 },
  },
  {
    name: "Phuket International Airport (HKT)",
    subtitle: "Phuket, Thailand",
    query: "Phuket International Airport, Phuket, Thailand",
    kind: "airport",
    location: { lat: 8.1132, lng: 98.3169 },
  },
  {
    name: "Chiang Mai International Airport (CNX)",
    subtitle: "Chiang Mai, Thailand",
    query: "Chiang Mai International Airport, Chiang Mai, Thailand",
    kind: "airport",
    location: { lat: 18.7668, lng: 98.9626 },
  },
  {
    name: "Bangkok",
    subtitle: "Thailand",
    query: "Bangkok, Thailand",
    kind: "city",
    location: { lat: 13.7563, lng: 100.5018 },
  },
  {
    name: "Koh Chang",
    subtitle: "Trat, Thailand",
    query: "Ko Chang, Trat, Thailand",
    kind: "city",
    location: { lat: 12.047, lng: 102.3137 },
  },
  {
    name: "Krabi",
    subtitle: "Thailand",
    query: "Krabi, Thailand",
    kind: "city",
    location: { lat: 8.0863, lng: 98.9063 },
  },
];

declare global {
  interface Window {
    google?: any;
  }
}

export type RouteInfo = {
  distance: string;
  duration: string;
  distanceMeters: number;
  durationSeconds: number;
  pickupPlaceId: string;
  dropoffPlaceId: string;
};

export function GoogleRoutePicker({
  pickup,
  dropoff,
  onPickupChange,
  onDropoffChange,
  onRouteChange,
  pickupOnly = false,
  onPickupPlaceChange,
  prefill,
  connectedMobile = false,
  showPreviewMap = false,
  optionalDropoff = false,
  onDropoffPlaceChange,
  bounds,
  pickupLabel,
}: {
  pickup: string;
  dropoff: string;
  onPickupChange: (value: string) => void;
  onDropoffChange: (value: string) => void;
  onRouteChange: (value: RouteInfo | null) => void;
  pickupOnly?: boolean;
  onPickupPlaceChange?: (placeId: string, location?: { lat: number; lng: number } | null) => void;
  /** Known Google place IDs for the current pickup/drop-off text (saved
   *  places, "book again"). Change `nonce` to apply a new prefill. */
  prefill?: { pickupPlaceId?: string; dropoffPlaceId?: string; nonce: number } | null;
  connectedMobile?: boolean;
  showPreviewMap?: boolean;
  /** Hourly: also show an optional drop-off (no route is calculated). */
  optionalDropoff?: boolean;
  onDropoffPlaceChange?: (placeId: string, location?: { lat: number; lng: number } | null) => void;
  /** Favour suggestions inside this box (the chosen hourly area). */
  bounds?: { south: number; west: number; north: number; east: number } | null;
  pickupLabel?: string;
}) {
  const { t } = useI18n();
  const pickupInputId = useId();
  const dropoffInputId = useId();
  const pickupRef = useRef<HTMLInputElement>(null);
  const dropoffRef = useRef<HTMLInputElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const pickupPlaceIdRef = useRef("");
  const dropoffPlaceIdRef = useRef("");
  const pickupLocationRef = useRef<{ lat: number; lng: number } | null>(null);
  const dropoffLocationRef = useRef<{ lat: number; lng: number } | null>(null);
  const calculateRef = useRef<(() => void) | null>(null);
  const autocompletesRef = useRef<any[]>([]);
  const onRouteChangeRef = useRef(onRouteChange);
  const onPickupChangeRef = useRef(onPickupChange);
  const onDropoffChangeRef = useRef(onDropoffChange);
  const onPickupPlaceChangeRef = useRef(onPickupPlaceChange);
  const onDropoffPlaceChangeRef = useRef(onDropoffPlaceChange);
  const pickupOnlyRef = useRef(pickupOnly);
  useEffect(() => {
    onRouteChangeRef.current = onRouteChange;
    onPickupChangeRef.current = onPickupChange;
    onDropoffChangeRef.current = onDropoffChange;
    onPickupPlaceChangeRef.current = onPickupPlaceChange;
    onDropoffPlaceChangeRef.current = onDropoffPlaceChange;
    pickupOnlyRef.current = pickupOnly;
  });
  const emitImmediateRoute = () => {
    if (pickupOnlyRef.current) return;
    const originPlaceId = pickupPlaceIdRef.current.trim();
    const destinationPlaceId = dropoffPlaceIdRef.current.trim();
    if (!originPlaceId || !destinationPlaceId) return;
    const immediate: RouteInfo = {
      distance: "",
      duration: "",
      distanceMeters: 0,
      durationSeconds: 0,
      pickupPlaceId: originPlaceId,
      dropoffPlaceId: destinationPlaceId,
    };
    setRouteInfo(immediate);
    onRouteChangeRef.current(immediate);
  };
  const [mapReady, setMapReady] = useState(false);
  const [routeInfo, setRouteInfo] = useState<RouteInfo | null>(null);
  const [activeSheet, setActiveSheet] = useState<"pickup" | "dropoff" | null>(null);
  const [sheetQuery, setSheetQuery] = useState("");
  const [sheetResults, setSheetResults] = useState<PlaceSuggestionItem[]>([]);
  const [sheetLoading, setSheetLoading] = useState(false);
  const sheetInputRef = useRef<HTMLInputElement>(null);
  const sheetContentRef = useRef<HTMLDivElement>(null);
  const focusTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadMaps().then((ok) => { if (!cancelled) setMapReady(ok); });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (
      !mapReady ||
      !window.google?.maps ||
      !pickupRef.current ||
      (!pickupOnly && showPreviewMap && !mapRef.current) ||
      (!pickupOnly && !dropoffRef.current)
    )
      return;
    const maps = window.google.maps;
    const map = showPreviewMap && mapRef.current ? new maps.Map(mapRef.current, {
      center: { lat: 13.7563, lng: 100.5018 },
      zoom: 10,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    }) : null;
    let polyline: any = null;
    let activeAbort: AbortController | null = null;
    let requestVersion = 0;
    const clearPolyline = () => {
      polyline?.setMap(null);
      polyline = null;
    };
    const drawPolylinePath = (path: { lat: number; lng: number }[]) => {
      clearPolyline();
      if (!map || !path.length) return;
      polyline = new maps.Polyline({
        path,
        map,
        strokeColor: "#FF8A05",
        strokeWeight: 5,
      });
      const routeBounds = new maps.LatLngBounds();
      for (const point of path) routeBounds.extend(point);
      map.fitBounds(routeBounds);
    };
    const computeViaMapsJsRoutes = async (
      originPlaceId: string,
      destinationPlaceId: string,
      originAddress: string,
      destinationAddress: string,
    ): Promise<RouteInfo | null> => {
      if (typeof maps.importLibrary !== "function") return null;
      try {
        const routesLib = await maps.importLibrary("routes");
        const RouteCtor = routesLib?.Route;
        if (typeof RouteCtor?.computeRoutes !== "function") return null;
        const origin = originPlaceId
          ? { placeId: originPlaceId }
          : (pickupLocationRef.current ?? originAddress);
        const destination = destinationPlaceId
          ? { placeId: destinationPlaceId }
          : (dropoffLocationRef.current ?? destinationAddress);
        const result = await RouteCtor.computeRoutes({
          origin,
          destination,
          travelMode: "DRIVING",
          fields: ["distanceMeters", "durationMillis", "path"],
        });
        const route = result?.routes?.[0];
        const distanceMeters = Number(route?.distanceMeters ?? 0);
        const durationSeconds = Math.round(Number(route?.durationMillis ?? 0) / 1000);
        if (!distanceMeters || !durationSeconds) return null;
        if (map && Array.isArray(route?.path) && route.path.length) {
          const path = route.path
            .map((pt: any) => ({
              lat: typeof pt.lat === "function" ? pt.lat() : Number(pt.lat),
              lng: typeof pt.lng === "function" ? pt.lng() : Number(pt.lng),
            }))
            .filter((pt: { lat: number; lng: number }) => Number.isFinite(pt.lat) && Number.isFinite(pt.lng));
          drawPolylinePath(path);
        } else {
          clearPolyline();
        }
        return {
          distance: formatRouteDistance(distanceMeters),
          duration: formatRouteDuration(durationSeconds),
          distanceMeters,
          durationSeconds,
          pickupPlaceId: originPlaceId,
          dropoffPlaceId: destinationPlaceId,
        };
      } catch {
        return null;
      }
    };
    const emitFallbackOrClear = (originPlaceId: string, destinationPlaceId: string) => {
      clearPolyline();
      if (originPlaceId && destinationPlaceId) {
        // Both places were genuinely chosen from Google suggestions; keep their Place IDs
        // so Search proceeds to /api/fare-quote instead of showing a false "select both" error.
        const fallbackInfo: RouteInfo = {
          distance: "",
          duration: "",
          distanceMeters: 0,
          durationSeconds: 0,
          pickupPlaceId: originPlaceId,
          dropoffPlaceId: destinationPlaceId,
        };
        setRouteInfo(fallbackInfo);
        onRouteChangeRef.current(fallbackInfo);
        return;
      }
      setRouteInfo(null);
      onRouteChangeRef.current(null);
    };
    const calculate = () => {
      const originAddress = pickupRef.current?.value.trim() ?? "";
      const destinationAddress = dropoffRef.current?.value.trim() ?? "";
      let originPlaceId = pickupPlaceIdRef.current.trim();
      let destinationPlaceId = dropoffPlaceIdRef.current.trim();
      if ((!originAddress && !originPlaceId) || (!destinationAddress && !destinationPlaceId)) return;

      activeAbort?.abort();
      const controller = new AbortController();
      activeAbort = controller;
      const version = ++requestVersion;

      void (async () => {
        try {
          // If a default preset (e.g. "Suvarnabhumi Airport (BKK)") is still in the box
          // without a resolved Place ID, resolve it automatically so users don't have to re-pick it.
          if (!originPlaceId && originAddress) {
            const preset = POPULAR_DESTINATIONS.find(
              (item) => item.name.toLowerCase() === originAddress.toLowerCase(),
            );
            if (preset) {
              const resolved = await resolveQueryPlace(preset.query);
              if (version !== requestVersion) return;
              if (resolved?.placeId) {
                originPlaceId = resolved.placeId;
                pickupPlaceIdRef.current = resolved.placeId;
                pickupLocationRef.current = resolved.location ?? preset.location;
                onPickupPlaceChangeRef.current?.(resolved.placeId, resolved.location ?? preset.location);
              }
            }
          }
          if (!destinationPlaceId && destinationAddress) {
            const preset = POPULAR_DESTINATIONS.find(
              (item) => item.name.toLowerCase() === destinationAddress.toLowerCase(),
            );
            if (preset) {
              const resolved = await resolveQueryPlace(preset.query);
              if (version !== requestVersion) return;
              if (resolved?.placeId) {
                destinationPlaceId = resolved.placeId;
                dropoffPlaceIdRef.current = resolved.placeId;
                dropoffLocationRef.current = resolved.location ?? preset.location;
                onDropoffPlaceChangeRef.current?.(resolved.placeId, resolved.location ?? preset.location);
              }
            }
          }

          if (originPlaceId && destinationPlaceId) {
            emitImmediateRoute();
          }

          let info: RouteInfo | null = null;
          try {
            const response = await fetch("/api/routes/compute", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                origin: {
                  ...(originPlaceId ? { placeId: originPlaceId } : {}),
                  ...(originAddress ? { address: originAddress } : {}),
                },
                destination: {
                  ...(destinationPlaceId ? { placeId: destinationPlaceId } : {}),
                  ...(destinationAddress ? { address: destinationAddress } : {}),
                },
              }),
              signal: controller.signal,
            });
            if (version !== requestVersion) return;
            if (response.ok) {
              const data = (await response.json()) as {
                distance?: string;
                duration?: string;
                distanceMeters?: number;
                durationSeconds?: number;
                encodedPolyline?: string;
              };
              if (version !== requestVersion) return;
              if (data.distance && data.duration && data.distanceMeters && data.durationSeconds) {
                if (map && data.encodedPolyline) {
                  drawPolylinePath(decodeEncodedPolyline(data.encodedPolyline));
                } else {
                  clearPolyline();
                }
                info = {
                  distance: data.distance,
                  duration: data.duration,
                  distanceMeters: Number(data.distanceMeters),
                  durationSeconds: Number(data.durationSeconds),
                  pickupPlaceId: originPlaceId,
                  dropoffPlaceId: destinationPlaceId,
                };
              }
            }
          } catch (error) {
            if ((error as { name?: string })?.name === "AbortError" || version !== requestVersion) return;
          }

          if (!info) {
            info = await computeViaMapsJsRoutes(
              originPlaceId,
              destinationPlaceId,
              originAddress,
              destinationAddress,
            );
            if (version !== requestVersion) return;
          }

          if (info) {
            setRouteInfo(info);
            onRouteChangeRef.current(info);
          } else {
            emitFallbackOrClear(originPlaceId, destinationPlaceId);
          }
        } catch (error) {
          if ((error as { name?: string })?.name === "AbortError" || version !== requestVersion) return;
          emitFallbackOrClear(originPlaceId, destinationPlaceId);
        }
      })();
    };
    calculateRef.current = calculate;
    const selectPickup = (place: SelectedPlace) => {
      pickupPlaceIdRef.current = place.placeId ?? "";
      pickupLocationRef.current = place.location ?? null;
      onPickupPlaceChangeRef.current?.(pickupPlaceIdRef.current, place.location);
      onPickupChangeRef.current(
        place.address || pickupRef.current?.value || "",
      );
      if (!pickupOnly) {
        emitImmediateRoute();
        window.setTimeout(calculate, 0);
      }
    };
    const selectDropoff = (place: SelectedPlace) => {
      dropoffPlaceIdRef.current = place.placeId ?? "";
      dropoffLocationRef.current = place.location ?? null;
      onDropoffChangeRef.current(
        place.address ||
          dropoffRef.current?.value ||
          "",
      );
      onDropoffPlaceChangeRef.current?.(dropoffPlaceIdRef.current, place.location);
      if (!pickupOnly) {
        emitImmediateRoute();
        window.setTimeout(calculate, 0);
      }
    };
    const pickupAutocomplete = attachPlaceAutocomplete(pickupRef.current, selectPickup);
    const dropoffAutocomplete = dropoffRef.current ? attachPlaceAutocomplete(dropoffRef.current, selectDropoff) : null;
    autocompletesRef.current = [pickupAutocomplete, dropoffAutocomplete].filter(Boolean);
    calculate();
    return () => {
      ++requestVersion;
      activeAbort?.abort();
      pickupAutocomplete.dispose();
      dropoffAutocomplete?.dispose();
      clearPolyline();
      calculateRef.current = null;
      autocompletesRef.current = [];
    };
  }, [mapReady, pickupOnly, showPreviewMap, optionalDropoff]);

  // Hourly: suggestions favour the chosen area (anywhere is still allowed).
  useEffect(() => {
    if (!mapReady || !window.google?.maps) return;
    for (const a of autocompletesRef.current) a.setBounds(bounds ?? undefined);
  }, [mapReady, bounds, optionalDropoff, pickupOnly]);

  // Keep Place IDs synced from prefill even before Maps finishes initializing,
  // emit immediately when both IDs are known, and enrich via calculate() once mapReady flips.
  useEffect(() => {
    if (!prefill) return;
    if (prefill.pickupPlaceId !== undefined) {
      pickupPlaceIdRef.current = prefill.pickupPlaceId;
      onPickupPlaceChangeRef.current?.(prefill.pickupPlaceId);
    }
    if (prefill.dropoffPlaceId !== undefined) {
      dropoffPlaceIdRef.current = prefill.dropoffPlaceId;
      onDropoffPlaceChangeRef.current?.(prefill.dropoffPlaceId);
    }
    if (pickupOnly) return;
    emitImmediateRoute();
    if (!mapReady) return;
    const timer = window.setTimeout(() => calculateRef.current?.(), 0);
    return () => window.clearTimeout(timer);
    // Runs per prefill (nonce), when Maps becomes ready, or when switching back from pickupOnly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.nonce, mapReady, pickupOnly]);

  // Mobile/tablet bottom sheet: live Google Places search while typing.
  useEffect(() => {
    if (!activeSheet) return;
    const trimmed = sheetQuery.trim();
    if (trimmed.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const items = await fetchPlaceSuggestions(trimmed, bounds);
      if (!cancelled) {
        setSheetResults(items);
        setSheetLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeSheet, sheetQuery, bounds]);

  const updateSheetQuery = (value: string) => {
    setSheetQuery(value);
    if (value.trim().length < 2) {
      setSheetResults([]);
      setSheetLoading(false);
    } else {
      setSheetLoading(true);
    }
  };

  const clearFocusTimer = () => {
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
  };

  useEffect(() => () => clearFocusTimer(), []);

  const isCompactViewport = () =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches;

  const openMobileSheet = (field: "pickup" | "dropoff") => {
    clearFocusTimer();
    setSheetQuery("");
    setSheetResults([]);
    setSheetLoading(false);
    setActiveSheet(field);
    // Only auto-focus on fine-pointer viewports after the 0.3s slide-up settles so mobile/tablet
    // browsers never scroll the page downward when opening the sheet.
    if (typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches) {
      focusTimerRef.current = window.setTimeout(() => {
        sheetInputRef.current?.focus({ preventScroll: true });
        focusTimerRef.current = null;
      }, 320);
    }
  };

  const applyPlaceSelection = (field: "pickup" | "dropoff", place: SelectedPlace, recalculate = true) => {
    if (field === "pickup") {
      pickupPlaceIdRef.current = place.placeId;
      pickupLocationRef.current = place.location ?? null;
      onPickupPlaceChangeRef.current?.(place.placeId, place.location);
      onPickupChange(place.address);
    } else {
      dropoffPlaceIdRef.current = place.placeId;
      dropoffLocationRef.current = place.location ?? null;
      onDropoffPlaceChangeRef.current?.(place.placeId, place.location);
      onDropoffChange(place.address);
    }
    if (!pickupOnlyRef.current && recalculate) {
      emitImmediateRoute();
      window.setTimeout(() => calculateRef.current?.(), 0);
    }
  };

  const pickPopularDestination = (preset: (typeof POPULAR_DESTINATIONS)[number]) => {
    if (!activeSheet) return;
    const field = activeSheet;
    applyPlaceSelection(field, {
      placeId: "",
      address: preset.name,
      location: preset.location,
    });
    setActiveSheet(null);
    // Resolve real Google Place ID in background so live fare quotes work seamlessly.
    void resolveQueryPlace(preset.query).then((resolved) => {
      if (!resolved) return;
      if (field === "pickup") {
        pickupPlaceIdRef.current = resolved.placeId;
        onPickupPlaceChangeRef.current?.(resolved.placeId, resolved.location ?? preset.location);
      } else {
        dropoffPlaceIdRef.current = resolved.placeId;
        onDropoffPlaceChangeRef.current?.(resolved.placeId, resolved.location ?? preset.location);
      }
      if (!pickupOnlyRef.current) {
        emitImmediateRoute();
        window.setTimeout(() => calculateRef.current?.(), 0);
      }
    });
  };

  const pickLiveSuggestion = async (item: PlaceSuggestionItem) => {
    if (!activeSheet) return;
    const field = activeSheet;
    setActiveSheet(null);
    // Apply the suggestion's Place ID immediately so tapping Search right away never races fetchFields.
    applyPlaceSelection(field, { placeId: item.placeId, address: item.fullText, location: null });
    const resolved = await item.resolve();
    if (!resolved) return;
    const currentId = field === "pickup" ? pickupPlaceIdRef.current : dropoffPlaceIdRef.current;
    if (currentId !== item.placeId && currentId !== resolved.placeId) return;
    applyPlaceSelection(
      field,
      { ...resolved, address: item.fullText || resolved.address },
      resolved.placeId !== item.placeId,
    );
  };

  const matchingPopular = sheetQuery.trim().length >= 2
    ? POPULAR_DESTINATIONS.filter(
        (d) =>
          d.name.toLowerCase().includes(sheetQuery.trim().toLowerCase()) ||
          d.subtitle.toLowerCase().includes(sheetQuery.trim().toLowerCase()),
      )
    : POPULAR_DESTINATIONS;

  const clearPickup = () => {
    pickupPlaceIdRef.current = "";
    pickupLocationRef.current = null;
    onPickupPlaceChange?.("", null);
    setRouteInfo(null);
    onRouteChange(null);
    onPickupChange("");
    if (!isCompactViewport()) {
      pickupRef.current?.focus();
    }
  };

  const clearDropoff = () => {
    dropoffPlaceIdRef.current = "";
    dropoffLocationRef.current = null;
    onDropoffPlaceChange?.("", null);
    setRouteInfo(null);
    onRouteChange(null);
    onDropoffChange("");
    if (!isCompactViewport()) {
      dropoffRef.current?.focus();
    }
  };

  const fieldClass =
    "block h-[22px] w-full bg-transparent text-[15.5px] leading-[22px] font-normal text-[#15161C] outline-none placeholder:font-normal placeholder:text-[#5B616E]";
  const clearButtonClass =
    "group -mr-1.5 flex size-8 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60";
  const clearCircleClass =
    "grid size-[22px] place-items-center rounded-full bg-[#E1E4E8] text-[#4B5563] transition group-hover:bg-[#D2D6DC] group-hover:text-[#15161C]";
  return (
    <>
      <div
        className={`block min-w-0 ${connectedMobile ? "order-1 border-b border-[#EAECEF] lg:border-b-0 lg:border-r lg:border-[#EAECEF]" : ""}`}
      >
        <div className={connectedMobile ? "flex items-center gap-2 py-3 transition lg:px-4 lg:py-2" : "flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 px-4 shadow-sm transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/40 lg:min-h-[88px] lg:gap-3 lg:px-5"}>
          {!connectedMobile && <MapPin size={20} className="shrink-0 text-slate-950" aria-hidden="true" />}
          <label
            htmlFor={pickupInputId}
            onMouseDown={(event) => {
              if (connectedMobile && isCompactViewport()) {
                event.preventDefault();
              }
            }}
            className="block min-w-0 flex-1"
          >
            <span className={connectedMobile ? "block text-[12.5px] font-semibold leading-[18px] text-[#15161C]" : "block text-[13px]/[20px] font-normal text-slate-500"}>{pickupLabel ?? t("route.from")}</span>
            <input
              id={pickupInputId}
              ref={pickupRef}
              required
              value={pickup}
              translate="no"
              data-no-translate="true"
              onClick={(event) => {
                if (connectedMobile && isCompactViewport()) {
                  event.preventDefault();
                  event.currentTarget.blur();
                  openMobileSheet("pickup");
                }
              }}
              onChange={(event) => { pickupPlaceIdRef.current = ""; pickupLocationRef.current = null; onPickupPlaceChange?.("", null); setRouteInfo(null); onRouteChange(null); onPickupChange(event.target.value); }}
              className={`${fieldClass} ${connectedMobile ? "mt-0.5 truncate" : ""}`}
              placeholder={t("route.pickupPlaceholder")}
              aria-label={t("route.pickupLabel")}
              autoComplete="off"
            />
          </label>
          {pickup.length > 0 && (
            <button
              type="button"
              onClick={clearPickup}
              aria-label="Clear pick-up location"
              className={clearButtonClass}
            >
              <span className={clearCircleClass}>
                <X size={12.5} strokeWidth={2.4} aria-hidden="true" />
              </span>
            </button>
          )}
        </div>
      </div>
      {(!pickupOnly || optionalDropoff) && <div
        className={`block min-w-0 ${connectedMobile ? "order-2 border-b border-[#EAECEF] lg:border-b-0 lg:border-r lg:border-[#EAECEF]" : "mt-3 lg:mt-0"}`}
      >
        <div className={connectedMobile ? "flex items-center gap-2 py-3 transition lg:px-4 lg:py-2" : "flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 px-4 shadow-sm transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/40 lg:min-h-[88px] lg:gap-3 lg:px-5"}>
          {!connectedMobile && <MapPin size={20} className="shrink-0 text-slate-950" aria-hidden="true" />}
          <label
            htmlFor={dropoffInputId}
            onMouseDown={(event) => {
              if (connectedMobile && isCompactViewport()) {
                event.preventDefault();
              }
            }}
            className="block min-w-0 flex-1"
          >
            <span className={connectedMobile ? "block text-[12.5px] font-semibold leading-[18px] text-[#15161C]" : "block text-[13px]/[20px] font-normal text-slate-500"}>{optionalDropoff ? "Drop-off (optional)" : t("route.to")}</span>
            <input
              id={dropoffInputId}
              ref={dropoffRef}
              required={!optionalDropoff}
              value={dropoff}
              translate="no"
              data-no-translate="true"
              onClick={(event) => {
                if (connectedMobile && isCompactViewport()) {
                  event.preventDefault();
                  event.currentTarget.blur();
                  openMobileSheet("dropoff");
                }
              }}
              onChange={(event) => { dropoffPlaceIdRef.current = ""; dropoffLocationRef.current = null; onDropoffPlaceChange?.("", null); setRouteInfo(null); onRouteChange(null); onDropoffChange(event.target.value); }}
              className={`${fieldClass} ${connectedMobile ? "mt-0.5 truncate" : ""}`}
              placeholder={optionalDropoff ? "Same as pickup if empty" : t("route.dropoffPlaceholder")}
              aria-label={t("route.dropoffLabel")}
              autoComplete="off"
            />
          </label>
          {dropoff.length > 0 && (
            <button
              type="button"
              onClick={clearDropoff}
              aria-label="Clear drop-off location"
              className={clearButtonClass}
            >
              <span className={clearCircleClass}>
                <X size={12.5} strokeWidth={2.4} aria-hidden="true" />
              </span>
            </button>
          )}
        </div>
      </div>}
      {connectedMobile && (
        <DialogPrimitive.Root
          open={activeSheet !== null}
          onOpenChange={(open) => {
            if (!open) {
              clearFocusTimer();
              setActiveSheet(null);
            }
          }}
        >
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-black/45 duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 motion-reduce:duration-0" />
            <DialogPrimitive.Content
              ref={sheetContentRef}
              tabIndex={-1}
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                sheetContentRef.current?.focus({ preventScroll: true });
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
              }}
              className="font-home fixed inset-x-0 bottom-0 z-[81] flex h-[80dvh] max-h-[80dvh] flex-col rounded-t-[24px] bg-white pt-3 text-[#15161C] shadow-2xl outline-none will-change-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom motion-reduce:duration-0 sm:inset-x-auto sm:left-1/2 sm:w-full sm:max-w-[640px] sm:-translate-x-1/2"
            >
              <div className="mx-auto h-1 w-11 shrink-0 rounded-full bg-slate-300" aria-hidden="true" />
              <div className="flex items-center justify-between px-5 pb-3 pt-4">
                <DialogPrimitive.Title className="text-[22px] font-bold tracking-[-.02em] leading-tight text-[#15161C]">
                  {activeSheet === "dropoff" ? "Where to?" : "Where from?"}
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="sr-only">
                  Search or choose a popular Thai airport or city
                </DialogPrimitive.Description>
                <DialogPrimitive.Close
                  className="grid size-9 place-items-center rounded-full bg-[#F2F4F7] text-brand-deep transition hover:bg-orange-50"
                  aria-label="Close location search"
                >
                  <X size={19} />
                </DialogPrimitive.Close>
              </div>

              <div className="px-5 pb-3">
                <div className="flex h-[50px] items-center rounded-xl border-2 border-brand bg-white px-3.5 transition focus-within:ring-2 focus-within:ring-brand/25">
                  <input
                    ref={sheetInputRef}
                    value={sheetQuery}
                    onChange={(event) => updateSheetQuery(event.target.value)}
                    placeholder="City, hotel, airport"
                    aria-label={activeSheet === "dropoff" ? "Search drop-off location" : "Search pick-up location"}
                    autoComplete="off"
                    className="w-full bg-transparent text-[16px] font-normal text-[#15161C] outline-none placeholder:text-[#6B7280]"
                  />
                  {sheetQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        updateSheetQuery("");
                        sheetInputRef.current?.focus({ preventScroll: true });
                      }}
                      className="ml-2 grid size-6 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
                      aria-label="Clear search"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-3">
                {sheetQuery.trim().length >= 2 ? (
                  <ul className="divide-y divide-[#F3F4F6]">
                    {sheetLoading && (
                      <li className="py-3 text-[14px] text-slate-500">Searching places…</li>
                    )}
                    {!sheetLoading &&
                      sheetResults.map((item) => (
                        <li key={item.placeId} translate="no" data-no-translate="true">
                          <button
                            type="button"
                            onClick={() => void pickLiveSuggestion(item)}
                            className="flex w-full items-center gap-3.5 py-3 text-left transition hover:bg-orange-50/50"
                          >
                            <MapPin size={20} className="shrink-0 text-[#5E6472]" aria-hidden="true" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15.5px] font-medium leading-snug text-[#15161C]">
                                {item.mainText}
                              </span>
                              <span className="mt-0.5 block truncate text-[13.5px] leading-snug text-[#6B7280]">
                                {item.secondaryText}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    {!sheetLoading &&
                      sheetResults.length === 0 &&
                      matchingPopular.map((preset) => (
                        <li key={preset.name}>
                          <button
                            type="button"
                            onClick={() => pickPopularDestination(preset)}
                            className="flex w-full items-center gap-3.5 py-3 text-left transition hover:bg-orange-50/50"
                          >
                            {preset.kind === "airport" ? (
                              <Plane size={20} className="shrink-0 text-[#5E6472]" aria-hidden="true" />
                            ) : (
                              <Building2 size={20} className="shrink-0 text-[#5E6472]" aria-hidden="true" />
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15.5px] font-medium leading-snug text-[#15161C]">
                                {preset.name}
                              </span>
                              <span className="mt-0.5 block truncate text-[13.5px] leading-snug text-[#6B7280]">
                                {preset.subtitle}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    {!sheetLoading && sheetResults.length === 0 && (
                      <li>
                        <button
                          type="button"
                          onClick={() => {
                            if (!activeSheet) return;
                            applyPlaceSelection(activeSheet, {
                              placeId: "",
                              address: sheetQuery.trim(),
                              location: null,
                            });
                            setActiveSheet(null);
                          }}
                          className="flex w-full items-center gap-3.5 py-3 text-left transition hover:bg-orange-50/50"
                        >
                          <MapPin size={20} className="shrink-0 text-brand-deep" aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-medium text-[#15161C]">
                              Use &ldquo;{sheetQuery.trim()}&rdquo;
                            </span>
                            <span className="mt-0.5 block text-[13px] text-[#6B7280]">
                              Enter address directly
                            </span>
                          </span>
                        </button>
                      </li>
                    )}
                  </ul>
                ) : (
                  <ul className="divide-y divide-[#F3F4F6]">
                    {POPULAR_DESTINATIONS.map((preset) => (
                      <li key={preset.name}>
                        <button
                          type="button"
                          onClick={() => pickPopularDestination(preset)}
                          className="flex w-full items-center gap-3.5 py-3 text-left transition hover:bg-orange-50/50"
                        >
                          {preset.kind === "airport" ? (
                            <Plane size={20} className="shrink-0 text-[#5E6472]" aria-hidden="true" />
                          ) : (
                            <Building2 size={20} className="shrink-0 text-[#5E6472]" aria-hidden="true" />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15.5px] font-medium leading-snug text-[#15161C]">
                              {preset.name}
                            </span>
                            <span className="mt-0.5 block truncate text-[13.5px] leading-snug text-[#6B7280]">
                              {preset.subtitle}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="shrink-0 border-t border-[#EAECEF] bg-white px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3.5">
                <div className="flex flex-wrap items-center gap-2 text-[13.5px] text-[#4B5563]">
                  <Route size={17} className="shrink-0 text-[#5E6472]" aria-hidden="true" />
                  <span>Can&apos;t find it or need a custom trip?</span>
                  <Link
                    href="/contact"
                    onClick={() => setActiveSheet(null)}
                    className="inline-flex items-center gap-1 font-semibold text-brand-deep hover:underline"
                  >
                    Request a custom route
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
      )}
      {showPreviewMap && mapReady && !pickupOnly && (
        <div className={`col-span-full border-t border-slate-200 bg-white p-3 ${connectedMobile ? "order-6 md:order-7 md:col-span-2 lg:col-span-full" : ""}`}>
          <div
            ref={mapRef}
            className="h-[260px] w-full overflow-hidden rounded-xl bg-slate-100"
            aria-label="Google map showing the pickup and drop-off route"
          />
          <div className="mt-3 flex flex-wrap items-center gap-4 px-1 text-[13px]/[20px] font-semibold text-slate-700">
            <span className="flex items-center gap-2">
              <Route size={17} className="text-brand-deep" />
              Location details
            </span>
            {routeInfo && routeInfo.distance && routeInfo.duration && (
              <>
                <span>{routeInfo.distance}</span>
                <span className="text-slate-400">
                  Approx. {routeInfo.duration}
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
