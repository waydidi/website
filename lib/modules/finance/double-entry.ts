import { env } from "cloudflare:workers";
import { writeAuditLog } from "@/lib/modules/audit";
import { PII_COLUMNS, openPii, sealPii } from "@/lib/pii";
import type { SecurityDatabase } from "@/lib/worker-db";
import type { SupportedExportBank } from "./bank-csv";
import {
  defaultPayoutProvider,
  type PayoutExportResult,
  type PayoutProvider,
  type StoredDriverPayoutRow,
} from "./payout-provider";

/**
 * Append-Only Double-Entry Ledger Service (V2 Milestone 1).
 *
 * Currency & Sign Convention (STRICT):
 * - All monetary amounts are stored as safe INTEGER satang (1 THB = 100 satang). Never floats.
 * - Debit = POSITIVE (+amountSatang), Credit = NEGATIVE (-amountSatang).
 * - Every ledger transaction MUST sum to exactly 0 satang across its entries before writing.
 * - Normal balances:
 *   - ASSET / EXPENSE accounts carry positive balances (SUM(amount_satang)).
 *   - LIABILITY / REVENUE accounts carry negative balances (owed/earned = -SUM(amount_satang)).
 */

export const SYSTEM_ACCOUNTS = {
  STRIPE_CLEARING: "sys:stripe_clearing",
  PAYSO_CLEARING: "sys:payso_clearing",
  COMPANY_BANK: "sys:company_bank",
  REVENUE: "sys:revenue",
  GATEWAY_FEE: "sys:gateway_fee",
  PROMO_EXPENSE: "sys:promo_expense",
  WHT_PAYABLE: "sys:wht_payable",
} as const;

export type LedgerTxType =
  | "BOOKING_PAYMENT"
  | "REFUND_FULL"
  | "REFUND_PARTIAL"
  | "DRIVER_PAYOUT"
  | "ADJUSTMENT";

export type PaymentGateway = "stripe" | "payso" | "bank";

export type LedgerEntryInput = {
  accountId: string;
  amountSatang: number;
};

export class LedgerValidationError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "LedgerValidationError";
    this.code = code;
  }
}

export type LedgerServiceResult<T> =
  | ({ ok: true } & T)
  | { ok: false; code: string; message: string; status: number };

const defaultDb = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;

export function driverAccountId(driverId: string): string {
  return `driver:${driverId}`;
}

export function clearingAccountFor(gateway: PaymentGateway): string {
  if (gateway === "stripe") return SYSTEM_ACCOUNTS.STRIPE_CLEARING;
  if (gateway === "payso") return SYSTEM_ACCOUNTS.PAYSO_CLEARING;
  return SYSTEM_ACCOUNTS.COMPANY_BANK;
}

/**
 * Validates that a set of double-entry lines is non-empty (>= 2 lines),
 * contains only non-zero safe integers, and sums to exactly 0 satang.
 * Throws LedgerValidationError BEFORE any database write is attempted.
 */
export function assertBalancedEntries(entries: readonly LedgerEntryInput[]): void {
  if (!Array.isArray(entries) || entries.length < 2) {
    throw new LedgerValidationError(
      "INSUFFICIENT_ENTRIES",
      "A double-entry transaction requires at least 2 ledger entries.",
    );
  }
  let sum = 0;
  for (const entry of entries) {
    if (!entry.accountId || typeof entry.accountId !== "string" || !entry.accountId.trim()) {
      throw new LedgerValidationError("INVALID_ACCOUNT", "Every ledger entry requires a valid accountId.");
    }
    if (!Number.isSafeInteger(entry.amountSatang) || entry.amountSatang === 0) {
      throw new LedgerValidationError(
        "INVALID_AMOUNT_SATANG",
        `Ledger entry amountSatang must be a non-zero safe integer (got ${String(entry.amountSatang)}).`,
      );
    }
    sum += entry.amountSatang;
  }
  if (sum !== 0) {
    throw new LedgerValidationError(
      "UNBALANCED_LEDGER_ENTRIES",
      `Ledger entries must sum to 0 satang (got ${sum}).`,
    );
  }
}

