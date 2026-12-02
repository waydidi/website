import { env } from "cloudflare:workers";
import { writeAuditLog } from "@/lib/modules/audit";
import type { SecurityDatabase } from "@/lib/worker-db";

const db = () => env.DB as SecurityDatabase;

export type SupplierCostApprovalRow = {
  id: string;
  booking_reference: string;
  booking_leg_id: string;
  supplier_id: string | null;
  driver_id: string | null;
  revision: number;
  approved_cost_minor: number;
  currency: string;
  status: "pending" | "approved" | "rejected" | "superseded";
  cost_snapshot_json: string;
  proposed_by_actor_type: "owner" | "ai" | "supplier" | "system";
  proposed_by_actor_id: string | null;
  approved_by_owner_id: string | null;
  approved_at: string | null;
  rejected_reason: string | null;
  created_at: string;
  updated_at: string;
};

export async function ensureSupplierAndVehicleTables(database: SecurityDatabase = db()) {
  await database.batch([
    database.prepare(
      `CREATE TABLE IF NOT EXISTS transport_suppliers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        legal_name TEXT,
        contact_name TEXT,
        phone TEXT,
        email TEXT,
        line_group_id TEXT,
        line_user_id TEXT,
        service_areas_json TEXT NOT NULL DEFAULT '[]',
        bank_code TEXT,
        bank_account_name TEXT,
        bank_account_number_enc TEXT,
        tax_id_enc TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','suspended')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS vehicles (
        id TEXT PRIMARY KEY,
        supplier_id TEXT REFERENCES transport_suppliers(id),
        driver_id TEXT,
        vehicle_class TEXT NOT NULL,
        plate_number TEXT NOT NULL,
        plate_province TEXT,
        make TEXT,
        model TEXT,
        year INTEGER,
        seat_capacity INTEGER NOT NULL DEFAULT 4,
        luggage_capacity INTEGER NOT NULL DEFAULT 3,
        insurance_expires_at TEXT,
        registration_expires_at TEXT,
        photo_key TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','maintenance','inactive')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS supplier_cost_approvals (
        id TEXT PRIMARY KEY,
        booking_reference TEXT NOT NULL REFERENCES bookings(reference),
        booking_leg_id TEXT NOT NULL REFERENCES booking_legs(id),
        supplier_id TEXT REFERENCES transport_suppliers(id),
        driver_id TEXT,
        revision INTEGER NOT NULL CHECK(revision >= 1),
        approved_cost_minor INTEGER NOT NULL CHECK(approved_cost_minor >= 0),
        currency TEXT NOT NULL DEFAULT 'THB',
        status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','superseded')),
        cost_snapshot_json TEXT NOT NULL,
        proposed_by_actor_type TEXT NOT NULL DEFAULT 'owner' CHECK(proposed_by_actor_type IN ('owner','ai','supplier','system')),
        proposed_by_actor_id TEXT,
        approved_by_owner_id TEXT,
        approved_at TEXT,
        rejected_reason TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(booking_leg_id, revision)
      )`,
    ),
  ]);
}

export async function createTransportSupplier(
  input: {
    name: string;
    legalName?: string | null;
    contactName?: string | null;
    phone?: string | null;
    email?: string | null;
    lineGroupId?: string | null;
    lineUserId?: string | null;
    serviceAreas?: string[];
    ownerId: string;
    ipHash?: string | null;
  },
  database: SecurityDatabase = db(),
) {
  await ensureSupplierAndVehicleTables(database);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await database
    .prepare(
      `INSERT INTO transport_suppliers(id,name,legal_name,contact_name,phone,email,line_group_id,line_user_id,service_areas_json,status,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,'active',?,?)`,
    )
    .bind(
      id,
      input.name,
      input.legalName ?? null,
      input.contactName ?? null,
      input.phone ?? null,
      input.email ?? null,
      input.lineGroupId ?? null,
      input.lineUserId ?? null,
      JSON.stringify(input.serviceAreas ?? []),
      now,
      now,
    )
    .run();
  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.ownerId,
      action: "supplier.created",
      entityType: "transport_supplier",
      entityId: id,
      after: { name: input.name, lineGroupId: input.lineGroupId ?? null },
      ipHash: input.ipHash,
      now,
    },
    database,
  ).catch(() => undefined);
  return { id, createdAt: now };
}

