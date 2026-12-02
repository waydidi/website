"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useRef, useState } from "react";
import { routeMidpoint } from "@/lib/route-midpoint";
import { decodePolyline } from "@/lib/demo-route";
import { useI18n } from "@/components/i18n-provider";

declare global {
  interface Window {
    google?: any;
  }
}

export type CleanMapQuote = {
  distanceMeters: number;
  durationSeconds: number;
  averageDurationMinutes?: number;
  encodedPolyline?: string;
  pickup?: { latitude: number; longitude: number };
  dropoff?: { latitude: number; longitude: number };
  path?: [number, number][];
};

export type CleanMapArea = {
  name: string;
  polygons: [number, number][][];
  pickup?: { lat: number; lng: number } | null;
  dropoff?: { lat: number; lng: number } | null;
};

type MapEngine = "idle" | "google" | "leaflet";

const MAP_FONT = `-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif`;

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function shortMapPlace(value: string) {
  return value.split(",")[0]?.trim() || value;
}

function teardrop(fill: string) {
  return `<svg width="32" height="40" viewBox="0 0 40 50" style="display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.28))"><path d="M20 49c-.9 0-1.6-.7-2.2-1.6C12.6 39.6 2.5 31.8 2.5 20 2.5 10.3 10.3 2.5 20 2.5S37.5 10.3 37.5 20c0 11.8-10.1 19.6-15.3 27.4-.6.9-1.3 1.6-2.2 1.6Z" fill="${fill}" stroke="#fff" stroke-width="2.5"/><circle cx="20" cy="20" r="7.5" fill="#fff"/></svg>`;
}

const PIN_HEAD = 28;
const HEAD_CENTRE = 23;

function placeTag(name: string, side: "right" | "left") {
  const pad =
    side === "right"
      ? `padding:0 14px 0 ${PIN_HEAD / 2 + 10}px`
      : `padding:0 ${PIN_HEAD / 2 + 10}px 0 14px`;
  return `<div style="display:flex;align-items:center;gap:8px;height:${PIN_HEAD}px;width:max-content;max-width:210px;${pad};border-radius:999px;background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.16);font:600 13px/1 ${MAP_FONT};color:#1C1C1C;white-space:nowrap;box-sizing:border-box"><span style="overflow:hidden;text-overflow:ellipsis">${escapeHtml(name)}</span></div>`;
}

function pinMarker(name: string, color: string, side: "right" | "left") {
  const tagTop = -HEAD_CENTRE - PIN_HEAD / 2;
  const tag =
    side === "right"
      ? `<div style="position:absolute;left:0;top:${tagTop}px">${placeTag(name, "right")}</div>`
      : `<div style="position:absolute;right:0;top:${tagTop}px">${placeTag(name, "left")}</div>`;
  return `<div style="position:relative;width:0;height:0">${tag}<div style="position:absolute;left:-16px;top:-39px">${teardrop(color)}</div></div>`;
}

export const waydidiPickupPin = (name: string) => pinMarker(name, "#E8543C", "right");
export const waydidiDropoffPin = (name: string) => pinMarker(name, "#3478F6", "left");

function meetingPointPin(label: string) {
  return `<div style="position:relative;width:0;height:0">
    <div style="position:absolute;left:50%;top:-72px;transform:translateX(-50%);white-space:nowrap;border-radius:8px;background:#FF8A05;color:#21140A;font:700 12px/1 ${MAP_FONT};padding:6px 10px;box-shadow:0 3px 10px rgba(0,0,0,.18)">${escapeHtml(label)}</div>
    <div style="position:absolute;left:-16px;top:-39px">${teardrop("#FF8A05")}</div>
  </div>`;
}