/** Exact half-up integer satang WHT calculation from basis points (e.g. 300 bps = 3.00%). */
export function computeWhtSatang(grossAmountSatang: number, whtBps: number): number {
  if (!Number.isSafeInteger(grossAmountSatang) || grossAmountSatang <= 0) {
    throw new LedgerValidationError("INVALID_AMOUNT_SATANG", "Gross amount must be a positive integer satang.");
  }
  if (!Number.isSafeInteger(whtBps) || whtBps < 0 || whtBps > 1500) {
    throw new LedgerValidationError("INVALID_WHT_BPS", "WHT basis points must be an integer between 0 and 1500.");
  }
  return Math.floor((grossAmountSatang * whtBps + 5000) / 10000);
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS ledger_accounts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK(account_type IN ('ASSET','LIABILITY','REVENUE','EXPENSE')),
    owner_id TEXT,
    currency TEXT NOT NULL DEFAULT 'THB',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  )`,
  `INSERT OR IGNORE INTO ledger_accounts (id, name, account_type, owner_id, currency, is_active, created_at) VALUES
    ('sys:stripe_clearing', 'Stripe Clearing', 'ASSET', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
    ('sys:payso_clearing', 'Payso Clearing', 'ASSET', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
    ('sys:company_bank', 'Waydidi Company Bank', 'ASSET', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
    ('sys:revenue', 'Platform Transfer & Tour Revenue', 'REVENUE', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
    ('sys:gateway_fee', 'Payment Gateway Fee Expense', 'EXPENSE', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
    ('sys:promo_expense', 'Promotional Discount Expense', 'EXPENSE', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
    ('sys:wht_payable', 'Withholding Tax Payable', 'LIABILITY', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z')`,
  `CREATE TABLE IF NOT EXISTS ledger_transactions (
    id TEXT PRIMARY KEY,
    idempotency_key TEXT NOT NULL UNIQUE,
    booking_id TEXT,
    tx_type TEXT NOT NULL CHECK(tx_type IN ('BOOKING_PAYMENT','REFUND_FULL','REFUND_PARTIAL','DRIVER_PAYOUT','ADJUSTMENT')),
    reference_id TEXT,
    description TEXT NOT NULL,
    metadata TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ledger_tx_booking ON ledger_transactions(booking_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_ledger_tx_type ON ledger_transactions(tx_type, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS ledger_entries (
    id TEXT PRIMARY KEY,
    transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id),
    account_id TEXT NOT NULL REFERENCES ledger_accounts(id),
    amount_satang INTEGER NOT NULL CHECK(amount_satang <> 0),
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ledger_entries_account ON ledger_entries(account_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_ledger_entries_tx ON ledger_entries(transaction_id)`,
  `CREATE TRIGGER IF NOT EXISTS trg_ledger_entries_no_update
   BEFORE UPDATE ON ledger_entries
   BEGIN
     SELECT RAISE(ABORT, 'ledger_entries_immutable');
   END`,
  `CREATE TRIGGER IF NOT EXISTS trg_ledger_entries_no_delete
   BEFORE DELETE ON ledger_entries
   BEGIN
     SELECT RAISE(ABORT, 'ledger_entries_immutable');
   END`,
  `CREATE TABLE IF NOT EXISTS driver_payouts (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL,
    driver_id TEXT NOT NULL REFERENCES drivers(id),
    ledger_transaction_id TEXT UNIQUE REFERENCES ledger_transactions(id),
    gross_amount_satang INTEGER NOT NULL CHECK(gross_amount_satang > 0),
    wht_amount_satang INTEGER NOT NULL DEFAULT 0 CHECK(wht_amount_satang >= 0),
    net_amount_satang INTEGER NOT NULL CHECK(net_amount_satang >= 0 AND net_amount_satang = gross_amount_satang - wht_amount_satang),
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','PROCESSING','PAID','FAILED')),
    bank_code TEXT NOT NULL,
    bank_account_no TEXT NOT NULL,
    bank_account_name TEXT NOT NULL,
    slip_url TEXT,
    paid_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_driver_payouts_batch ON driver_payouts(batch_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_driver_payouts_driver ON driver_payouts(driver_id, status)`,
  `CREATE TABLE IF NOT EXISTS driver_payout_items (
    payout_id TEXT NOT NULL REFERENCES driver_payouts(id),
    booking_id TEXT NOT NULL UNIQUE,
    amount_satang INTEGER NOT NULL CHECK(amount_satang > 0),
    PRIMARY KEY (payout_id, booking_id)
  )`,
] as const;

let schemaReadyFor: SecurityDatabase | null = null;

/** Idempotent bootstrap guard (Cloudflare Workers Builds does not auto-run D1 migrations). */
export async function ensureDoubleEntryLedgerSchema(database: SecurityDatabase = defaultDb()): Promise<void> {
  if (schemaReadyFor === database) return;
  await database.batch(SCHEMA_STATEMENTS.map((sql) => database.prepare(sql)));
  schemaReadyFor = database;
}

function assertNonNegInt(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new LedgerValidationError("INVALID_AMOUNT_SATANG", `${label} must be a non-negative safe integer.`);
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Error && /unique/i.test(error.message);
}

export type RecordBookingPaymentInput = {
  idempotencyKey: string;
  bookingId: string;
  gateway: PaymentGateway;
  grossFareSatang: number;
  promoDiscountSatang?: number;
  gatewayFeeSatang?: number;
  driverId?: string | null;
  driverPayableSatang?: number;
  referenceId?: string | null;
  description?: string;
  metadata?: Record<string, unknown> | null;
  createdBy: string;
  ipHash?: string | null;
  now?: string;
};

export async function recordBookingPayment(
  input: RecordBookingPaymentInput,
  database: SecurityDatabase = defaultDb(),
): Promise<LedgerServiceResult<{ transactionId: string; duplicate: boolean; entries: LedgerEntryInput[] }>> {
  await ensureDoubleEntryLedgerSchema(database);

  const promoDiscountSatang = input.promoDiscountSatang ?? 0;
  const gatewayFeeSatang = input.gatewayFeeSatang ?? 0;
  const driverPayableSatang = input.driverPayableSatang ?? 0;

  if (!Number.isSafeInteger(input.grossFareSatang) || input.grossFareSatang <= 0) {
    return { ok: false, code: "INVALID_AMOUNT_SATANG", message: "grossFareSatang must be a positive integer.", status: 400 };
  }
  assertNonNegInt(promoDiscountSatang, "promoDiscountSatang");
  assertNonNegInt(gatewayFeeSatang, "gatewayFeeSatang");
  assertNonNegInt(driverPayableSatang, "driverPayableSatang");

  const customerPaidSatang = input.grossFareSatang - promoDiscountSatang;
  if (customerPaidSatang < 0) {
    return { ok: false, code: "INVALID_DISCOUNT", message: "promoDiscountSatang cannot exceed grossFareSatang.", status: 400 };
  }
  const netClearingSatang = customerPaidSatang - gatewayFeeSatang;
  if (netClearingSatang < 0) {
    return { ok: false, code: "INVALID_FEE", message: "gatewayFeeSatang cannot exceed net customer payment.", status: 400 };
  }
  if (driverPayableSatang > 0 && !input.driverId?.trim()) {
    return { ok: false, code: "MISSING_DRIVER", message: "driverId is required when driverPayableSatang > 0.", status: 400 };
  }

  const existing = await database
    .prepare("SELECT id FROM ledger_transactions WHERE idempotency_key = ?")
    .bind(input.idempotencyKey)
    .first<{ id: string }>();
  if (existing) {
    const existingEntries = await database
      .prepare("SELECT account_id, amount_satang FROM ledger_entries WHERE transaction_id = ?")
      .bind(existing.id)
      .all<{ account_id: string; amount_satang: number }>();
    return {
      ok: true,
      transactionId: existing.id,
      duplicate: true,
      entries: existingEntries.results.map((r) => ({ accountId: r.account_id, amountSatang: r.amount_satang })),
    };
  }

  const entries: LedgerEntryInput[] = [];
  if (netClearingSatang > 0) entries.push({ accountId: clearingAccountFor(input.gateway), amountSatang: netClearingSatang });
  if (gatewayFeeSatang > 0) entries.push({ accountId: SYSTEM_ACCOUNTS.GATEWAY_FEE, amountSatang: gatewayFeeSatang });
  if (promoDiscountSatang > 0) entries.push({ accountId: SYSTEM_ACCOUNTS.PROMO_EXPENSE, amountSatang: promoDiscountSatang });
  if (driverPayableSatang > 0 && input.driverId) {
    entries.push({ accountId: driverAccountId(input.driverId), amountSatang: -driverPayableSatang });
  }
  const platformRevenueSatang = input.grossFareSatang - driverPayableSatang;
  if (platformRevenueSatang !== 0) {
    entries.push({ accountId: SYSTEM_ACCOUNTS.REVENUE, amountSatang: -platformRevenueSatang });
  }

  assertBalancedEntries(entries);

  const txId = crypto.randomUUID();
  const createdAt = input.now ?? new Date().toISOString();
  const stmts = [];

  if (driverPayableSatang > 0 && input.driverId) {
    stmts.push(
      database
        .prepare(
          `INSERT OR IGNORE INTO ledger_accounts(id, name, account_type, owner_id, currency, is_active, created_at)
           VALUES(?, ?, 'LIABILITY', ?, 'THB', 1, ?)`,
        )
        .bind(driverAccountId(input.driverId), `Driver Payable (${input.driverId})`, input.driverId, createdAt),
    );
  }

  stmts.push(
    database
      .prepare(
        `INSERT INTO ledger_transactions(id, idempotency_key, booking_id, tx_type, reference_id, description, metadata, created_by, created_at)
         VALUES(?, ?, ?, 'BOOKING_PAYMENT', ?, ?, ?, ?, ?)`,
      )
      .bind(
        txId,
        input.idempotencyKey,
        input.bookingId,
        input.referenceId ?? null,
        input.description?.trim() || `Booking payment ${input.bookingId} via ${input.gateway}`,
        input.metadata ? JSON.stringify(input.metadata) : null,
        input.createdBy,
        createdAt,
      ),
  );

  for (const entry of entries) {
    stmts.push(
      database
        .prepare(
          `INSERT INTO ledger_entries(id, transaction_id, account_id, amount_satang, created_at)
           VALUES(?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), txId, entry.accountId, entry.amountSatang, createdAt),
    );
  }

  try {
    await database.batch(stmts);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const winner = await database
        .prepare("SELECT id FROM ledger_transactions WHERE idempotency_key = ?")
        .bind(input.idempotencyKey)
        .first<{ id: string }>();
      if (winner) {
        return { ok: true, transactionId: winner.id, duplicate: true, entries };
      }
    }
    throw error;
  }

  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.createdBy,
      action: "ledger.booking_payment.recorded",
      entityType: "ledger_transaction",
      entityId: txId,
      after: {
        bookingId: input.bookingId,
        gateway: input.gateway,
        grossFareSatang: input.grossFareSatang,
        promoDiscountSatang,
        gatewayFeeSatang,
        driverPayableSatang,
        driverId: input.driverId ?? null,
      },
      ipHash: input.ipHash ?? null,
      now: createdAt,
    },
    database,
  );

  return { ok: true, transactionId: txId, duplicate: false, entries };
}

export type RecordRefundInput = {
  idempotencyKey: string;
  bookingId: string;
  gateway: PaymentGateway;
  refundSatang: number;
  gatewayFeeRefundSatang?: number;
  driverId?: string | null;
  driverClawbackSatang?: number;
  txType?: "REFUND_FULL" | "REFUND_PARTIAL";
  referenceId?: string | null;
  description?: string;
  metadata?: Record<string, unknown> | null;
  createdBy: string;
  ipHash?: string | null;
  now?: string;
};

export async function recordRefund(
  input: RecordRefundInput,
  database: SecurityDatabase = defaultDb(),
): Promise<
  LedgerServiceResult<{
    transactionId: string;
    txType: "REFUND_FULL" | "REFUND_PARTIAL";
    duplicate: boolean;
    remainingNetPaidSatang: number;
    entries: LedgerEntryInput[];
  }>
> {
  await ensureDoubleEntryLedgerSchema(database);

  const gatewayFeeRefundSatang = input.gatewayFeeRefundSatang ?? 0;
  const driverClawbackSatang = input.driverClawbackSatang ?? 0;

  if (!Number.isSafeInteger(input.refundSatang) || input.refundSatang <= 0) {
    return { ok: false, code: "INVALID_AMOUNT_SATANG", message: "refundSatang must be a positive integer.", status: 400 };
  }
  assertNonNegInt(gatewayFeeRefundSatang, "gatewayFeeRefundSatang");
  assertNonNegInt(driverClawbackSatang, "driverClawbackSatang");
  if (gatewayFeeRefundSatang > input.refundSatang) {
    return { ok: false, code: "INVALID_FEE_REFUND", message: "gatewayFeeRefundSatang cannot exceed refundSatang.", status: 400 };
  }
  if (driverClawbackSatang > input.refundSatang) {
    return { ok: false, code: "INVALID_CLAWBACK", message: "driverClawbackSatang cannot exceed refundSatang.", status: 400 };
  }
  if (driverClawbackSatang > 0 && !input.driverId?.trim()) {
    return { ok: false, code: "MISSING_DRIVER", message: "driverId is required when driverClawbackSatang > 0.", status: 400 };
  }

  const existing = await database
    .prepare("SELECT id, tx_type FROM ledger_transactions WHERE idempotency_key = ?")
    .bind(input.idempotencyKey)
    .first<{ id: string; tx_type: "REFUND_FULL" | "REFUND_PARTIAL" }>();
  if (existing) {
    const netRow = await database
      .prepare(
        `SELECT COALESCE(SUM(e.amount_satang), 0) AS net_paid
         FROM ledger_entries e
         JOIN ledger_transactions t ON t.id = e.transaction_id
         WHERE t.booking_id = ?
           AND t.tx_type IN ('BOOKING_PAYMENT','REFUND_FULL','REFUND_PARTIAL')
           AND e.account_id IN ('sys:stripe_clearing','sys:payso_clearing','sys:company_bank','sys:gateway_fee')`,
      )
      .bind(input.bookingId)
      .first<{ net_paid: number }>();
    const existingEntries = await database
      .prepare("SELECT account_id, amount_satang FROM ledger_entries WHERE transaction_id = ?")
      .bind(existing.id)
      .all<{ account_id: string; amount_satang: number }>();
    return {
      ok: true,
      transactionId: existing.id,
      txType: existing.tx_type,
      duplicate: true,
      remainingNetPaidSatang: Number(netRow?.net_paid ?? 0),
      entries: existingEntries.results.map((r) => ({ accountId: r.account_id, amountSatang: r.amount_satang })),
    };
  }

  // Fail-closed check: compute remaining net customer paid satang for this booking from immutable ledger entries.
  const paidRow = await database
    .prepare(
      `SELECT COALESCE(SUM(e.amount_satang), 0) AS net_paid
       FROM ledger_entries e
       JOIN ledger_transactions t ON t.id = e.transaction_id
       WHERE t.booking_id = ?
         AND t.tx_type IN ('BOOKING_PAYMENT','REFUND_FULL','REFUND_PARTIAL')
         AND e.account_id IN ('sys:stripe_clearing','sys:payso_clearing','sys:company_bank','sys:gateway_fee')`,
    )
    .bind(input.bookingId)
    .first<{ net_paid: number }>();

  const netPaidRemainingSatang = Number(paidRow?.net_paid ?? 0);
  if (netPaidRemainingSatang <= 0 || input.refundSatang > netPaidRemainingSatang) {
    return {
      ok: false,
      code: "OVER_REFUND",
      message: `Refund ${input.refundSatang} satang exceeds remaining net paid balance (${netPaidRemainingSatang} satang).`,
      status: 409,
    };
  }

  const resolvedTxType: "REFUND_FULL" | "REFUND_PARTIAL" =
    input.txType ?? (input.refundSatang === netPaidRemainingSatang ? "REFUND_FULL" : "REFUND_PARTIAL");
  if (resolvedTxType === "REFUND_FULL" && input.refundSatang !== netPaidRemainingSatang) {
    return {
      ok: false,
      code: "REFUND_TYPE_MISMATCH",
      message: `REFUND_FULL must equal remaining net paid balance (${netPaidRemainingSatang} satang).`,
      status: 400,
    };
  }

  const entries: LedgerEntryInput[] = [];
  const clearingCreditSatang = input.refundSatang - gatewayFeeRefundSatang;
  if (clearingCreditSatang > 0) {
    entries.push({ accountId: clearingAccountFor(input.gateway), amountSatang: -clearingCreditSatang });
  }
  if (gatewayFeeRefundSatang > 0) {
    entries.push({ accountId: SYSTEM_ACCOUNTS.GATEWAY_FEE, amountSatang: -gatewayFeeRefundSatang });
  }
  if (driverClawbackSatang > 0 && input.driverId) {
    entries.push({ accountId: driverAccountId(input.driverId), amountSatang: driverClawbackSatang });
  }
  const revenueReversalSatang = input.refundSatang - driverClawbackSatang;
  if (revenueReversalSatang > 0) {
    entries.push({ accountId: SYSTEM_ACCOUNTS.REVENUE, amountSatang: revenueReversalSatang });
  }

  assertBalancedEntries(entries);

  const txId = crypto.randomUUID();
  const createdAt = input.now ?? new Date().toISOString();
  const stmts = [];

  if (driverClawbackSatang > 0 && input.driverId) {
    stmts.push(
      database
        .prepare(
          `INSERT OR IGNORE INTO ledger_accounts(id, name, account_type, owner_id, currency, is_active, created_at)
           VALUES(?, ?, 'LIABILITY', ?, 'THB', 1, ?)`,
        )
        .bind(driverAccountId(input.driverId), `Driver Payable (${input.driverId})`, input.driverId, createdAt),
    );
  }

  stmts.push(
    database
      .prepare(
        `INSERT INTO ledger_transactions(id, idempotency_key, booking_id, tx_type, reference_id, description, metadata, created_by, created_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        txId,
        input.idempotencyKey,
        input.bookingId,
        resolvedTxType,
        input.referenceId ?? null,
        input.description?.trim() || `${resolvedTxType} for ${input.bookingId}`,
        input.metadata ? JSON.stringify(input.metadata) : null,
        input.createdBy,
        createdAt,
      ),
  );

  for (const entry of entries) {
    stmts.push(
      database
        .prepare(
          `INSERT INTO ledger_entries(id, transaction_id, account_id, amount_satang, created_at)
           VALUES(?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), txId, entry.accountId, entry.amountSatang, createdAt),
    );
  }

  await database.batch(stmts);

  const remainingAfter = netPaidRemainingSatang - input.refundSatang;

  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.createdBy,
      action: "ledger.refund.recorded",
      entityType: "ledger_transaction",
      entityId: txId,
      after: {
        bookingId: input.bookingId,
        txType: resolvedTxType,
        refundSatang: input.refundSatang,
        gatewayFeeRefundSatang,
        driverClawbackSatang,
        remainingNetPaidSatang: remainingAfter,
      },
      ipHash: input.ipHash ?? null,
      now: createdAt,
    },
    database,
  );

  return {
    ok: true,
    transactionId: txId,
    txType: resolvedTxType,
    duplicate: false,
    remainingNetPaidSatang: remainingAfter,
    entries,
  };
}

export type RecordAdjustmentInput = {
  idempotencyKey: string;
  bookingId?: string | null;
  referenceId?: string | null;
  description: string;
  entries: LedgerEntryInput[];
  metadata?: Record<string, unknown> | null;
  createdBy: string;
  ipHash?: string | null;
  now?: string;
};

export async function recordAdjustment(
  input: RecordAdjustmentInput,
  database: SecurityDatabase = defaultDb(),
): Promise<LedgerServiceResult<{ transactionId: string; duplicate: boolean; entries: LedgerEntryInput[] }>> {
  await ensureDoubleEntryLedgerSchema(database);

  assertBalancedEntries(input.entries);

  const existing = await database
    .prepare("SELECT id FROM ledger_transactions WHERE idempotency_key = ?")
    .bind(input.idempotencyKey)
    .first<{ id: string }>();
  if (existing) {
    const rows = await database
      .prepare("SELECT account_id, amount_satang FROM ledger_entries WHERE transaction_id = ?")
      .bind(existing.id)
      .all<{ account_id: string; amount_satang: number }>();
    return {
      ok: true,
      transactionId: existing.id,
      duplicate: true,
      entries: rows.results.map((r) => ({ accountId: r.account_id, amountSatang: r.amount_satang })),
    };
  }

  const createdAt = input.now ?? new Date().toISOString();
  const uniqueAccountIds = [...new Set(input.entries.map((e) => e.accountId))];
  const driverProvisions: Array<{ accountId: string; driverId: string }> = [];

  for (const accountId of uniqueAccountIds) {
    const found = await database
      .prepare("SELECT id FROM ledger_accounts WHERE id = ? AND is_active = 1")
      .bind(accountId)
      .first<{ id: string }>();
    if (!found) {
      if (accountId.startsWith("driver:") && accountId.length > "driver:".length) {
        const driverId = accountId.slice("driver:".length);
        const drv = await database
          .prepare("SELECT id FROM drivers WHERE id = ?")
          .bind(driverId)
          .first<{ id: string }>();
        if (!drv) {
          return { ok: false, code: "UNKNOWN_ACCOUNT", message: `Driver account ${accountId} does not match an existing driver.`, status: 400 };
        }
        driverProvisions.push({ accountId, driverId });
      } else {
        return { ok: false, code: "UNKNOWN_ACCOUNT", message: `Ledger account ${accountId} does not exist.`, status: 400 };
      }
    }
  }

  const txId = crypto.randomUUID();
  const stmts = [
    ...driverProvisions.map((p) =>
      database
        .prepare(
          `INSERT OR IGNORE INTO ledger_accounts(id, name, account_type, owner_id, currency, is_active, created_at)
           VALUES(?, ?, 'LIABILITY', ?, 'THB', 1, ?)`,
        )
        .bind(p.accountId, `Driver Payable (${p.driverId})`, p.driverId, createdAt),
    ),
    database
      .prepare(
        `INSERT INTO ledger_transactions(id, idempotency_key, booking_id, tx_type, reference_id, description, metadata, created_by, created_at)
         VALUES(?, ?, ?, 'ADJUSTMENT', ?, ?, ?, ?, ?)`,
      )
      .bind(
        txId,
        input.idempotencyKey,
        input.bookingId ?? null,
        input.referenceId ?? null,
        input.description.trim(),
        input.metadata ? JSON.stringify(input.metadata) : null,
        input.createdBy,
        createdAt,
      ),
    ...input.entries.map((entry) =>
      database
        .prepare(
          `INSERT INTO ledger_entries(id, transaction_id, account_id, amount_satang, created_at)
           VALUES(?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), txId, entry.accountId, entry.amountSatang, createdAt),
    ),
  ];

  await database.batch(stmts);

  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.createdBy,
      action: "ledger.adjustment.recorded",
      entityType: "ledger_transaction",
      entityId: txId,
      after: {
        bookingId: input.bookingId ?? null,
        description: input.description.trim(),
        entryCount: input.entries.length,
        entries: input.entries,
      },
      ipHash: input.ipHash ?? null,
      now: createdAt,
    },
    database,
  );

  return { ok: true, transactionId: txId, duplicate: false, entries: input.entries };
}

export type CreateDriverPayoutBatchInput = {
  batchId?: string;
  driverId: string;
  items: Array<{ bookingId: string; amountSatang: number }>;
  whtBps?: number;
  bankCode?: string;
  bankAccountNo?: string;
  bankAccountName?: string;
  createdBy: string;
  ipHash?: string | null;
  now?: string;
};

export async function createDriverPayoutBatch(
  input: CreateDriverPayoutBatchInput,
  database: SecurityDatabase = defaultDb(),
): Promise<
  LedgerServiceResult<{
    payoutId: string;
    batchId: string;
    driverId: string;
    grossAmountSatang: number;
    whtAmountSatang: number;
    netAmountSatang: number;
    status: "PENDING";
    itemCount: number;
  }>
> {
  await ensureDoubleEntryLedgerSchema(database);

  if (!input.items.length) {
    return { ok: false, code: "EMPTY_ITEMS", message: "At least one booking item is required.", status: 400 };
  }

  const seenBookings = new Set<string>();
  let grossAmountSatang = 0;
  for (const item of input.items) {
    if (!item.bookingId.trim()) {
      return { ok: false, code: "INVALID_BOOKING_ID", message: "Every payout item requires a bookingId.", status: 400 };
    }
    if (seenBookings.has(item.bookingId)) {
      return { ok: false, code: "DUPLICATE_BOOKING_IN_BATCH", message: `Duplicate bookingId ${item.bookingId} in request.`, status: 400 };
    }
    if (!Number.isSafeInteger(item.amountSatang) || item.amountSatang <= 0) {
      return { ok: false, code: "INVALID_AMOUNT_SATANG", message: "Every item amountSatang must be a positive integer.", status: 400 };
    }
    seenBookings.add(item.bookingId);
    grossAmountSatang += item.amountSatang;
  }

  const whtBps = input.whtBps ?? 0;
  const whtAmountSatang = computeWhtSatang(grossAmountSatang, whtBps);
  const netAmountSatang = grossAmountSatang - whtAmountSatang;

  const driver = await database
    .prepare("SELECT id, full_name, bank_code, bank_account_number, bank_account_name FROM drivers WHERE id = ?")
    .bind(input.driverId)
    .first<{
      id: string;
      full_name: string;
      bank_code: string;
      bank_account_number: string;
      bank_account_name: string;
    }>();
  if (!driver) {
    return { ok: false, code: "DRIVER_NOT_FOUND", message: `Driver ${input.driverId} not found.`, status: 404 };
  }

  const bankCode = (input.bankCode?.trim() || driver.bank_code || "").toUpperCase();
  const bankAccountName = input.bankAccountName?.trim() || driver.bank_account_name || driver.full_name;
  const rawAccountNo = input.bankAccountNo?.trim()
    ? input.bankAccountNo.trim()
    : await openPii(driver.bank_account_number, PII_COLUMNS.driverAccount);

  if (!bankCode || !rawAccountNo || !bankAccountName) {
    return { ok: false, code: "MISSING_BANK_DETAILS", message: "Driver bank code, account number, and account name are required.", status: 400 };
  }

  // Verify driver has sufficient accrued payable balance minus already-queued payouts.
  const acctRow = await database
    .prepare("SELECT COALESCE(-SUM(amount_satang), 0) AS owed_satang FROM ledger_entries WHERE account_id = ?")
    .bind(driverAccountId(input.driverId))
    .first<{ owed_satang: number }>();
  const pendingRow = await database
    .prepare("SELECT COALESCE(SUM(gross_amount_satang), 0) AS pending_satang FROM driver_payouts WHERE driver_id = ? AND status IN ('PENDING','PROCESSING')")
    .bind(input.driverId)
    .first<{ pending_satang: number }>();

  const availablePayableSatang = Number(acctRow?.owed_satang ?? 0) - Number(pendingRow?.pending_satang ?? 0);
  if (grossAmountSatang > availablePayableSatang) {
    return {
      ok: false,
      code: "INSUFFICIENT_DRIVER_PAYABLE",
      message: `Requested payout ${grossAmountSatang} satang exceeds available payable balance (${availablePayableSatang} satang).`,
      status: 409,
    };
  }

  // Check none of the bookings are already in driver_payout_items.
  const placeholders = input.items.map(() => "?").join(",");
  const existingItems = await database
    .prepare(`SELECT booking_id FROM driver_payout_items WHERE booking_id IN (${placeholders})`)
    .bind(...input.items.map((i) => i.bookingId))
    .all<{ booking_id: string }>();
  if (existingItems.results.length > 0) {
    return {
      ok: false,
      code: "DUPLICATE_PAYOUT_ITEM",
      message: `Booking(s) already assigned to a payout: ${existingItems.results.map((r) => r.booking_id).join(", ")}`,
      status: 409,
    };
  }

  const sealedAccountNo = await sealPii(rawAccountNo, PII_COLUMNS.payoutAccount);
  const payoutId = crypto.randomUUID();
  const createdAt = input.now ?? new Date().toISOString();
  const batchId = input.batchId?.trim() || `PAYOUT-${createdAt.slice(0, 10).replace(/-/g, "")}-${payoutId.slice(0, 8).toUpperCase()}`;

  try {
    await database.batch([
      database
        .prepare(
          `INSERT INTO driver_payouts(id, batch_id, driver_id, ledger_transaction_id, gross_amount_satang, wht_amount_satang, net_amount_satang, status, bank_code, bank_account_no, bank_account_name, slip_url, paid_at, created_at)
           VALUES(?, ?, ?, NULL, ?, ?, ?, 'PENDING', ?, ?, ?, NULL, NULL, ?)`,
        )
        .bind(
          payoutId,
          batchId,
          input.driverId,
          grossAmountSatang,
          whtAmountSatang,
          netAmountSatang,
          bankCode,
          sealedAccountNo,
          bankAccountName,
          createdAt,
        ),
      ...input.items.map((item) =>
        database
          .prepare("INSERT INTO driver_payout_items(payout_id, booking_id, amount_satang) VALUES(?, ?, ?)")
          .bind(payoutId, item.bookingId, item.amountSatang),
      ),
    ]);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return {
        ok: false,
        code: "DUPLICATE_PAYOUT_ITEM",
        message: "One or more bookings are already included in another driver payout.",
        status: 409,
      };
    }
    throw error;
  }

  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.createdBy,
      action: "payout.batch.created",
      entityType: "driver_payout",
      entityId: payoutId,
      after: {
        batchId,
        driverId: input.driverId,
        grossAmountSatang,
        whtAmountSatang,
        netAmountSatang,
        whtBps,
        bankCode,
        itemCount: input.items.length,
        bookingIds: input.items.map((i) => i.bookingId),
      },
      ipHash: input.ipHash ?? null,
      now: createdAt,
    },
    database,
  );

  return {
    ok: true,
    payoutId,
    batchId,
    driverId: input.driverId,
    grossAmountSatang,
    whtAmountSatang,
    netAmountSatang,
    status: "PENDING",
    itemCount: input.items.length,
  };
}

export type MarkPayoutPaidInput = {
  payoutId: string;
  slipUrl?: string | null;
  referenceId?: string | null;
  createdBy: string;
  ipHash?: string | null;
  now?: string;
};

export async function markPayoutPaid(
  input: MarkPayoutPaidInput,
  database: SecurityDatabase = defaultDb(),
): Promise<
  LedgerServiceResult<{
    payoutId: string;
    batchId: string;
    ledgerTransactionId: string;
    grossAmountSatang: number;
    whtAmountSatang: number;
    netAmountSatang: number;
    status: "PAID";
    paidAt: string;
  }>
> {
  await ensureDoubleEntryLedgerSchema(database);

  const payout = await database
    .prepare(
      `SELECT id, batch_id, driver_id, ledger_transaction_id, gross_amount_satang, wht_amount_satang, net_amount_satang, status
       FROM driver_payouts WHERE id = ?`,
    )
    .bind(input.payoutId)
    .first<{
      id: string;
      batch_id: string;
      driver_id: string;
      ledger_transaction_id: string | null;
      gross_amount_satang: number;
      wht_amount_satang: number;
      net_amount_satang: number;
      status: string;
    }>();

  if (!payout) {
    return { ok: false, code: "NOT_FOUND", message: `Driver payout ${input.payoutId} not found.`, status: 404 };
  }
  if (payout.status === "PAID") {
    return { ok: false, code: "ALREADY_PAID", message: `Driver payout ${input.payoutId} is already PAID.`, status: 409 };
  }
  if (payout.status !== "PENDING" && payout.status !== "PROCESSING") {
    return { ok: false, code: "INVALID_STATUS", message: `Cannot mark payout with status ${payout.status} as PAID.`, status: 409 };
  }

  const entries: LedgerEntryInput[] = [
    { accountId: driverAccountId(payout.driver_id), amountSatang: payout.gross_amount_satang },
  ];
  if (payout.wht_amount_satang > 0) {
    entries.push({ accountId: SYSTEM_ACCOUNTS.WHT_PAYABLE, amountSatang: -payout.wht_amount_satang });
  }
  if (payout.net_amount_satang > 0) {
    entries.push({ accountId: SYSTEM_ACCOUNTS.COMPANY_BANK, amountSatang: -payout.net_amount_satang });
  }
  assertBalancedEntries(entries);

  const txId = crypto.randomUUID();
  const paidAt = input.now ?? new Date().toISOString();
  const idempotencyKey = `driver_payout:${payout.id}`;

  try {
    const results = await database.batch([
      database
        .prepare(
          `INSERT OR IGNORE INTO ledger_accounts(id, name, account_type, owner_id, currency, is_active, created_at)
           VALUES(?, ?, 'LIABILITY', ?, 'THB', 1, ?)`,
        )
        .bind(driverAccountId(payout.driver_id), `Driver Payable (${payout.driver_id})`, payout.driver_id, paidAt),
      database
        .prepare(
          `INSERT INTO ledger_transactions(id, idempotency_key, booking_id, tx_type, reference_id, description, metadata, created_by, created_at)
           VALUES(?, ?, NULL, 'DRIVER_PAYOUT', ?, ?, ?, ?, ?)`,
        )
        .bind(
          txId,
          idempotencyKey,
          input.referenceId ?? payout.batch_id,
          `Driver payout ${payout.batch_id} for ${payout.driver_id}`,
          JSON.stringify({ payoutId: payout.id, batchId: payout.batch_id, driverId: payout.driver_id }),
          input.createdBy,
          paidAt,
        ),
      ...entries.map((entry) =>
        database
          .prepare(
            `INSERT INTO ledger_entries(id, transaction_id, account_id, amount_satang, created_at)
             VALUES(?, ?, ?, ?, ?)`,
          )
          .bind(crypto.randomUUID(), txId, entry.accountId, entry.amountSatang, paidAt),
      ),
      database
        .prepare(
          `UPDATE driver_payouts
           SET status = 'PAID', ledger_transaction_id = ?, slip_url = COALESCE(?, slip_url), paid_at = ?
           WHERE id = ? AND status IN ('PENDING','PROCESSING')`,
        )
        .bind(txId, input.slipUrl ?? null, paidAt, payout.id),
    ]);

    const updateResult = results[results.length - 1];
    if (!updateResult || updateResult.meta.changes !== 1) {
      return { ok: false, code: "ALREADY_PAID", message: `Driver payout ${payout.id} was already updated.`, status: 409 };
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return { ok: false, code: "ALREADY_PAID", message: `Driver payout ${payout.id} is already PAID.`, status: 409 };
    }
    throw error;
  }

  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.createdBy,
      action: "payout.marked_paid",
      entityType: "driver_payout",
      entityId: payout.id,
      before: { status: payout.status },
      after: {
        status: "PAID",
        batchId: payout.batch_id,
        driverId: payout.driver_id,
        ledgerTransactionId: txId,
        grossAmountSatang: payout.gross_amount_satang,
        whtAmountSatang: payout.wht_amount_satang,
        netAmountSatang: payout.net_amount_satang,
        paidAt,
      },
      ipHash: input.ipHash ?? null,
      now: paidAt,
    },
    database,
  );

  return {
    ok: true,
    payoutId: payout.id,
    batchId: payout.batch_id,
    ledgerTransactionId: txId,
    grossAmountSatang: payout.gross_amount_satang,
    whtAmountSatang: payout.wht_amount_satang,
    netAmountSatang: payout.net_amount_satang,
    status: "PAID",
    paidAt,
  };
}

export async function exportPayoutBatchCsv(
  input: {
    batchId: string;
    bank: SupportedExportBank;
    actorId: string;
    actorRole: string;
    ipHash?: string | null;
    utf8Bom?: boolean;
    provider?: PayoutProvider;
  },
  database: SecurityDatabase = defaultDb(),
): Promise<LedgerServiceResult<PayoutExportResult>> {
  await ensureDoubleEntryLedgerSchema(database);

  const { results: payouts } = await database
    .prepare(
      `SELECT id, batch_id, driver_id, gross_amount_satang, wht_amount_satang, net_amount_satang,
              status, bank_code, bank_account_no, bank_account_name, paid_at, created_at
       FROM driver_payouts
       WHERE batch_id = ? AND status IN ('PENDING','PROCESSING','PAID')
       ORDER BY created_at ASC, id ASC`,
    )
    .bind(input.batchId)
    .all<StoredDriverPayoutRow>();

  if (!payouts.length) {
    return { ok: false, code: "BATCH_NOT_FOUND", message: `No exportable payouts found for batch ${input.batchId}.`, status: 404 };
  }

  const provider = input.provider ?? defaultPayoutProvider;
  const exported = await provider.exportBatch({
    batchId: input.batchId,
    bank: input.bank,
    payouts,
    utf8Bom: input.utf8Bom,
  });

  await writeAuditLog(
    {
      actorType: "owner",
      actorId: input.actorId,
      action: "payout.batch.exported",
      entityType: "driver_payout_batch",
      entityId: input.batchId,
      metadata: {
        actorRole: input.actorRole,
        bank: input.bank,
        provider: provider.name,
        rowCount: exported.rowCount,
        totalGrossSatang: exported.totalGrossSatang,
        totalWhtSatang: exported.totalWhtSatang,
        totalNetSatang: exported.totalNetSatang,
        payoutIds: payouts.map((p) => p.id),
      },
      ipHash: input.ipHash ?? null,
    },
    database,
  );

  return { ok: true, ...exported };
}

export type DriverPayableSummaryRow = {
  driverId: string;
  accountId: string;
  driverName: string;
  bankCode: string;
  owedSatang: number;
  pendingPayoutSatang: number;
  availableToPayoutSatang: number;
};

export async function getDriverPayablesSummary(database: SecurityDatabase = defaultDb()): Promise<{
  currency: "THB";
  totalOwedSatang: number;
  totalPendingPayoutSatang: number;
  totalAvailableSatang: number;
  drivers: DriverPayableSummaryRow[];
}> {
  await ensureDoubleEntryLedgerSchema(database);

  const [ledgerRows, pendingRows] = await Promise.all([
    database
      .prepare(
        `SELECT a.id AS account_id,
                a.owner_id AS driver_id,
                COALESCE(d.full_name, a.name) AS driver_name,
                COALESCE(d.bank_code, '') AS bank_code,
                COALESCE(-SUM(e.amount_satang), 0) AS owed_satang
         FROM ledger_accounts a
         LEFT JOIN ledger_entries e ON e.account_id = a.id
         LEFT JOIN drivers d ON d.id = a.owner_id
         WHERE a.account_type = 'LIABILITY' AND a.id LIKE 'driver:%'
         GROUP BY a.id
         ORDER BY owed_satang DESC, a.id ASC`,
      )
      .all<{
        account_id: string;
        driver_id: string | null;
        driver_name: string;
        bank_code: string;
        owed_satang: number;
      }>(),
    database
      .prepare(
        `SELECT driver_id, COALESCE(SUM(gross_amount_satang), 0) AS pending_satang
         FROM driver_payouts
         WHERE status IN ('PENDING','PROCESSING')
         GROUP BY driver_id`,
      )
      .all<{ driver_id: string; pending_satang: number }>(),
  ]);

  const pendingByDriver = new Map(pendingRows.results.map((r) => [r.driver_id, Number(r.pending_satang ?? 0)]));

  const drivers: DriverPayableSummaryRow[] = ledgerRows.results.map((r) => {
    const driverId = r.driver_id ?? r.account_id.slice("driver:".length);
    const owedSatang = Number(r.owed_satang ?? 0);
    const pendingPayoutSatang = pendingByDriver.get(driverId) ?? 0;
    return {
      driverId,
      accountId: r.account_id,
      driverName: r.driver_name,
      bankCode: r.bank_code,
      owedSatang,
      pendingPayoutSatang,
      availableToPayoutSatang: owedSatang - pendingPayoutSatang,
    };
  });

  return {
    currency: "THB",
    totalOwedSatang: drivers.reduce((s, d) => s + d.owedSatang, 0),
    totalPendingPayoutSatang: drivers.reduce((s, d) => s + d.pendingPayoutSatang, 0),
    totalAvailableSatang: drivers.reduce((s, d) => s + d.availableToPayoutSatang, 0),
    drivers,
  };
}

export async function getProfitSummary(
  range: { from?: string | null; to?: string | null } = {},
  database: SecurityDatabase = defaultDb(),
): Promise<{
  currency: "THB";
  period: { from: string | null; to: string | null };
  revenueSatang: number;
  gatewayFeeSatang: number;
  promoExpenseSatang: number;
  netProfitSatang: number;
  clearingBalancesSatang: {
    stripe: number;
    payso: number;
    companyBank: number;
  };
  liabilitiesSatang: {
    whtPayable: number;
    driverPayables: number;
  };
  transactionCount: number;
}> {
  await ensureDoubleEntryLedgerSchema(database);

  const where: string[] = [];
  const params: unknown[] = [];
  if (range.from) {
    where.push("t.created_at >= ?");
    params.push(range.from);
  }
  if (range.to) {
    where.push("t.created_at <= ?");
    params.push(range.to);
  }
  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const [byAccount, txCountRow] = await Promise.all([
    database
      .prepare(
        `SELECT e.account_id, COALESCE(SUM(e.amount_satang), 0) AS balance_satang
         FROM ledger_entries e
         JOIN ledger_transactions t ON t.id = e.transaction_id
         ${whereClause}
         GROUP BY e.account_id`,
      )
      .bind(...params)
      .all<{ account_id: string; balance_satang: number }>(),
    database
      .prepare(`SELECT COUNT(*) AS cnt FROM ledger_transactions t ${whereClause}`)
      .bind(...params)
      .first<{ cnt: number }>(),
  ]);

  const map = new Map(byAccount.results.map((r) => [r.account_id, Number(r.balance_satang ?? 0)]));
  const sumOf = (id: string) => map.get(id) ?? 0;

  let driverPayables = 0;
  for (const [accountId, bal] of map.entries()) {
    if (accountId.startsWith("driver:")) {
      driverPayables += -bal;
    }
  }

  const revenueSatang = -sumOf(SYSTEM_ACCOUNTS.REVENUE);
  const gatewayFeeSatang = sumOf(SYSTEM_ACCOUNTS.GATEWAY_FEE);
  const promoExpenseSatang = sumOf(SYSTEM_ACCOUNTS.PROMO_EXPENSE);

  return {
    currency: "THB",
    period: { from: range.from ?? null, to: range.to ?? null },
    revenueSatang,
    gatewayFeeSatang,
    promoExpenseSatang,
    netProfitSatang: revenueSatang - gatewayFeeSatang - promoExpenseSatang,
    clearingBalancesSatang: {
      stripe: sumOf(SYSTEM_ACCOUNTS.STRIPE_CLEARING),
      payso: sumOf(SYSTEM_ACCOUNTS.PAYSO_CLEARING),
      companyBank: sumOf(SYSTEM_ACCOUNTS.COMPANY_BANK),
    },
    liabilitiesSatang: {
      whtPayable: -sumOf(SYSTEM_ACCOUNTS.WHT_PAYABLE),
      driverPayables,
    },
    transactionCount: Number(txCountRow?.cnt ?? 0),
  };
}
