import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  priceUpsellOrder,
  VIP_AIRPORT_CODES,
  VIP_DIRECTIONS,
  type UpsellOrderRequest,
} from "@/lib/addons";
import { tokenMatchesStoredHash } from "@/lib/modules/self-edit";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import type { SecurityDatabase } from "@/lib/worker-db";

type BookingAuthRow = {
  reference: string;
  status: string;
  access_token_hash: string;
  pickup: string;
  dropoff: string;
  passengers: number;
  total: number;
  outbound_total: number | null;
  flight_number: string | null;
  return_date: string | null;
  created_at: string;
};

type UpsellOrderRow = {
  id: string;
  bookingReference: string;
  upsellType: string;
  quantity: number;
  amountMinor: number;
  currency: string;
  detailsJson: string | null;
  status: string;
  createdAt: string;
};

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

const CREATE_UPSELL_ORDERS_SQL = `CREATE TABLE IF NOT EXISTS booking_upsell_orders (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL REFERENCES bookings(reference),
  upsell_type TEXT NOT NULL CHECK(upsell_type IN ('vip_fast_track', 'thai_esim', 'return_bundle')),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK(typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 20),
  amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor) = 'integer' AND amount_minor BETWEEN 0 AND 100000000),
  currency TEXT NOT NULL DEFAULT 'THB',
  details_json TEXT,
  status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested', 'confirmed', 'fulfilled', 'cancelled')),
  created_at TEXT NOT NULL
)`;

const CREATE_UPSELL_ORDERS_IDX_SQL =
  "CREATE INDEX IF NOT EXISTS idx_booking_upsell_orders_ref_created ON booking_upsell_orders(booking_reference, created_at DESC)";

async function ensureUpsellOrdersTable(db: SecurityDatabase): Promise<void> {
  await db.batch([db.prepare(CREATE_UPSELL_ORDERS_SQL), db.prepare(CREATE_UPSELL_ORDERS_IDX_SQL)]);
}

const createUpsellSchema = z.discriminatedUnion("upsellType", [
  z
    .object({
      token: z.string().min(1).max(200),
      upsellType: z.literal("vip_fast_track"),
      quantity: z.number().int().min(1).max(20),
      airport: z.enum(VIP_AIRPORT_CODES).default("BKK"),
      direction: z.enum(VIP_DIRECTIONS).default("arrival"),
      includeBuggy: z.boolean().default(false),
    })
    .strict(),
  z
    .object({
      token: z.string().min(1).max(200),
      upsellType: z.literal("thai_esim"),
      quantity: z.number().int().min(1).max(20),
    })
    .strict(),
  z
    .object({
      token: z.string().min(1).max(200),
      upsellType: z.literal("return_bundle"),
    })
    .strict(),
]);

async function authenticateBookingByToken(
  db: SecurityDatabase,
  reference: string,
  token: string,
): Promise<BookingAuthRow | null> {
  const row = await db
    .prepare(
      `SELECT reference, status, access_token_hash, pickup, dropoff, passengers,
              total, outbound_total, flight_number, return_date, created_at
       FROM bookings
       WHERE reference = ?
       LIMIT 1`,
    )
    .bind(reference)
    .first<BookingAuthRow>();

  const matched = await tokenMatchesStoredHash(token, row?.access_token_hash ?? "");
  if (!row || row.status === "binned" || !matched) {
    return null;
  }
  return row;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ reference: string }> },
) {
  const { reference } = await context.params;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const db = env.DB as SecurityDatabase;

  const booking = await authenticateBookingByToken(db, reference, token);
  if (!booking) {
    return NextResponse.json(
      { ok: false, error: "Booking not found." },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  await ensureUpsellOrdersTable(db);
  const { results } = await db
    .prepare(
      `SELECT id, booking_reference AS bookingReference, upsell_type AS upsellType,
              quantity, amount_minor AS amountMinor, currency,
              details_json AS detailsJson, status, created_at AS createdAt
       FROM booking_upsell_orders
       WHERE booking_reference = ?
       ORDER BY created_at DESC
       LIMIT 20`,
    )
    .bind(booking.reference)
    .all<UpsellOrderRow>();

  return NextResponse.json(
    {
      ok: true,
      orders: results.map((order) => ({
        ...order,
        amountThb: Math.round(order.amountMinor / 100),
        details: order.detailsJson ? (JSON.parse(order.detailsJson) as Record<string, unknown>) : null,
      })),
    },
    { headers: NO_STORE_HEADERS },
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ reference: string }> },
) {
  if (!sameOrigin(request)) {
    return NextResponse.json(
      { ok: false, error: "Cross-origin request blocked." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  if (!isJsonRequest(request)) {
    return NextResponse.json(
      { ok: false, error: "JSON content type is required." },
      { status: 415, headers: NO_STORE_HEADERS },
    );
  }

  const { reference } = await context.params;
  const rawBody = await request.json().catch(() => null);
  const parsed = createUpsellSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid add-on selection." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const input = parsed.data;
  const db = env.DB as SecurityDatabase;
  const booking = await authenticateBookingByToken(db, reference, input.token);
  if (!booking) {
    return NextResponse.json(
      { ok: false, error: "Booking not found or access token invalid." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }
  if (booking.status !== "confirmed") {
    return NextResponse.json(
      { ok: false, error: "Add-ons can only be attached to confirmed bookings." },
      { status: 409, headers: NO_STORE_HEADERS },
    );
  }

  let priceInput: UpsellOrderRequest;
  if (input.upsellType === "vip_fast_track") {
    priceInput = {
      upsellType: "vip_fast_track",
      quantity: input.quantity,
      airport: input.airport,
      direction: input.direction,
      includeBuggy: input.includeBuggy,
      flightNumber: booking.flight_number,
    };
  } else if (input.upsellType === "thai_esim") {
    priceInput = {
      upsellType: "thai_esim",
      quantity: input.quantity,
    };
  } else {
    priceInput = {
      upsellType: "return_bundle",
      quantity: 1,
      outboundFareThb: booking.outbound_total ?? booking.total,
      reversePickup: booking.dropoff,
      reverseDropoff: booking.pickup,
    };
  }

  const priced = priceUpsellOrder(priceInput);
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const detailsJson = JSON.stringify(priced.details);

  await ensureUpsellOrdersTable(db);
  await db
    .prepare(
      `INSERT INTO booking_upsell_orders
         (id, booking_reference, upsell_type, quantity, amount_minor, currency, details_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'requested', ?)`,
    )
    .bind(
      id,
      booking.reference,
      priced.upsellType,
      priced.quantity,
      priced.amountMinor,
      priced.currency,
      detailsJson,
      createdAt,
    )
    .run();

  return NextResponse.json(
    {
      ok: true,
      order: {
        id,
        bookingReference: booking.reference,
        upsellType: priced.upsellType,
        quantity: priced.quantity,
        amountThb: priced.amountThb,
        amountMinor: priced.amountMinor,
        currency: priced.currency,
        details: priced.details,
        status: "requested",
        createdAt,
      },
    },
    { status: 201, headers: NO_STORE_HEADERS },
  );
}
