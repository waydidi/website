import { z } from "zod";

const routePointSchema = z
  .object({
    placeId: z.string().trim().min(1).max(256).optional(),
    address: z.string().trim().min(1).max(400).optional(),
  })
  .strict()
  .refine((point) => Boolean(point.placeId || point.address), {
    message: "Either placeId or address is required",
  });

export const routeComputeRequestSchema = z
  .object({
    origin: routePointSchema,
    destination: routePointSchema,
  })
  .strict();

export type RoutePointInput = z.infer<typeof routePointSchema>;
export type RouteComputeRequest = z.infer<typeof routeComputeRequestSchema>;

export function toRoutesWaypoint(point: RoutePointInput): { placeId: string } | { address: string } {
  if (point.placeId) return { placeId: point.placeId };
  return { address: point.address ?? "" };
}

export function parseRoutesDurationSeconds(duration?: string): number {
  if (!duration) return 0;
  const parsed = Number.parseFloat(duration.replace(/s$/i, ""));
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
}

export function formatRouteDistance(distanceMeters: number): string {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return "0 km";
  if (distanceMeters < 1000) return `${Math.round(distanceMeters)} m`;
  if (distanceMeters >= 100_000) return `${Math.round(distanceMeters / 1000)} km`;
  return `${Math.round(distanceMeters / 100) / 10} km`;
}

export function formatRouteDuration(durationSeconds: number): string {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return "1 min";
  const totalMinutes = Math.max(1, Math.round(durationSeconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min${minutes === 1 ? "" : "s"}`;
  if (minutes === 0) return `${hours} hr${hours === 1 ? "" : "s"}`;
  return `${hours} hr${hours === 1 ? "" : "s"} ${minutes} min${minutes === 1 ? "" : "s"}`;
}

export function decodeEncodedPolyline(encoded: string): Array<{ lat: number; lng: number }> {
  const points: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }

  return points;
}
