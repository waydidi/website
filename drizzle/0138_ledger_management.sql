-- V2 Milestone 1: Append-only double-entry ledger & Thai corporate bulk driver payouts.
-- Additive migration: coexists cleanly with 0134_finance_ledger.sql without altering existing tables.

CREATE TABLE IF NOT EXISTS ledger_accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK(account_type IN ('ASSET','LIABILITY','REVENUE','EXPENSE')),
  owner_id TEXT,
  currency TEXT NOT NULL DEFAULT 'THB',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
INSERT OR IGNORE INTO ledger_accounts (id, name, account_type, owner_id, currency, is_active, created_at) VALUES
  ('sys:stripe_clearing', 'Stripe Clearing', 'ASSET', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
  ('sys:payso_clearing', 'Payso Clearing', 'ASSET', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
  ('sys:company_bank', 'Waydidi Company Bank', 'ASSET', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
  ('sys:revenue', 'Platform Transfer & Tour Revenue', 'REVENUE', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
  ('sys:gateway_fee', 'Payment Gateway Fee Expense', 'EXPENSE', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
  ('sys:promo_expense', 'Promotional Discount Expense', 'EXPENSE', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z'),
  ('sys:wht_payable', 'Withholding Tax Payable', 'LIABILITY', NULL, 'THB', 1, '2026-01-01T00:00:00.000Z');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ledger_transactions (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  booking_id TEXT,
  tx_type TEXT NOT NULL CHECK(tx_type IN ('BOOKING_PAYMENT','REFUND_FULL','REFUND_PARTIAL','DRIVER_PAYOUT','ADJUSTMENT')),
  reference_id TEXT,
  description TEXT NOT NULL,
  metadata TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_ledger_tx_booking ON ledger_transactions(booking_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_ledger_tx_type ON ledger_transactions(tx_type, created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS ledger_entries (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id),
  account_id TEXT NOT NULL REFERENCES ledger_accounts(id),
  amount_satang INTEGER NOT NULL CHECK(amount_satang <> 0),
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_ledger_entries_account ON ledger_entries(account_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_ledger_entries_tx ON ledger_entries(transaction_id);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_ledger_entries_no_update
BEFORE UPDATE ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger_entries_immutable');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_ledger_entries_no_delete
BEFORE DELETE ON ledger_entries
BEGIN
  SELECT RAISE(ABORT, 'ledger_entries_immutable');
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS driver_payouts (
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
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_driver_payouts_batch ON driver_payouts(batch_id, status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_driver_payouts_driver ON driver_payouts(driver_id, status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS driver_payout_items (
  payout_id TEXT NOT NULL REFERENCES driver_payouts(id),
  booking_id TEXT NOT NULL UNIQUE,
  amount_satang INTEGER NOT NULL CHECK(amount_satang > 0),
  PRIMARY KEY (payout_id, booking_id)
);
