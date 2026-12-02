import { env } from "cloudflare:workers";
import { writeAuditLog } from "@/lib/modules/audit";
import { constantTimeEqual } from "@/lib/security";
import type { SecurityDatabase } from "@/lib/worker-db";

const db = () => env.DB as SecurityDatabase;

export const DEFAULT_OFFER_TIMEOUT_MINUTES = 120; // Initial proposed timeout: 2 hours (Owner configurable)

export type JobOfferCardInput = {
  offerId: string;
  jobCode: string;
  serviceType: string;
  serviceDate: string;
  pickupTime: string;
  passengers: number;
  luggage: number;
  pickupArea: string;
  dropoffArea: string;
  vehicleClass: string;
  approvedCostMinor: number;
};

/**
 * Pure LINE Flex Message builder #1 — Job Offer Card.
 * SECURITY REQUIREMENT: Strictly omits customer name, phone, email, flight number,
 * exact pickup address, and customer-paid price prior to driver acceptance.
 */
export function buildJobOfferFlex(input: JobOfferCardInput) {
  const baht = (input.approvedCostMinor / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return {
    type: "flex" as const,
    altText: `New Job Offer #${input.jobCode} · ${input.serviceDate} ${input.pickupTime} · THB ${baht}`,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#FF8A05",
        contents: [
          { type: "text", text: `Waydidi Job #${input.jobCode}`, weight: "bold", color: "#FFFFFF", size: "md" },
          { type: "text", text: `${input.serviceType} · ${input.vehicleClass}`, color: "#FFF7ED", size: "xs" },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          { type: "text", text: `Date: ${input.serviceDate} ${input.pickupTime}`, weight: "bold", size: "sm" },
          { type: "text", text: `Pickup Area: ${input.pickupArea}`, size: "sm", wrap: true },
          { type: "text", text: `Drop-off Area: ${input.dropoffArea}`, size: "sm", wrap: true },
          { type: "text", text: `Passengers: ${input.passengers} · Luggage: ${input.luggage}`, size: "sm" },
          { type: "text", text: `Approved Driver Cost: THB ${baht}`, weight: "bold", color: "#B85E00", size: "md" },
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
            action: { type: "postback", label: "Accept Job", data: `wd_job:accept:${input.offerId}` },
          },
          {
            type: "button",
            style: "secondary",
            action: { type: "postback", label: "Reject", data: `wd_job:reject:${input.offerId}` },
          },
        ],
      },
    },
  };
}

/** Message Type #2 — Job Accepted Group Notice (hides PII, informs other drivers job is closed). */
export function buildJobAcceptedFlex(jobCode: string, driverDisplayName: string) {
  return {
    type: "text" as const,
    text: `Job #${jobCode} has been accepted by ${driverDisplayName} and is no longer available.`,
  };
}

