import { paysoPaymentProvider } from "@/lib/payments/payso-provider";
import { stripePaymentProvider } from "@/lib/payments/stripe-provider";
import { createCheckoutSession } from "@/lib/stripe";
import { env } from "cloudflare:workers";
import { uniqueBookingReference } from "@/lib/booking-reference-server";
import { quoteHourly, quoteTransfer } from "@/lib/cee/quotes";
import { secureToken, sha256 } from "@/lib/security";
import { SITE_URL } from "@/lib/site";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";
import { addBotMessage, conversationById } from "@/lib/website-chat";
import { cardText, type ConfirmedCard, type PaymentCard } from "@/lib/chat-cards";

// Booking from the chat: Waydidi Assistant (or staff) sends a payment link for a price the SERVER works out
// again from the price tables. Paying it creates a confirmed booking and tells the customer in
// the same chat.
//
// Payment provider: Pay Solutions plugs in at paysoCheckoutUrl() once its API details and keys
// are known. Until then, PAYSO_TEST_MODE=1 (Cloudflare) shows a "test payment" button so the
// whole flow can be tried without charging anyone. Real links stay unavailable until the payment adapter is implemented and verified.

export const LINK_MINUTES = 30;
type Vars = Record<string, string | undefined>;
const vars = () => env as unknown as Vars;
type Stmt = { bind: (...v: unknown[]) => Stmt; first: <T>() => Promise<T | null>; run: () => Promise<{ meta: { changes: number } }> };
type Db = { prepare: (s: string) => Stmt; batch: (s: Stmt[]) => Promise<{ meta: { changes: number } }[]> };
const db = () => env.DB as unknown as Db;

export const stripeConfigured = () => stripePaymentProvider.enabled;
export const paysoConfigured = () => Boolean(paysoPaymentProvider.enabled && vars().PAYSO_MERCHANT_ID && vars().PAYSO_SECRET_KEY);
export const chatPaymentTestMode = () => vars().PAYSO_TEST_MODE === "1";
export const chatPaymentsEnabled = () => stripeConfigured() || paysoConfigured() || chatPaymentTestMode();

export type LinkInput = {
  kind: "transfer" | "hourly"; pickup: string; dropoff: string; city: string; hours: number;
  date: string; time: string; passengers: number; bags: number; vehicle: string; leadName: string; leadPhone: string;
  leadEmail?: string;
};
export type LinkRow = { id: string; conversation_id: string; kind: string; details_json: string; vehicle: string; amount: number; customer_name: string; customer_phone: string; customer_email: string;
  status: string; booking_reference: string | null; created_at: string; expires_at: string; paid_at: string | null; ref_slug?: string | null; ref_sub_id?: string | null };

const chatPayRefColsReady = new WeakMap<object, Promise<void>>();
function ensureChatPayRefColumns() {
  const key = env.DB as unknown as object;
  const hit = chatPayRefColsReady.get(key);
  if (hit) return hit;
  const p = (async () => {
    await db().prepare("ALTER TABLE chat_payment_links ADD COLUMN ref_slug TEXT").run().catch(() => undefined);
    await db().prepare("ALTER TABLE chat_payment_links ADD COLUMN ref_sub_id TEXT").run().catch(() => undefined);
  })();
  chatPayRefColsReady.set(key, p);
  return p;
}

export type ChatAttributionCookie = { refSlug?: string | null; subId?: string | null };
export type Details = { pickup: string; dropoff: string; date: string; time: string; passengers: number; bags: number; hours: number | null; summary: string };

