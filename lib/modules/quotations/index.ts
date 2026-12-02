import { env } from "cloudflare:workers";
import { writeAuditLog } from "@/lib/modules/audit";
import { createMultiLegBooking, type LegType } from "@/lib/modules/bookings";
import { secureToken, sha256 } from "@/lib/security";
import type { SecurityDatabase } from "@/lib/worker-db";

export type QuotationOptionInput = {
  vehicleClass: string;
  label: string;
  priceMinor: number;
  discountMinor?: number;
  additionalChargesMinor?: number;
  inclusions?: string[];
  recommended?: boolean;
};

export type QuotationLegInput = {
  legType: LegType;
  serviceDate: string;
  serviceTime: string;
  pickupLabel: string;
  dropoffLabel: string;
  passengers?: number;
  luggage?: number;
  notes?: string | null;
};

const db = () => env.DB as SecurityDatabase;

export async function ensureQuotationTables(database: SecurityDatabase = db()) {
  await database.batch([
    database.prepare(
      `CREATE TABLE IF NOT EXISTS quotations (
        id TEXT PRIMARY KEY,
        quote_number TEXT NOT NULL UNIQUE,
        customer_id TEXT,
        customer_name TEXT NOT NULL,
        customer_email TEXT NOT NULL,
        customer_phone TEXT,
        agency_id TEXT,
        contract_id TEXT,
        title TEXT NOT NULL,
        currency TEXT NOT NULL DEFAULT 'THB',
        version INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','sent','accepted','converted','expired','rejected')),
        token_hash TEXT UNIQUE,
        expires_at TEXT NOT NULL,
        selected_option_id TEXT,
        converted_booking_reference TEXT,
        notes TEXT,
        created_by TEXT NOT NULL,
        approved_by_owner_id TEXT,
        approved_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS quotation_versions (
        id TEXT PRIMARY KEY,
        quotation_id TEXT NOT NULL REFERENCES quotations(id),
        version INTEGER NOT NULL,
        snapshot_json TEXT NOT NULL,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(quotation_id, version)
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS quotation_options (
        id TEXT PRIMARY KEY,
        quotation_id TEXT NOT NULL REFERENCES quotations(id),
        vehicle_class TEXT NOT NULL,
        label TEXT NOT NULL,
        price_minor INTEGER NOT NULL CHECK(price_minor >= 0),
        discount_minor INTEGER NOT NULL DEFAULT 0 CHECK(discount_minor >= 0),
        additional_charges_minor INTEGER NOT NULL DEFAULT 0 CHECK(additional_charges_minor >= 0),
        total_minor INTEGER NOT NULL CHECK(total_minor >= 0),
        inclusions_json TEXT NOT NULL DEFAULT '[]',
        recommended INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS quotation_legs (
        id TEXT PRIMARY KEY,
        quotation_id TEXT NOT NULL REFERENCES quotations(id),
        leg_index INTEGER NOT NULL CHECK(leg_index >= 1 AND leg_index <= 30),
        leg_type TEXT NOT NULL CHECK(leg_type IN ('transfer','return','hourly','tour_day','multi_stop')),
        service_date TEXT NOT NULL,
        service_time TEXT NOT NULL,
        pickup_label TEXT NOT NULL,
        dropoff_label TEXT NOT NULL,
        passengers INTEGER NOT NULL DEFAULT 2,
        luggage INTEGER NOT NULL DEFAULT 2,
        notes TEXT,
        UNIQUE(quotation_id, leg_index)
      )`,
    ),
  ]);
}

function makeQuoteNumber() {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `QT-${d}-${rand}`;
}