function htmlOverlay(maps: any, map: any, position: any, html: string, anchor: "point" | "centre") {
  const Overlay = class extends maps.OverlayView {
    div?: HTMLDivElement;
    onAdd() {
      this.div = document.createElement("div");
      this.div.style.position = "absolute";
      this.div.innerHTML = html;
      this.getPanes()?.floatPane.appendChild(this.div);
    }
    draw() {
      const point = this.getProjection()?.fromLatLngToDivPixel(position);
      if (!point || !this.div) return;
      if (anchor === "point") {
        this.div.style.left = `${point.x}px`;
        this.div.style.top = `${point.y}px`;
        return;
      }
      const { offsetWidth: w, offsetHeight: h } = this.div;
      this.div.style.left = `${point.x - w / 2}px`;
      this.div.style.top = `${point.y - h / 2}px`;
    }
    onRemove() {
      this.div?.remove();
    }
  };
  const overlay = new Overlay();
  overlay.setMap(map);
  return overlay;
}

const GREY_MAP = [
  { elementType: "geometry", stylers: [{ color: "#F3F4F6" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#6B7280" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#FFFFFF" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ visibility: "on" }, { color: "#DCEFD9" }] },
  { featureType: "transit", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "geometry.fill", stylers: [{ color: "#FFFFFF" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#D5D8DD" }] },
  { featureType: "road.highway", elementType: "geometry.fill", stylers: [{ color: "#E4E6EA" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#A9D3F5" }] },
];

// Clean brand route line (no traffic colors).
const ROUTE_CASING = "#21140A";
const ROUTE_STROKE = "#FF8A05";

let leafletPromise: Promise<void> | null = null;
export function loadLeaflet() {
  leafletPromise ??= new Promise<void>((resolve, reject) => {
    if ((window as any).L) return resolve();
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";
    document.head.appendChild(css);
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      leafletPromise = null;
      reject(new Error("Leaflet failed to load"));
    };
    document.head.appendChild(script);
  });
  return leafletPromise;
}

// Session-level singleton so /api/maps/config and map scripts are fetched at most once across steps.
let resolvedEngine: MapEngine = "idle";
let enginePromise: Promise<MapEngine> | null = null;

function ensureMapEngine(): Promise<MapEngine> {
  if (resolvedEngine !== "idle") return Promise.resolve(resolvedEngine);
  if (typeof window !== "undefined" && window.google?.maps) {
    resolvedEngine = "google";
    return Promise.resolve("google");
  }
  enginePromise ??= (async (): Promise<MapEngine> => {
    try {
      const response = await fetch("/api/maps/config", { cache: "no-store" });
      const { apiKey } = (await response.json()) as { apiKey?: string };
      if (!apiKey) {
        await loadLeaflet();
        resolvedEngine = "leaflet";
        return "leaflet";
      }
      await new Promise<void>((resolve, reject) => {
        if (window.google?.maps) return resolve();
        const existing = document.querySelector<HTMLScriptElement>("script[data-waydidi-google-maps]");
        if (existing) {
          existing.addEventListener("load", () => resolve(), { once: true });
          existing.addEventListener("error", () => reject(new Error("Google Maps failed")), { once: true });
          return;
        }
        const script = document.createElement("script");
        script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=geometry&v=weekly`;
        script.async = true;
        script.dataset.waydidiGoogleMaps = "true";
        script.addEventListener("load", () => resolve(), { once: true });
        script.addEventListener("error", () => reject(new Error("Google Maps failed")), { once: true });
        document.head.appendChild(script);
      });
      resolvedEngine = "google";
      return "google";
    } catch {
      enginePromise = null;
      await loadLeaflet();
      resolvedEngine = "leaflet";
      return "leaflet";
    }
  })();
  return enginePromise;
}

/**
 * Clean A → B route map with Waydidi's teardrop pins and a solid brand route line
 * (explicitly without live traffic overlay colors). Supports Google Maps with automatic
 * Leaflet/OSM fallback, hourly service area polygons, and single-pin airport meeting point mode.
 */
export function RouteMapPanel({
  pickup,
  dropoff,
  quote,
  area,
  mode = "route",
  meetingPointLabel = "Meeting point",
  className = "h-[230px] w-full",
}: {
  pickup: string;
  dropoff: string;
  quote: CleanMapQuote | null;
  area?: CleanMapArea | null;
  mode?: "route" | "meeting_point";
  meetingPointLabel?: string;
  className?: string;
}) {
  const { t } = useI18n();
  const mapRef = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<MapEngine>(() =>
    resolvedEngine !== "idle" ? resolvedEngine : "idle",
  );

  useEffect(() => {
    if (engine !== "idle") return;
    let alive = true;
    ensureMapEngine()
      .then((next) => {
        if (alive) setEngine(next);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [engine]);

  const pickupLat = quote?.pickup?.latitude ?? null;
  const pickupLng = quote?.pickup?.longitude ?? null;
  const dropoffLat = quote?.dropoff?.latitude ?? null;
  const dropoffLng = quote?.dropoff?.longitude ?? null;
  const encodedPolyline = quote?.encodedPolyline ?? "";
  const pathKey = quote?.path ? `${quote.path.length}:${quote.path[0]?.[0] ?? ""}` : "";
  const areaKey = area
    ? `${area.name}|${area.pickup?.lat ?? ""},${area.pickup?.lng ?? ""}|${area.dropoff?.lat ?? ""},${area.dropoff?.lng ?? ""}`
    : "";

  const travelMinutes = quote ? quote.averageDurationMinutes ?? quote.durationSeconds / 60 : null;
  const travelText =
    travelMinutes == null
      ? null
      : travelMinutes >= 60
        ? t("results.hoursMinutes", {
            hours: Math.floor(travelMinutes / 60),
            minutes: Math.round(travelMinutes % 60),
          })
        : t("results.minutes", { minutes: Math.max(1, Math.round(travelMinutes)) });

  const routeBadge =
    mode === "route" && quote && travelText
      ? `<div style="white-space:nowrap;border-radius:999px;background:#21140A;padding:5px 12px;font:600 12px/1.2 ${MAP_FONT};color:#FFFFFF;box-shadow:0 4px 12px rgba(0,0,0,.2)">${escapeHtml(travelText)} · ${escapeHtml(t("results.km", { km: (quote.distanceMeters / 1000).toFixed(1) }))}</div>`
      : "";

  const pickupLabel = shortMapPlace(pickup);
  const dropoffLabel = shortMapPlace(dropoff);

  // Google Maps renderer (no traffic colors).
  useEffect(() => {
    if (engine !== "google" || !mapRef.current || !window.google?.maps) return;
    const maps = window.google.maps;

    if (mode === "meeting_point" && pickupLat != null && pickupLng != null) {
      const center = { lat: pickupLat, lng: pickupLng };
      const map = new maps.Map(mapRef.current, {
        center,
        zoom: 15,
        disableDefaultUI: true,
        clickableIcons: false,
        gestureHandling: "cooperative",
        styles: GREY_MAP,
      });
      const overlay = htmlOverlay(maps, map, new maps.LatLng(center), meetingPointPin(meetingPointLabel), "point");
      return () => overlay.setMap(null);
    }

    if (area) {
      const pickupPoint = area.pickup ?? null;
      const dropoffPoint =
        area.dropoff &&
        (!pickupPoint ||
          Math.hypot(area.dropoff.lat - pickupPoint.lat, area.dropoff.lng - pickupPoint.lng) > 0.001)
          ? area.dropoff
          : null;
      const map = new maps.Map(mapRef.current, {
        disableDefaultUI: true,
        clickableIcons: false,
        gestureHandling: "cooperative",
        styles: GREY_MAP,
      });
      const shapes = area.polygons.map(
        (ring) =>
          new maps.Polygon({
            map,
            paths: ring.map(([lat, lng]) => ({ lat, lng })),
            strokeColor: ROUTE_STROKE,
            strokeOpacity: 0.75,
            strokeWeight: 3,
            fillColor: ROUTE_STROKE,
            fillOpacity: 0.12,
            clickable: false,
          }),
      );
      const overlays = [
        ...(dropoffPoint
          ? [htmlOverlay(maps, map, new maps.LatLng(dropoffPoint), waydidiDropoffPin(dropoffLabel), "point")]
          : []),
        ...(pickupPoint
          ? [htmlOverlay(maps, map, new maps.LatLng(pickupPoint), waydidiPickupPin(pickupLabel), "point")]
          : []),
      ];
      const bounds = new maps.LatLngBounds();
      area.polygons.flat().forEach(([lat, lng]) => bounds.extend({ lat, lng }));
      if (pickupPoint) bounds.extend(pickupPoint);
      if (dropoffPoint) bounds.extend(dropoffPoint);
      map.fitBounds(bounds, { top: 52, right: 32, bottom: 28, left: 32 });
      return () => {
        overlays.forEach((o) => o.setMap(null));
        shapes.forEach((s) => s.setMap(null));
      };
    }

    if (pickupLat == null || pickupLng == null || dropoffLat == null || dropoffLng == null) return;
    const map = new maps.Map(mapRef.current, {
      disableDefaultUI: true,
      clickableIcons: false,
      gestureHandling: "cooperative",
      styles: GREY_MAP,
    });
    const pickupCoord = { lat: pickupLat, lng: pickupLng };
    const dropoffCoord = { lat: dropoffLat, lng: dropoffLng };
    const route =
      encodedPolyline && maps.geometry?.encoding
        ? maps.geometry.encoding.decodePath(encodedPolyline)
        : quote?.path?.length
          ? quote.path.map(([lat, lng]) => new maps.LatLng(lat, lng))
          : [new maps.LatLng(pickupCoord), new maps.LatLng(dropoffCoord)];

    const lines = [
      new maps.Polyline({ map, path: route, strokeColor: ROUTE_CASING, strokeOpacity: 0.25, strokeWeight: 8 }),
      new maps.Polyline({ map, path: route, strokeColor: ROUTE_STROKE, strokeOpacity: 1, strokeWeight: 5 }),
    ];
    const overlays = [
      htmlOverlay(maps, map, new maps.LatLng(dropoffCoord), waydidiDropoffPin(dropoffLabel), "point"),
      htmlOverlay(maps, map, new maps.LatLng(pickupCoord), waydidiPickupPin(pickupLabel), "point"),
    ];
    const middle =
      routeBadge && routeMidpoint(route.map((pt: any) => [pt.lat(), pt.lng()] as [number, number]));
    if (middle) overlays.push(htmlOverlay(maps, map, new maps.LatLng(middle[0], middle[1]), routeBadge, "centre"));

    const bounds = new maps.LatLngBounds();
    route.forEach((pt: any) => bounds.extend(pt));
    bounds.extend(pickupCoord);
    bounds.extend(dropoffCoord);
    map.fitBounds(bounds, { top: 58, right: 54, bottom: 32, left: 54 });

    return () => {
      overlays.forEach((o) => o.setMap(null));
      lines.forEach((l) => l.setMap(null));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on primitive geometry values for map stability
  }, [engine, mode, pickupLat, pickupLng, dropoffLat, dropoffLng, encodedPolyline, pathKey, areaKey, pickupLabel, dropoffLabel, meetingPointLabel, routeBadge]);

  // Free Leaflet/OSM fallback renderer (no traffic colors).
  useEffect(() => {
    const L = (window as any).L;
    if (engine !== "leaflet" || !L || !mapRef.current) return;

    if (mode === "meeting_point" && pickupLat != null && pickupLng != null) {
      const center: [number, number] = [pickupLat, pickupLng];
      const map = L.map(mapRef.current, { zoomControl: false, attributionControl: true }).setView(center, 15);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
      const tiles = map.getPane("tilePane");
      if (tiles) tiles.style.filter = "saturate(.35) brightness(1.08) contrast(.9)";
      L.marker(center, {
        icon: L.divIcon({ className: "", html: meetingPointPin(meetingPointLabel), iconSize: [0, 0] }),
        interactive: false,
      }).addTo(map);
      const raf = requestAnimationFrame(() => map.invalidateSize());
      return () => {
        cancelAnimationFrame(raf);
        map.remove();
      };
    }

    if (area) {
      const pickupPoint = area.pickup ?? null;
      const dropoffPoint =
        area.dropoff &&
        (!pickupPoint ||
          Math.hypot(area.dropoff.lat - pickupPoint.lat, area.dropoff.lng - pickupPoint.lng) > 0.001)
          ? area.dropoff
          : null;
      const map = L.map(mapRef.current, { zoomControl: false, attributionControl: true });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
      const tiles = map.getPane("tilePane");
      if (tiles) tiles.style.filter = "saturate(.35) brightness(1.08) contrast(.9)";
      const shape = L.polygon(area.polygons, {
        color: ROUTE_STROKE,
        opacity: 0.75,
        weight: 3,
        fillColor: ROUTE_STROKE,
        fillOpacity: 0.12,
        lineJoin: "round",
        interactive: false,
      }).addTo(map);
      const icon = (html: string) => L.divIcon({ className: "", html, iconSize: [0, 0] });
      const bounds = shape.getBounds();
      if (dropoffPoint) {
        L.marker([dropoffPoint.lat, dropoffPoint.lng], {
          icon: icon(waydidiDropoffPin(dropoffLabel)),
          interactive: false,
          zIndexOffset: 500,
        }).addTo(map);
        bounds.extend([dropoffPoint.lat, dropoffPoint.lng]);
      }
      if (pickupPoint) {
        L.marker([pickupPoint.lat, pickupPoint.lng], {
          icon: icon(waydidiPickupPin(pickupLabel)),
          interactive: false,
          zIndexOffset: 1000,
        }).addTo(map);
        bounds.extend([pickupPoint.lat, pickupPoint.lng]);
      }
      map.fitBounds(bounds, { paddingTopLeft: [32, 48], paddingBottomRight: [32, 24] });
      const raf = requestAnimationFrame(() => map.invalidateSize());
      return () => {
        cancelAnimationFrame(raf);
        map.remove();
      };
    }

    if (pickupLat == null || pickupLng == null || dropoffLat == null || dropoffLng == null) return;
    const pickupCoord: [number, number] = [pickupLat, pickupLng];
    const dropoffCoord: [number, number] = [dropoffLat, dropoffLng];
    const path: [number, number][] = encodedPolyline
      ? decodePolyline(encodedPolyline)
      : quote?.path?.length
        ? quote.path
        : [pickupCoord, dropoffCoord];

    const map = L.map(mapRef.current, { zoomControl: false, attributionControl: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(map);
    const tiles = map.getPane("tilePane");
    if (tiles) tiles.style.filter = "saturate(.35) brightness(1.08) contrast(.9)";

    L.polyline(path, { color: ROUTE_CASING, weight: 8, opacity: 0.25, lineCap: "round", lineJoin: "round" }).addTo(map);
    L.polyline(path, { color: ROUTE_STROKE, weight: 5, opacity: 1, lineCap: "round", lineJoin: "round" }).addTo(map);

    const icon = (html: string) => L.divIcon({ className: "", html, iconSize: [0, 0] });
    L.marker(dropoffCoord, { icon: icon(waydidiDropoffPin(dropoffLabel)), interactive: false, zIndexOffset: 500 }).addTo(map);
    L.marker(pickupCoord, { icon: icon(waydidiPickupPin(pickupLabel)), interactive: false, zIndexOffset: 1000 }).addTo(map);
    const middle = routeBadge && routeMidpoint(path);
    if (middle) {
      L.marker(middle, {
        icon: icon(`<div style="position:absolute;transform:translate(-50%,-50%)">${routeBadge}</div>`),
        interactive: false,
        zIndexOffset: 1500,
      }).addTo(map);
    }
    const routeBounds = L.latLngBounds([...path, pickupCoord, dropoffCoord]);
    map.fitBounds(routeBounds, { paddingTopLeft: [48, 56], paddingBottomRight: [48, 28] });
    const raf = requestAnimationFrame(() => map.invalidateSize());
    return () => {
      cancelAnimationFrame(raf);
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on primitive geometry values for map stability
  }, [engine, mode, pickupLat, pickupLng, dropoffLat, dropoffLng, encodedPolyline, pathKey, areaKey, pickupLabel, dropoffLabel, meetingPointLabel, routeBadge]);

  return (
    <div className={`relative overflow-hidden rounded-2xl bg-[#EDEDED] ${className}`}>
      <div
        ref={mapRef}
        className="absolute inset-0 isolate z-0"
        aria-label={
          mode === "meeting_point"
            ? `Meeting point map for ${pickup}`
            : `Route map from ${pickup} to ${dropoff}`
        }
      />
    </div>
  );
}
