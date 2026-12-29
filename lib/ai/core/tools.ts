import { env } from "cloudflare:workers";
import type { Point } from "@/lib/geo";
import { assertAiActionPermitted } from "@/lib/modules/ai-ops/guardrails";
import { VEHICLE_IDS, type PricingVehicleId } from "@/lib/pricing";
import { matchesOriginScope } from "@/lib/pricing-origin";
import { redact } from "@/lib/sales-ai/redact";
import { TRANSFER_ROUTES, type TransferPlace } from "@/lib/transfer-routes";
import { limitVehicles, routeHasAllPrices } from "@/lib/vehicle-routes";
import type { SecurityDatabase } from "@/lib/worker-db";
import type { GeminiFunctionDeclaration } from "./gemini-client";
import { defaultDualAiDb, ensureDualAiSchema } from "./schema";

export type ToolExecutionContext = {
  sessionId: string;
  db?: SecurityDatabase;
  fetchImpl?: typeof fetch;
  envVars?: Record<string, string | undefined>;
  now?: Date;
};

export type CustomerToolName = "quote_fare" | "check_booking_status" | "escalate_to_human";
export type OpsToolName =
  | "search_bookings"
  | "list_unassigned_bookings"
  | "get_driver_pool_summary"
  | "get_ops_ledger_overview";

export const CUSTOMER_TOOL_NAMES = new Set<string>([
  "quote_fare",
  "check_booking_status",
  "escalate_to_human",
]);

export const OPS_TOOL_NAMES = new Set<string>([
  "search_bookings",
  "list_unassigned_bookings",
  "get_driver_pool_summary",
  "get_ops_ledger_overview",
]);

export const CUSTOMER_TOOL_DECLARATIONS: GeminiFunctionDeclaration[] = [
  {
    name: "quote_fare",
    description:
      "Look up live Waydidi transfer prices from the database for a pickup and dropoff pair. Never guess prices if unpriced.",
    parameters: {
      type: "OBJECT",
      properties: {
        pickup: { type: "STRING", description: "Pickup airport, city, or landmark (e.g., BKK Airport, Bangkok)." },
        dropoff: { type: "STRING", description: "Dropoff destination (e.g., Pattaya, Hua Hin, Patong)." },
        vehicle: {
          type: "STRING",
          description: "Optional vehicle class filter.",
          enum: [...VEHICLE_IDS],
        },
      },
      required: ["pickup", "dropoff"],
    },
  },
  {
    name: "check_booking_status",
    description:
      "Check a customer's booking status. Requires bookingReference AND either customer email OR phoneLast4 (4 digits) to verify ownership.",
    parameters: {
      type: "OBJECT",
      properties: {
        bookingReference: { type: "STRING", description: "Waydidi booking reference (e.g., WD-123456)." },
        email: { type: "STRING", description: "Email address used when booking." },
        phoneLast4: { type: "STRING", description: "Last 4 digits of the phone number used when booking." },
      },
      required: ["bookingReference"],
    },
  },
  {
    name: "escalate_to_human",
    description:
      "Hand off the conversation to a human Waydidi support specialist when the customer requests a human, needs a custom/manual quote, or has a complaint/issue.",
    parameters: {
      type: "OBJECT",
      properties: {
        reason: { type: "STRING", description: "Short reason for escalating to a human agent." },
        summary: { type: "STRING", description: "Optional brief redacted summary for the support team." },
      },
      required: ["reason"],
    },
  },
];

