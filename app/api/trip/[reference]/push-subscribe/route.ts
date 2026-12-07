import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { resolveTripAccess } from "@/lib/trip-access";
import { PushSubscriptionSchema, PushUnsubscribeSchema } from "@/lib/trip-calendar-pass";
import type { SecurityDatabase } from "@/lib/worker-db";

const PUSH_SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS trip_push_subscriptions (
    id TEXT PRIMARY KEY,
    booking_reference TEXT NOT NULL REFERENCES bookings(reference),
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_trip_push_subscriptions_booking
    ON trip_push_subscriptions(booking_reference, created_at DESC)`,
] as const;

let pushSchemaReadyFor: SecurityDatabase | null = null;

async function ensurePushSchema(db: SecurityDatabase): Promise<void> {
  if (pushSchemaReadyFor === db) return;
  await db.batch(PUSH_SCHEMA_SQL.map((sql) => db.prepare(sql)));
  pushSchemaReadyFor = db;
}

export async function POST(request: Request, context: { params: Promise<{ reference: string }> }) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  const reference = (await context.params).reference.toUpperCase();
  const resolved = await resolveTripAccess(request, reference);
  if (!resolved) {
    return NextResponse.json({ error: "Trip not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (resolved.access !== "owner") {
    return NextResponse.json(
      { error: "Only the booking owner can enable trip push alerts." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = PushSubscriptionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid push subscription payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const db = env.DB as unknown as SecurityDatabase;
  await ensurePushSchema(db);

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const { endpoint, keys } = parsed.data;

  await db
    .prepare(
      `INSERT INTO trip_push_subscriptions (id, booking_reference, endpoint, p256dh, auth, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET
         booking_reference = excluded.booking_reference,
         p256dh = excluded.p256dh,
         auth = excluded.auth`,
    )
    .bind(id, reference, endpoint, keys.p256dh, keys.auth, createdAt)
    .run();

  return NextResponse.json(
    { ok: true, subscribed: true, reference },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request, context: { params: Promise<{ reference: string }> }) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  const reference = (await context.params).reference.toUpperCase();
  const resolved = await resolveTripAccess(request, reference);
  if (!resolved) {
    return NextResponse.json({ error: "Trip not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (resolved.access !== "owner") {
    return NextResponse.json(
      { error: "Only the booking owner can modify trip push alerts." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = PushUnsubscribeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid endpoint." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const db = env.DB as unknown as SecurityDatabase;
  await ensurePushSchema(db);
  await db
    .prepare("DELETE FROM trip_push_subscriptions WHERE booking_reference = ? AND endpoint = ?")
    .bind(reference, parsed.data.endpoint)
    .run();

  return NextResponse.json(
    { ok: true, subscribed: false, reference },
    { headers: { "Cache-Control": "no-store" } },
  );
}
