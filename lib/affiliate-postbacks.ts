import { env } from "cloudflare:workers";
import { ensureAffiliateTables } from "@/lib/affiliates";
import { validatePostbackUrl } from "@/lib/affiliate-rules";
import { openPii, PII_COLUMNS } from "@/lib/pii";
import type { SecurityDatabase } from "@/lib/worker-db";

export type PostbackEvent =
  | "booking_created"
  | "booking_completed"
  | "booking_cancelled"
  | "postback_test";

export type PostbackPayload = {
  id: string;
  event: PostbackEvent;
  timestamp: string;
  partnerSlug: string;
  bookingReference: string | null;
  subId: string | null;
  via: string;
  currency: "THB";
  netFareThb: number;
  commissionThb: number;
  status: string;
};

export type PostbackDeliveryRow = {
  id: string;
  affiliate_id: string;
  event: string;
  booking_reference: string | null;
  url: string;
  status_code: number | null;
  ok: number;
  error: string | null;
  duration_ms: number | null;
  created_at: string;
};

export type PostbackDeliveryDto = {
  id: string;
  event: string;
  bookingReference: string | null;
  url: string;
  statusCode: number | null;
  ok: boolean;
  error: string | null;
  durationMs: number | null;
  createdAt: string;
};

export type PostbackDispatchResult = {
  ok: boolean;
  deliveryId: string;
  statusCode: number | null;
  durationMs: number;
  error: string | null;
};

const db = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;

const encoder = new TextEncoder();

/** Compute HMAC-SHA256 signature header value: `t=<unixTs>,v1=<hex>`. */
export async function signPostbackBody(secret: string, unixTs: number, rawBody: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(`${unixTs}.${rawBody}`));
  const hex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `t=${unixTs},v1=${hex}`;
}

/**
 * Send one S2S postback webhook with strict SSRF re-validation, HMAC-SHA256 signing,
 * Cloudflare workerd-safe `redirect: "manual"` (never following 3xx), 5s timeout,
 * and persistent audit logging in `affiliate_postback_deliveries`.
 */