export const OPS_TOOL_DECLARATIONS: GeminiFunctionDeclaration[] = [
  {
    name: "search_bookings",
    description: "Read-only search over Waydidi bookings by reference, location keyword, status, or pickup date.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: { type: "STRING", description: "Optional booking reference or pickup/dropoff keyword." },
        status: { type: "STRING", description: "Optional booking status filter." },
        pickupDate: { type: "STRING", description: "Optional YYYY-MM-DD pickup date filter." },
        limit: { type: "NUMBER", description: "Max rows to return (1-25, default 10)." },
      },
    },
  },
  {
    name: "list_unassigned_bookings",
    description: "List active bookings that do not yet have an active driver assignment.",
    parameters: {
      type: "OBJECT",
      properties: {
        fromDate: { type: "STRING", description: "Optional YYYY-MM-DD minimum pickup date." },
        limit: { type: "NUMBER", description: "Max rows to return (1-25, default 15)." },
      },
    },
  },
  {
    name: "get_driver_pool_summary",
    description: "Read-only summary of active drivers grouped by vehicle class and base location, including LINE-linked driver counts.",
    parameters: {
      type: "OBJECT",
      properties: {
        vehicleType: { type: "STRING", description: "Optional vehicle filter." },
        baseLocation: { type: "STRING", description: "Optional base location keyword filter." },
      },
    },
  },
  {
    name: "get_ops_ledger_overview",
    description: "Read-only financial ledger summary (credits, debits by entry type, pending payouts and expenses). Strictly advisory.",
    parameters: {
      type: "OBJECT",
      properties: {
        fromDate: { type: "STRING", description: "Optional ISO date/timestamp start filter." },
        toDate: { type: "STRING", description: "Optional ISO date/timestamp end filter." },
      },
    },
  },
];

// --- Place matcher for live D1 pricing quotes ---

const PLACE_ALIASES: Array<[string, string[]]> = [
  ["bkk-airport", ["bkk", "suvarnabhumi", "สุวรรณภูมิ"]],
  ["dmk-airport", ["dmk", "don mueang", "don muang", "ดอนเมือง"]],
  ["u-tapao-airport", ["utp", "u-tapao", "utapao", "อู่ตะเภา"]],
  ["bangkok", ["bangkok", "bkk city", "กรุงเทพ", "sukhumvit", "silom", "siam"]],
  ["laem-chabang", ["laem chabang", "laemchabang", "แหลมฉบัง", "cruise port"]],
  ["pattaya", ["pattaya", "พัทยา", "jomtien"]],
  ["hua-hin", ["hua hin", "huahin", "หัวหิน", "cha-am", "cha am", "ชะอำ", "pranburi", "ปราณบุรี", "khao takiab"]],
  ["ayutthaya", ["ayutthaya", "อยุธยา"]],
  ["sai-yok", ["sai yok", "saiyok", "ไทรโยค", "phutakien", "river kwai resotel"]],
  ["kanchanaburi", ["kanchanaburi", "กาญจนบุรี", "river kwai", "สะพานข้ามแม่น้ำแคว"]],
  ["koh-chang-ferry-pier", ["koh chang", "ko chang", "เกาะช้าง", "ao thammachat"]],
  ["laem-sok-pier", ["koh kood", "ko kood", "koh mak", "ko mak", "laem sok", "เกาะกูด", "เกาะหมาก", "แหลมศอก"]],
  ["ban-phe-pier", ["ban phe", "koh samet", "ko samet", "บ้านเพ", "เกาะเสม็ด"]],
  ["ban-chang", ["ban chang", "banchang", "บ้านฉาง"]],
  ["phuket-airport", ["hkt", "phuket airport", "สนามบินภูเก็ต"]],
  ["patong", ["patong", "ป่าตอง"]],
  ["kata", ["kata", "กะตะ"]],
  ["khao-lak", ["khao lak", "khaolak", "เขาหลัก", "takua pa", "ตะกั่วป่า"]],
  ["krabi-airport", ["kbv", "krabi airport", "สนามบินกระบี่"]],
  ["ao-nang", ["ao nang", "aonang", "อ่าวนาง", "klong muang", "tub kaek", "nopparat thara"]],
  ["krabi", ["krabi town", "krabi", "กระบี่", "klong jilad"]],
  ["chiang-mai-airport", ["cnx", "chiang mai airport", "สนามบินเชียงใหม่"]],
  ["chiang-mai", ["chiang mai", "old city", "nimman", "เชียงใหม่"]],
  ["chiang-rai", ["chiang rai", "chiangrai", "เชียงราย", "white temple", "วัดร่องขุ่น", "mae fah luang", "cei"]],
  ["pai", ["pai", "ปาย"]],
  ["sukhothai", ["sukhothai", "สุโขทัย"]],
  ["khao-yai", ["khao yai", "khaoyai", "เขาใหญ่", "pak chong"]],
  ["rayong", ["rayong", "ระยอง", "map ta phut"]],
  ["chonburi", ["chonburi", "bang saen", "bangsaen", "ชลบุรี", "บางแสน"]],
];