/** Message Type #3 — Post-Assignment Full Operational Details (1:1 ONLY to winning driver). */
export function buildJobAssignedMessage(input: {
  jobCode: string;
  serviceDate: string;
  pickupTime: string;
  pickupAddress: string;
  dropoffAddress: string;
  customerName: string;
  customerPhone: string;
  flightNumber?: string | null;
  driverLinkUrl: string;
}) {
  return {
    type: "text" as const,
    text: [
      `Assigned Job #${input.jobCode}`,
      `Date/Time: ${input.serviceDate} ${input.pickupTime}`,
      `Pickup: ${input.pickupAddress}`,
      `Drop-off: ${input.dropoffAddress}`,
      `Passenger: ${input.customerName} (${input.customerPhone})`,
      input.flightNumber ? `Flight: ${input.flightNumber}` : null,
      `Trip Link: ${input.driverLinkUrl}`,
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

/** Message Types #4–#7 — Lifecycle Notices */
export const buildJobUpdateMessage = (jobCode: string, summary: string) => ({ type: "text" as const, text: `Job #${jobCode} updated: ${summary}` });
export const buildJobCancellationMessage = (jobCode: string, reason: string) => ({ type: "text" as const, text: `Job #${jobCode} cancelled: ${reason}` });
export const buildTripReminderMessage = (jobCode: string, pickupTime: string, pickupArea: string) => ({ type: "text" as const, text: `Reminder: Job #${jobCode} pickup at ${pickupTime} (${pickupArea}).` });
export const buildTripCompletionMessage = (jobCode: string) => ({ type: "text" as const, text: `Job #${jobCode} marked completed. Thank you!` });

/** Constant-time HMAC-SHA256 verification for LINE X-Line-Signature header. */
export async function verifyLineDriverSignature(rawBody: string, signatureHeader: string | null, channelSecret: string) {
  if (!channelSecret || !signatureHeader) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(channelSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const bytes = new Uint8Array(sig);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  const expected = btoa(binary);
  return constantTimeEqual(expected, signatureHeader.trim());
}

export async function ensureLineDispatchTables(database: SecurityDatabase = db()) {
  await database.batch([
    database.prepare(
      `CREATE TABLE IF NOT EXISTS line_driver_groups (
        id TEXT PRIMARY KEY,
        line_group_id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        region TEXT NOT NULL DEFAULT 'all',
        supplier_id TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS line_driver_identities (
        id TEXT PRIMARY KEY,
        line_user_id TEXT NOT NULL UNIQUE,
        driver_id TEXT NOT NULL,
        display_name TEXT,
        verified INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        linked_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS line_job_offers (
        id TEXT PRIMARY KEY,
        booking_reference TEXT NOT NULL REFERENCES bookings(reference),
        booking_leg_id TEXT NOT NULL REFERENCES booking_legs(id),
        cost_approval_id TEXT NOT NULL REFERENCES supplier_cost_approvals(id),
        line_group_id TEXT NOT NULL,
        offer_round INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL CHECK(status IN ('open','accepted','expired','cancelled')),
        approved_cost_minor INTEGER NOT NULL CHECK(approved_cost_minor >= 0),
        timeout_minutes INTEGER NOT NULL DEFAULT 120 CHECK(timeout_minutes >= 5 AND timeout_minutes <= 1440),
        expires_at TEXT NOT NULL,
        accepted_by_line_user_id TEXT,
        accepted_driver_id TEXT,
        accepted_at TEXT,
        line_message_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ),
    database.prepare("CREATE UNIQUE INDEX IF NOT EXISTS uidx_line_job_offers_accepted_leg ON line_job_offers(booking_leg_id) WHERE status = 'accepted'"),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS line_job_offer_events (
        id TEXT PRIMARY KEY,
        offer_id TEXT NOT NULL REFERENCES line_job_offers(id),
        line_user_id TEXT NOT NULL,
        action TEXT NOT NULL CHECK(action IN ('accept_attempt','accepted','rejected','expired','cancelled','reassigned')),
        reason TEXT,
        created_at TEXT NOT NULL
      )`,
    ),
    database.prepare("CREATE TABLE IF NOT EXISTS line_webhook_events (webhook_event_id TEXT PRIMARY KEY, source_type TEXT, received_at TEXT NOT NULL)"),
  ]);
}

export async function registerLineDriverGroup(
  input: { lineGroupId: string; name: string; region?: string; supplierId?: string | null },
  database: SecurityDatabase = db(),
) {
  await ensureLineDispatchTables(database);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await database
    .prepare("INSERT OR REPLACE INTO line_driver_groups(id,line_group_id,name,region,supplier_id,active,created_at) VALUES(?,?,?,?,?,1,?)")
    .bind(id, input.lineGroupId, input.name, input.region ?? "all", input.supplierId ?? null, now)
    .run();
  return { id };
}

export async function registerLineDriverIdentity(
  input: { lineUserId: string; driverId: string; displayName?: string | null; verified?: boolean },
  database: SecurityDatabase = db(),
) {
  await ensureLineDispatchTables(database);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await database
    .prepare("INSERT OR REPLACE INTO line_driver_identities(id,line_user_id,driver_id,display_name,verified,active,linked_at) VALUES(?,?,?,?,?,1,?)")
    .bind(id, input.lineUserId, input.driverId, input.displayName ?? null, input.verified === false ? 0 : 1, now)
    .run();
  return { id };
}

/**
 * Creates a LINE job offer for a booking leg.
 * HARD GATE: Refuses unless an active Owner-approved `supplier_cost_approvals` row exists
 * AND the target LINE group is authorized.
 */
export async function createLineJobOffer(
  input: {
    bookingReference: string;
    bookingLegId: string;
    lineGroupId: string;
    timeoutMinutes?: number;
    ownerId: string;
    ipHash?: string | null;
    now?: Date;
  },
  database: SecurityDatabase = db(),
) {
  await ensureLineDispatchTables(database);
  const group = await database
    .prepare("SELECT * FROM line_driver_groups WHERE line_group_id = ? AND active = 1")
    .bind(input.lineGroupId)
    .first<{ id: string; line_group_id: string }>();
  if (!group) {
    return { ok: false as const, status: 403, code: "UNAUTHORIZED_LINE_GROUP", message: "LINE group is not authorized for driver dispatch." };
  }
  const approval = await database
    .prepare("SELECT id, approved_cost_minor FROM supplier_cost_approvals WHERE booking_leg_id = ? AND booking_reference = ? AND status = 'approved' ORDER BY revision DESC LIMIT 1")
    .bind(input.bookingLegId, input.bookingReference)
    .first<{ id: string; approved_cost_minor: number }>();
  if (!approval) {
    return { ok: false as const, status: 422, code: "COST_APPROVAL_REQUIRED", message: "Owner must approve the exact supplier cost before offering this job to drivers." };
  }
  const leg = await database
    .prepare("SELECT id, leg_index, leg_type, service_date, service_time, pickup_label, dropoff_label, vehicle_class, supplier_acceptance_status FROM booking_legs WHERE id = ? AND booking_reference = ?")
    .bind(input.bookingLegId, input.bookingReference)
    .first<{ id: string; leg_index: number; leg_type: string; service_date: string; service_time: string; pickup_label: string; dropoff_label: string; vehicle_class: string; supplier_acceptance_status: string }>();
  if (!leg) return { ok: false as const, status: 404, code: "NOT_FOUND", message: "Booking leg not found." };
  if (leg.supplier_acceptance_status === "accepted") {
    return { ok: false as const, status: 409, code: "ALREADY_ACCEPTED", message: "This leg already has an accepted driver." };
  }

  const nowDate = input.now ?? new Date();
  const now = nowDate.toISOString();
  const timeoutMinutes = Math.min(Math.max(input.timeoutMinutes ?? DEFAULT_OFFER_TIMEOUT_MINUTES, 5), 1440);
  const expiresAt = new Date(nowDate.getTime() + timeoutMinutes * 60_000).toISOString();
  const roundRow = await database
    .prepare("SELECT COALESCE(MAX(offer_round), 0) AS r FROM line_job_offers WHERE booking_leg_id = ?")
    .bind(input.bookingLegId)
    .first<{ r: number }>();
  const offerId = crypto.randomUUID();
  const offerRound = (roundRow?.r ?? 0) + 1;

  await database.batch([
    database
      .prepare(
        `INSERT INTO line_job_offers(id,booking_reference,booking_leg_id,cost_approval_id,line_group_id,offer_round,status,approved_cost_minor,timeout_minutes,expires_at,created_at,updated_at)
         VALUES(?,?,?,?,?,?,'open',?,?,?,?,?)`,
      )
      .bind(offerId, input.bookingReference, input.bookingLegId, approval.id, input.lineGroupId, offerRound, approval.approved_cost_minor, timeoutMinutes, expiresAt, now, now),
    database
      .prepare("UPDATE booking_legs SET supplier_acceptance_status = 'offered', updated_at = ? WHERE id = ? AND supplier_acceptance_status <> 'accepted'")
      .bind(now, input.bookingLegId),
  ]);

  const flex = buildJobOfferFlex({
    offerId,
    jobCode: `${input.bookingReference}-L${leg.leg_index}`,
    serviceType: leg.leg_type,
    serviceDate: leg.service_date,
    pickupTime: leg.service_time,
    passengers: 2,
    luggage: 2,
    pickupArea: leg.pickup_label.split(",")[0] || leg.pickup_label,
    dropoffArea: leg.dropoff_label.split(",")[0] || leg.dropoff_label,
    vehicleClass: leg.vehicle_class,
    approvedCostMinor: approval.approved_cost_minor,
  });

  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.ownerId,
      action: "dispatch.line_offer.created",
      entityType: "line_job_offer",
      entityId: offerId,
      after: { bookingReference: input.bookingReference, bookingLegId: input.bookingLegId, approvedCostMinor: approval.approved_cost_minor, timeoutMinutes, expiresAt },
      ipHash: input.ipHash,
      now,
    },
    database,
  ).catch(() => undefined);

  return { ok: true as const, offerId, offerRound, expiresAt, approvedCostMinor: approval.approved_cost_minor, flexMessage: flex };
}

/**
 * Atomic handler for LINE Driver Accept / Reject postbacks.
 * Validates:
 * 1. Authorized LINE Group ID (if group event)
 * 2. Verified, active LINE User ID -> Driver ID
 * 3. Active Owner-approved cost still valid (not superseded)
 * 4. Atomic conditional UPDATE WHERE status='open' AND expires_at > now (+ partial unique index)
 *    so two concurrent drivers tapping Accept NEVER both succeed!
 */
export async function handleLineDriverPostback(
  input: {
    action: "accept" | "reject";
    offerId: string;
    lineUserId: string;
    lineGroupId?: string | null;
    webhookEventId?: string | null;
    now?: Date;
  },
  database: SecurityDatabase = db(),
) {
  await ensureLineDispatchTables(database);
  const now = (input.now ?? new Date()).toISOString();

  if (input.webhookEventId) {
    const dedupe = await database
      .prepare("INSERT OR IGNORE INTO line_webhook_events(webhook_event_id,source_type,received_at) VALUES(?,?,?)")
      .bind(input.webhookEventId, input.lineGroupId ? "group" : "user", now)
      .run();
    if (!dedupe.meta?.changes) {
      return { ok: true as const, duplicate: true, outcome: "duplicate_event" as const };
    }
  }

  const identity = await database
    .prepare("SELECT driver_id, display_name FROM line_driver_identities WHERE line_user_id = ? AND verified = 1 AND active = 1")
    .bind(input.lineUserId)
    .first<{ driver_id: string; display_name: string | null }>();
  if (!identity) {
    return { ok: false as const, status: 403, code: "UNAUTHORIZED_DRIVER", message: "LINE user is not a verified driver." };
  }

  const offer = await database
    .prepare("SELECT * FROM line_job_offers WHERE id = ?")
    .bind(input.offerId)
    .first<{
      id: string;
      booking_reference: string;
      booking_leg_id: string;
      cost_approval_id: string;
      line_group_id: string;
      status: string;
      approved_cost_minor: number;
      expires_at: string;
    }>();
  if (!offer) return { ok: false as const, status: 404, code: "NOT_FOUND", message: "Job offer not found." };

  if (input.lineGroupId && input.lineGroupId !== offer.line_group_id) {
    return { ok: false as const, status: 403, code: "GROUP_MISMATCH", message: "Postback group does not match offered LINE group." };
  }

  if (input.action === "reject") {
    await database
      .prepare("INSERT INTO line_job_offer_events(id,offer_id,line_user_id,action,reason,created_at) VALUES(?,?,?,'rejected','driver_rejected',?)")
      .bind(crypto.randomUUID(), offer.id, input.lineUserId, now)
      .run();
    return { ok: true as const, duplicate: false, outcome: "rejected" as const };
  }

  if (offer.expires_at <= now || offer.status === "expired") {
    await database
      .prepare("INSERT INTO line_job_offer_events(id,offer_id,line_user_id,action,reason,created_at) VALUES(?,?,?,'accept_attempt','expired',?)")
      .bind(crypto.randomUUID(), offer.id, input.lineUserId, now)
      .run();
    return { ok: false as const, status: 410, code: "OFFER_EXPIRED", message: "This job offer has expired." };
  }

  // Ensure the Owner's cost approval was not invalidated/superseded after the offer was sent!
  const validApproval = await database
    .prepare("SELECT id FROM supplier_cost_approvals WHERE id = ? AND status = 'approved'")
    .bind(offer.cost_approval_id)
    .first<{ id: string }>();
  if (!validApproval) {
    return { ok: false as const, status: 409, code: "COST_APPROVAL_INVALIDATED", message: "Supplier cost changed and requires new Owner approval." };
  }

  try {
    const res = await database.batch([
      database
        .prepare(
          `UPDATE line_job_offers
           SET status = 'accepted', accepted_by_line_user_id = ?, accepted_driver_id = ?, accepted_at = ?, updated_at = ?
           WHERE id = ? AND status = 'open' AND expires_at > ?`,
        )
        .bind(input.lineUserId, identity.driver_id, now, now, offer.id, now),
      database
        .prepare(
          `UPDATE booking_legs
           SET assigned_driver_id = ?, supplier_acceptance_status = 'accepted', updated_at = ?
           WHERE id = ? AND EXISTS(SELECT 1 FROM line_job_offers WHERE id = ? AND status = 'accepted' AND accepted_driver_id = ?)`,
        )
        .bind(identity.driver_id, now, offer.booking_leg_id, offer.id, identity.driver_id),
    ]);

    if (!res[0].meta?.changes) {
      await database
        .prepare("INSERT INTO line_job_offer_events(id,offer_id,line_user_id,action,reason,created_at) VALUES(?,?,?,'accept_attempt','already_taken',?)")
        .bind(crypto.randomUUID(), offer.id, input.lineUserId, now)
        .run();
      return { ok: false as const, status: 409, code: "JOB_ALREADY_TAKEN", message: "This job has already been accepted by another driver." };
    }
  } catch (err) {
    if (/UNIQUE/i.test(err instanceof Error ? err.message : "")) {
      return { ok: false as const, status: 409, code: "JOB_ALREADY_TAKEN", message: "This job has already been accepted by another driver." };
    }
    throw err;
  }

  await database
    .prepare("INSERT INTO line_job_offer_events(id,offer_id,line_user_id,action,reason,created_at) VALUES(?,?,?,'accepted','first_valid_acceptance',?)")
    .bind(crypto.randomUUID(), offer.id, input.lineUserId, now)
    .run();

  await writeAuditLog(
    {
      actorType: "driver",
      actorId: identity.driver_id,
      action: "dispatch.line_offer.accepted",
      entityType: "line_job_offer",
      entityId: offer.id,
      after: { bookingReference: offer.booking_reference, bookingLegId: offer.booking_leg_id, driverId: identity.driver_id },
      now,
    },
    database,
  ).catch(() => undefined);

  return {
    ok: true as const,
    duplicate: false,
    outcome: "accepted" as const,
    driverId: identity.driver_id,
    driverDisplayName: identity.display_name ?? "Driver",
    bookingReference: offer.booking_reference,
    bookingLegId: offer.booking_leg_id,
    groupNotice: buildJobAcceptedFlex(offer.booking_reference, identity.display_name ?? "Driver"),
  };
}

export async function expireLapsedLineOffers(now = new Date(), database: SecurityDatabase = db()) {
  await ensureLineDispatchTables(database);
  const iso = now.toISOString();
  const res = await database
    .prepare("UPDATE line_job_offers SET status = 'expired', updated_at = ? WHERE status = 'open' AND expires_at <= ?")
    .bind(iso, iso)
    .run();
  return res.meta?.changes ?? 0;
}
