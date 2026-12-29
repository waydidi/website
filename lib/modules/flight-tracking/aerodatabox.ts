import { env } from "cloudflare:workers";
import { pickupTimestamp } from "@/lib/operations-calendar";
import { isAirportPickup } from "@/lib/trip-rules";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";
import type { SecurityDatabase } from "@/lib/worker-db";

export const AERODATABOX_HOST = "aerodatabox.p.rapidapi.com";
export const FREE_WAITING_WINDOW_MINUTES = AIRPORT_FREE_WAIT_MINUTES;
export const FLIGHT_SWEEP_LOOKAHEAD_MS = 12 * 60 * 60 * 1000;
export const FLIGHT_SWEEP_LOOKBACK_MS = 2 * 60 * 60 * 1000;
export const FLIGHT_RECHECK_INTERVAL_MS = 15 * 60 * 1000;
export const FLIGHT_SWEEP_MAX_PER_TICK = 10;

const THAILAND_AIRPORTS = new Set([
  "BKK",
  "DMK",
  "HKT",
  "CNX",
  "USM",
  "KBV",
  "UTP",
  "CEI",
  "HDY",
  "URT",
  "NST",
  "KKC",
  "UTH",
]);

export type AeroDataBoxDeps = {
  db?: SecurityDatabase;
  fetchImpl?: typeof fetch;
  envVars?: Record<string, unknown>;
  scheduledAt?: Date;
};

export type NormalizedFlightStatus =
  | "scheduled"
  | "on_time"
  | "early"
  | "delayed"
  | "en_route"
  | "approaching"
  | "landed"
  | "diverted"
  | "cancelled"
  | "unknown";

export type FlightLiveRecord = {
  flightNumber: string;
  flightDate: string;
  status: NormalizedFlightStatus;
  rawStatus: string;
  airline: string | null;
  departureAirport: string | null;
  arrivalAirport: string | null;
  terminal: string | null;
  scheduledArrival: string | null;
  estimatedArrival: string | null;
  actualArrival: string | null;
  delayMinutes: number | null;
  freeWaitingMinutes: number;
  freeWaitingUntil: string | null;
  fetchedAt: string;
};

export type FlightTrackingSnapshot = {
  flightNumber: string;
  status: NormalizedFlightStatus;
  statusLabel: string;
  airline: string | null;
  departureAirport: string | null;
  arrivalAirport: string | null;
  scheduledArrival: string | null;
  estimatedArrival: string | null;
  lastCheckedAt: string | null;
  delayMinutes: number | null;
  freeWaitingMinutes: number;
  freeWaitingUntil: string | null;
  windowAdjusted: boolean;
  isAirportPickup: boolean;
};

export type FetchFlightResult =
  | { ok: true; flight: FlightLiveRecord }
  | {
      ok: false;
      reason: "not_configured" | "invalid_input" | "not_found" | "upstream_error" | "network_error";
      httpStatus?: number;
    };

export type FlightSweepResult = {
  ok: true;
  skipped?: "not_configured" | "no_db";
  scanned: number;
  updated: number;
  cachedHits: number;
  errors: number;
  runAt: string;
};

type AeroTime = {
  utc?: string | null;
  local?: string | null;
};

type AeroLeg = {
  status?: string | null;
  airline?: { name?: string | null; iata?: string | null } | null;
  departure?: { airport?: { iata?: string | null; name?: string | null } | null } | null;
  arrival?: {
    airport?: { iata?: string | null; name?: string | null } | null;
    terminal?: string | null;
    scheduledTime?: AeroTime | null;
    revisedTime?: AeroTime | null;
    predictedTime?: AeroTime | null;
    runwayTime?: AeroTime | null;
  } | null;
};

type BookingFlightRow = {
  reference: string;
  pickup: string;
  pickup_date: string;
  pickup_time: string;
  flight_number: string | null;
  flight_last_checked_at: string | null;
};

const FLIGHT_CODE_REGEX = /^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/u;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/u;