const UNIQUE_PLACES = new Map<string, TransferPlace>();
for (const route of TRANSFER_ROUTES) {
  UNIQUE_PLACES.set(route.from.slug, route.from);
  UNIQUE_PLACES.set(route.to.slug, route.to);
}
UNIQUE_PLACES.set("ban-chang", {
  slug: "ban-chang",
  name: "Ban Chang",
  lat: 12.725,
  lng: 101.055,
  destination: "rayong",
});

function matchPlace(text: string): TransferPlace | null {
  const norm = text.trim().toLowerCase();
  if (!norm) return null;
  for (const [slug, aliases] of PLACE_ALIASES) {
    if (norm === slug || aliases.some((alias) => norm.includes(alias))) {
      const found = UNIQUE_PLACES.get(slug);
      if (found) return found;
    }
  }
  for (const place of UNIQUE_PLACES.values()) {
    if (norm.includes(place.name.toLowerCase()) || norm.includes(place.destination.toLowerCase())) {
      return place;
    }
  }
  return null;
}

function haversineMeters(a: Point, b: Point): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))) * 1.25);
}

async function runQuoteFare(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<Record<string, unknown>> {
  const pickup = typeof args.pickup === "string" ? args.pickup.trim() : "";
  const dropoff = typeof args.dropoff === "string" ? args.dropoff.trim() : "";
  const requestedVehicle = typeof args.vehicle === "string" ? args.vehicle.trim() : "";

  const manualQuoteResponse = {
    quoted: false,
    requiresManualQuote: true,
    pickup,
    dropoff,
    message:
      "Live automatic pricing is not available for this route. Please submit your exact pickup and dropoff addresses on waydidi.com for a custom quote or ask to speak with a human agent.",
  };

  if (!pickup || !dropoff) return manualQuoteResponse;

  const fromPlace = matchPlace(pickup);
  const toPlace = matchPlace(dropoff);
  if (!fromPlace || !toPlace || fromPlace.slug === toPlace.slug) {
    return manualQuoteResponse;
  }

  const database = ctx.db ?? defaultDualAiDb();
  const matchedRoute = TRANSFER_ROUTES.find(
    (r) => r.from.slug === fromPlace.slug && r.to.slug === toPlace.slug,
  );
  const distanceMeters = matchedRoute
    ? matchedRoute.distanceMeters
    : haversineMeters({ lat: fromPlace.lat, lng: fromPlace.lng }, { lat: toPlace.lat, lng: toPlace.lng });

  try {
    const [{ results: areas }, { results: allRules }] = await Promise.all([
      database
        .prepare(
          `SELECT id, name, pricing_type, priority, published_geometry_json
           FROM pricing_areas
           WHERE status = 'published'
           ORDER BY priority DESC`,
        )
        .all<{
          id: string;
          name: string;
          pricing_type: string;
          priority: number;
          published_geometry_json: string | null;
        }>(),
      database
        .prepare(
          `SELECT area_id, origin_code, vehicle_id, base_price, included_distance_km, extra_price_per_km, fixed_price, active
           FROM pricing_rules`,
        )
        .all<{
          area_id: string;
          origin_code: string | null;
          vehicle_id: string;
          base_price: number;
          included_distance_km: number;
          extra_price_per_km: number;
          fixed_price: number | null;
          active: number;
        }>(),
    ]);

    const originByArea = new Map<string, string>();
    for (const r of allRules) {
      if (!originByArea.has(r.area_id)) originByArea.set(r.area_id, r.origin_code || "ANY");
    }

    const originPoint: Point = { lat: fromPlace.lat, lng: fromPlace.lng };
    const destPoint: Point = { lat: toPlace.lat, lng: toPlace.lng };

    let matchedArea: (typeof areas)[number] | null = null;
    for (const area of areas) {
      try {
        const polygons = JSON.parse(area.published_geometry_json ?? "[]") as Point[][];
        const originCode = originByArea.get(area.id) ?? "ANY";
        if (matchesOriginScope(originCode, destPoint, polygons, originPoint)) {
          matchedArea = area;
          break;
        }
      } catch {
        continue;
      }
    }

    if (!matchedArea || matchedArea.pricing_type === "manual") {
      return manualQuoteResponse;
    }

    const areaRules = allRules.filter(
      (r) =>
        r.area_id === matchedArea.id &&
        Number(r.active) === 1 &&
        VEHICLE_IDS.includes(r.vehicle_id as PricingVehicleId),
    );
    const rawPrices: Record<string, { total: number; basePrice: number; distanceSurcharge: number }> = {};
    for (const rule of areaRules) {
      const excessKm = Math.max(0, Math.ceil(distanceMeters / 1000 - rule.included_distance_km));
      const raw = rule.fixed_price ?? rule.base_price + excessKm * rule.extra_price_per_km;
      const total = Math.ceil(raw / 50) * 50;
      if (total <= 0) {
        continue;
      }
      rawPrices[rule.vehicle_id] = {
        total,
        basePrice: rule.fixed_price ?? rule.base_price,
        distanceSurcharge: rule.fixed_price ? 0 : Math.max(0, raw - rule.base_price),
      };
    }

    const fromGeo = { latitude: fromPlace.lat, longitude: fromPlace.lng };
    const toGeo = { latitude: toPlace.lat, longitude: toPlace.lng };
    const limited = limitVehicles(rawPrices, fromGeo, toGeo, matchedArea.id);
    const entries = Object.entries(limited);
    if (!routeHasAllPrices(limited, fromGeo, toGeo) || entries.some(([, p]) => !Number.isSafeInteger(p.total) || p.total <= 0)) {
      return manualQuoteResponse;
    }

    const filtered = requestedVehicle
      ? entries.filter(([v]) => v === requestedVehicle)
      : entries;

    if (filtered.length === 0) {
      return manualQuoteResponse;
    }

    return {
      quoted: true,
      requiresManualQuote: false,
      currency: "THB",
      pickup: fromPlace.name,
      dropoff: toPlace.name,
      areaName: matchedArea.name,
      estimatedDistanceKm: Math.round(distanceMeters / 1000),
      pricesThb: Object.fromEntries(filtered.map(([v, p]) => [v, p.total])),
      note: "Final fare is confirmed upon exact pickup/dropoff address entry on waydidi.com.",
    };
  } catch {
    return manualQuoteResponse;
  }
}

async function runCheckBookingStatus(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<Record<string, unknown>> {
  const reference = typeof args.bookingReference === "string" ? args.bookingReference.trim().toUpperCase() : "";
  const email = typeof args.email === "string" ? args.email.trim().toLowerCase() : "";
  const phoneLast4 = typeof args.phoneLast4 === "string" ? args.phoneLast4.replace(/\D/g, "") : "";

  if (!reference) {
    return {
      found: false,
      verified: false,
      message: "Please provide your booking reference along with either your booking email or the last 4 digits of your phone number.",
    };
  }

  const hasEmail = email.length >= 3 && email.includes("@");
  const hasPhoneLast4 = /^\d{4}$/.test(phoneLast4);
  if (!hasEmail && !hasPhoneLast4) {
    return {
      found: false,
      verified: false,
      message: "Verification required: please provide either your booking email or the last 4 digits of your phone number.",
    };
  }

  const database = ctx.db ?? defaultDualAiDb();
  const row = await database
    .prepare(
      `SELECT reference, customer_email, customer_phone, pickup, dropoff, pickup_date, pickup_time,
              vehicle, passengers, luggage, total, status, payment_status, fulfillment_status
       FROM bookings
       WHERE UPPER(reference) = ?`,
    )
    .bind(reference)
    .first<{
      reference: string;
      customer_email: string;
      customer_phone: string;
      pickup: string;
      dropoff: string;
      pickup_date: string;
      pickup_time: string;
      vehicle: string;
      passengers: number;
      luggage: number;
      total: number;
      status: string;
      payment_status: string;
      fulfillment_status: string;
    }>();

  const genericFailure = {
    found: false,
    verified: false,
    message: "Booking not found or verification failed.",
  };
  if (!row) return genericFailure;

  const emailMatched = hasEmail && row.customer_email.trim().toLowerCase() === email;
  const storedDigits = (row.customer_phone ?? "").replace(/\D/g, "");
  const phoneMatched = hasPhoneLast4 && storedDigits.length >= 4 && storedDigits.endsWith(phoneLast4);

  if (!emailMatched && !phoneMatched) {
    return genericFailure;
  }

  // Strictly customer-safe fields only: ZERO driver cost, supplier cost, payout, internal notes, or PII.
  return {
    found: true,
    verified: true,
    booking: {
      reference: row.reference,
      status: row.status,
      fulfillmentStatus: row.fulfillment_status,
      paymentStatus: row.payment_status,
      pickupDate: row.pickup_date,
      pickupTime: row.pickup_time,
      pickup: row.pickup,
      dropoff: row.dropoff,
      vehicle: row.vehicle,
      passengers: row.passengers,
      luggage: row.luggage,
      totalThb: row.total,
    },
  };
}

async function notifyTelegramHandoff(
  input: { sessionId: string; reason: string; summary?: string },
  ctx: ToolExecutionContext,
): Promise<boolean> {
  const vars = ctx.envVars ?? (env as unknown as Record<string, string | undefined>);
  const token = (vars.TELEGRAM_OPS_BOT_TOKEN ?? vars.TELEGRAM_BOT_TOKEN ?? "").trim();
  const chatId = (vars.TELEGRAM_OPS_CHAT_ID ?? vars.TELEGRAM_CHAT_ID ?? "").trim();
  if (!token || !chatId) return false;

  const fetchImpl = ctx.fetchImpl ?? fetch;
  const safeReason = redact(input.reason, 200);
  const safeSummary = input.summary ? redact(input.summary, 300) : "";
  const lines = [
    "<b>Customer AI Human Handoff</b>",
    `Session: <code>${input.sessionId}</code>`,
    `Reason: ${safeReason}`,
    ...(safeSummary ? [`Summary: ${safeSummary}`] : []),
  ];

  try {
    const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.join("\n"),
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(8000),
      redirect: "manual",
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function runEscalateToHuman(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<Record<string, unknown>> {
  const database = ctx.db ?? defaultDualAiDb();
  await ensureDualAiSchema(database);

  const rawReason = typeof args.reason === "string" && args.reason.trim() ? args.reason.trim() : "Customer requested human support";
  const reason = redact(rawReason, 300);
  const summary = typeof args.summary === "string" && args.summary.trim() ? redact(args.summary.trim(), 400) : undefined;
  const nowIso = (ctx.now ?? new Date()).toISOString();

  await database
    .prepare(
      `UPDATE ai_chat_sessions
       SET status = 'HUMAN_HANDOFF', handoff_reason = ?, updated_at = ?
       WHERE id = ? AND agent_role = 'CUSTOMER'`,
    )
    .bind(reason, nowIso, ctx.sessionId)
    .run();

  const telegramNotified = await notifyTelegramHandoff({ sessionId: ctx.sessionId, reason, summary }, ctx);

  return {
    handedOff: true,
    status: "HUMAN_HANDOFF",
    reason,
    telegramNotified,
  };
}

/**
 * Strictly isolated Customer tool executor.
 * Can ONLY execute quote_fare, check_booking_status, and escalate_to_human.
 * Rejects any Ops tool or unknown tool name fail-closed.
 */
export async function executeCustomerTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<{ ok: true; result: Record<string, unknown>; handoffTriggered?: boolean } | { ok: false; code: string; message: string }> {
  if (!CUSTOMER_TOOL_NAMES.has(name)) {
    return {
      ok: false,
      code: "TOOL_NOT_ALLOWED",
      message: `Tool '${name}' is not permitted for the customer agent.`,
    };
  }
  switch (name as CustomerToolName) {
    case "quote_fare":
      return { ok: true, result: await runQuoteFare(args, ctx) };
    case "check_booking_status":
      return { ok: true, result: await runCheckBookingStatus(args, ctx) };
    case "escalate_to_human":
      return { ok: true, result: await runEscalateToHuman(args, ctx), handoffTriggered: true };
  }
}

// --- Ops Tools (strictly read-only / advisory, staff-only) ---

async function runSearchBookings(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<Record<string, unknown>> {
  const database = ctx.db ?? defaultDualAiDb();
  const query = typeof args.query === "string" ? args.query.trim() : "";
  const status = typeof args.status === "string" ? args.status.trim() : "";
  const pickupDate = typeof args.pickupDate === "string" ? args.pickupDate.trim() : "";
  const rawLimit = typeof args.limit === "number" ? args.limit : 10;
  const limit = Math.min(Math.max(Math.trunc(rawLimit) || 10, 1), 25);

  const where: string[] = ["status != 'binned'"];
  const params: unknown[] = [];
  if (query) {
    where.push("(UPPER(reference) LIKE UPPER(?) OR LOWER(pickup) LIKE LOWER(?) OR LOWER(dropoff) LIKE LOWER(?))");
    const like = `%${query}%`;
    params.push(like, like, like);
  }
  if (status) {
    where.push("LOWER(status) = LOWER(?)");
    params.push(status);
  }
  if (pickupDate && /^\d{4}-\d{2}-\d{2}$/.test(pickupDate)) {
    where.push("pickup_date = ?");
    params.push(pickupDate);
  }

  const sql = `SELECT reference, status, payment_status, fulfillment_status, pickup_date, pickup_time,
                      pickup, dropoff, vehicle, total, attention_status
               FROM bookings
               WHERE ${where.join(" AND ")}
               ORDER BY pickup_date ASC, pickup_time ASC
               LIMIT ?`;
  const { results } = await database.prepare(sql).bind(...params, limit).all<{
    reference: string;
    status: string;
    payment_status: string;
    fulfillment_status: string;
    pickup_date: string;
    pickup_time: string;
    pickup: string;
    dropoff: string;
    vehicle: string;
    total: number;
    attention_status: string;
  }>();

  return {
    count: results.length,
    bookings: results.map((r) => ({
      reference: r.reference,
      status: r.status,
      paymentStatus: r.payment_status,
      fulfillmentStatus: r.fulfillment_status,
      pickupDate: r.pickup_date,
      pickupTime: r.pickup_time,
      pickup: r.pickup,
      dropoff: r.dropoff,
      vehicle: r.vehicle,
      totalThb: r.total,
      attentionStatus: r.attention_status,
    })),
  };
}

async function runListUnassignedBookings(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<Record<string, unknown>> {
  const database = ctx.db ?? defaultDualAiDb();
  const fromDate = typeof args.fromDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.fromDate.trim()) ? args.fromDate.trim() : "";
  const rawLimit = typeof args.limit === "number" ? args.limit : 15;
  const limit = Math.min(Math.max(Math.trunc(rawLimit) || 15, 1), 25);

  const where = [
    "b.status NOT IN ('cancelled','completed','binned','expired','pending_payment')",
    "NOT EXISTS (SELECT 1 FROM booking_assignments a WHERE a.booking_reference = b.reference AND a.revoked_at IS NULL)",
  ];
  const params: unknown[] = [];
  if (fromDate) {
    where.push("b.pickup_date >= ?");
    params.push(fromDate);
  }

  const sql = `SELECT b.reference, b.status, b.payment_status, b.pickup_date, b.pickup_time, b.pickup, b.dropoff, b.vehicle, b.total
               FROM bookings b
               WHERE ${where.join(" AND ")}
               ORDER BY b.pickup_date ASC, b.pickup_time ASC
               LIMIT ?`;
  const { results } = await database.prepare(sql).bind(...params, limit).all<{
    reference: string;
    status: string;
    payment_status: string;
    pickup_date: string;
    pickup_time: string;
    pickup: string;
    dropoff: string;
    vehicle: string;
    total: number;
  }>();

  return {
    unassignedCount: results.length,
    bookings: results.map((r) => ({
      reference: r.reference,
      status: r.status,
      paymentStatus: r.payment_status,
      pickupDate: r.pickup_date,
      pickupTime: r.pickup_time,
      pickup: r.pickup,
      dropoff: r.dropoff,
      vehicle: r.vehicle,
      totalThb: r.total,
    })),
  };
}

async function runGetDriverPoolSummary(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<Record<string, unknown>> {
  const database = ctx.db ?? defaultDualAiDb();
  const vehicleType = typeof args.vehicleType === "string" ? args.vehicleType.trim() : "";
  const baseLocation = typeof args.baseLocation === "string" ? args.baseLocation.trim() : "";

  const where = ["LOWER(status) = 'active'"];
  const params: unknown[] = [];
  if (vehicleType) {
    where.push("(LOWER(COALESCE(vehicle_type, '')) LIKE LOWER(?) OR LOWER(COALESCE(vehicle, '')) LIKE LOWER(?))");
    params.push(`%${vehicleType}%`, `%${vehicleType}%`);
  }
  if (baseLocation) {
    where.push("LOWER(COALESCE(base_location, '')) LIKE LOWER(?)");
    params.push(`%${baseLocation}%`);
  }

  const { results: groups } = await database
    .prepare(
      `SELECT COALESCE(NULLIF(vehicle_type, ''), vehicle, 'unspecified') AS vehicle_class,
              COALESCE(NULLIF(base_location, ''), 'unspecified') AS base_location,
              COUNT(*) AS driver_count
       FROM drivers
       WHERE ${where.join(" AND ")}
       GROUP BY vehicle_class, base_location
       ORDER BY driver_count DESC
       LIMIT 50`,
    )
    .bind(...params)
    .all<{ vehicle_class: string; base_location: string; driver_count: number }>();

  let lineLinkedCount = 0;
  try {
    const linked = await database
      .prepare(
        `SELECT COUNT(DISTINCT d.id) AS cnt
         FROM drivers d
         JOIN line_driver_identities l ON l.driver_id = d.id AND l.active = 1
         WHERE LOWER(d.status) = 'active'`,
      )
      .first<{ cnt: number }>();
    lineLinkedCount = Number(linked?.cnt ?? 0);
  } catch {
    lineLinkedCount = 0;
  }

  const totalActiveDrivers = groups.reduce((sum, g) => sum + Number(g.driver_count ?? 0), 0);

  return {
    totalActiveDrivers,
    lineLinkedActiveDrivers: lineLinkedCount,
    breakdown: groups.map((g) => ({
      vehicleClass: g.vehicle_class,
      baseLocation: g.base_location,
      count: Number(g.driver_count ?? 0),
    })),
  };
}

async function runGetOpsLedgerOverview(
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<Record<string, unknown>> {
  const database = ctx.db ?? defaultDualAiDb();
  const fromDate = typeof args.fromDate === "string" ? args.fromDate.trim() : "";
  const toDate = typeof args.toDate === "string" ? args.toDate.trim() : "";

  const where: string[] = [];
  const params: unknown[] = [];
  if (fromDate) {
    where.push("occurred_at >= ?");
    params.push(fromDate);
  }
  if (toDate) {
    where.push("occurred_at <= ?");
    params.push(toDate);
  }

  let ledgerRows: Array<{ entry_type: string; direction: string; entry_count: number; total_minor: number }> = [];
  try {
    const sql = `SELECT entry_type, direction, COUNT(*) AS entry_count, SUM(amount_minor) AS total_minor
                 FROM financial_ledger_entries
                 ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
                 GROUP BY entry_type, direction
                 ORDER BY entry_type ASC`;
    const res = await database.prepare(sql).bind(...params).all<{
      entry_type: string;
      direction: string;
      entry_count: number;
      total_minor: number;
    }>();
    ledgerRows = res.results;
  } catch {
    ledgerRows = [];
  }

  let payoutRows: Array<{ status: string; payout_count: number; total_net_minor: number }> = [];
  try {
    const res = await database
      .prepare(
        `SELECT status, COUNT(*) AS payout_count, SUM(net_minor) AS total_net_minor
         FROM payouts
         GROUP BY status`,
      )
      .all<{ status: string; payout_count: number; total_net_minor: number }>();
    payoutRows = res.results;
  } catch {
    payoutRows = [];
  }

  let expenseRows: Array<{ status: string; expense_count: number; total_minor: number }> = [];
  try {
    const res = await database
      .prepare(
        `SELECT status, COUNT(*) AS expense_count, SUM(amount_minor) AS total_minor
         FROM expenses
         GROUP BY status`,
      )
      .all<{ status: string; expense_count: number; total_minor: number }>();
    expenseRows = res.results;
  } catch {
    expenseRows = [];
  }

  const totalCreditsMinor = ledgerRows
    .filter((r) => r.direction === "credit")
    .reduce((sum, r) => sum + Number(r.total_minor ?? 0), 0);
  const totalDebitsMinor = ledgerRows
    .filter((r) => r.direction === "debit")
    .reduce((sum, r) => sum + Number(r.total_minor ?? 0), 0);

  return {
    advisoryOnly: true,
    currency: "THB",
    totalCreditsMinor,
    totalDebitsMinor,
    netMinor: totalCreditsMinor - totalDebitsMinor,
    ledgerByType: ledgerRows.map((r) => ({
      entryType: r.entry_type,
      direction: r.direction,
      count: Number(r.entry_count ?? 0),
      totalMinor: Number(r.total_minor ?? 0),
    })),
    payoutsByStatus: payoutRows.map((r) => ({
      status: r.status,
      count: Number(r.payout_count ?? 0),
      totalNetMinor: Number(r.total_net_minor ?? 0),
    })),
    expensesByStatus: expenseRows.map((r) => ({
      status: r.status,
      count: Number(r.expense_count ?? 0),
      totalMinor: Number(r.total_minor ?? 0),
    })),
  };
}

/**
 * Strictly read-only / advisory Ops tool executor.
 * Prohibited mutations (cost approval, ledger edits, payout execution) are hard-blocked.
 */
export async function executeOpsTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext & { staffId: string },
): Promise<{ ok: true; result: Record<string, unknown> } | { ok: false; code: string; message: string }> {
  if (!OPS_TOOL_NAMES.has(name)) {
    const check = await assertAiActionPermitted({
      action: name,
      actor: `ops_ai:${ctx.staffId}`,
      channel: "admin",
      summary: `Blocked non-whitelisted Ops AI tool call: ${name}`,
    }).catch(() => ({
      permitted: false as const,
      code: "AI_ACTION_PROHIBITED" as const,
      message: `Ops AI is prohibited from executing '${name}'.`,
    }));
    return {
      ok: false,
      code: check.permitted ? "TOOL_NOT_ALLOWED" : check.code,
      message: check.permitted ? `Tool '${name}' is not available.` : check.message,
    };
  }

  switch (name as OpsToolName) {
    case "search_bookings":
      return { ok: true, result: await runSearchBookings(args, ctx) };
    case "list_unassigned_bookings":
      return { ok: true, result: await runListUnassignedBookings(args, ctx) };
    case "get_driver_pool_summary":
      return { ok: true, result: await runGetDriverPoolSummary(args, ctx) };
    case "get_ops_ledger_overview":
      return { ok: true, result: await runGetOpsLedgerOverview(args, ctx) };
  }
}