export async function dispatchAffiliatePostback(
  input: {
    affiliateId: string;
    partnerSlug: string;
    postbackUrl: string;
    postbackSecretEnc?: string | null;
    event: PostbackEvent;
    bookingReference: string | null;
    subId?: string | null;
    via: string;
    netFareThb: number;
    commissionThb: number;
    status: string;
  },
  options: {
    database?: SecurityDatabase;
    fetchImpl?: typeof fetch;
    nowMs?: number;
  } = {},
): Promise<PostbackDispatchResult> {
  const database = options.database ?? db();
  const fetchFn = options.fetchImpl ?? fetch;
  const startedMs = options.nowMs ?? Date.now();
  const deliveryId = crypto.randomUUID();
  const createdAt = new Date(startedMs).toISOString();

  await ensureAffiliateTables(database).catch(() => undefined);

  const check = validatePostbackUrl(input.postbackUrl);
  if (!check.ok) {
    const error = `Blocked URL: ${check.error}`;
    await recordDelivery(database, {
      id: deliveryId,
      affiliateId: input.affiliateId,
      event: input.event,
      bookingReference: input.bookingReference,
      url: String(input.postbackUrl ?? "").slice(0, 500),
      statusCode: null,
      ok: false,
      error,
      durationMs: 0,
      createdAt,
    });
    return { ok: false, deliveryId, statusCode: null, durationMs: 0, error };
  }

  const payload: PostbackPayload = {
    id: deliveryId,
    event: input.event,
    timestamp: createdAt,
    partnerSlug: input.partnerSlug,
    bookingReference: input.bookingReference,
    subId: input.subId ?? null,
    via: input.via,
    currency: "THB",
    netFareThb: Math.max(0, Math.round(input.netFareThb)),
    commissionThb: Math.max(0, Math.round(input.commissionThb)),
    status: input.status,
  };
  const rawBody = JSON.stringify(payload);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "Waydidi-Postback/1.0",
    "X-Waydidi-Event": input.event,
    "X-Waydidi-Delivery": deliveryId,
  };

  if (input.postbackSecretEnc) {
    try {
      const secret = await openPii(input.postbackSecretEnc, PII_COLUMNS.affiliatePostbackSecret);
      if (secret) {
        const unixTs = Math.floor(startedMs / 1000);
        headers["X-Waydidi-Signature"] = await signPostbackBody(secret, unixTs, rawBody);
      }
    } catch {
      // If PII decryption fails, still fail closed instead of sending an unsigned request when a secret was configured.
      const error = "Signing secret unavailable.";
      await recordDelivery(database, {
        id: deliveryId,
        affiliateId: input.affiliateId,
        event: input.event,
        bookingReference: input.bookingReference,
        url: check.url,
        statusCode: null,
        ok: false,
        error,
        durationMs: 0,
        createdAt,
      });
      return { ok: false, deliveryId, statusCode: null, durationMs: 0, error };
    }
  }

  let statusCode: number | null = null;
  let ok = false;
  let error: string | null = null;
  const t0 = Date.now();

  try {
    // Use manual redirect handling on Cloudflare Workers and reject any 3xx response explicitly.
    const res = await fetchFn(check.url, {
      method: "POST",
      headers,
      body: rawBody,
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    statusCode = res.status;
    // Immediately cancel response body to avoid buffering untrusted partner payloads.
    await res.body?.cancel?.().catch(() => undefined);

    if (res.status >= 300 && res.status < 400) {
      ok = false;
      error = `Redirect rejected (HTTP ${res.status})`;
    } else if (res.status >= 200 && res.status < 300) {
      ok = true;
    } else {
      ok = false;
      error = `HTTP ${res.status}`;
    }
  } catch (err) {
    ok = false;
    const msg = err instanceof Error ? err.message : "Network error";
    error = msg.replace(/[\r\n\t]+/g, " ").slice(0, 240);
  }

  const durationMs = Math.max(0, Date.now() - t0);
  await recordDelivery(database, {
    id: deliveryId,
    affiliateId: input.affiliateId,
    event: input.event,
    bookingReference: input.bookingReference,
    url: check.url,
    statusCode,
    ok,
    error,
    durationMs,
    createdAt,
  });

  return { ok, deliveryId, statusCode, durationMs, error };
}

async function recordDelivery(
  database: SecurityDatabase,
  row: {
    id: string;
    affiliateId: string;
    event: string;
    bookingReference: string | null;
    url: string;
    statusCode: number | null;
    ok: boolean;
    error: string | null;
    durationMs: number;
    createdAt: string;
  },
) {
  await database
    .prepare(
      `INSERT INTO affiliate_postback_deliveries(
        id, affiliate_id, event, booking_reference, url, status_code, ok, error, duration_ms, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      row.id,
      row.affiliateId,
      row.event,
      row.bookingReference,
      row.url.slice(0, 500),
      row.statusCode,
      row.ok ? 1 : 0,
      row.error ? row.error.slice(0, 240) : null,
      Math.max(0, Math.round(row.durationMs)),
      row.createdAt,
    )
    .run()
    .catch(() => undefined);
}

/** Look up booking + affiliate postback settings and fire S2S webhook if configured. Never throws. */
export async function notifyAffiliatePostbackForBooking(
  bookingReference: string,
  event: Exclude<PostbackEvent, "postback_test">,
  options: {
    statusOverride?: string;
    commissionOverrideThb?: number;
    database?: SecurityDatabase;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<PostbackDispatchResult | null> {
  const database = options.database ?? db();
  await ensureAffiliateTables(database).catch(() => undefined);
  const row = await database
    .prepare(
      `SELECT a.id AS affiliate_id, a.slug, a.postback_url, a.postback_secret_enc,
              ba.via, ba.sub_id, ba.fare_before_discount, ba.discount, ba.commission,
              b.status AS booking_status
       FROM booking_affiliates ba
       JOIN affiliates a ON a.id = ba.affiliate_id
       LEFT JOIN bookings b ON b.reference = ba.booking_reference
       WHERE ba.booking_reference = ? AND a.postback_url IS NOT NULL AND a.postback_url <> ''`,
    )
    .bind(bookingReference)
    .first<{
      affiliate_id: string;
      slug: string;
      postback_url: string;
      postback_secret_enc: string | null;
      via: string;
      sub_id: string | null;
      fare_before_discount: number;
      discount: number;
      commission: number;
      booking_status: string | null;
    }>()
    .catch(() => null);

  if (!row || !row.postback_url) return null;

  const netFareThb = Math.max(0, Number(row.fare_before_discount ?? 0) - Number(row.discount ?? 0));
  const commissionThb =
    options.commissionOverrideThb !== undefined
      ? Math.max(0, Math.round(options.commissionOverrideThb))
      : event === "booking_cancelled"
        ? 0
        : Math.max(0, Number(row.commission ?? 0));

  return dispatchAffiliatePostback(
    {
      affiliateId: row.affiliate_id,
      partnerSlug: row.slug,
      postbackUrl: row.postback_url,
      postbackSecretEnc: row.postback_secret_enc,
      event,
      bookingReference,
      subId: row.sub_id ?? null,
      via: row.via,
      netFareThb,
      commissionThb,
      status: options.statusOverride ?? row.booking_status ?? event,
    },
    { database, fetchImpl: options.fetchImpl },
  ).catch(() => null);
}

/** Admin test ping for an affiliate's configured postback endpoint. */
export async function sendTestPostback(
  affiliateId: string,
  options: { database?: SecurityDatabase; fetchImpl?: typeof fetch } = {},
): Promise<PostbackDispatchResult | { ok: false; error: string; statusCode: null; durationMs: 0; deliveryId: null }> {
  const database = options.database ?? db();
  await ensureAffiliateTables(database).catch(() => undefined);
  const aff = await database
    .prepare("SELECT id, slug, postback_url, postback_secret_enc FROM affiliates WHERE id = ?")
    .bind(affiliateId)
    .first<{ id: string; slug: string; postback_url: string | null; postback_secret_enc: string | null }>()
    .catch(() => null);

  if (!aff) {
    return { ok: false, error: "Partner not found.", statusCode: null, durationMs: 0, deliveryId: null };
  }
  if (!aff.postback_url) {
    return { ok: false, error: "Save an HTTPS postback URL before sending a test ping.", statusCode: null, durationMs: 0, deliveryId: null };
  }

  return dispatchAffiliatePostback(
    {
      affiliateId: aff.id,
      partnerSlug: aff.slug,
      postbackUrl: aff.postback_url,
      postbackSecretEnc: aff.postback_secret_enc,
      event: "postback_test",
      bookingReference: "TEST-POSTBACK",
      subId: "test-ping",
      via: "link",
      netFareThb: 2000,
      commissionThb: 160,
      status: "test",
    },
    { database, fetchImpl: options.fetchImpl },
  );
}

/** Fetch the latest postback delivery attempts for one affiliate as camelCase DTOs. */
export async function listPostbackDeliveries(
  affiliateId: string,
  limit = 20,
  database: SecurityDatabase = db(),
): Promise<PostbackDeliveryDto[]> {
  await ensureAffiliateTables(database).catch(() => undefined);
  const safeLimit = Math.max(1, Math.min(50, Math.round(limit)));
  const { results } = await database
    .prepare(
      `SELECT id, affiliate_id, event, booking_reference, url, status_code, ok, error, duration_ms, created_at
       FROM affiliate_postback_deliveries
       WHERE affiliate_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .bind(affiliateId, safeLimit)
    .all<PostbackDeliveryRow>()
    .catch(() => ({ results: [] as PostbackDeliveryRow[] }));
  return results.map((row) => ({
    id: row.id,
    event: row.event,
    bookingReference: row.booking_reference ?? null,
    url: row.url,
    statusCode: row.status_code ?? null,
    ok: Boolean(row.ok),
    error: row.error ?? null,
    durationMs: row.duration_ms ?? null,
    createdAt: row.created_at,
  }));
}
