import { z } from "zod";

// Pure validation, payload builder, and response parser for Google Routes API v2
// (`POST https://routes.googleapis.com/directions/v2:computeRoutes`).
// Kept free of runtime/database imports so unit tests run directly with `node --test`.

export const ROUTES_API_ENDPOINT = "https://routes.googleapis.com/directions/v2:computeRoutes";

export const ROUTES_API_FIELD_MASK =
  "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.viewport";

export const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

const latLngSchema = z
  .object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  })
  .strict();

export const routeWaypointSchema = z.union([
  z
    .object({
      placeId: z
        .string()
        .trim()
        .min(3, "placeId must be at least 3 characters.")
        .max(256, "placeId is too long.")
        .regex(/^[A-Za-z0-9_-]+$/, "Invalid placeId format."),
    })
    .strict(),
  z
    .object({
      latLng: latLngSchema,
    })
    .strict(),
]);

export type RouteWaypointInput = z.infer<typeof routeWaypointSchema>;

export const computeRouteInputSchema = z
  .object({
    origin: routeWaypointSchema,
    destination: routeWaypointSchema,
    intermediates: z.array(routeWaypointSchema).max(8, "At most 8 intermediate stops are allowed.").optional(),
    travelMode: z.enum(["DRIVE"]).default("DRIVE"),
    routingPreference: z
      .enum(["TRAFFIC_AWARE", "TRAFFIC_AWARE_OPTIMAL", "TRAFFIC_UNAWARE"])
      .default("TRAFFIC_AWARE"),
    departureTime: z
      .string()
      .trim()
      .datetime({ offset: true, message: "departureTime must be an ISO-8601 timestamp with offset." })
      .optional(),
  })
  .strict();

export type ComputeRouteInput = z.infer<typeof computeRouteInputSchema>;

type GoogleWaypoint =
  | { placeId: string }
  | { location: { latLng: { latitude: number; longitude: number } } };

function toGoogleWaypoint(wp: RouteWaypointInput): GoogleWaypoint {
  if ("placeId" in wp) return { placeId: wp.placeId };
  return {
    location: {
      latLng: {
        latitude: wp.latLng.latitude,
        longitude: wp.latLng.longitude,
      },
    },
  };
}

export function buildGoogleRoutesPayload(input: ComputeRouteInput, nowMs = Date.now()) {
  const payload: Record<string, unknown> = {
    origin: toGoogleWaypoint(input.origin),
    destination: toGoogleWaypoint(input.destination),
    travelMode: input.travelMode,
    routingPreference: input.routingPreference,
    computeAlternativeRoutes: false,
  };

  if (input.intermediates && input.intermediates.length > 0) {
    payload.intermediates = input.intermediates.map(toGoogleWaypoint);
  }

  // Google Routes API rejects past departureTime values; only include when in the future.
  if (input.departureTime) {
    const depMs = Date.parse(input.departureTime);
    if (Number.isFinite(depMs) && depMs > nowMs + 60_000) {
      payload.departureTime = input.departureTime;
      if (input.routingPreference === "TRAFFIC_AWARE_OPTIMAL") {
        payload.trafficModel = "BEST_GUESS";
      }
    }
  }

  return payload;
}

/** Parse Google protobuf Duration string (e.g. "5220s" or "5220.4s") to integer seconds. */
export function parseGoogleDurationSeconds(duration: string | undefined): number | null {
  if (typeof duration !== "string") return null;
  const match = duration.trim().match(/^(\d+(?:\.\d+)?)s$/);
  if (!match) return null;
  const seconds = Math.ceil(Number.parseFloat(match[1]));
  return Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : null;
}

export function formatDistanceText(distanceMeters: number): string {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) return "0 m";
  if (distanceMeters < 1000) return `${Math.round(distanceMeters)} m`;
  const km = distanceMeters / 1000;
  return km >= 100 ? `${Math.round(km)} km` : `${km.toFixed(1).replace(/\.0$/, "")} km`;
}

export function formatDurationText(durationSeconds: number): string {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return "1 min";
  const totalMinutes = Math.max(1, Math.round(durationSeconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins} ${mins === 1 ? "min" : "mins"}`;
  if (mins === 0) return `${hours} ${hours === 1 ? "hr" : "hrs"}`;
  return `${hours} ${hours === 1 ? "hr" : "hrs"} ${mins} ${mins === 1 ? "min" : "mins"}`;
}

export type GoogleRoutesApiResponse = {
  routes?: Array<{
    distanceMeters?: number;
    duration?: string;
    polyline?: { encodedPolyline?: string };
    viewport?: {
      low?: { latitude: number; longitude: number };
      high?: { latitude: number; longitude: number };
    };
  }>;
  error?: { code?: number; status?: string; message?: string };
};

export type NormalizedRouteResult = {
  distanceMeters: number;
  durationSeconds: number;
  distanceText: string;
  durationText: string;
  encodedPolyline: string;
  viewport: {
    low: { latitude: number; longitude: number };
    high: { latitude: number; longitude: number };
  } | null;
};

export function normalizeGoogleRoute(body: GoogleRoutesApiResponse): NormalizedRouteResult | null {
  const first = body.routes?.[0];
  if (!first) return null;
  const distanceMeters = first.distanceMeters;
  const durationSeconds = parseGoogleDurationSeconds(first.duration);
  const encodedPolyline = first.polyline?.encodedPolyline ?? "";
  if (
    typeof distanceMeters !== "number" ||
    !Number.isFinite(distanceMeters) ||
    distanceMeters < 0 ||
    durationSeconds === null
  ) {
    return null;
  }

  const low = first.viewport?.low;
  const high = first.viewport?.high;
  const viewport =
    low &&
    high &&
    Number.isFinite(low.latitude) &&
    Number.isFinite(low.longitude) &&
    Number.isFinite(high.latitude) &&
    Number.isFinite(high.longitude)
      ? { low, high }
      : null;

  return {
    distanceMeters: Math.round(distanceMeters),
    durationSeconds,
    distanceText: formatDistanceText(distanceMeters),
    durationText: formatDurationText(durationSeconds),
    encodedPolyline,
    viewport,
  };
}

export function mapGoogleRoutesError(httpStatus: number, apiStatus?: string): {
  status: number;
  code: string;
  error: string;
} {
  if (httpStatus === 403 || apiStatus === "PERMISSION_DENIED") {
    return {
      status: 502,
      code: "ROUTES_API_DENIED",
      error: "Google Routes API access was denied. Verify Routes API is enabled on GOOGLE_MAPS_SERVER_KEY.",
    };
  }
  if (httpStatus === 400 || apiStatus === "INVALID_ARGUMENT") {
    return {
      status: 400,
      code: "INVALID_ROUTE_WAYPOINT",
      error: "Could not resolve one of the selected locations.",
    };
  }
  if (httpStatus === 429 || apiStatus === "RESOURCE_EXHAUSTED") {
    return {
      status: 503,
      code: "ROUTES_API_QUOTA",
      error: "Route service is busy. Please try again shortly.",
    };
  }
  return {
    status: 502,
    code: "ROUTES_API_UNAVAILABLE",
    error: "Route calculation is temporarily unavailable.",
  };
}

export function formatRouteZodError(error: z.ZodError) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    if (!fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return {
    code: "INVALID_ROUTE_REQUEST",
    error: error.issues[0]?.message ?? "Invalid route request.",
    fieldErrors,
  };
}