export async function createQuotation(
  input: {
    customerId?: string | null;
    customerName: string;
    customerEmail: string;
    customerPhone?: string | null;
    agencyId?: string | null;
    contractId?: string | null;
    title: string;
    expiresAt: string;
    options: QuotationOptionInput[];
    legs: QuotationLegInput[];
    notes?: string | null;
    createdBy: string;
    approveAndSend?: boolean;
    ownerId?: string | null;
    ipHash?: string | null;
  },
  database: SecurityDatabase = db(),
) {
  await ensureQuotationTables(database);
  const id = crypto.randomUUID();
  const quoteNumber = makeQuoteNumber();
  const now = new Date().toISOString();
  const publicToken = input.approveAndSend ? secureToken() : null;
  const tokenHash = publicToken ? await sha256(publicToken) : null;
  const status = input.approveAndSend && input.ownerId ? "sent" : "draft";

  const optionRows = input.options.map((opt) => {
    const discount = opt.discountMinor ?? 0;
    const charges = opt.additionalChargesMinor ?? 0;
    const total = Math.max(0, opt.priceMinor - discount + charges);
    return {
      id: crypto.randomUUID(),
      vehicleClass: opt.vehicleClass,
      label: opt.label,
      priceMinor: opt.priceMinor,
      discountMinor: discount,
      additionalChargesMinor: charges,
      totalMinor: total,
      inclusions: opt.inclusions ?? [],
      recommended: opt.recommended ? 1 : 0,
    };
  });

  const snapshot = {
    version: 1,
    title: input.title,
    expiresAt: input.expiresAt,
    options: optionRows,
    legs: input.legs,
    notes: input.notes ?? null,
  };

  const stmts = [
    database
      .prepare(
        `INSERT INTO quotations(id,quote_number,customer_id,customer_name,customer_email,customer_phone,agency_id,contract_id,title,currency,version,status,token_hash,expires_at,notes,created_by,approved_by_owner_id,approved_at,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,'THB',1,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        quoteNumber,
        input.customerId ?? null,
        input.customerName,
        input.customerEmail.toLowerCase(),
        input.customerPhone ?? null,
        input.agencyId ?? null,
        input.contractId ?? null,
        input.title,
        status,
        tokenHash,
        input.expiresAt,
        input.notes ?? null,
        input.createdBy,
        status === "sent" ? input.ownerId ?? null : null,
        status === "sent" ? now : null,
        now,
        now,
      ),
    database
      .prepare("INSERT INTO quotation_versions(id,quotation_id,version,snapshot_json,created_by,created_at) VALUES(?,?,1,?,?,?)")
      .bind(crypto.randomUUID(), id, JSON.stringify(snapshot), input.createdBy, now),
    ...optionRows.map((o) =>
      database
        .prepare(
          `INSERT INTO quotation_options(id,quotation_id,vehicle_class,label,price_minor,discount_minor,additional_charges_minor,total_minor,inclusions_json,recommended,created_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(o.id, id, o.vehicleClass, o.label, o.priceMinor, o.discountMinor, o.additionalChargesMinor, o.totalMinor, JSON.stringify(o.inclusions), o.recommended, now),
    ),
    ...input.legs.map((l, idx) =>
      database
        .prepare(
          `INSERT INTO quotation_legs(id,quotation_id,leg_index,leg_type,service_date,service_time,pickup_label,dropoff_label,passengers,luggage,notes)
           VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(crypto.randomUUID(), id, idx + 1, l.legType, l.serviceDate, l.serviceTime, l.pickupLabel, l.dropoffLabel, l.passengers ?? 2, l.luggage ?? 2, l.notes ?? null),
    ),
  ];

  await database.batch(stmts);
  await writeAuditLog(
    {
      actorType: input.ownerId ? "owner" : "ai",
      actorId: input.ownerId ?? input.createdBy,
      action: status === "sent" ? "quotation.created_and_sent" : "quotation.drafted",
      entityType: "quotation",
      entityId: id,
      after: { quoteNumber, optionCount: optionRows.length, legCount: input.legs.length, status },
      ipHash: input.ipHash,
      now,
    },
    database,
  ).catch(() => undefined);

  return { id, quoteNumber, status, publicToken, options: optionRows };
}

/** Owner updates a quotation, creating a new immutable version snapshot and rotating the public token if sent. */
export async function updateQuotation(
  id: string,
  input: {
    title?: string;
    expiresAt?: string;
    notes?: string | null;
    options?: QuotationOptionInput[];
    legs?: QuotationLegInput[];
    approveAndSend?: boolean;
    ownerId: string;
    ipHash?: string | null;
  },
  database: SecurityDatabase = db(),
) {
  await ensureQuotationTables(database);
  const current = await database
    .prepare("SELECT * FROM quotations WHERE id = ?")
    .bind(id)
    .first<{ id: string; quote_number: string; title: string; expires_at: string; notes: string | null; version: number; status: string }>();
  if (!current) return { ok: false as const, status: 404, code: "NOT_FOUND", message: "Quotation not found." };
  if (current.status === "converted" || current.status === "accepted") {
    return { ok: false as const, status: 409, code: "QUOTATION_LOCKED", message: "Converted quotations cannot be modified." };
  }
  const now = new Date().toISOString();
  const nextVersion = current.version + 1;
  const nextTitle = input.title ?? current.title;
  const nextExpires = input.expiresAt ?? current.expires_at;
  const nextNotes = input.notes !== undefined ? input.notes : current.notes;
  const publicToken = input.approveAndSend ? secureToken() : null;
  const tokenHash = publicToken ? await sha256(publicToken) : null;
  const nextStatus = input.approveAndSend ? "sent" : "draft";

  const stmts = [
    database
      .prepare(
        `UPDATE quotations SET title=?, expires_at=?, notes=?, version=?, status=?, token_hash=COALESCE(?, token_hash), approved_by_owner_id=CASE WHEN ?='sent' THEN ? ELSE approved_by_owner_id END, approved_at=CASE WHEN ?='sent' THEN ? ELSE approved_at END, updated_at=? WHERE id=? AND version=?`,
      )
      .bind(nextTitle, nextExpires, nextNotes, nextVersion, nextStatus, tokenHash, nextStatus, input.ownerId, nextStatus, now, now, id, current.version),
  ];

  let nextOptions: Array<{ id: string; vehicleClass: string; label: string; priceMinor: number; discountMinor: number; additionalChargesMinor: number; totalMinor: number; inclusions: string[]; recommended: number }> | null = null;
  if (input.options) {
    stmts.push(database.prepare("DELETE FROM quotation_options WHERE quotation_id = ?").bind(id));
    nextOptions = input.options.map((opt) => {
      const discount = opt.discountMinor ?? 0;
      const charges = opt.additionalChargesMinor ?? 0;
      return {
        id: crypto.randomUUID(),
        vehicleClass: opt.vehicleClass,
        label: opt.label,
        priceMinor: opt.priceMinor,
        discountMinor: discount,
        additionalChargesMinor: charges,
        totalMinor: Math.max(0, opt.priceMinor - discount + charges),
        inclusions: opt.inclusions ?? [],
        recommended: opt.recommended ? 1 : 0,
      };
    });
    for (const o of nextOptions) {
      stmts.push(
        database
          .prepare(
            `INSERT INTO quotation_options(id,quotation_id,vehicle_class,label,price_minor,discount_minor,additional_charges_minor,total_minor,inclusions_json,recommended,created_at)
             VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .bind(o.id, id, o.vehicleClass, o.label, o.priceMinor, o.discountMinor, o.additionalChargesMinor, o.totalMinor, JSON.stringify(o.inclusions), o.recommended, now),
      );
    }
  }

  if (input.legs) {
    stmts.push(database.prepare("DELETE FROM quotation_legs WHERE quotation_id = ?").bind(id));
    input.legs.forEach((l, idx) => {
      stmts.push(
        database
          .prepare(
            `INSERT INTO quotation_legs(id,quotation_id,leg_index,leg_type,service_date,service_time,pickup_label,dropoff_label,passengers,luggage,notes)
             VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .bind(crypto.randomUUID(), id, idx + 1, l.legType, l.serviceDate, l.serviceTime, l.pickupLabel, l.dropoffLabel, l.passengers ?? 2, l.luggage ?? 2, l.notes ?? null),
      );
    });
  }

  const snapshot = { version: nextVersion, title: nextTitle, expiresAt: nextExpires, notes: nextNotes, options: nextOptions ?? "unchanged", legs: input.legs ?? "unchanged" };
  stmts.push(
    database
      .prepare("INSERT INTO quotation_versions(id,quotation_id,version,snapshot_json,created_by,created_at) VALUES(?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), id, nextVersion, JSON.stringify(snapshot), input.ownerId, now),
  );

  await database.batch(stmts);
  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.ownerId,
      action: "quotation.updated",
      entityType: "quotation",
      entityId: id,
      before: { version: current.version, status: current.status },
      after: { version: nextVersion, status: nextStatus },
      ipHash: input.ipHash,
      now,
    },
    database,
  ).catch(() => undefined);

  return { ok: true as const, version: nextVersion, status: nextStatus, publicToken };
}

export async function getQuotationByToken(rawToken: string, database: SecurityDatabase = db()) {
  await ensureQuotationTables(database);
  const hash = await sha256(rawToken);
  const quote = await database
    .prepare("SELECT * FROM quotations WHERE token_hash = ?")
    .bind(hash)
    .first<{
      id: string;
      quote_number: string;
      customer_id: string | null;
      customer_name: string;
      customer_email: string;
      customer_phone: string | null;
      title: string;
      currency: string;
      version: number;
      status: string;
      expires_at: string;
      selected_option_id: string | null;
      converted_booking_reference: string | null;
      notes: string | null;
    }>();
  if (!quote) return null;
  const [optionsRes, legsRes] = await Promise.all([
    database.prepare("SELECT * FROM quotation_options WHERE quotation_id = ? ORDER BY recommended DESC, total_minor ASC").bind(quote.id).all(),
    database.prepare("SELECT * FROM quotation_legs WHERE quotation_id = ? ORDER BY leg_index ASC").bind(quote.id).all(),
  ]);
  const expired = Date.parse(quote.expires_at) <= Date.now();
  return { quote, expired, options: optionsRes.results, legs: legsRes.results };
}

/**
 * Directly converts an approved, non-expired multi-option quotation into a real multi-leg booking
 * with the customer's selected vehicle option — no manual /f/[token] detour.
 */
export async function acceptQuotationToBooking(
  input: {
    token: string;
    optionId: string;
    paymentMethod: "stripe" | "cash" | "transfer";
    customerId?: string | null;
    customerPhone?: string | null;
    passengers?: Array<{ fullName: string; phone?: string | null; nationality?: string | null; isLead?: boolean }>;
  },
  database: SecurityDatabase = db(),
) {
  const found = await getQuotationByToken(input.token, database);
  if (!found) return { ok: false as const, status: 404, code: "NOT_FOUND", message: "Quotation not found." };
  const { quote, expired, options, legs } = found;
  if (quote.status === "converted" && quote.converted_booking_reference) {
    return { ok: true as const, alreadyConverted: true, bookingReference: quote.converted_booking_reference };
  }
  if (expired || quote.status === "expired") {
    return { ok: false as const, status: 410, code: "QUOTATION_EXPIRED", message: "This quotation has expired." };
  }
  if (quote.status !== "sent" && quote.status !== "approved") {
    return { ok: false as const, status: 409, code: "QUOTATION_NOT_ACTIVE", message: "This quotation is not available for acceptance." };
  }
  const selected = (options as Array<{ id: string; vehicle_class: string; total_minor: number }>).find((o) => o.id === input.optionId);
  if (!selected) {
    return { ok: false as const, status: 400, code: "INVALID_OPTION", message: "Choose a valid vehicle option from this quotation." };
  }
  const typedLegs = legs as Array<{ leg_index: number; leg_type: LegType; service_date: string; service_time: string; pickup_label: string; dropoff_label: string; notes: string | null }>;
  if (!typedLegs.length) {
    return { ok: false as const, status: 422, code: "QUOTATION_EMPTY", message: "Quotation has no legs." };
  }

  // Distribute total_minor cleanly across legs in exact integer satang (remainder on leg 1).
  const basePerLeg = Math.floor(selected.total_minor / typedLegs.length);
  const remainder = selected.total_minor - basePerLeg * typedLegs.length;
  const bookingLegs = typedLegs.map((l, idx) => ({
    legType: l.leg_type,
    serviceDate: l.service_date,
    serviceTime: l.service_time,
    pickupLabel: l.pickup_label,
    dropoffLabel: l.dropoff_label,
    vehicleClass: selected.vehicle_class,
    customerPriceMinor: basePerLeg + (idx === 0 ? remainder : 0),
    notes: l.notes,
  }));

  // Atomically claim the quotation so concurrent accept clicks cannot double-create bookings.
  const now = new Date().toISOString();
  const claimed = await database
    .prepare("UPDATE quotations SET status = 'accepted', selected_option_id = ?, updated_at = ? WHERE id = ? AND status IN ('sent','approved') AND expires_at > ?")
    .bind(selected.id, now, quote.id, now)
    .run();
  if (!claimed.meta?.changes) {
    return { ok: false as const, status: 409, code: "QUOTATION_ALREADY_ACCEPTED", message: "This quotation has already been accepted." };
  }

  const created = await createMultiLegBooking(
    {
      customerId: input.customerId ?? quote.customer_id,
      customerName: quote.customer_name,
      customerEmail: quote.customer_email,
      customerPhone: input.customerPhone || quote.customer_phone || "+66000000000",
      paymentMethod: input.paymentMethod,
      legs: bookingLegs,
      passengers: input.passengers?.length
        ? input.passengers
        : [{ fullName: quote.customer_name, phone: input.customerPhone || quote.customer_phone, isLead: true }],
      actorType: "customer",
      actorId: input.customerId ?? quote.customer_id,
    },
    database,
  );

  await database
    .prepare("UPDATE quotations SET status = 'converted', converted_booking_reference = ?, updated_at = ? WHERE id = ?")
    .bind(created.reference, new Date().toISOString(), quote.id)
    .run();

  return {
    ok: true as const,
    alreadyConverted: false,
    bookingReference: created.reference,
    legIds: created.legIds,
    totalMinor: created.totalMinor,
    accessToken: created.accessToken,
  };
}

export async function listQuotations(limit = 50, database: SecurityDatabase = db()) {
  await ensureQuotationTables(database);
  const { results } = await database
    .prepare("SELECT id,quote_number,customer_name,customer_email,title,version,status,expires_at,converted_booking_reference,created_at,updated_at FROM quotations ORDER BY created_at DESC LIMIT ?")
    .bind(Math.min(Math.max(limit, 1), 100))
    .all();
  return results;
}
