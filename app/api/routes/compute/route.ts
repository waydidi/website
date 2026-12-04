import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import {
  formatRouteDistance,
  formatRouteDuration,
  parseRoutesDurationSeconds,
  routeComputeRequestSchema,
  toRoutesWaypoint,
} from "@/lib/route-compute";
import { isJsonRequest, sameOrigin, sha256 } from "@/lib/security";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

type GoogleComputeRoutesResponse = {
  routes?: Array<{
    distanceMeters?: number;
    duration?: string;
    polyline?: { encodedPolyline?: string };
    localizedValues?: {
      distance?: { text?: string };
      duration?: { text?: string };
    };
  }>;
};

export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked" }, { status: 403, headers: NO_STORE_HEADERS });
  }

  const key = (env as unknown as Record<string, string | undefined>).GOOGLE_MAPS_SERVER_KEY;
  if (!key) {
    return NextResponse.json(
      { error: "Route calculation is awaiting Google Maps configuration" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = routeComputeRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid origin or destination" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const window = Math.floor(Date.now() / 900000);
  const fingerprint = await sha256(
    `routes-compute:${env.RATE_LIMIT_SALT ?? "waydidi"}:${request.headers.get("cf-connecting-ip") ?? "unknown"}`,
  );
  const allowed = await env.DB.prepare(
    "INSERT INTO security_rate_windows(fingerprint,window,attempts) VALUES(?,?,1) ON CONFLICT(fingerprint,window) DO UPDATE SET attempts=attempts+1 WHERE attempts<60 RETURNING attempts",
  )
    .bind(fingerprint, window)
    .first()
    .catch(() => ({ attempts: 1 }));
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many route calculations. Try again in a few minutes." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask":
        "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.localizedValues",
    },
    body: JSON.stringify({
      origin: toRoutesWaypoint(parsed.data.origin),
      destination: toRoutesWaypoint(parsed.data.destination),
      travelMode: "DRIVE",
      languageCode: "en-US",
      units: "METRIC",
    }),
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);

  if (!response?.ok) {
    return NextResponse.json({ error: "Route calculation is unavailable" }, { status: 502, headers: NO_STORE_HEADERS });
  }

  const payload = (await response.json().catch(() => null)) as GoogleComputeRoutesResponse | null;
  const route = payload?.routes?.[0];
  const distanceMeters = Number(route?.distanceMeters ?? 0);
  const durationSeconds = parseRoutesDurationSeconds(route?.duration);

  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0 || durationSeconds <= 0) {
    return NextResponse.json({ error: "No driving route found" }, { status: 404, headers: NO_STORE_HEADERS });
  }

  return NextResponse.json(
    {
      distanceMeters: Math.round(distanceMeters),
      durationSeconds,
      distance: route?.localizedValues?.distance?.text || formatRouteDistance(distanceMeters),
      duration: route?.localizedValues?.duration?.text || formatRouteDuration(durationSeconds),
      encodedPolyline: route?.polyline?.encodedPolyline ?? "",
    },
    { headers: NO_STORE_HEADERS },
  );
}