export async function listTransportSuppliers(limit = 100, database: SecurityDatabase = db()) {
  await ensureSupplierAndVehicleTables(database);
  const { results } = await database
    .prepare("SELECT id,name,legal_name,contact_name,phone,email,line_group_id,service_areas_json,status,created_at FROM transport_suppliers ORDER BY name ASC LIMIT ?")
    .bind(Math.min(Math.max(limit, 1), 200))
    .all();
  return results;
}

export async function createVehicle(
  input: {
    supplierId?: string | null;
    driverId?: string | null;
    vehicleClass: string;
    plateNumber: string;
    plateProvince?: string | null;
    make?: string | null;
    model?: string | null;
    year?: number | null;
    seatCapacity?: number;
    luggageCapacity?: number;
    insuranceExpiresAt?: string | null;
    registrationExpiresAt?: string | null;
    ownerId: string;
    ipHash?: string | null;
  },
  database: SecurityDatabase = db(),
) {
  await ensureSupplierAndVehicleTables(database);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await database
    .prepare(
      `INSERT INTO vehicles(id,supplier_id,driver_id,vehicle_class,plate_number,plate_province,make,model,year,seat_capacity,luggage_capacity,insurance_expires_at,registration_expires_at,status,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'active',?,?)`,
    )
    .bind(
      id,
      input.supplierId ?? null,
      input.driverId ?? null,
      input.vehicleClass,
      input.plateNumber,
      input.plateProvince ?? null,
      input.make ?? null,
      input.model ?? null,
      input.year ?? null,
      input.seatCapacity ?? 4,
      input.luggageCapacity ?? 3,
      input.insuranceExpiresAt ?? null,
      input.registrationExpiresAt ?? null,
      now,
      now,
    )
    .run();
  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.ownerId,
      action: "vehicle.created",
      entityType: "vehicle",
      entityId: id,
      after: { vehicleClass: input.vehicleClass, plateNumber: input.plateNumber },
      ipHash: input.ipHash,
      now,
    },
    database,
  ).catch(() => undefined);
  return { id, createdAt: now };
}

export async function listVehicles(limit = 100, database: SecurityDatabase = db()) {
  await ensureSupplierAndVehicleTables(database);
  const { results } = await database
    .prepare("SELECT * FROM vehicles ORDER BY created_at DESC LIMIT ?")
    .bind(Math.min(Math.max(limit, 1), 200))
    .all();
  return results;
}

/**
 * Proposes (or revises) a supplier/driver cost for a booking leg.
 * CRITICAL RULE:
 * - AI or supplier offers can propose a cost ('pending'), NEVER approve it.
 * - If a previously approved cost exists for this leg and a new/changed cost is proposed,
 *   the prior approved cost is atomically marked 'superseded' and booking_legs.cost_approval_status
 *   resets to 'pending' so dispatch cannot proceed until the Owner explicitly approves the new cost.
 */