export const linkUrl = (id: string) => `${SITE_URL}/chat-pay/${id}`;
const token = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Re-prices the trip and stores a payment link for this chat. Returns what Waydidi Assistant tells the customer. */
export async function createChatPaymentLink(conversationId: string, input: LinkInput, quotes = { quoteTransfer, quoteHourly }) {
  if (!chatPaymentsEnabled()) return { ok: false as const, reason: "Online payment in chat isn't switched on; hand over to staff to book." };
  const c = await conversationById(conversationId);
  if (!c) return { ok: false as const, reason: "Chat not found." };
  let email = (c.customer_email ?? "").trim().toLowerCase();
  const providedEmail = (input.leadEmail ?? "").trim().toLowerCase().slice(0, 254);
  if (!/^\S+@\S+\.\S+$/.test(email) && /^\S+@\S+\.\S+$/.test(providedEmail)) {
    email = providedEmail;
    await db().prepare("UPDATE website_conversations SET customer_email=?,updated_at=? WHERE id=?").bind(email, new Date().toISOString(), c.id).run();
  }
  if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false as const, reason: "Ask for the customer's email address first." };
  const name = input.leadName.trim().slice(0, 100), phone = input.leadPhone.trim().slice(0, 40);
  if (name.length < 2) return { ok: false as const, reason: "Ask for the lead passenger's full name." };
  if (!/^[+\d][\d\s()-]{6,}$/.test(phone)) return { ok: false as const, reason: "Ask for a phone number (with country code) for the driver to call." };
  if (!(input.vehicle in VEHICLES)) return { ok: false as const, reason: "Ask which car they want from the quote." };
  // The price always comes from the server's own quote, never from the chat.
  const q = input.kind === "hourly"
    ? await quotes.quoteHourly({ city: input.city, pickup: input.pickup, hours: input.hours, date: input.date, time: input.time, passengers: input.passengers, bags: input.bags })
    : await quotes.quoteTransfer({ pickup: input.pickup, dropoff: input.dropoff, date: input.date, time: input.time, passengers: input.passengers, bags: input.bags });
  if (!q.ok) return { ok: false as const, reason: q.reason };
  const car = q.cars.find((x) => x.vehicle === input.vehicle);
  if (!car) return { ok: false as const, reason: "That car doesn't fit this group or isn't available; offer the cars from the quote." };
  // One open link per chat: a new one replaces the old.
  await db().prepare("UPDATE chat_payment_links SET status='replaced' WHERE conversation_id=? AND status='pending'").bind(conversationId).run();
  const id = token(), now = new Date(), expires = new Date(now.getTime() + LINK_MINUTES * 60_000);
  const details: Details = { pickup: input.pickup, dropoff: input.kind === "hourly" ? `${input.hours} hours with driver` : input.dropoff, date: input.date, time: input.time,
    passengers: input.passengers, bags: input.bags, hours: input.kind === "hourly" ? input.hours : null, summary: q.summary };
  await db().prepare(`INSERT INTO chat_payment_links(id,conversation_id,kind,details_json,vehicle,amount,customer_name,customer_phone,customer_email,status,created_at,expires_at)
    VALUES(?,?,?,?,?,?,?,?,?,'pending',?,?)`).bind(id, conversationId, input.kind, JSON.stringify(details), car.vehicle, car.price, name, phone, email, now.toISOString(), expires.toISOString()).run();
  if (c.ref_slug) {
    await ensureChatPayRefColumns();
    await db().prepare("UPDATE chat_payment_links SET ref_slug=?,ref_sub_id=? WHERE id=?").bind(c.ref_slug, c.ref_sub_id ?? null, id).run().catch(() => undefined);
  }
  const card: PaymentCard = { type: "payment", title: "Booking summary", url: linkUrl(id), amount: car.price, expiresAt: expires.toISOString(), rows: [
    ["From", input.pickup], [details.hours ? "Service" : "To", details.dropoff], ["Date", input.date], ["Pickup time", input.time],
    ["Passengers", `${input.passengers} people, ${input.bags} bags`], ["Car", car.name], ["Lead passenger", `${name} · ${phone}`]] };
  return { ok: true as const, url: linkUrl(id), amount: car.price, car: car.name, summary: q.summary, expiresInMinutes: LINK_MINUTES, card };
}

export async function chatPaymentLink(id: string) {
  if (!/^[a-f0-9]{32}$/.test(id)) return null;
  const row = await db().prepare("SELECT * FROM chat_payment_links WHERE id=?").bind(id).first<LinkRow>();
  if (row && row.status === "pending" && row.expires_at < new Date().toISOString()) {
    await db().prepare("UPDATE chat_payment_links SET status='expired' WHERE id=? AND status='pending'").bind(id).run();
    return { ...row, status: "expired" };
  }
  return row;
}

