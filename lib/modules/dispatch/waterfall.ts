import { env } from "cloudflare:workers";
import { liffChannelId } from "@/lib/liff";
import { writeAuditLog } from "@/lib/modules/audit";
import { ensureLineDispatchTables } from "@/lib/modules/dispatch/line-dispatch";
import { sha256 } from "@/lib/security";
import { publicSiteUrl } from "@/lib/site";
import type { SecurityDatabase } from "@/lib/worker-db";

export const WATERFALL_OFFER_TTL_MINUTES = 30;
export const URGENT_PICKUP_WINDOW_HOURS = 4;
export const EXPIRED_SCORE_PENALTY = 2.0;
export const MAX_MULTICAST_RECIPIENTS = 500;

export type WaterfallDeps = {
  db?: SecurityDatabase;
  fetchImpl?: typeof fetch;
  envVars?: Record<string, string | undefined>;
};

const defaultDb = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;
const defaultVars = (): Record<string, string | undefined> =>
  env as unknown as Record<string, string | undefined>;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS driver_line_bindings (
    driver_id TEXT PRIMARY KEY NOT NULL REFERENCES drivers(id),
    line_user_id TEXT NOT NULL UNIQUE,
    phone_e164 TEXT NOT NULL,
    display_name TEXT,
    driver_score REAL NOT NULL DEFAULT 100.0 CHECK(driver_score >= 0.0),
    verified_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_driver_line_bindings_score ON driver_line_bindings(driver_score DESC, verified_at ASC)`,
  `CREATE TABLE IF NOT EXISTS dispatch_waterfalls (
    id TEXT PRIMARY KEY,
    booking_reference TEXT NOT NULL REFERENCES bookings(reference),
    driver_id TEXT NOT NULL REFERENCES drivers(id),
    line_user_id TEXT NOT NULL,
    rank_order INTEGER NOT NULL CHECK(rank_order >= 1),
    offer_mode TEXT NOT NULL DEFAULT 'WATERFALL' CHECK(offer_mode IN ('WATERFALL','URGENT_MULTICAST')),
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACCEPTED','DECLINED','EXPIRED','SUPERSEDED','URGENT_MULTICAST')),
    payout_amount_satang INTEGER NOT NULL CHECK(payout_amount_satang >= 0),
    vehicle_class TEXT NOT NULL,
    service_area TEXT,
    offer_expires_at TEXT NOT NULL,
    notified_at TEXT,
    responded_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(booking_reference, driver_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_dispatch_waterfalls_status_exp ON dispatch_waterfalls(status, offer_expires_at)`,
  `CREATE INDEX IF NOT EXISTS idx_dispatch_waterfalls_booking ON dispatch_waterfalls(booking_reference, rank_order)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uidx_dispatch_waterfalls_accepted_booking ON dispatch_waterfalls(booking_reference) WHERE status = 'ACCEPTED'`,
  `CREATE TABLE IF NOT EXISTS dispatch_escalations (
    booking_reference TEXT PRIMARY KEY NOT NULL REFERENCES bookings(reference),
    reason TEXT NOT NULL,
    multicast_driver_count INTEGER NOT NULL DEFAULT 0,
    multicast_sent_at TEXT,
    telegram_alert_sent_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS line_webhook_events (
    webhook_event_id TEXT PRIMARY KEY,
    source_type TEXT,
    received_at TEXT NOT NULL
  )`,
] as const;

let schemaReadyFor: SecurityDatabase | null = null;

/** Idempotent schema bootstrap (Cloudflare Workers Builds does not auto-run D1 migrations). */
export async function ensureWaterfallDispatchSchema(database: SecurityDatabase = defaultDb()): Promise<void> {
  if (schemaReadyFor === database) return;
  await ensureLineDispatchTables(database);
  await database.batch(SCHEMA_STATEMENTS.map((sql) => database.prepare(sql)));
  schemaReadyFor = database;
}

/** Normalizes Thai mobile numbers (`08x`, `668x`, `+668x`, punctuation) into E.164 (`+66...`). */
export function normalizeThaiPhoneE164(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, "");
  if (!digits) return null;
  if (/^\+66[1-9]\d{7,8}$/.test(digits)) return digits;
  if (/^66[1-9]\d{7,8}$/.test(digits)) return `+${digits}`;
  if (/^0[1-9]\d{7,8}$/.test(digits)) return `+66${digits.slice(1)}`;
  return null;
}

/** Maps canonical IDs or driver vehicle labels into one of Waydidi's 5 vehicle classes. comfort_bmw is retired but still recognised so old upcoming bookings can dispatch. */
export function normalizeVehicleClass(raw: string | null | undefined): string {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return "";
  if (
    value === "economy_sedan" ||
    value === "comfort_sedan" ||
    value === "comfort_bmw" ||
    value === "comfort_suv" ||
    value === "premium_minivan" ||
    value === "luxury_minivan"
  ) {
    return value;
  }
  if (/alphard|vellfire|luxury|comfort\s*van/.test(value)) return "luxury_minivan";
  if (/commuter|van|minivan/.test(value)) return "premium_minivan";
  if (/bmw/.test(value)) return "comfort_bmw";
  if (/suv|fortuner|mu-x|pajero/.test(value)) return "comfort_suv";
  if (/camry|accord|comfort/.test(value)) return "comfort_sedan";
  if (/sedan|altis|civic|vios|economy/.test(value)) return "economy_sedan";
  return value;
}

function formatSatangThb(satang: number): string {
  const whole = Math.floor(Math.abs(satang) / 100);
  const frac = Math.abs(satang) % 100;
  return frac === 0
    ? whole.toLocaleString("en-US")
    : `${whole.toLocaleString("en-US")}.${String(frac).padStart(2, "0")}`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Parses Bangkok local pickup date + time (`YYYY-MM-DD`, `HH:MM`) into epoch milliseconds. */
export function parseBangkokPickupMs(pickupDate: string, pickupTime: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pickupDate)) return null;
  const timeMatch = /^(\d{2}):(\d{2})/.exec(pickupTime.trim());
  if (!timeMatch) return null;
  const iso = `${pickupDate}T${timeMatch[1]}:${timeMatch[2]}:00+07:00`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Verifies a LINE LIFF `id_token` server-side against https://api.line.me/oauth2/v2.1/verify.
 * Accepts direct `LINE_LOGIN_CHANNEL_ID` (numeric channel ID) or extracts it from `LINE_DRIVER_LIFF_ID` / `LINE_LIFF_ID`.
 */
export async function verifyLineDriverIdToken(
  idToken: string,
  deps: { fetchImpl?: typeof fetch; envVars?: Record<string, string | undefined> } = {},
): Promise<
  | { ok: true; lineUserId: string; displayName: string | null }
  | { ok: false; status: number; code: string; message: string }
> {
  const vars = deps.envVars ?? defaultVars();
  const directChannel = (vars.LINE_LOGIN_CHANNEL_ID ?? "").trim();
  const channelId =
    /^\d{6,20}$/.test(directChannel)
      ? directChannel
      : liffChannelId(vars.LINE_DRIVER_LIFF_ID) ?? liffChannelId(vars.LINE_LIFF_ID);

  if (!channelId) {
    return {
      ok: false,
      status: 503,
      code: "LINE_LIFF_NOT_CONFIGURED",
      message: "LINE Login channel is not configured.",
    };
  }
  if (typeof idToken !== "string" || idToken.length < 20 || idToken.length > 4000 || idToken.split(".").length !== 3) {
    return { ok: false, status: 400, code: "INVALID_ID_TOKEN", message: "Malformed LINE ID token." };
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl("https://api.line.me/oauth2/v2.1/verify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ id_token: idToken, client_id: channelId }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { ok: false, status: 502, code: "LINE_VERIFY_UNAVAILABLE", message: "Could not reach LINE token verification." };
  }

  const claims = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    return { ok: false, status: 401, code: "INVALID_ID_TOKEN", message: "LINE rejected the ID token." };
  }
  if (
    claims.iss !== "https://access.line.me" ||
    String(claims.aud ?? "") !== channelId ||
    typeof claims.sub !== "string" ||
    !claims.sub.trim()
  ) {
    return { ok: false, status: 401, code: "INVALID_ID_TOKEN", message: "ID token audience or issuer mismatch." };
  }
  if (typeof claims.exp !== "number" || claims.exp * 1000 < Date.now() - 60_000) {
    return { ok: false, status: 401, code: "EXPIRED_ID_TOKEN", message: "LINE ID token has expired." };
  }
  const displayName = typeof claims.name === "string" && claims.name.trim() ? claims.name.trim().slice(0, 80) : null;
  return { ok: true, lineUserId: claims.sub.trim(), displayName };
}

export async function bindDriverLineAccount(
  input: { idToken: string; phone: string; ipHash?: string | null; now?: Date },
  deps: WaterfallDeps = {},
): Promise<
  | {
      ok: true;
      bound: true;
      alreadyBound: boolean;
      driver: {
        id: string;
        fullName: string;
        vehicleType: string;
        baseLocation: string;
        driverScore: number;
      };
    }
  | { ok: false; status: number; code: string; message: string }
> {
  const database = deps.db ?? defaultDb();
  await ensureWaterfallDispatchSchema(database);

  const normalizedPhone = normalizeThaiPhoneE164(input.phone);
  if (!normalizedPhone) {
    return { ok: false, status: 400, code: "INVALID_PHONE", message: "Enter a valid Thai mobile phone number." };
  }

  const verified = await verifyLineDriverIdToken(input.idToken, {
    fetchImpl: deps.fetchImpl,
    envVars: deps.envVars,
  });
  if (!verified.ok) return verified;

  // Match active drivers only (drivers.status is lowercase 'active' in Waydidi's schema).
  const { results: activeDrivers } = await database
    .prepare(
      `SELECT id, full_name, phone, base_location, vehicle, vehicle_type
       FROM drivers
       WHERE LOWER(status) = 'active'`,
    )
    .all<{
      id: string;
      full_name: string;
      phone: string;
      base_location: string;
      vehicle: string;
      vehicle_type: string | null;
    }>();

  const matched = activeDrivers.find((d) => normalizeThaiPhoneE164(d.phone) === normalizedPhone);
  if (!matched) {
    return {
      ok: false,
      status: 404,
      code: "DRIVER_NOT_FOUND",
      message: "No active driver matches this phone number.",
    };
  }

  const [existingByLine, existingByDriver] = await Promise.all([
    database
      .prepare("SELECT driver_id, line_user_id, driver_score FROM driver_line_bindings WHERE line_user_id = ?")
      .bind(verified.lineUserId)
      .first<{ driver_id: string; line_user_id: string; driver_score: number }>(),
    database
      .prepare("SELECT driver_id, line_user_id, driver_score FROM driver_line_bindings WHERE driver_id = ?")
      .bind(matched.id)
      .first<{ driver_id: string; line_user_id: string; driver_score: number }>(),
  ]);

  if (existingByLine && existingByLine.driver_id !== matched.id) {
    return {
      ok: false,
      status: 409,
      code: "LINE_ALREADY_BOUND",
      message: "This LINE account is already linked to another driver.",
    };
  }
  if (existingByDriver && existingByDriver.line_user_id !== verified.lineUserId) {
    return {
      ok: false,
      status: 409,
      code: "DRIVER_ALREADY_BOUND",
      message: "This driver profile is already linked to another LINE account. Contact Waydidi Ops to unlink.",
    };
  }

  const nowIso = (input.now ?? new Date()).toISOString();
  const alreadyBound = Boolean(existingByDriver && existingByDriver.line_user_id === verified.lineUserId);
  const score = existingByDriver?.driver_score ?? 100.0;

  await database.batch([
    database
      .prepare(
        `INSERT INTO driver_line_bindings(driver_id, line_user_id, phone_e164, display_name, driver_score, verified_at, created_at, updated_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(driver_id) DO UPDATE SET
           phone_e164 = excluded.phone_e164,
           display_name = COALESCE(excluded.display_name, driver_line_bindings.display_name),
           verified_at = excluded.verified_at,
           updated_at = excluded.updated_at`,
      )
      .bind(
        matched.id,
        verified.lineUserId,
        normalizedPhone,
        verified.displayName ?? matched.full_name,
        score,
        nowIso,
        nowIso,
        nowIso,
      ),
    // Keep 0133 line_driver_identities synced for existing LINE dispatch compatibility.
    database
      .prepare(
        `INSERT INTO line_driver_identities(id, line_user_id, driver_id, display_name, verified, active, linked_at)
         VALUES(?, ?, ?, ?, 1, 1, ?)
         ON CONFLICT(line_user_id) DO UPDATE SET
           driver_id = excluded.driver_id,
           display_name = COALESCE(excluded.display_name, line_driver_identities.display_name),
           verified = 1,
           active = 1`,
      )
      .bind(crypto.randomUUID(), verified.lineUserId, matched.id, verified.displayName ?? matched.full_name, nowIso),
  ]);

  await writeAuditLog(
    {
      actorType: "driver",
      actorId: matched.id,
      action: "driver.line_bound",
      entityType: "driver_line_binding",
      entityId: matched.id,
      after: {
        driverId: matched.id,
        alreadyBound,
        vehicleType: normalizeVehicleClass(matched.vehicle_type || matched.vehicle),
      },
      ipHash: input.ipHash ?? null,
      now: nowIso,
    },
    database,
  );

  return {
    ok: true,
    bound: true,
    alreadyBound,
    driver: {
      id: matched.id,
      fullName: matched.full_name,
      vehicleType: normalizeVehicleClass(matched.vehicle_type || matched.vehicle) || matched.vehicle,
      baseLocation: matched.base_location,
      driverScore: score,
    },
  };
}

export type WaterfallOfferCardInput = {
  offerId: string;
  bookingReference: string;
  pickupDate: string;
  pickupTime: string;
  pickupArea: string;
  dropoffArea: string;
  vehicleClass: string;
  passengers: number;
  luggage: number;
  payoutAmountSatang: number;
  urgent?: boolean;
};

/**
 * Pure LINE Flex Message builder for sequential waterfall & urgent multicast offers.
 * SECURITY: Displays ONLY driver payout (THB), route areas, pickup datetime, vehicle class,
 * and passenger/luggage counts. NEVER includes customer name, phone, email, flight, or customer fare.
 */
export function buildWaterfallOfferFlex(input: WaterfallOfferCardInput) {
  const baht = formatSatangThb(input.payoutAmountSatang);
  const badge = input.urgent ? "URGENT JOB OFFER" : "WAYDIDI JOB OFFER";
  const headerColor = input.urgent ? "#DC2626" : "#FF8A05";
  return {
    type: "flex" as const,
    altText: `${badge} ${input.bookingReference} · ${input.pickupDate} ${input.pickupTime} · Driver Payout THB ${baht}`,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: headerColor,
        contents: [
          { type: "text", text: badge, size: "xs", weight: "bold", color: "#FFFFFFCC" },
          { type: "text", text: input.bookingReference, size: "lg", weight: "bold", color: "#FFFFFF" },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          { type: "text", text: `Pickup: ${input.pickupDate} ${input.pickupTime}`, size: "sm", weight: "bold" },
          { type: "text", text: `From: ${input.pickupArea}`, size: "sm", wrap: true },
          { type: "text", text: `To: ${input.dropoffArea}`, size: "sm", wrap: true },
          { type: "text", text: `Vehicle: ${input.vehicleClass} · ${input.passengers} pax · ${input.luggage} bags`, size: "sm", wrap: true },
          { type: "text", text: `Driver Payout: THB ${baht}`, size: "md", weight: "bold", color: "#B85E00" },
          {
            type: "text",
            text: input.urgent ? "First driver to accept wins this job." : "Respond within 30 minutes.",
            size: "xs",
            color: "#6B7280",
          },
        ],
      },
      footer: {
        type: "box",
        layout: "horizontal",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#16A34A",
            action: {
              type: "postback",
              label: "Accept",
              data: `action=wf_accept&offerId=${encodeURIComponent(input.offerId)}`,
            },
          },
          {
            type: "button",
            style: "secondary",
            action: {
              type: "postback",
              label: "Decline",
              data: `action=wf_decline&offerId=${encodeURIComponent(input.offerId)}`,
            },
          },
        ],
      },
    },
  };
}

function lineAccessToken(vars: Record<string, string | undefined>): string {
  return (vars.LINE_DRIVER_CHANNEL_ACCESS_TOKEN || vars.LINE_CHANNEL_ACCESS_TOKEN || "").trim();
}

async function sendLinePush(
  toUserId: string,
  messages: unknown[],
  deps: { fetchImpl?: typeof fetch; envVars?: Record<string, string | undefined> },
): Promise<"sent" | "not_configured"> {
  const token = lineAccessToken(deps.envVars ?? defaultVars());
  if (!token) return "not_configured";
  const fetchImpl = deps.fetchImpl ?? fetch;
  const res = await fetchImpl("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to: toUserId, messages }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`LINE push failed (${res.status})`);
  return "sent";
}

async function sendLineMulticast(
  toUserIds: string[],
  messages: unknown[],
  deps: { fetchImpl?: typeof fetch; envVars?: Record<string, string | undefined> },
): Promise<"sent" | "not_configured" | "empty"> {
  if (!toUserIds.length) return "empty";
  const token = lineAccessToken(deps.envVars ?? defaultVars());
  if (!token) return "not_configured";
  const fetchImpl = deps.fetchImpl ?? fetch;
  const res = await fetchImpl("https://api.line.me/v2/bot/message/multicast", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to: toUserIds.slice(0, MAX_MULTICAST_RECIPIENTS), messages }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`LINE multicast failed (${res.status})`);
  return "sent";
}

async function sendLineReply(
  replyToken: string | null | undefined,
  messages: unknown[],
  deps: { fetchImpl?: typeof fetch; envVars?: Record<string, string | undefined> },
): Promise<void> {
  const token = lineAccessToken(deps.envVars ?? defaultVars());
  if (!token || !replyToken) return;
  const fetchImpl = deps.fetchImpl ?? fetch;
  await fetchImpl("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ replyToken, messages }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => undefined);
}

async function sendTelegramOpsAlert(
  text: string,
  deps: { fetchImpl?: typeof fetch; envVars?: Record<string, string | undefined> },
): Promise<"sent" | "not_configured"> {
  const vars = deps.envVars ?? defaultVars();
  const token = (vars.TELEGRAM_OPS_BOT_TOKEN || vars.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (vars.TELEGRAM_OPS_CHAT_ID || vars.TELEGRAM_CHAT_ID || "").trim();
  if (!token || !chatId) return "not_configured";
  const fetchImpl = deps.fetchImpl ?? fetch;
  const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Telegram ops alert failed (${res.status})`);
  return "sent";
}

type BookingSummaryRow = {
  reference: string;
  pickup: string;
  dropoff: string;
  pickup_date: string;
  pickup_time: string;
  passengers: number;
  luggage: number;
  vehicle: string;
  status: string;
};

type EligibleDriverRow = {
  driver_id: string;
  line_user_id: string;
  full_name: string;
  base_location: string;
  vehicle: string;
  vehicle_type: string | null;
  driver_score: number;
};

async function loadBookingSummary(database: SecurityDatabase, bookingReference: string): Promise<BookingSummaryRow | null> {
  return database
    .prepare(
      `SELECT reference, pickup, dropoff, pickup_date, pickup_time, passengers, luggage, vehicle, status
       FROM bookings WHERE reference = ?`,
    )
    .bind(bookingReference)
    .first<BookingSummaryRow>();
}

async function findEligibleDrivers(
  database: SecurityDatabase,
  options: { bookingReference: string; vehicleClass: string; serviceArea?: string | null; excludeAlreadyOffered: boolean },
): Promise<EligibleDriverRow[]> {
  const sql = options.excludeAlreadyOffered
    ? `SELECT d.id AS driver_id, b.line_user_id, d.full_name, d.base_location, d.vehicle, d.vehicle_type, b.driver_score
       FROM drivers d
       JOIN driver_line_bindings b ON b.driver_id = d.id
       WHERE LOWER(d.status) = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM dispatch_waterfalls w
           WHERE w.booking_reference = ? AND w.driver_id = d.id
         )
       ORDER BY b.driver_score DESC, b.verified_at ASC, d.id ASC
       LIMIT 500`
    : `SELECT d.id AS driver_id, b.line_user_id, d.full_name, d.base_location, d.vehicle, d.vehicle_type, b.driver_score
       FROM drivers d
       JOIN driver_line_bindings b ON b.driver_id = d.id
       WHERE LOWER(d.status) = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM dispatch_waterfalls w
           WHERE w.booking_reference = ? AND w.driver_id = d.id AND w.status IN ('ACCEPTED','DECLINED')
         )
       ORDER BY b.driver_score DESC, b.verified_at ASC, d.id ASC
       LIMIT 500`;

  const { results } = await database.prepare(sql).bind(options.bookingReference).all<EligibleDriverRow>();
  const targetVehicle = normalizeVehicleClass(options.vehicleClass);
  const areaNeedle = (options.serviceArea ?? "").trim().toLowerCase();

  return results.filter((d) => {
    const driverVehicle = normalizeVehicleClass(d.vehicle_type || d.vehicle);
    const vehicleOk = !targetVehicle || !driverVehicle || driverVehicle === targetVehicle;
    const areaOk = !areaNeedle || !d.base_location || d.base_location.toLowerCase().includes(areaNeedle);
    return vehicleOk && areaOk;
  });
}

function areaOnly(address: string): string {
  return address.split(",")[0]?.trim() || address.trim();
}

export async function triggerUrgentMulticast(
  input: {
    bookingReference: string;
    reason: "pool_exhausted" | "pickup_under_4h";
    payoutAmountSatang: number;
    vehicleClass: string;
    serviceArea?: string | null;
    now?: Date;
  },
  deps: WaterfallDeps = {},
): Promise<{ escalated: boolean; alreadyEscalated: boolean; multicastCount: number; telegramSent: boolean }> {
  const database = deps.db ?? defaultDb();
  await ensureWaterfallDispatchSchema(database);
  const nowDate = input.now ?? new Date();
  const nowIso = nowDate.toISOString();

  // Strictly once per booking (idempotent even when cron runs every minute).
  const claim = await database
    .prepare(
      `INSERT OR IGNORE INTO dispatch_escalations(booking_reference, reason, multicast_driver_count, created_at, updated_at)
       VALUES(?, ?, 0, ?, ?)`,
    )
    .bind(input.bookingReference, input.reason, nowIso, nowIso)
    .run();

  if (!claim.meta?.changes) {
    return { escalated: false, alreadyEscalated: true, multicastCount: 0, telegramSent: false };
  }

  const booking = await loadBookingSummary(database, input.bookingReference);
  const eligible = await findEligibleDrivers(database, {
    bookingReference: input.bookingReference,
    vehicleClass: input.vehicleClass,
    serviceArea: input.serviceArea ?? null,
    excludeAlreadyOffered: false,
  });

  const expiresAt = new Date(nowDate.getTime() + WATERFALL_OFFER_TTL_MINUTES * 60_000).toISOString();
  const maxRankRow = await database
    .prepare("SELECT COALESCE(MAX(rank_order), 0) AS max_rank FROM dispatch_waterfalls WHERE booking_reference = ?")
    .bind(input.bookingReference)
    .first<{ max_rank: number }>();
  let nextRank = Number(maxRankRow?.max_rank ?? 0);

  const recipients: string[] = [];
  const offerStmts = [];
  let firstOfferId = "";

  for (const drv of eligible.slice(0, MAX_MULTICAST_RECIPIENTS)) {
    const existing = await database
      .prepare("SELECT id, status FROM dispatch_waterfalls WHERE booking_reference = ? AND driver_id = ?")
      .bind(input.bookingReference, drv.driver_id)
      .first<{ id: string; status: string }>();

    if (!existing) {
      nextRank += 1;
      const offerId = crypto.randomUUID();
      if (!firstOfferId) firstOfferId = offerId;
      offerStmts.push(
        database
          .prepare(
            `INSERT OR IGNORE INTO dispatch_waterfalls(id, booking_reference, driver_id, line_user_id, rank_order, offer_mode, status, payout_amount_satang, vehicle_class, service_area, offer_expires_at, notified_at, created_at, updated_at)
             VALUES(?, ?, ?, ?, ?, 'URGENT_MULTICAST', 'URGENT_MULTICAST', ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            offerId,
            input.bookingReference,
            drv.driver_id,
            drv.line_user_id,
            nextRank,
            input.payoutAmountSatang,
            normalizeVehicleClass(input.vehicleClass) || input.vehicleClass,
            input.serviceArea ?? null,
            expiresAt,
            nowIso,
            nowIso,
            nowIso,
          ),
      );
      recipients.push(drv.line_user_id);
    } else if (existing.status === "EXPIRED") {
      if (!firstOfferId) firstOfferId = existing.id;
      offerStmts.push(
        database
          .prepare(
            `UPDATE dispatch_waterfalls
             SET offer_mode = 'URGENT_MULTICAST', status = 'URGENT_MULTICAST', offer_expires_at = ?, notified_at = ?, updated_at = ?
             WHERE id = ? AND status = 'EXPIRED'`,
          )
          .bind(expiresAt, nowIso, nowIso, existing.id),
      );
      recipients.push(drv.line_user_id);
    }
  }

  if (offerStmts.length) {
    await database.batch(offerStmts);
  }

  let multicastSentAt: string | null = null;
  if (recipients.length && booking) {
    const flex = buildWaterfallOfferFlex({
      offerId: firstOfferId,
      bookingReference: booking.reference,
      pickupDate: booking.pickup_date,
      pickupTime: booking.pickup_time,
      pickupArea: areaOnly(booking.pickup),
      dropoffArea: areaOnly(booking.dropoff),
      vehicleClass: normalizeVehicleClass(input.vehicleClass) || input.vehicleClass,
      passengers: booking.passengers,
      luggage: booking.luggage,
      payoutAmountSatang: input.payoutAmountSatang,
      urgent: true,
    });
    const status = await sendLineMulticast(recipients, [flex], deps).catch(() => "not_configured" as const);
    if (status === "sent") multicastSentAt = nowIso;
  }

  const alertLines = [
    `🚨 <b>URGENT DISPATCH ESCALATION</b>`,
    `Booking: <code>${escapeHtml(input.bookingReference)}</code>`,
    `Reason: ${escapeHtml(input.reason)}`,
    booking ? `Pickup: ${escapeHtml(`${booking.pickup_date} ${booking.pickup_time}`)}` : null,
    booking ? `Route: ${escapeHtml(`${areaOnly(booking.pickup)} → ${areaOnly(booking.dropoff)}`)}` : null,
    `Vehicle: ${escapeHtml(normalizeVehicleClass(input.vehicleClass) || input.vehicleClass)}`,
    `Driver Payout: THB ${escapeHtml(formatSatangThb(input.payoutAmountSatang))}`,
    `Urgent Multicast Sent To: ${recipients.length} driver(s)`,
  ]
    .filter(Boolean)
    .join("\n");

  let telegramSent = false;
  let telegramSentAt: string | null = null;
  const tgStatus = await sendTelegramOpsAlert(alertLines, deps).catch(() => "not_configured" as const);
  if (tgStatus === "sent") {
    telegramSent = true;
    telegramSentAt = nowIso;
  }

  await database
    .prepare(
      `UPDATE dispatch_escalations
       SET multicast_driver_count = ?, multicast_sent_at = ?, telegram_alert_sent_at = ?, updated_at = ?
       WHERE booking_reference = ?`,
    )
    .bind(recipients.length, multicastSentAt, telegramSentAt, nowIso, input.bookingReference)
    .run();

  await writeAuditLog(
    {
      actorType: "system",
      actorId: "waterfall_escalation",
      action: "dispatch.waterfall.urgent_escalation",
      entityType: "booking",
      entityId: input.bookingReference,
      after: {
        reason: input.reason,
        multicastCount: recipients.length,
        telegramSent,
      },
      now: nowIso,
    },
    database,
  );

  return { escalated: true, alreadyEscalated: false, multicastCount: recipients.length, telegramSent };
}

export async function offerNextWaterfallDriver(
  input: {
    bookingReference: string;
    payoutAmountSatang: number;
    vehicleClass: string;
    serviceArea?: string | null;
    actorId: string;
    ipHash?: string | null;
    now?: Date;
  },
  deps: WaterfallDeps = {},
): Promise<
  | {
      ok: true;
      mode: "WATERFALL";
      offerId: string;
      driverId: string;
      rankOrder: number;
      offerExpiresAt: string;
      flexMessage: ReturnType<typeof buildWaterfallOfferFlex>;
    }
  | {
      ok: true;
      mode: "URGENT_MULTICAST";
      escalated: boolean;
      alreadyEscalated: boolean;
      multicastCount: number;
      telegramSent: boolean;
    }
  | { ok: false; status: number; code: string; message: string }
> {
  const database = deps.db ?? defaultDb();
  await ensureWaterfallDispatchSchema(database);

  const booking = await loadBookingSummary(database, input.bookingReference);
  if (!booking) {
    return { ok: false, status: 404, code: "BOOKING_NOT_FOUND", message: `Booking ${input.bookingReference} not found.` };
  }

  // Reject if already assigned in booking_assignments or accepted in dispatch_waterfalls.
  const [activeAssign, acceptedOffer] = await Promise.all([
    database
      .prepare("SELECT id FROM booking_assignments WHERE booking_reference = ? AND leg = 'outbound' AND revoked_at IS NULL LIMIT 1")
      .bind(input.bookingReference)
      .first<{ id: string }>(),
    database
      .prepare("SELECT id FROM dispatch_waterfalls WHERE booking_reference = ? AND status = 'ACCEPTED' LIMIT 1")
      .bind(input.bookingReference)
      .first<{ id: string }>(),
  ]);
  if (activeAssign || acceptedOffer) {
    return { ok: false, status: 409, code: "ALREADY_ASSIGNED", message: "Booking already has an accepted driver." };
  }

  const nowDate = input.now ?? new Date();
  const nowIso = nowDate.toISOString();
  const pickupMs = parseBangkokPickupMs(booking.pickup_date, booking.pickup_time);
  const under4Hours = pickupMs !== null && pickupMs - nowDate.getTime() < URGENT_PICKUP_WINDOW_HOURS * 3600_000;

  if (under4Hours) {
    const esc = await triggerUrgentMulticast(
      {
        bookingReference: input.bookingReference,
        reason: "pickup_under_4h",
        payoutAmountSatang: input.payoutAmountSatang,
        vehicleClass: input.vehicleClass,
        serviceArea: input.serviceArea ?? null,
        now: nowDate,
      },
      deps,
    );
    return { ok: true, mode: "URGENT_MULTICAST", ...esc };
  }

  const eligible = await findEligibleDrivers(database, {
    bookingReference: input.bookingReference,
    vehicleClass: input.vehicleClass,
    serviceArea: input.serviceArea ?? null,
    excludeAlreadyOffered: true,
  });

  if (!eligible.length) {
    const esc = await triggerUrgentMulticast(
      {
        bookingReference: input.bookingReference,
        reason: "pool_exhausted",
        payoutAmountSatang: input.payoutAmountSatang,
        vehicleClass: input.vehicleClass,
        serviceArea: input.serviceArea ?? null,
        now: nowDate,
      },
      deps,
    );
    return { ok: true, mode: "URGENT_MULTICAST", ...esc };
  }

  const nextDriver = eligible[0];
  const rankRow = await database
    .prepare("SELECT COALESCE(MAX(rank_order), 0) AS max_rank FROM dispatch_waterfalls WHERE booking_reference = ?")
    .bind(input.bookingReference)
    .first<{ max_rank: number }>();
  const rankOrder = Number(rankRow?.max_rank ?? 0) + 1;
  const offerId = crypto.randomUUID();
  const offerExpiresAt = new Date(nowDate.getTime() + WATERFALL_OFFER_TTL_MINUTES * 60_000).toISOString();
  const normalizedVehicle = normalizeVehicleClass(input.vehicleClass) || input.vehicleClass;

  await database
    .prepare(
      `INSERT INTO dispatch_waterfalls(id, booking_reference, driver_id, line_user_id, rank_order, offer_mode, status, payout_amount_satang, vehicle_class, service_area, offer_expires_at, notified_at, created_at, updated_at)
       VALUES(?, ?, ?, ?, ?, 'WATERFALL', 'PENDING', ?, ?, ?, ?, NULL, ?, ?)`,
    )
    .bind(
      offerId,
      input.bookingReference,
      nextDriver.driver_id,
      nextDriver.line_user_id,
      rankOrder,
      input.payoutAmountSatang,
      normalizedVehicle,
      input.serviceArea ?? null,
      offerExpiresAt,
      nowIso,
      nowIso,
    )
    .run();

  const flex = buildWaterfallOfferFlex({
    offerId,
    bookingReference: booking.reference,
    pickupDate: booking.pickup_date,
    pickupTime: booking.pickup_time,
    pickupArea: areaOnly(booking.pickup),
    dropoffArea: areaOnly(booking.dropoff),
    vehicleClass: normalizedVehicle,
    passengers: booking.passengers,
    luggage: booking.luggage,
    payoutAmountSatang: input.payoutAmountSatang,
    urgent: false,
  });

  const pushStatus = await sendLinePush(nextDriver.line_user_id, [flex], deps).catch(() => "not_configured" as const);
  if (pushStatus === "sent") {
    await database
      .prepare("UPDATE dispatch_waterfalls SET notified_at = ?, updated_at = ? WHERE id = ?")
      .bind(nowIso, nowIso, offerId)
      .run();
  }

  await writeAuditLog(
    {
      actorType: input.actorId === "waterfall_cron" ? "system" : "owner",
      actorId: input.actorId,
      action: "dispatch.waterfall.offered",
      entityType: "dispatch_waterfall",
      entityId: offerId,
      after: {
        bookingReference: input.bookingReference,
        driverId: nextDriver.driver_id,
        rankOrder,
        payoutAmountSatang: input.payoutAmountSatang,
        offerExpiresAt,
      },
      ipHash: input.ipHash ?? null,
      now: nowIso,
    },
    database,
  );

  return {
    ok: true,
    mode: "WATERFALL",
    offerId,
    driverId: nextDriver.driver_id,
    rankOrder,
    offerExpiresAt,
    flexMessage: flex,
  };
}

export async function handleWaterfallPostback(
  input: {
    action: "wf_accept" | "wf_decline";
    offerId: string;
    lineUserId: string;
    replyToken?: string | null;
    webhookEventId?: string | null;
    now?: Date;
  },
  deps: WaterfallDeps = {},
): Promise<
  | {
      ok: true;
      duplicate: boolean;
      outcome: "duplicate_event" | "accepted" | "declined";
      bookingReference?: string;
      driverId?: string;
      assignmentId?: string;
      nextOffer?: unknown;
    }
  | { ok: false; status: number; code: string; message: string }
> {
  const database = deps.db ?? defaultDb();
  await ensureWaterfallDispatchSchema(database);
  const nowDate = input.now ?? new Date();
  const nowIso = nowDate.toISOString();

  if (input.webhookEventId) {
    const dedupe = await database
      .prepare("INSERT OR IGNORE INTO line_webhook_events(webhook_event_id, source_type, received_at) VALUES(?, 'waterfall', ?)")
      .bind(input.webhookEventId, nowIso)
      .run();
    if (!dedupe.meta?.changes) {
      return { ok: true, duplicate: true, outcome: "duplicate_event" };
    }
  }

  let offer = await database
    .prepare("SELECT * FROM dispatch_waterfalls WHERE id = ?")
    .bind(input.offerId)
    .first<{
      id: string;
      booking_reference: string;
      driver_id: string;
      line_user_id: string;
      rank_order: number;
      offer_mode: string;
      status: string;
      payout_amount_satang: number;
      vehicle_class: string;
      service_area: string | null;
      offer_expires_at: string;
    }>();

  if (!offer) {
    return { ok: false, status: 404, code: "OFFER_NOT_FOUND", message: "Dispatch offer not found." };
  }

  // In URGENT_MULTICAST mode, the shared Flex card carries the batch's firstOfferId;
  // map the clicking bound LINE user to their own URGENT_MULTICAST offer row for the same booking!
  if (offer.line_user_id !== input.lineUserId && offer.offer_mode === "URGENT_MULTICAST") {
    const personalOffer = await database
      .prepare(
        `SELECT * FROM dispatch_waterfalls
         WHERE booking_reference = ? AND line_user_id = ? AND offer_mode = 'URGENT_MULTICAST'`,
      )
      .bind(offer.booking_reference, input.lineUserId)
      .first<typeof offer>();
    if (personalOffer) {
      offer = personalOffer;
    }
  }

  // Prevent forwarded Flex message hijacking by an unrelated LINE user.
  if (offer.line_user_id !== input.lineUserId) {
    return { ok: false, status: 403, code: "UNAUTHORIZED_DRIVER", message: "Offer does not belong to this LINE user." };
  }

  if (input.action === "wf_decline") {
    const res = await database
      .prepare(
        `UPDATE dispatch_waterfalls
         SET status = 'DECLINED', responded_at = ?, updated_at = ?
         WHERE id = ? AND status IN ('PENDING','URGENT_MULTICAST')`,
      )
      .bind(nowIso, nowIso, offer.id)
      .run();

    if (!res.meta?.changes) {
      return { ok: false, status: 409, code: "OFFER_NOT_OPEN", message: "This offer is no longer open." };
    }

    await sendLineReply(
      input.replyToken,
      [{ type: "text", text: `Declined ${offer.booking_reference}. Passing job to the next available driver.` }],
      deps,
    );

    let nextOffer: unknown = null;
    if (offer.offer_mode === "WATERFALL") {
      nextOffer = await offerNextWaterfallDriver(
        {
          bookingReference: offer.booking_reference,
          payoutAmountSatang: offer.payout_amount_satang,
          vehicleClass: offer.vehicle_class,
          serviceArea: offer.service_area,
          actorId: "waterfall_decline",
          now: nowDate,
        },
        deps,
      );
    }

    await writeAuditLog(
      {
        actorType: "driver",
        actorId: offer.driver_id,
        action: "dispatch.waterfall.declined",
        entityType: "dispatch_waterfall",
        entityId: offer.id,
        after: { bookingReference: offer.booking_reference, driverId: offer.driver_id },
        now: nowIso,
      },
      database,
    );

    return {
      ok: true,
      duplicate: false,
      outcome: "declined",
      bookingReference: offer.booking_reference,
      driverId: offer.driver_id,
      nextOffer,
    };
  }

  // wf_accept
  if (offer.offer_expires_at <= nowIso || offer.status === "EXPIRED") {
    await sendLineReply(
      input.replyToken,
      [{ type: "text", text: `Offer for ${offer.booking_reference} has expired.` }],
      deps,
    );
    return { ok: false, status: 410, code: "OFFER_EXPIRED", message: "This job offer has expired." };
  }

  const assignmentId = crypto.randomUUID();
  const rawTripToken = `${crypto.randomUUID().replace(/-/g, "")}${crypto.randomUUID().replace(/-/g, "")}`;
  const tokenHash = await sha256(rawTripToken);
  const tokenExpiresAt = new Date(nowDate.getTime() + 14 * 86400_000).toISOString();

  try {
    const results = await database.batch([
      database
        .prepare(
          `UPDATE dispatch_waterfalls
           SET status = 'ACCEPTED', responded_at = ?, updated_at = ?
           WHERE id = ? AND status IN ('PENDING','URGENT_MULTICAST') AND offer_expires_at > ?`,
        )
        .bind(nowIso, nowIso, offer.id, nowIso),
      database
        .prepare(
          `UPDATE dispatch_waterfalls
           SET status = 'SUPERSEDED', updated_at = ?
           WHERE booking_reference = ? AND id <> ? AND status IN ('PENDING','URGENT_MULTICAST')`,
        )
        .bind(nowIso, offer.booking_reference, offer.id),
      database
        .prepare(
          `INSERT INTO booking_assignments(id, booking_reference, leg, driver_id, token_hash, current_status, assigned_by, assigned_at, token_expires_at, updated_at)
           SELECT ?, ?, 'outbound', ?, ?, 'assigned', 'line_waterfall', ?, ?, ?
           WHERE EXISTS (SELECT 1 FROM dispatch_waterfalls WHERE id = ? AND status = 'ACCEPTED')`,
        )
        .bind(assignmentId, offer.booking_reference, offer.driver_id, tokenHash, nowIso, tokenExpiresAt, nowIso, offer.id),
    ]);

    if (!results[0]?.meta?.changes || !results[2]?.meta?.changes) {
      await sendLineReply(
        input.replyToken,
        [{ type: "text", text: `Job already taken (${offer.booking_reference}). Thank you!` }],
        deps,
      );
      return { ok: false, status: 409, code: "JOB_ALREADY_TAKEN", message: "Job already taken" };
    }
  } catch (error) {
    if (/UNIQUE/i.test(error instanceof Error ? error.message : "")) {
      await sendLineReply(
        input.replyToken,
        [{ type: "text", text: `Job already taken (${offer.booking_reference}). Thank you!` }],
        deps,
      );
      return { ok: false, status: 409, code: "JOB_ALREADY_TAKEN", message: "Job already taken" };
    }
    throw error;
  }

  const vars = deps.envVars ?? defaultVars();
  const tripUrl = `${publicSiteUrl(vars.WAYDIDI_PUBLIC_URL)}/driver/trip/${rawTripToken}`;
  await sendLineReply(
    input.replyToken,
    [{ type: "text", text: `Confirmed! You are assigned to ${offer.booking_reference}.\nTrip link: ${tripUrl}` }],
    deps,
  );

  await writeAuditLog(
    {
      actorType: "driver",
      actorId: offer.driver_id,
      action: "dispatch.waterfall.accepted",
      entityType: "dispatch_waterfall",
      entityId: offer.id,
      after: {
        bookingReference: offer.booking_reference,
        driverId: offer.driver_id,
        assignmentId,
      },
      now: nowIso,
    },
    database,
  );

  return {
    ok: true,
    duplicate: false,
    outcome: "accepted",
    bookingReference: offer.booking_reference,
    driverId: offer.driver_id,
    assignmentId,
  };
}

/**
 * 1-Minute Cron Sweep:
 * 1. Expires PENDING waterfall offers past offer_expires_at, deducts -2.0 score (floor 0.0),
 *    and advances to the next ranked driver (or triggers Urgent Multicast + Telegram Ops alert).
 * 2. Escalates any open unaccepted waterfall booking whose pickup is now < 4 hours away (once per booking).
 */
export async function sweepExpiredWaterfallOffers(
  now = new Date(),
  deps: WaterfallDeps = {},
): Promise<{ expiredCount: number; advancedCount: number; escalatedCount: number }> {
  const database = deps.db ?? defaultDb();
  await ensureWaterfallDispatchSchema(database);
  const nowIso = now.toISOString();

  const { results: expiredRows } = await database
    .prepare(
      `SELECT id, booking_reference, driver_id, payout_amount_satang, vehicle_class, service_area
       FROM dispatch_waterfalls
       WHERE status = 'PENDING' AND offer_expires_at <= ?
       ORDER BY offer_expires_at ASC
       LIMIT 50`,
    )
    .bind(nowIso)
    .all<{
      id: string;
      booking_reference: string;
      driver_id: string;
      payout_amount_satang: number;
      vehicle_class: string;
      service_area: string | null;
    }>();

  let expiredCount = 0;
  let advancedCount = 0;
  let escalatedCount = 0;

  for (const row of expiredRows) {
    const upd = await database
      .prepare(
        `UPDATE dispatch_waterfalls
         SET status = 'EXPIRED', updated_at = ?
         WHERE id = ? AND status = 'PENDING' AND offer_expires_at <= ?`,
      )
      .bind(nowIso, row.id, nowIso)
      .run();

    // Only apply penalty and advance if this worker tick actually transitioned the row.
    if (!upd.meta?.changes) continue;
    expiredCount += 1;

    await database
      .prepare(
        `UPDATE driver_line_bindings
         SET driver_score = MAX(0.0, driver_score - ?), updated_at = ?
         WHERE driver_id = ?`,
      )
      .bind(EXPIRED_SCORE_PENALTY, nowIso, row.driver_id)
      .run();

    const next = await offerNextWaterfallDriver(
      {
        bookingReference: row.booking_reference,
        payoutAmountSatang: row.payout_amount_satang,
        vehicleClass: row.vehicle_class,
        serviceArea: row.service_area,
        actorId: "waterfall_cron",
        now,
      },
      deps,
    );
    if (next.ok && next.mode === "WATERFALL") advancedCount += 1;
    if (next.ok && next.mode === "URGENT_MULTICAST" && next.escalated) escalatedCount += 1;
  }

  // Also check any open PENDING offers whose pickup has crossed inside the 4-hour urgent window.
  const { results: openPending } = await database
    .prepare(
      `SELECT w.booking_reference, w.payout_amount_satang, w.vehicle_class, w.service_area, b.pickup_date, b.pickup_time
       FROM dispatch_waterfalls w
       JOIN bookings b ON b.reference = w.booking_reference
       WHERE w.status = 'PENDING'
         AND NOT EXISTS (SELECT 1 FROM dispatch_escalations e WHERE e.booking_reference = w.booking_reference)
       LIMIT 50`,
    )
    .all<{
      booking_reference: string;
      payout_amount_satang: number;
      vehicle_class: string;
      service_area: string | null;
      pickup_date: string;
      pickup_time: string;
    }>();

  for (const row of openPending) {
    const pickupMs = parseBangkokPickupMs(row.pickup_date, row.pickup_time);
    if (pickupMs !== null && pickupMs - now.getTime() < URGENT_PICKUP_WINDOW_HOURS * 3600_000) {
      const esc = await triggerUrgentMulticast(
        {
          bookingReference: row.booking_reference,
          reason: "pickup_under_4h",
          payoutAmountSatang: row.payout_amount_satang,
          vehicleClass: row.vehicle_class,
          serviceArea: row.service_area,
          now,
        },
        deps,
      );
      if (esc.escalated) escalatedCount += 1;
    }
  }

  return { expiredCount, advancedCount, escalatedCount };
}