/** Normalizes flight codes such as "TG 911" or "sq-706" into canonical "TG911". */
export function normalizeFlightCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const compact = raw.trim().toUpperCase().replace(/[\s\-_]+/g, "");
  if (!FLIGHT_CODE_REGEX.test(compact)) return null;
  // Require at least one letter in the airline designator prefix so pure numbers are rejected.
  if (!/[A-Z]/.test(compact.slice(0, 3))) return null;
  return compact;
}

export function isValidFlightDate(date: string | null | undefined): date is string {
  if (!date || !ISO_DATE_REGEX.test(date)) return false;
  const parsed = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === date;
}

function parseIsoTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  // AeroDataBox UTC strings sometimes use a space instead of "T" (e.g. "2026-10-01 07:20Z").
  const normalized = trimmed.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/, "$1T$2");
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function normalizeFlightStatus(
  rawStatus: string | null | undefined,
  delayMinutes: number | null,
): NormalizedFlightStatus {
  const s = (rawStatus ?? "").trim().toLowerCase();
  if (s === "arrived" || s === "landed") return "landed";
  if (s === "canceled" || s === "cancelled" || s === "canceleduncertain") return "cancelled";
  if (s === "diverted") return "diverted";
  if (s === "delayed") return "delayed";
  if (s === "approaching") return "approaching";
  if (s === "enroute" || s === "en_route" || s === "departed" || s === "airborne") {
    return delayMinutes !== null && delayMinutes >= 15 ? "delayed" : "en_route";
  }
  if (delayMinutes !== null) {
    if (delayMinutes >= 15) return "delayed";
    if (delayMinutes <= -10) return "early";
    return "on_time";
  }
  if (s === "expected" || s === "checkin" || s === "boarding" || s === "gateclosed" || s === "scheduled") {
    return "scheduled";
  }
  if (s === "on_time" || s === "ontime") return "on_time";
  if (s === "early") return "early";
  return "unknown";
}

export function flightStatusLabel(status: NormalizedFlightStatus, delayMinutes: number | null): string {
  switch (status) {
    case "landed":
      return "Landed";
    case "delayed":
      return delayMinutes && delayMinutes > 0 ? `Delayed +${delayMinutes} min` : "Delayed";
    case "early":
      return delayMinutes && delayMinutes < 0 ? `Early ${Math.abs(delayMinutes)} min` : "Arriving Early";
    case "on_time":
      return "On Time";
    case "approaching":
      return "Approaching Airport";
    case "en_route":
      return "In Flight";
    case "diverted":
      return "Diverted";
    case "cancelled":
      return "Cancelled";
    case "scheduled":
      return "Scheduled";
    case "unknown":
    default:
      return "Tracking Active";
  }
}

/**
 * Calculates delay minutes (estimated - scheduled) and the dynamically adjusted
 * 120-minute airport free waiting window from touchdown.
 */
export function computeFlightWaitingWindow(input: {
  scheduledArrival?: string | null;
  estimatedArrival?: string | null;
  pickupDate?: string | null;
  pickupTime?: string | null;
  freeWaitMinutes?: number;
}): {
  scheduledArrival: string | null;
  estimatedArrival: string | null;
  delayMinutes: number | null;
  freeWaitingMinutes: number;
  freeWaitingUntil: string | null;
  windowAdjusted: boolean;
} {
  const freeWaitingMinutes = input.freeWaitMinutes ?? FREE_WAITING_WINDOW_MINUTES;
  const scheduledIso = parseIsoTimestamp(input.scheduledArrival);
  const estimatedIso = parseIsoTimestamp(input.estimatedArrival);

  let delayMinutes: number | null = null;
  if (scheduledIso && estimatedIso) {
    delayMinutes = Math.round((Date.parse(estimatedIso) - Date.parse(scheduledIso)) / 60_000);
  }

  let anchorMs: number | null = null;
  if (estimatedIso) {
    anchorMs = Date.parse(estimatedIso);
  } else if (scheduledIso) {
    anchorMs = Date.parse(scheduledIso);
  } else if (input.pickupDate && input.pickupTime) {
    const fallback = pickupTimestamp(input.pickupDate, input.pickupTime);
    if (Number.isFinite(fallback)) anchorMs = fallback;
  }

  const freeWaitingUntil =
    anchorMs !== null ? new Date(anchorMs + freeWaitingMinutes * 60_000).toISOString() : null;

  return {
    scheduledArrival: scheduledIso,
    estimatedArrival: estimatedIso,
    delayMinutes,
    freeWaitingMinutes,
    freeWaitingUntil,
    windowAdjusted: delayMinutes !== null && Math.abs(delayMinutes) >= 5,
  };
}