/** Creates or resumes a real Stripe Checkout session for a pending chat payment link. */
export async function stripeCheckoutForChatLink(
  link: LinkRow,
  origin: string,
  cookieAttribution?: ChatAttributionCookie,
): Promise<{ url: string; reference: string } | null> {
  if (!stripeConfigured()) return null;
  if (!(link.vehicle in VEHICLES)) return null;
  const d = JSON.parse(link.details_json) as Details;
  const now = new Date().toISOString();
  const accessToken = secureToken();
  const accessTokenHash = await sha256(accessToken);

  let reference = link.booking_reference;
  if (reference) {
    const existing = await db().prepare("SELECT status,total FROM bookings WHERE reference=?").bind(reference).first<{ status: string; total: number }>();
    if (existing && existing.status === "pending_payment") {
      await db().prepare("UPDATE bookings SET access_token_hash=?,updated_at=? WHERE reference=? AND status='pending_payment'").bind(accessTokenHash, now, reference).run();
    } else if (existing) {
      return null;
    } else {
      reference = null;
    }
  }

  if (!reference) {
    reference = await uniqueBookingReference();
    const results = await db().batch([
      db().prepare("UPDATE chat_payment_links SET booking_reference=?,provider='stripe' WHERE id=? AND status='pending' AND booking_reference IS NULL AND expires_at>?").bind(reference, link.id, now),
      db().prepare(`INSERT INTO bookings(reference,customer_name,customer_email,customer_phone,pickup,dropoff,pickup_date,pickup_time,passengers,luggage,vehicle,payment_method,total,status,payment_status,amount_paid,access_token_hash,service_type,booked_hours,created_at,updated_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,'pending_payment','pending',0,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM chat_payment_links WHERE id=? AND booking_reference=?)`)
        .bind(reference, link.customer_name, link.customer_email, link.customer_phone, d.pickup, d.dropoff, d.date, d.time, d.passengers, d.bags, link.vehicle,
          "card", link.amount, accessTokenHash, link.kind, d.hours, now, now, link.id, reference),
      db().prepare("INSERT OR IGNORE INTO booking_sources(booking_reference,source,created_at) SELECT ?,'chat',? WHERE EXISTS(SELECT 1 FROM chat_payment_links WHERE id=? AND booking_reference=?)").bind(reference, now, link.id, reference),
    ]);
    if (!results[0].meta.changes) {
      const fresh = await chatPaymentLink(link.id);
      if (!fresh?.booking_reference || fresh.status !== "pending") return null;
      reference = fresh.booking_reference;
      await db().prepare("UPDATE bookings SET access_token_hash=?,updated_at=? WHERE reference=? AND status='pending_payment'").bind(accessTokenHash, now, reference).run();
    }
  }

  const conv = link.ref_slug ? null : await conversationById(link.conversation_id).catch(() => null);
  const resolvedRef = link.ref_slug ?? conv?.ref_slug ?? cookieAttribution?.refSlug ?? null;
  const resolvedSubId = link.ref_sub_id ?? conv?.ref_sub_id ?? cookieAttribution?.subId ?? null;
  if (resolvedRef) {
    await import("@/lib/affiliates")
      .then((m) =>
        m.attributeExternalBooking({
          reference: reference!,
          refSlug: resolvedRef,
          subId: resolvedSubId,
          via: "chat",
          fareThb: link.amount,
          customerEmail: link.customer_email,
          customerPhone: link.customer_phone,
          pickup: d.pickup,
          dropoff: d.dropoff,
          pickupDate: d.date,
        }),
      )
      .catch(() => undefined);
  }

  const session = await createCheckoutSession({
    reference,
    accessToken,
    customerEmail: link.customer_email,
    vehicle: link.vehicle as VehicleId,
    total: link.amount,
    origin,
    idempotencyKey: `chatpay-${link.id}-${accessToken.slice(0, 8)}`,
  });
  await db().prepare("UPDATE bookings SET checkout_session_id=?,updated_at=? WHERE reference=?").bind(session.id, now, reference).run();
  return { url: session.url, reference };
}

/** Where the customer pays. Pay Solutions' hosted payment page goes here once connected. */
export async function paysoCheckoutUrl(link: LinkRow): Promise<string | null> {
  if (!paysoConfigured() || !link.id) return null;
  return null; // Enable only after the adapter supports verified payment creation and callbacks.
}

