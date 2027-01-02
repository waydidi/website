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
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/components/i18n-provider";

const POPULAR_DESTINATIONS: {
  name: string;
  subtitle: string;
  query: string;
  kind: "airport" | "city";
  location: { lat: number; lng: number };
}[] = [
  {
    name: "Chiang Mai",
    subtitle: "Thailand",
    query: "Chiang Mai, Thailand",
    kind: "city",
    location: { lat: 18.7883, lng: 98.9853 },
  },
  {
    name: "Bangkok",
    subtitle: "Thailand",
    query: "Bangkok, Thailand",
    kind: "city",
    location: { lat: 13.7563, lng: 100.5018 },
  },
  {
    name: "Chiang Rai",
    subtitle: "Thailand",
    query: "Chiang Rai, Thailand",
    kind: "city",
    location: { lat: 19.9105, lng: 99.8406 },
  },
  {
    name: "Pattaya",
    subtitle: "Thailand",
    query: "Pattaya, Chon Buri, Thailand",
    kind: "city",
    location: { lat: 12.9236, lng: 100.8825 },
  },
  {
    name: "Bangkok Suvarnabhumi International Airport",
    subtitle: "Thailand",
    query: "Suvarnabhumi Airport, Bangkok, Thailand",
    kind: "airport",
    location: { lat: 13.69, lng: 100.7501 },
  },
  {
    name: "Don Mueang International Airport (DMK)",
    subtitle: "Thailand",
    query: "Don Mueang International Airport, Bangkok, Thailand",
    kind: "airport",
    location: { lat: 13.9126, lng: 100.6067 },
  },
  {
    name: "Phuket",
    subtitle: "Thailand",
    query: "Phuket, Thailand",
    kind: "city",
    location: { lat: 7.8804, lng: 98.3923 },
  },
  {
    name: "Phuket International Airport (HKT)",
    subtitle: "Thailand",
    query: "Phuket International Airport, Phuket, Thailand",
    kind: "airport",
    location: { lat: 8.1132, lng: 98.3169 },
  },
  {
    name: "Hua Hin",
    subtitle: "Thailand",
    query: "Hua Hin, Prachuap Khiri Khan, Thailand",
    kind: "city",
    location: { lat: 12.5684, lng: 99.9577 },
  },
  {
    name: "Krabi",
    subtitle: "Thailand",
    query: "Krabi, Thailand",
    kind: "city",
    location: { lat: 8.0863, lng: 98.9063 },
  },
  {
    name: "Ayutthaya",
    subtitle: "Thailand",
    query: "Phra Nakhon Si Ayutthaya, Thailand",
    kind: "city",
    location: { lat: 14.3532, lng: 100.5689 },
  },
  {
    name: "Koh Chang",
    subtitle: "Thailand",
    query: "Ko Chang, Trat, Thailand",
    kind: "city",
    location: { lat: 12.047, lng: 102.3137 },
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
  desktopDropdown = false,
  onActiveFieldChange,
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
  /** Desktop hero search bar: highlight active From/To pill and show floating popover dropdown. */
  desktopDropdown?: boolean;
  onActiveFieldChange?: (field: "pickup" | "dropoff" | null) => void;
}) {
  const { t } = useI18n();
  const pickupInputId = useId();
  const dropoffInputId = useId();
  const desktopListboxId = useId();
  const pickupRef = useRef<HTMLInputElement>(null);
  const dropoffRef = useRef<HTMLInputElement>(null);
  const pickupWrapRef = useRef<HTMLDivElement>(null);
  const dropoffWrapRef = useRef<HTMLDivElement>(null);
  const desktopPopoverRef = useRef<HTMLDivElement>(null);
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
  const [desktopOpenField, setDesktopOpenField] = useState<"pickup" | "dropoff" | null>(null);
  const [desktopHasTyped, setDesktopHasTyped] = useState(false);
  const [desktopSearchState, setDesktopSearchState] = useState<{
    query: string;
    items: PlaceSuggestionItem[];
  }>({ query: "", items: [] });
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);
  const sheetContentRef = useRef<HTMLDivElement>(null);
  const focusTimerRef = useRef<number | null>(null);
  const desktopDropdownEnabled = connectedMobile && desktopDropdown;
  const effectiveDesktopField =
    desktopDropdownEnabled && !(pickupOnly && desktopOpenField === "dropoff")
      ? desktopOpenField
      : null;
  const onActiveFieldChangeRef = useRef(onActiveFieldChange);
  useEffect(() => {
    onActiveFieldChangeRef.current = onActiveFieldChange;
  });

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
    const pickupAutocomplete = !desktopDropdownEnabled
      ? attachPlaceAutocomplete(pickupRef.current, selectPickup)
      : null;
    const dropoffAutocomplete =
      !desktopDropdownEnabled && dropoffRef.current
        ? attachPlaceAutocomplete(dropoffRef.current, selectDropoff)
        : null;
    autocompletesRef.current = [pickupAutocomplete, dropoffAutocomplete].filter(Boolean);
    calculate();
    return () => {
      ++requestVersion;
      activeAbort?.abort();
      pickupAutocomplete?.dispose();
      dropoffAutocomplete?.dispose();
      clearPolyline();
      calculateRef.current = null;
      autocompletesRef.current = [];
    };
  }, [mapReady, pickupOnly, showPreviewMap, optionalDropoff, desktopDropdownEnabled]);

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

  const desktopQuery =
    effectiveDesktopField === "pickup"
      ? pickup
      : effectiveDesktopField === "dropoff"
        ? dropoff
        : "";
  const desktopTrimmed = desktopQuery.trim();
  const desktopSearchActive = desktopHasTyped && desktopTrimmed.length >= 2;
  const desktopResults =
    desktopSearchActive && desktopSearchState.query === desktopTrimmed
      ? desktopSearchState.items
      : [];
  const desktopLoading =
    Boolean(effectiveDesktopField) &&
    desktopSearchActive &&
    desktopSearchState.query !== desktopTrimmed;

  const updatePopoverPosition = useCallback((field: "pickup" | "dropoff" | null) => {
    if (!field || typeof window === "undefined") {
      setPopoverPos(null);
      return;
    }
    const anchor = field === "pickup" ? pickupWrapRef.current : dropoffWrapRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const popoverWidth = Math.min(380, window.innerWidth - 32);
    const maxLeft = Math.max(16, window.innerWidth - popoverWidth - 16);
    const top = Math.round(rect.bottom + 12);
    const maxHeight = Math.max(220, Math.min(416, Math.round(window.innerHeight - top - 16)));
    setPopoverPos({
      top,
      left: Math.max(16, Math.min(Math.round(rect.left), maxLeft)),
      maxHeight,
    });
  }, []);

  useEffect(() => {
    onActiveFieldChangeRef.current?.(effectiveDesktopField);
  }, [effectiveDesktopField]);

  useLayoutEffect(() => {
    if (!effectiveDesktopField) return;
    const rafId = window.requestAnimationFrame(() => updatePopoverPosition(effectiveDesktopField));
    const sync = () => {
      if (isCompactViewport()) {
        setDesktopOpenField(null);
        setDesktopHasTyped(false);
        return;
      }
      updatePopoverPosition(effectiveDesktopField);
    };
    window.addEventListener("resize", sync);
    window.addEventListener("scroll", sync, true);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", sync);
      window.removeEventListener("scroll", sync, true);
    };
  }, [effectiveDesktopField, updatePopoverPosition]);

  useEffect(() => {
    if (!effectiveDesktopField) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        pickupWrapRef.current?.contains(target) ||
        dropoffWrapRef.current?.contains(target) ||
        desktopPopoverRef.current?.contains(target)
      ) {
        return;
      }
      setDesktopOpenField(null);
      setDesktopHasTyped(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDesktopOpenField(null);
        setDesktopHasTyped(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [effectiveDesktopField]);

  // Desktop popover: live Google Places search while typing (>= 2 chars).
  useEffect(() => {
    if (!effectiveDesktopField || !desktopSearchActive) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const items = await fetchPlaceSuggestions(desktopTrimmed, bounds);
      if (!cancelled) {
        setDesktopSearchState({ query: desktopTrimmed, items });
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [effectiveDesktopField, desktopSearchActive, desktopTrimmed, bounds]);

  const openDesktopDropdown = (field: "pickup" | "dropoff") => {
    if (!desktopDropdownEnabled || isCompactViewport()) return;
    if (desktopOpenField !== field) {
      setDesktopHasTyped(false);
    }
    setDesktopOpenField(field);
    setHighlightedIndex(-1);
    updatePopoverPosition(field);
  };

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

  const pickPopularDestination = (
    preset: (typeof POPULAR_DESTINATIONS)[number],
    fieldOverride?: "pickup" | "dropoff",
  ) => {
    const field = fieldOverride ?? activeSheet;
    if (!field) return;
    applyPlaceSelection(field, {
      placeId: "",
      address: preset.name,
      location: preset.location,
    });
    setActiveSheet(null);
    setDesktopOpenField(null);
    setDesktopHasTyped(false);
    setHighlightedIndex(-1);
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

  const pickLiveSuggestion = async (
    item: PlaceSuggestionItem,
    fieldOverride?: "pickup" | "dropoff",
  ) => {
    const field = fieldOverride ?? activeSheet;
    if (!field) return;
    setActiveSheet(null);
    setDesktopOpenField(null);
    setDesktopHasTyped(false);
    setHighlightedIndex(-1);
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

  const desktopMatchingPopular =
    desktopSearchActive
      ? POPULAR_DESTINATIONS.filter(
          (d) =>
            d.name.toLowerCase().includes(desktopTrimmed.toLowerCase()) ||
            d.subtitle.toLowerCase().includes(desktopTrimmed.toLowerCase()),
        )
      : POPULAR_DESTINATIONS;
  const desktopShowingLive = desktopSearchActive && desktopResults.length > 0;
  const desktopOptionCount = desktopShowingLive
    ? desktopResults.length
    : desktopMatchingPopular.length;

  const handleDesktopKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    field: "pickup" | "dropoff",
  ) => {
    if (!desktopDropdownEnabled || isCompactViewport()) return;
    if (event.key === "Escape") {
      if (effectiveDesktopField) {
        event.preventDefault();
        setDesktopOpenField(null);
        setDesktopHasTyped(false);
        setHighlightedIndex(-1);
      }
      return;
    }
    if (event.key === "Tab") {
      setDesktopOpenField(null);
      setDesktopHasTyped(false);
      setHighlightedIndex(-1);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (effectiveDesktopField !== field) {
        openDesktopDropdown(field);
        setHighlightedIndex(desktopOptionCount > 0 ? 0 : -1);
        return;
      }
      if (desktopOptionCount > 0) {
        setHighlightedIndex((prev) => (prev + 1) % desktopOptionCount);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (effectiveDesktopField !== field) {
        openDesktopDropdown(field);
        setHighlightedIndex(desktopOptionCount > 0 ? desktopOptionCount - 1 : -1);
        return;
      }
      if (desktopOptionCount > 0) {
        setHighlightedIndex((prev) => (prev <= 0 ? desktopOptionCount - 1 : prev - 1));
      }
      return;
    }
    if (event.key === "Enter" && effectiveDesktopField === field && highlightedIndex >= 0) {
      event.preventDefault();
      if (desktopShowingLive) {
        const chosen = desktopResults[highlightedIndex];
        if (chosen) void pickLiveSuggestion(chosen, field);
      } else {
        const chosen = desktopMatchingPopular[highlightedIndex];
        if (chosen) pickPopularDestination(chosen, field);
      }
    }
  };

  const clearPickup = () => {
    pickupPlaceIdRef.current = "";
    pickupLocationRef.current = null;
    onPickupPlaceChange?.("", null);
    setRouteInfo(null);
    onRouteChange(null);
    onPickupChange("");
    setDesktopHasTyped(false);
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
    setDesktopHasTyped(false);
    if (!isCompactViewport()) {
      dropoffRef.current?.focus();
    }
  };

  const pickupActiveDesktop = effectiveDesktopField === "pickup";
  const dropoffActiveDesktop = effectiveDesktopField === "dropoff";
  const hidePickupDivider = pickupActiveDesktop || dropoffActiveDesktop;
  const hideDropoffDivider = dropoffActiveDesktop;

  const fieldClass =
    "block h-[22px] w-full bg-transparent text-[15.5px] leading-[22px] font-normal text-[#15161C] outline-none placeholder:font-normal placeholder:text-[#5B616E]";
  const clearButtonClass =
    "group -mr-1.5 flex size-8 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60";
  const clearCircleClass =
    "grid size-[22px] place-items-center rounded-full bg-[#E1E4E8] text-[#4B5563] transition group-hover:bg-[#D2D6DC] group-hover:text-[#15161C]";
  return (
    <>
      <div
        ref={pickupWrapRef}
        data-active-pill={pickupActiveDesktop ? "true" : undefined}
        onClick={() => {
          if (desktopDropdownEnabled && !isCompactViewport()) {
            pickupRef.current?.focus();
            openDesktopDropdown("pickup");
          }
        }}
        className={`relative block min-w-0 ${
          connectedMobile
            ? `order-1 border-b border-[#EAECEF] lg:border-b-0 lg:border-r ${
                hidePickupDivider ? "lg:border-r-transparent" : "lg:border-[#EAECEF]"
              } ${
                pickupActiveDesktop
                  ? "lg:z-10 lg:-my-2 lg:-ml-3 lg:rounded-full lg:bg-white lg:shadow-[0_6px_24px_rgba(15,23,42,0.12)]"
                  : ""
              }`
            : ""
        }`}
      >
        <div
          className={
            connectedMobile
              ? `flex items-center gap-2 py-3 transition ${
                  pickupActiveDesktop ? "lg:py-4 lg:pl-7 lg:pr-4" : "lg:px-4 lg:py-2"
                }`
              : "flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 px-4 shadow-sm transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/40 lg:min-h-[88px] lg:gap-3 lg:px-5"
          }
        >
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
              role={desktopDropdownEnabled ? "combobox" : undefined}
              aria-haspopup={desktopDropdownEnabled ? "listbox" : undefined}
              aria-expanded={desktopDropdownEnabled ? pickupActiveDesktop : undefined}
              aria-controls={desktopDropdownEnabled && pickupActiveDesktop ? desktopListboxId : undefined}
              aria-autocomplete={desktopDropdownEnabled ? "list" : undefined}
              onFocus={() => {
                if (desktopDropdownEnabled && !isCompactViewport()) {
                  openDesktopDropdown("pickup");
                }
              }}
              onClick={(event) => {
                if (connectedMobile && isCompactViewport()) {
                  event.preventDefault();
                  event.currentTarget.blur();
                  openMobileSheet("pickup");
                  return;
                }
                if (desktopDropdownEnabled && !isCompactViewport()) {
                  openDesktopDropdown("pickup");
                }
              }}
              onKeyDown={(event) => handleDesktopKeyDown(event, "pickup")}
              onChange={(event) => {
                pickupPlaceIdRef.current = "";
                pickupLocationRef.current = null;
                onPickupPlaceChange?.("", null);
                setRouteInfo(null);
                onRouteChange(null);
                onPickupChange(event.target.value);
                if (desktopDropdownEnabled && !isCompactViewport()) {
                  setDesktopHasTyped(true);
                  setDesktopOpenField("pickup");
                  setHighlightedIndex(-1);
                }
              }}
              className={`${fieldClass} ${connectedMobile ? "mt-0.5 truncate" : ""}`}
              placeholder={t("route.pickupPlaceholder")}
              aria-label={t("route.pickupLabel")}
              autoComplete="off"
            />
          </label>
          {pickup.length > 0 && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                clearPickup();
              }}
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
        ref={dropoffWrapRef}
        data-active-pill={dropoffActiveDesktop ? "true" : undefined}
        onClick={() => {
          if (desktopDropdownEnabled && !isCompactViewport()) {
            dropoffRef.current?.focus();
            openDesktopDropdown("dropoff");
          }
        }}
        className={`relative block min-w-0 ${
          connectedMobile
            ? `order-2 border-b border-[#EAECEF] lg:border-b-0 lg:border-r ${
                hideDropoffDivider ? "lg:border-r-transparent" : "lg:border-[#EAECEF]"
              } ${
                dropoffActiveDesktop
                  ? "lg:z-10 lg:-my-2 lg:rounded-full lg:bg-white lg:shadow-[0_6px_24px_rgba(15,23,42,0.12)]"
                  : ""
              }`
            : "mt-3 lg:mt-0"
        }`}
      >
        <div
          className={
            connectedMobile
              ? `flex items-center gap-2 py-3 transition ${
                  dropoffActiveDesktop ? "lg:px-5 lg:py-4" : "lg:px-4 lg:py-2"
                }`
              : "flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 px-4 shadow-sm transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/40 lg:min-h-[88px] lg:gap-3 lg:px-5"
          }
        >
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
              role={desktopDropdownEnabled ? "combobox" : undefined}
              aria-haspopup={desktopDropdownEnabled ? "listbox" : undefined}
              aria-expanded={desktopDropdownEnabled ? dropoffActiveDesktop : undefined}
              aria-controls={desktopDropdownEnabled && dropoffActiveDesktop ? desktopListboxId : undefined}
              aria-autocomplete={desktopDropdownEnabled ? "list" : undefined}
              onFocus={() => {
                if (desktopDropdownEnabled && !isCompactViewport()) {
                  openDesktopDropdown("dropoff");
                }
              }}
              onClick={(event) => {
                if (connectedMobile && isCompactViewport()) {
                  event.preventDefault();
                  event.currentTarget.blur();
                  openMobileSheet("dropoff");
                  return;
                }
                if (desktopDropdownEnabled && !isCompactViewport()) {
                  openDesktopDropdown("dropoff");
                }
              }}
              onKeyDown={(event) => handleDesktopKeyDown(event, "dropoff")}
              onChange={(event) => {
                dropoffPlaceIdRef.current = "";
                dropoffLocationRef.current = null;
                onDropoffPlaceChange?.("", null);
                setRouteInfo(null);
                onRouteChange(null);
                onDropoffChange(event.target.value);
                if (desktopDropdownEnabled && !isCompactViewport()) {
                  setDesktopHasTyped(true);
                  setDesktopOpenField("dropoff");
                  setHighlightedIndex(-1);
                }
              }}
              className={`${fieldClass} ${connectedMobile ? "mt-0.5 truncate" : ""}`}
              placeholder={optionalDropoff ? "Same as pickup if empty" : t("route.dropoffPlaceholder")}
              aria-label={t("route.dropoffLabel")}
              autoComplete="off"
            />
          </label>
          {dropoff.length > 0 && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                clearDropoff();
              }}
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
      {effectiveDesktopField &&
        popoverPos &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={desktopPopoverRef}
            data-testid="desktop-location-dropdown"
            data-dropdown-field={effectiveDesktopField}
            style={{ top: popoverPos.top, left: popoverPos.left, maxHeight: popoverPos.maxHeight }}
            className="font-search fixed z-[70] flex w-[380px] max-w-[calc(100vw-32px)] flex-col overflow-hidden rounded-[24px] border border-[#E6E9EF] bg-white text-[#15161C] shadow-[0_14px_40px_rgba(15,23,42,0.18)]"
          >
            <div
              id={desktopListboxId}
              role="listbox"
              aria-label={
                effectiveDesktopField === "dropoff"
                  ? "Drop-off suggestions"
                  : "Pick-up suggestions"
              }
              className="min-h-0 flex-1 overflow-y-auto p-2.5"
            >
              {desktopSearchActive && desktopLoading && (
                <div className="px-3.5 py-3 text-[14px] text-[#5B616E]">Searching places…</div>
              )}
              {desktopShowingLive &&
                desktopResults.map((item, idx) => (
                  <button
                    key={item.placeId}
                    type="button"
                    role="option"
                    aria-selected={highlightedIndex === idx}
                    translate="no"
                    data-no-translate="true"
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => void pickLiveSuggestion(item, effectiveDesktopField)}
                    className={`flex w-full cursor-pointer items-center gap-3.5 rounded-[16px] px-3.5 py-3 text-left transition hover:bg-[#F2F4F8] ${
                      highlightedIndex === idx ? "bg-[#F2F4F8]" : ""
                    }`}
                  >
                    <MapPin size={22} className="shrink-0 text-[#667085]" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15.5px] font-medium leading-[1.3] text-[#15161C]">
                        {item.mainText}
                      </span>
                      <span className="mt-0.5 block truncate text-[14px] leading-[1.35] text-[#5B616E]">
                        {item.secondaryText}
                      </span>
                    </span>
                  </button>
                ))}
              {!desktopShowingLive &&
                !desktopLoading &&
                desktopMatchingPopular.map((preset, idx) => (
                  <button
                    key={preset.name}
                    type="button"
                    role="option"
                    aria-selected={highlightedIndex === idx}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => pickPopularDestination(preset, effectiveDesktopField)}
                    className={`flex w-full cursor-pointer items-center gap-3.5 rounded-[16px] px-3.5 py-3 text-left transition hover:bg-[#F2F4F8] ${
                      highlightedIndex === idx ? "bg-[#F2F4F8]" : ""
                    }`}
                  >
                    {preset.kind === "airport" ? (
                      <Plane size={22} className="shrink-0 text-[#667085]" aria-hidden="true" />
                    ) : (
                      <Building2 size={22} className="shrink-0 text-[#667085]" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15.5px] font-medium leading-[1.3] text-[#15161C]">
                        {preset.name}
                      </span>
                      <span className="mt-0.5 block text-[14px] leading-[1.35] text-[#5B616E]">
                        {preset.subtitle}
                      </span>
                    </span>
                  </button>
                ))}
              {!desktopShowingLive &&
                !desktopLoading &&
                desktopSearchActive &&
                desktopMatchingPopular.length === 0 && (
                  <div className="px-3.5 py-3 text-[14px] text-[#5B616E]">
                    No matching places found. Try another city, hotel, or airport.
                  </div>
                )}
            </div>
            <div className="shrink-0 rounded-b-[24px] border-t border-[#EAECEF] bg-white px-5 py-3.5">
              <div className="flex items-center gap-3.5">
                <Route size={20} className="shrink-0 text-[#5E6472]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[14px] leading-[1.35] text-[#4B5563]">
                    Can&apos;t find it or need a round trip?
                  </p>
                  <Link
                    href="/contact"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setDesktopOpenField(null);
                      setDesktopHasTyped(false);
                    }}
                    className="mt-0.5 inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand-deep hover:underline"
                  >
                    <span>Request a custom route</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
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
                <div className="flex items-center gap-3.5">
                  <Route size={20} className="shrink-0 text-[#5E6472]" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[14px] leading-[1.35] text-[#4B5563]">
                      Can&apos;t find it or need a round trip?
                    </p>
                    <Link
                      href="/contact"
                      onClick={() => setActiveSheet(null)}
                      className="mt-0.5 inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand-deep hover:underline"
                    >
                      <span>Request a custom route</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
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