export function buildFlightTrackingSnapshot(input: {
  flightNumber: string | null | undefined;
  pickup: string;
  pickupDate: string;
  pickupTime: string;
  flightStatus?: string | null;
  flightAirline?: string | null;
  flightDepartureAirport?: string | null;
  flightArrivalAirport?: string | null;
  flightScheduledArrival?: string | null;
  flightEstimatedArrival?: string | null;
  flightLastCheckedAt?: string | null;
}): FlightTrackingSnapshot | null {
  const normalized = normalizeFlightCode(input.flightNumber);
  if (!normalized) return null;
  const window = computeFlightWaitingWindow({
    scheduledArrival: input.flightScheduledArrival,
    estimatedArrival: input.flightEstimatedArrival,
    pickupDate: input.pickupDate,
    pickupTime: input.pickupTime,
  });
  const status = normalizeFlightStatus(input.flightStatus, window.delayMinutes);
  return {
    flightNumber: normalized,
    status,
    statusLabel: flightStatusLabel(status, window.delayMinutes),
    airline: input.flightAirline ?? null,
    departureAirport: input.flightDepartureAirport ?? null,
    arrivalAirport: input.flightArrivalAirport ?? null,
    scheduledArrival: window.scheduledArrival,
    estimatedArrival: window.estimatedArrival,
    lastCheckedAt: parseIsoTimestamp(input.flightLastCheckedAt),
    delayMinutes: window.delayMinutes,
    freeWaitingMinutes: window.freeWaitingMinutes,
    freeWaitingUntil: window.freeWaitingUntil,
    windowAdjusted: window.windowAdjusted,
    isAirportPickup: isAirportPickup({ pickup: input.pickup, flightNumber: normalized }),
  };
}

function readAeroDataBoxKey(vars?: Record<string, unknown>): string | null {
  const source = vars ?? (env as unknown as Record<string, unknown>);
  const raw = source?.AERODATABOX_KEY;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function selectPreferredLeg(legs: AeroLeg[]): AeroLeg | null {
  if (!legs.length) return null;
  const thailandLeg = legs.find((leg) => {
    const iata = leg.arrival?.airport?.iata?.trim().toUpperCase();
    return Boolean(iata && THAILAND_AIRPORTS.has(iata));
  });
  return thailandLeg ?? legs[0] ?? null;
}

/**
 * Fetches live flight status from AeroDataBox via RapidAPI.
 * Fails closed cleanly when AERODATABOX_KEY is unset and never logs the API key.
 */
export async function fetchAeroDataBoxFlight(
  rawFlightCode: string,
  flightDate: string,
  deps: AeroDataBoxDeps = {},
): Promise<FetchFlightResult> {
  const apiKey = readAeroDataBoxKey(deps.envVars);
  if (!apiKey) {
    return { ok: false, reason: "not_configured" };
  }

  const flightCode = normalizeFlightCode(rawFlightCode);
  if (!flightCode || !isValidFlightDate(flightDate)) {
    return { ok: false, reason: "invalid_input" };
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  const url = `https://${AERODATABOX_HOST}/flights/number/${encodeURIComponent(flightCode)}/${encodeURIComponent(flightDate)}`;

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        "X-RapidAPI-Key": apiKey,
        "X-RapidAPI-Host": AERODATABOX_HOST,
        Accept: "application/json",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });

    if (response.status === 204 || response.status === 404) {
      return { ok: false, reason: "not_found", httpStatus: response.status };
    }
    if (response.status < 200 || response.status >= 300) {
      return { ok: false, reason: "upstream_error", httpStatus: response.status };
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    const legs = Array.isArray(payload) ? (payload as AeroLeg[]) : [];
    const leg = selectPreferredLeg(legs);
    if (!leg) {
      return { ok: false, reason: "not_found", httpStatus: response.status };
    }

    const scheduledArrival = parseIsoTimestamp(
      leg.arrival?.scheduledTime?.utc ?? leg.arrival?.scheduledTime?.local,
    );
    const estimatedArrival = parseIsoTimestamp(
      leg.arrival?.runwayTime?.utc ??
        leg.arrival?.revisedTime?.utc ??
        leg.arrival?.predictedTime?.utc ??
        leg.arrival?.revisedTime?.local ??
        leg.arrival?.predictedTime?.local ??
        scheduledArrival,
    );
    const actualArrival = parseIsoTimestamp(leg.arrival?.runwayTime?.utc ?? leg.arrival?.runwayTime?.local);
    const window = computeFlightWaitingWindow({ scheduledArrival, estimatedArrival });
    const rawStatus = (leg.status ?? "Scheduled").trim() || "Scheduled";
    const status = normalizeFlightStatus(rawStatus, window.delayMinutes);
    const fetchedAt = (deps.scheduledAt ?? new Date()).toISOString();

    return {
      ok: true,
      flight: {
        flightNumber: flightCode,
        flightDate,
        status,
        rawStatus,
        airline: leg.airline?.name?.trim() || null,
        departureAirport: leg.departure?.airport?.iata?.trim().toUpperCase() || leg.departure?.airport?.name?.trim() || null,
        arrivalAirport: leg.arrival?.airport?.iata?.trim().toUpperCase() || leg.arrival?.airport?.name?.trim() || null,
        terminal: leg.arrival?.terminal?.trim() || null,
        scheduledArrival: window.scheduledArrival,
        estimatedArrival: window.estimatedArrival,
        actualArrival,
        delayMinutes: window.delayMinutes,
        freeWaitingMinutes: window.freeWaitingMinutes,
        freeWaitingUntil: window.freeWaitingUntil,
        fetchedAt,
      },
    };
  } catch {
    return { ok: false, reason: "network_error" };
  }
}