export async function proposeSupplierCost(
  input: {
    bookingReference: string;
    bookingLegId: string;
    supplierId?: string | null;
    driverId?: string | null;
    costMinor: number;
    currency?: string;
    proposedByActorType: "owner" | "ai" | "supplier" | "system";
    proposedByActorId?: string | null;
    notes?: string | null;
    ipHash?: string | null;
  },
  database: SecurityDatabase = db(),
) {
  await ensureSupplierAndVehicleTables(database);
  if (!Number.isSafeInteger(input.costMinor) || input.costMinor < 0) {
    return { ok: false as const, status: 400, code: "INVALID_AMOUNT", message: "Cost must be a non-negative integer in satang." };
  }
  const leg = await database
    .prepare("SELECT id, booking_reference, customer_price_minor, vehicle_class, pickup_label, dropoff_label, service_date, service_time FROM booking_legs WHERE id = ? AND booking_reference = ?")
    .bind(input.bookingLegId, input.bookingReference)
    .first<{ id: string; booking_reference: string; customer_price_minor: number; vehicle_class: string; pickup_label: string; dropoff_label: string; service_date: string; service_time: string }>();
  if (!leg) return { ok: false as const, status: 404, code: "NOT_FOUND", message: "Booking leg not found." };

  const maxRev = await database
    .prepare("SELECT COALESCE(MAX(revision), 0) AS rev FROM supplier_cost_approvals WHERE booking_leg_id = ?")
    .bind(input.bookingLegId)
    .first<{ rev: number }>();
  const nextRevision = (maxRev?.rev ?? 0) + 1;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const snapshot = {
    bookingReference: leg.booking_reference,
    bookingLegId: leg.id,
    revision: nextRevision,
    customerPriceMinor: leg.customer_price_minor,
    proposedCostMinor: input.costMinor,
    estimatedMarginMinor: leg.customer_price_minor - input.costMinor,
    vehicleClass: leg.vehicle_class,
    route: `${leg.pickup_label} -> ${leg.dropoff_label}`,
    serviceDate: leg.service_date,
    serviceTime: leg.service_time,
    supplierId: input.supplierId ?? null,
    driverId: input.driverId ?? null,
    notes: input.notes ?? null,
  };

  await database.batch([
    // Any prior pending/approved cost for this leg is immediately invalidated ('superseded')!
    database
      .prepare("UPDATE supplier_cost_approvals SET status = 'superseded', updated_at = ? WHERE booking_leg_id = ? AND status IN ('pending','approved')")
      .bind(now, input.bookingLegId),
    database
      .prepare(
        `INSERT INTO supplier_cost_approvals(id,booking_reference,booking_leg_id,supplier_id,driver_id,revision,approved_cost_minor,currency,status,cost_snapshot_json,proposed_by_actor_type,proposed_by_actor_id,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,'pending',?,?,?,?,?)`,
      )
      .bind(
        id,
        input.bookingReference,
        input.bookingLegId,
        input.supplierId ?? null,
        input.driverId ?? null,
        nextRevision,
        input.costMinor,
        input.currency ?? "THB",
        JSON.stringify(snapshot),
        input.proposedByActorType,
        input.proposedByActorId ?? null,
        now,
        now,
      ),
    database
      .prepare("UPDATE booking_legs SET cost_approval_status = 'pending', updated_at = ? WHERE id = ?")
      .bind(now, input.bookingLegId),
  ]);

  await writeAuditLog(
    {
      actorType: input.proposedByActorType === "supplier" ? "system" : input.proposedByActorType,
      actorId: input.proposedByActorId ?? null,
      action: "supplier_cost.proposed",
      entityType: "supplier_cost_approval",
      entityId: id,
      after: { bookingReference: input.bookingReference, bookingLegId: input.bookingLegId, revision: nextRevision, costMinor: input.costMinor },
      ipHash: input.ipHash,
      now,
    },
    database,
  ).catch(() => undefined);

  return { ok: true as const, id, revision: nextRevision, status: "pending" as const, estimatedMarginMinor: leg.customer_price_minor - input.costMinor };
}

/**
 * Owner-only approval of a pending supplier cost revision.
 * AI, drivers, customers, and non-owner actors are strictly rejected.
 */
