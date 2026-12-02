import { env } from "cloudflare:workers";
import { writeAuditLog } from "@/lib/modules/audit";
import type { SecurityDatabase } from "@/lib/worker-db";

const db = () => env.DB as SecurityDatabase;

export type LedgerEntryType =
  | "customer_payment"
  | "payment_fee"
  | "refund"
  | "supplier_cost_accrual"
  | "expense"
  | "payout"
  | "commission"
  | "adjustment";

export async function ensureFinanceLedgerTables(database: SecurityDatabase = db()) {
  await database.batch([
    database.prepare(
      `CREATE TABLE IF NOT EXISTS payment_schedules (
        id TEXT PRIMARY KEY,
        booking_reference TEXT NOT NULL REFERENCES bookings(reference),
        kind TEXT NOT NULL CHECK(kind IN ('deposit','balance','full','overtime','addon')),
        amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
        currency TEXT NOT NULL DEFAULT 'THB',
        due_at TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','paid','cancelled','refunded')),
        paid_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY,
        booking_reference TEXT REFERENCES bookings(reference),
        booking_leg_id TEXT REFERENCES booking_legs(id),
        supplier_id TEXT,
        driver_id TEXT,
        category TEXT NOT NULL,
        amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
        vat_minor INTEGER NOT NULL DEFAULT 0 CHECK(vat_minor >= 0),
        currency TEXT NOT NULL DEFAULT 'THB',
        description TEXT NOT NULL,
        receipt_document_id TEXT,
        status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','paid','rejected')),
        approved_by_owner_id TEXT,
        approved_at TEXT,
        incurred_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS payouts (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL UNIQUE,
        payee_type TEXT NOT NULL CHECK(payee_type IN ('driver','supplier','agency','affiliate','storefront')),
        payee_id TEXT NOT NULL,
        gross_minor INTEGER NOT NULL CHECK(gross_minor > 0),
        wht_minor INTEGER NOT NULL DEFAULT 0 CHECK(wht_minor >= 0),
        net_minor INTEGER NOT NULL CHECK(net_minor >= 0),
        currency TEXT NOT NULL DEFAULT 'THB',
        status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','paid','cancelled')),
        bank_snapshot_enc TEXT,
        transfer_reference TEXT,
        slip_document_id TEXT,
        approved_by_owner_id TEXT,
        approved_at TEXT,
        paid_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS payout_items (
        id TEXT PRIMARY KEY,
        payout_id TEXT NOT NULL REFERENCES payouts(id),
        source_type TEXT NOT NULL CHECK(source_type IN ('cost_approval','expense','commission')),
        source_id TEXT NOT NULL,
        booking_reference TEXT,
        booking_leg_id TEXT,
        amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
        UNIQUE(source_type, source_id)
      )`,
    ),
    database.prepare(
      `CREATE TABLE IF NOT EXISTS financial_ledger_entries (
        id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL UNIQUE,
        entry_type TEXT NOT NULL CHECK(entry_type IN ('customer_payment','payment_fee','refund','supplier_cost_accrual','expense','payout','commission','adjustment')),
        direction TEXT NOT NULL CHECK(direction IN ('credit','debit')),
        amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
        currency TEXT NOT NULL DEFAULT 'THB',
        booking_reference TEXT,
        booking_leg_id TEXT,
        counterparty_type TEXT,
        counterparty_id TEXT,
        source_table TEXT NOT NULL,
        source_id TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    ),
  ]);
}

/** Pure exact-satang deposit + balance split (zero floating-point drift). */
export function splitDepositAndBalanceMinor(totalMinor: number, depositBps: number) {
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) throw new Error("totalMinor must be a positive integer");
  if (!Number.isSafeInteger(depositBps) || depositBps <= 0 || depositBps >= 10000) {
    throw new Error("depositBps must be between 1 and 9999 basis points");
  }
  const depositMinor = Math.floor((totalMinor * depositBps + 5000) / 10000);
  const balanceMinor = totalMinor - depositMinor;
  return { depositMinor, balanceMinor };
}

export async function createDepositBalanceSchedule(
  input: { bookingReference: string; totalMinor: number; depositBps: number; balanceDueAt: string },
  database: SecurityDatabase = db(),
) {
  await ensureFinanceLedgerTables(database);
  const { depositMinor, balanceMinor } = splitDepositAndBalanceMinor(input.totalMinor, input.depositBps);
  const now = new Date().toISOString();
  const depositId = crypto.randomUUID();
  const balanceId = crypto.randomUUID();
  await database.batch([
    database
      .prepare("INSERT INTO payment_schedules(id,booking_reference,kind,amount_minor,currency,due_at,status,created_at,updated_at) VALUES(?,?,'deposit',?,'THB',?,'pending',?,?)")
      .bind(depositId, input.bookingReference, depositMinor, now, now, now),
    database
      .prepare("INSERT INTO payment_schedules(id,booking_reference,kind,amount_minor,currency,due_at,status,created_at,updated_at) VALUES(?,?,'balance',?,'THB',?,'pending',?,?)")
      .bind(balanceId, input.bookingReference, balanceMinor, input.balanceDueAt, now, now),
  ]);
  return { depositId, depositMinor, balanceId, balanceMinor };
}

export async function postLedgerEntry(
  input: {
    idempotencyKey: string;
    entryType: LedgerEntryType;
    direction: "credit" | "debit";
    amountMinor: number;
    currency?: string;
    bookingReference?: string | null;
    bookingLegId?: string | null;
    counterpartyType?: string | null;
    counterpartyId?: string | null;
    sourceTable: string;
    sourceId: string;
    occurredAt?: string;
  },
  database: SecurityDatabase = db(),
) {
  await ensureFinanceLedgerTables(database);
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new Error("Ledger amountMinor must be a positive integer.");
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const res = await database
    .prepare(
      `INSERT OR IGNORE INTO financial_ledger_entries(id,idempotency_key,entry_type,direction,amount_minor,currency,booking_reference,booking_leg_id,counterparty_type,counterparty_id,source_table,source_id,occurred_at,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      id,
      input.idempotencyKey,
      input.entryType,
      input.direction,
      input.amountMinor,
      input.currency ?? "THB",
      input.bookingReference ?? null,
      input.bookingLegId ?? null,
      input.counterpartyType ?? null,
      input.counterpartyId ?? null,
      input.sourceTable,
      input.sourceId,
      input.occurredAt ?? now,
      now,
    )
    .run();
  return { inserted: Boolean(res.meta?.changes), id };
}

export async function recordAndApproveExpense(
  input: {
    bookingReference?: string | null;
    bookingLegId?: string | null;
    supplierId?: string | null;
    driverId?: string | null;
    category: string;
    amountMinor: number;
    vatMinor?: number;
    description: string;
    incurredAt: string;
    actorType: "owner" | "ai" | "system";
    ownerId?: string | null;
    approveNow?: boolean;
    ipHash?: string | null;
  },
  database: SecurityDatabase = db(),
) {
  if (input.approveNow && (input.actorType !== "owner" || !input.ownerId)) {
    return { ok: false as const, status: 403, code: "OWNER_APPROVAL_REQUIRED", message: "Only the Owner can approve expenses." };
  }
  await ensureFinanceLedgerTables(database);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const status = input.approveNow ? "approved" : "draft";
  const stmts = [
    database
      .prepare(
        `INSERT INTO expenses(id,booking_reference,booking_leg_id,supplier_id,driver_id,category,amount_minor,vat_minor,currency,description,status,approved_by_owner_id,approved_at,incurred_at,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,'THB',?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        input.bookingReference ?? null,
        input.bookingLegId ?? null,
        input.supplierId ?? null,
        input.driverId ?? null,
        input.category,
        input.amountMinor,
        input.vatMinor ?? 0,
        input.description,
        status,
        status === "approved" ? input.ownerId ?? null : null,
        status === "approved" ? now : null,
        input.incurredAt,
        now,
        now,
      ),
  ];
  if (status === "approved") {
    stmts.push(
      database
        .prepare(
          `INSERT OR IGNORE INTO financial_ledger_entries(id,idempotency_key,entry_type,direction,amount_minor,currency,booking_reference,booking_leg_id,counterparty_type,counterparty_id,source_table,source_id,occurred_at,created_at)
           VALUES(?,?, 'expense', 'debit', ?, 'THB', ?, ?, ?, ?, 'expenses', ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          `expense:${id}`,
          input.amountMinor,
          input.bookingReference ?? null,
          input.bookingLegId ?? null,
          input.supplierId ? "supplier" : input.driverId ? "driver" : "operating",
          input.supplierId ?? input.driverId ?? null,
          id,
          input.incurredAt,
          now,
        ),
    );
  }
  await database.batch(stmts);
  await writeAuditLog(
    {
      actorType: input.actorType,
      actorId: input.ownerId ?? null,
      action: status === "approved" ? "expense.approved" : "expense.drafted",
      entityType: "expense",
      entityId: id,
      after: { amountMinor: input.amountMinor, category: input.category, status },
      ipHash: input.ipHash,
      now,
    },
    database,
  ).catch(() => undefined);
  return { ok: true as const, id, status };
}

/**
 * Atomic Owner-approved payout batch creation & settlement.
 * Enforces:
 * - Only the Owner may approve/pay payouts (AI & external actors blocked)
 * - Idempotency key prevents duplicate batches
 * - UNIQUE(source_type, source_id) on payout_items prevents double-paying any booking leg/expense
 * - Writes canonical debit entry into immutable financial_ledger_entries in the same D1 batch!
 */
export async function executeOwnerPayoutBatch(
  input: {
    idempotencyKey: string;
    payeeType: "driver" | "supplier" | "agency" | "affiliate" | "storefront";
    payeeId: string;
    whtBps?: number;
    transferReference?: string | null;
    items: Array<{ sourceType: "cost_approval" | "expense" | "commission"; sourceId: string; bookingReference?: string | null; bookingLegId?: string | null; amountMinor: number }>;
    actorType: "owner" | "ai" | "customer" | "driver" | "system";
    ownerId?: string | null;
    ipHash?: string | null;
  },
  database: SecurityDatabase = db(),
) {
  if (input.actorType !== "owner" || !input.ownerId) {
    return { ok: false as const, status: 403, code: "OWNER_APPROVAL_REQUIRED", message: "Only the Owner may approve and execute payouts." };
  }
  if (!input.items.length) {
    return { ok: false as const, status: 400, code: "EMPTY_PAYOUT", message: "Select at least one payout item." };
  }
  await ensureFinanceLedgerTables(database);
  const existing = await database
    .prepare("SELECT id, gross_minor, wht_minor, net_minor, status FROM payouts WHERE idempotency_key = ?")
    .bind(input.idempotencyKey)
    .first<{ id: string; gross_minor: number; wht_minor: number; net_minor: number; status: string }>();
  if (existing) {
    return { ok: true as const, duplicate: true, payoutId: existing.id, grossMinor: existing.gross_minor, whtMinor: existing.wht_minor, netMinor: existing.net_minor };
  }

  const grossMinor = input.items.reduce((sum, item) => sum + item.amountMinor, 0);
  const whtBps = input.whtBps ?? 0;
  const whtMinor = whtBps > 0 ? Math.floor((grossMinor * whtBps + 5000) / 10000) : 0;
  const netMinor = grossMinor - whtMinor;
  const payoutId = crypto.randomUUID();
  const now = new Date().toISOString();

  const stmts = [
    database
      .prepare(
        `INSERT INTO payouts(id,idempotency_key,payee_type,payee_id,gross_minor,wht_minor,net_minor,currency,status,transfer_reference,approved_by_owner_id,approved_at,paid_at,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,'THB','paid',?,?,?,?,?,?)`,
      )
      .bind(payoutId, input.idempotencyKey, input.payeeType, input.payeeId, grossMinor, whtMinor, netMinor, input.transferReference ?? null, input.ownerId, now, now, now, now),
    ...input.items.map((item) =>
      database
        .prepare("INSERT INTO payout_items(id,payout_id,source_type,source_id,booking_reference,booking_leg_id,amount_minor) VALUES(?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), payoutId, item.sourceType, item.sourceId, item.bookingReference ?? null, item.bookingLegId ?? null, item.amountMinor),
    ),
    database
      .prepare(
        `INSERT INTO financial_ledger_entries(id,idempotency_key,entry_type,direction,amount_minor,currency,counterparty_type,counterparty_id,source_table,source_id,occurred_at,created_at)
         VALUES(?,?, 'payout', 'debit', ?, 'THB', ?, ?, 'payouts', ?, ?, ?)`,
      )
      .bind(crypto.randomUUID(), `payout:${payoutId}`, netMinor, input.payeeType, input.payeeId, payoutId, now, now),
  ];

  try {
    await database.batch(stmts);
  } catch (err) {
    if (/UNIQUE/i.test(err instanceof Error ? err.message : "")) {
      return { ok: false as const, status: 409, code: "DUPLICATE_PAYOUT_ITEM", message: "One or more items were already included in a paid payout batch." };
    }
    throw err;
  }

  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.ownerId,
      action: "payout.executed",
      entityType: "payout",
      entityId: payoutId,
      after: { payeeType: input.payeeType, payeeId: input.payeeId, grossMinor, whtMinor, netMinor, itemCount: input.items.length },
      ipHash: input.ipHash,
      now,
    },
    database,
  ).catch(() => undefined);

  return { ok: true as const, duplicate: false, payoutId, grossMinor, whtMinor, netMinor };
}

export async function getLedgerSummary(database: SecurityDatabase = db()) {
  await ensureFinanceLedgerTables(database);
  const { results } = await database
    .prepare("SELECT entry_type, direction, COALESCE(SUM(amount_minor), 0) AS total_minor FROM financial_ledger_entries GROUP BY entry_type, direction")
    .all<{ entry_type: string; direction: string; total_minor: number }>();
  let revenueMinor = 0;
  let refundsMinor = 0;
  let expensesMinor = 0;
  let payoutsMinor = 0;
  let feesMinor = 0;
  for (const r of results) {
    if (r.entry_type === "customer_payment" && r.direction === "credit") revenueMinor += r.total_minor;
    if (r.entry_type === "refund" && r.direction === "debit") refundsMinor += r.total_minor;
    if (r.entry_type === "expense" && r.direction === "debit") expensesMinor += r.total_minor;
    if (r.entry_type === "payout" && r.direction === "debit") payoutsMinor += r.total_minor;
    if (r.entry_type === "payment_fee" && r.direction === "debit") feesMinor += r.total_minor;
  }
  return {
    revenueMinor,
    refundsMinor,
    expensesMinor,
    payoutsMinor,
    feesMinor,
    estimatedProfitMinor: revenueMinor - refundsMinor - expensesMinor - payoutsMinor - feesMinor,
    breakdown: results,
  };
}