function bangkokDateString(timestampMs: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(timestampMs);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Throttled cron sweep for confirmed airport pickups within the next 12 hours
 * whose flight_last_checked_at is null or >15 minutes old (max 10 per tick).
 * Never throws and fails closed cleanly when AERODATABOX_KEY is unset.
 */
export async function sweepUpcomingFlights(
  workerEnv?: Record<string, unknown>,
  deps: AeroDataBoxDeps = {},
): Promise<FlightSweepResult> {
  const nowDate = deps.scheduledAt ?? new Date();
  const nowMs = nowDate.getTime();
  const runAt = nowDate.toISOString();
  const mergedVars = deps.envVars ?? workerEnv ?? (env as unknown as Record<string, unknown>);

  if (!readAeroDataBoxKey(mergedVars)) {
    return { ok: true, skipped: "not_configured", scanned: 0, updated: 0, cachedHits: 0, errors: 0, runAt };
  }

  const db =
    deps.db ??
    ((mergedVars?.DB ?? (env as unknown as { DB?: SecurityDatabase }).DB) as SecurityDatabase | undefined);
  if (!db) {
    return { ok: true, skipped: "no_db", scanned: 0, updated: 0, cachedHits: 0, errors: 0, runAt };
  }

  const staleCutoffIso = new Date(nowMs - FLIGHT_RECHECK_INTERVAL_MS).toISOString();
  const todayBkk = bangkokDateString(nowMs);
  const tomorrowBkk = bangkokDateString(nowMs + 24 * 60 * 60 * 1000);
  const yesterdayBkk = bangkokDateString(nowMs - 24 * 60 * 60 * 1000);

  let candidates: BookingFlightRow[] = [];
  try {
    const queryResult = await db
      .prepare(
        `SELECT reference, pickup, pickup_date, pickup_time, flight_number, flight_last_checked_at
         FROM bookings
         WHERE status = 'confirmed'
           AND flight_number IS NOT NULL
           AND TRIM(flight_number) != ''
           AND pickup_date IN (?, ?, ?)
           AND (flight_last_checked_at IS NULL OR flight_last_checked_at <= ?)
         ORDER BY pickup_date ASC, pickup_time ASC
         LIMIT 30`,
      )
      .bind(yesterdayBkk, todayBkk, tomorrowBkk, staleCutoffIso)
      .all<BookingFlightRow>();
    candidates = queryResult.results ?? [];
  } catch {
    return { ok: true, scanned: 0, updated: 0, cachedHits: 0, errors: 1, runAt };
  }

  const due = candidates
    .filter((row) => {
      if (!normalizeFlightCode(row.flight_number)) return false;
      if (!isAirportPickup({ pickup: row.pickup, flightNumber: row.flight_number })) return false;
      const pickupMs = pickupTimestamp(row.pickup_date, row.pickup_time);
      if (!Number.isFinite(pickupMs)) return false;
      return pickupMs >= nowMs - FLIGHT_SWEEP_LOOKBACK_MS && pickupMs <= nowMs + FLIGHT_SWEEP_LOOKAHEAD_MS;
    })
    .slice(0, FLIGHT_SWEEP_MAX_PER_TICK);

  const inTickCache = new Map<string, FetchFlightResult>();
  let updated = 0;
  let cachedHits = 0;
  let errors = 0;

  for (const row of due) {
    const flightCode = normalizeFlightCode(row.flight_number);
    if (!flightCode || !isValidFlightDate(row.pickup_date)) continue;
    const key = `${flightCode}:${row.pickup_date}`;

    try {
      let fetched = inTickCache.get(key);
      if (fetched) {
        cachedHits += 1;
      } else {
        fetched = await fetchAeroDataBoxFlight(flightCode, row.pickup_date, {
          ...deps,
          envVars: mergedVars,
          scheduledAt: nowDate,
        });
        inTickCache.set(key, fetched);
      }

      if (!fetched.ok) {
        if (fetched.reason === "not_found") {
          // Stamp flight_last_checked_at so unindexed flights back off for 15 minutes.
          await db
            .prepare("UPDATE bookings SET flight_last_checked_at = ?, updated_at = ? WHERE reference = ?")
            .bind(runAt, runAt, row.reference)
            .run()
            .catch(() => undefined);
        } else {
          errors += 1;
        }
        continue;
      }

      const f = fetched.flight;
      await db
        .prepare(
          `UPDATE bookings
           SET flight_status = ?,
               flight_airline = COALESCE(?, flight_airline),
               flight_departure_airport = COALESCE(?, flight_departure_airport),
               flight_arrival_airport = COALESCE(?, flight_arrival_airport),
               flight_scheduled_arrival = COALESCE(?, flight_scheduled_arrival),
               flight_estimated_arrival = COALESCE(?, flight_estimated_arrival),
               flight_last_checked_at = ?,
               updated_at = ?
           WHERE reference = ?`,
        )
        .bind(
          f.status,
          f.airline,
          f.departureAirport,
          f.arrivalAirport,
          f.scheduledArrival,
          f.estimatedArrival,
          runAt,
          runAt,
          row.reference,
        )
        .run();

      // Best-effort cache write for dashboard/admin visibility.
      const expiresAt = new Date(nowMs + FLIGHT_RECHECK_INTERVAL_MS).toISOString();
      await db
        .prepare(
          `INSERT INTO flight_status_cache
             (cache_key, flight_number, flight_date, status, airline, departure_airport, arrival_airport,
              scheduled_arrival, estimated_arrival, actual_arrival, terminal, fetched_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(cache_key) DO UPDATE SET
             status = excluded.status,
             airline = excluded.airline,
             departure_airport = excluded.departure_airport,
             arrival_airport = excluded.arrival_airport,
             scheduled_arrival = excluded.scheduled_arrival,
             estimated_arrival = excluded.estimated_arrival,
             actual_arrival = excluded.actual_arrival,
             terminal = excluded.terminal,
             fetched_at = excluded.fetched_at,
             expires_at = excluded.expires_at`,
        )
        .bind(
          key,
          f.flightNumber,
          f.flightDate,
          f.status,
          f.airline,
          f.departureAirport,
          f.arrivalAirport,
          f.scheduledArrival,
          f.estimatedArrival,
          f.actualArrival,
          f.terminal,
          runAt,
          expiresAt,
        )
        .run()
        .catch(() => undefined);

      updated += 1;
    } catch {
      errors += 1;
    }
  }

  return { ok: true, scanned: due.length, updated, cachedHits, errors, runAt };
}