export async function approveSupplierCost(
  input: {
    approvalId: string;
    actorType: "owner" | "ai" | "customer" | "driver" | "system";
    ownerId: string;
    ipHash?: string | null;
  },
  database: SecurityDatabase = db(),
) {
  if (input.actorType !== "owner" || !input.ownerId) {
    return { ok: false as const, status: 403, code: "OWNER_APPROVAL_REQUIRED", message: "Only the Owner may approve supplier costs. AI and external actors are strictly prohibited." };
  }
  await ensureSupplierAndVehicleTables(database);
  const row = await database
    .prepare("SELECT * FROM supplier_cost_approvals WHERE id = ?")
    .bind(input.approvalId)
    .first<SupplierCostApprovalRow>();
  if (!row) return { ok: false as const, status: 404, code: "NOT_FOUND", message: "Cost approval record not found." };
  if (row.status !== "pending") {
    return { ok: false as const, status: 409, code: "INVALID_APPROVAL_STATE", message: `Cost revision is already '${row.status}' and cannot be approved.` };
  }
  const now = new Date().toISOString();
  const res = await database.batch([
    database
      .prepare("UPDATE supplier_cost_approvals SET status = 'superseded', updated_at = ? WHERE booking_leg_id = ? AND status = 'approved' AND id <> ?")
      .bind(now, row.booking_leg_id, row.id),
    database
      .prepare("UPDATE supplier_cost_approvals SET status = 'approved', approved_by_owner_id = ?, approved_at = ?, updated_at = ? WHERE id = ? AND status = 'pending'")
      .bind(input.ownerId, now, now, row.id),
    database
      .prepare("UPDATE booking_legs SET cost_approval_status = 'approved', assigned_supplier_id = COALESCE(?, assigned_supplier_id), updated_at = ? WHERE id = ?")
      .bind(row.supplier_id, now, row.booking_leg_id),
  ]);
  if (!res[1].meta?.changes) {
    return { ok: false as const, status: 409, code: "CONFLICT", message: "Cost approval was modified concurrently." };
  }
  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.ownerId,
      action: "supplier_cost.approved",
      entityType: "supplier_cost_approval",
      entityId: row.id,
      after: { bookingReference: row.booking_reference, bookingLegId: row.booking_leg_id, revision: row.revision, approvedCostMinor: row.approved_cost_minor },
      ipHash: input.ipHash,
      now,
    },
    database,
  ).catch(() => undefined);
  return { ok: true as const, approvalId: row.id, approvedCostMinor: row.approved_cost_minor, approvedAt: now };
}

export async function rejectSupplierCost(
  input: { approvalId: string; ownerId: string; reason: string; ipHash?: string | null },
  database: SecurityDatabase = db(),
) {
  await ensureSupplierAndVehicleTables(database);
  const row = await database.prepare("SELECT * FROM supplier_cost_approvals WHERE id = ?").bind(input.approvalId).first<SupplierCostApprovalRow>();
  if (!row) return { ok: false as const, status: 404, code: "NOT_FOUND", message: "Cost approval not found." };
  if (row.status !== "pending") return { ok: false as const, status: 409, code: "INVALID_APPROVAL_STATE", message: "Only pending cost approvals can be rejected." };
  const now = new Date().toISOString();
  await database.batch([
    database.prepare("UPDATE supplier_cost_approvals SET status = 'rejected', rejected_reason = ?, updated_at = ? WHERE id = ? AND status = 'pending'").bind(input.reason.slice(0, 300), now, row.id),
    database.prepare("UPDATE booking_legs SET cost_approval_status = 'rejected', updated_at = ? WHERE id = ?").bind(now, row.booking_leg_id),
  ]);
  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.ownerId,
      action: "supplier_cost.rejected",
      entityType: "supplier_cost_approval",
      entityId: row.id,
      after: { reason: input.reason },
      ipHash: input.ipHash,
      now,
    },
    database,
  ).catch(() => undefined);
  return { ok: true as const };
}

export async function listSupplierCostApprovals(limit = 50, database: SecurityDatabase = db()) {
  await ensureSupplierAndVehicleTables(database);
  const { results } = await database
    .prepare("SELECT * FROM supplier_cost_approvals ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END, created_at DESC LIMIT ?")
    .bind(Math.min(Math.max(limit, 1), 100))
    .all<SupplierCostApprovalRow>();
  return results;
}
