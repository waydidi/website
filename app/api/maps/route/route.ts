import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { overRateLimit } from "@/lib/customer-auth";
import {
  NO_STORE_HEADERS,
  ROUTES_API_ENDPOINT,
  ROUTES_API_FIELD_MASK,
  buildGoogleRoutesPayload,
  computeRouteInputSchema,
  formatRouteZodError,
  mapGoogleRoutesError,
  normalizeGoogleRoute,
  type GoogleRoutesApiResponse,
} from "@/lib/routes-api-rules";
import { isJsonRequest, sameOrigin } from "@/lib/security";

/**
 * Server-side Google Routes API v2 route calculation endpoint.
 * Replaces legacy client-side `google.maps.DirectionsService` calls so route
 * preview works on modern Google Cloud projects where legacy Directions API is disabled.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json(
      { code: "REQUEST_BLOCKED", error: "Request blocked" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const serverKey = (env as unknown as Record<string, string | undefined>).GOOGLE_MAPS_SERVER_KEY;
  if (!serverKey) {
    return NextResponse.json(
      {
        code: "MAPS_NOT_CONFIGURED",
        error: "Route calculation is awaiting Google Maps server key configuration.",
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  if (await overRateLimit(request, "maps-route", 60, 10, salt)) {
    return NextResponse.json(
      { code: "RATE_LIMITED", error: "Too many route requests. Please wait a moment." },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = computeRouteInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(formatRouteZodError(parsed.error), {
      status: 400,
      headers: NO_STORE_HEADERS,
    });
  }

  const googlePayload = buildGoogleRoutesPayload(parsed.data);

  try {
    const response = await fetch(ROUTES_API_ENDPOINT, {
      method: "POST",
      signal: AbortSignal.timeout(8000),
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": serverKey,
        "X-Goog-FieldMask": ROUTES_API_FIELD_MASK,
      },
      body: JSON.stringify(googlePayload),
    });

    const data = (await response.json().catch(() => ({}))) as GoogleRoutesApiResponse;

    if (!response.ok) {
      const mapped = mapGoogleRoutesError(response.status, data.error?.status);
      return NextResponse.json(
        { code: mapped.code, error: mapped.error },
        { status: mapped.status, headers: NO_STORE_HEADERS },
      );
    }

    const normalized = normalizeGoogleRoute(data);
    if (!normalized) {
      return NextResponse.json(
        {
          code: "ROUTE_NOT_FOUND",
          error: "No driving route found between these locations.",
        },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(normalized, { headers: NO_STORE_HEADERS });
  } catch {
    return NextResponse.json(
      {
        code: "ROUTES_API_UNAVAILABLE",
        error: "Route calculation is temporarily unavailable.",
      },
      { status: 502, headers: NO_STORE_HEADERS },
    );
  }
}