/**
 * A confirmed payment (from Pay Solutions' notification, or the test button): creates the
 * booking once, and tells the customer and the team.
 */
export async function markChatPaymentPaid(
  id: string,
  provider: "payso" | "test",
  cookieAttribution?: ChatAttributionCookie,
) {
  if (provider === "payso" ? !paysoConfigured() : !chatPaymentTestMode()) return { ok: false as const, reason: "Payment provider unavailable." };
  const link = await chatPaymentLink(id);
  if (!link || link.status !== "pending") return { ok: false as const, reason: link?.status === "paid" ? "Already paid." : "This payment link has expired." };
  const d = JSON.parse(link.details_json) as Details;
  const reference = await uniqueBookingReference(), now = new Date().toISOString();
  // D1 batches are transactions. A failed insert or final update rolls back the claim too.
  // Every insert is conditional on this request's reference, so a concurrent retry cannot book twice.
  const results = await db().batch([
    db().prepare("UPDATE chat_payment_links SET status='paying',booking_reference=? WHERE id=? AND status='pending' AND expires_at>?").bind(reference, id, now),
    db().prepare(`INSERT INTO bookings(reference,customer_name,customer_email,customer_phone,pickup,dropoff,pickup_date,pickup_time,passengers,luggage,vehicle,payment_method,total,status,payment_status,amount_paid,access_token_hash,service_type,booked_hours,created_at,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,'confirmed','paid',?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM chat_payment_links WHERE id=? AND status='paying' AND booking_reference=?)`)
      .bind(reference, link.customer_name, link.customer_email, link.customer_phone, d.pickup, d.dropoff, d.date, d.time, d.passengers, d.bags, link.vehicle,
        provider === "test" ? "test" : "payso", link.amount, link.amount, await sha256(token()), link.kind, d.hours, now, now, id, reference),
    db().prepare("INSERT OR IGNORE INTO booking_sources(booking_reference,source,created_at) SELECT ?,'chat',? WHERE EXISTS(SELECT 1 FROM chat_payment_links WHERE id=? AND status='paying' AND booking_reference=?)").bind(reference, now, id, reference),
    db().prepare("UPDATE chat_payment_links SET status='paid',provider=?,paid_at=? WHERE id=? AND status='paying' AND booking_reference=?").bind(provider, now, id, reference),
  ]);
  if (!results[0].meta.changes) return { ok: false as const, reason: "Already paid or expired." };
  const conv = link.ref_slug ? null : await conversationById(link.conversation_id).catch(() => null);
  const resolvedRef = link.ref_slug ?? conv?.ref_slug ?? cookieAttribution?.refSlug ?? null;
  const resolvedSubId = link.ref_sub_id ?? conv?.ref_sub_id ?? cookieAttribution?.subId ?? null;
  if (resolvedRef) {
    await import("@/lib/affiliates")
      .then((m) =>
        m.attributeExternalBooking({
          reference: reference!,
          refSlug: resolvedRef,
          subId: resolvedSubId,
          via: "chat",
          fareThb: link.amount,
          customerEmail: link.customer_email,
          customerPhone: link.customer_phone,
          pickup: d.pickup,
          dropoff: d.dropoff,
          pickupDate: d.date,
        }),
      )
      .catch(() => undefined);
  }
  const car = VEHICLES[link.vehicle as VehicleId]?.name ?? link.vehicle;
  const confirmed: ConfirmedCard = { type: "confirmed", reference: reference!, amount: link.amount, test: provider === "test",
    rows: [["From", d.pickup], [d.hours ? "Service" : "To", d.dropoff], ["Date", d.date], ["Pickup time", d.time], ["Car", car], ["Lead passenger", link.customer_name]] };
  await addBotMessage(link.conversation_id, `Payment received, thank you! Your booking ${reference} is confirmed. We'll send your driver's details before the trip.${provider === "test" ? " (Test payment: no money was charged.)" : ""}\n\n${cardText(confirmed)}`, confirmed).catch(() => undefined);
  await import("@/lib/telegram/bookings").then((m) => m.notifyBookingTelegram(reference)).catch(() => undefined);
  return { ok: true as const, reference };
}
