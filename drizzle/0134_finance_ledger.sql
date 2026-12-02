CREATE TABLE IF NOT EXISTS payment_schedules (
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
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_payment_schedules_ref ON payment_schedules(booking_reference, status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  booking_reference TEXT REFERENCES bookings(reference),
  booking_leg_id TEXT REFERENCES booking_legs(id),
  supplier_id TEXT REFERENCES transport_suppliers(id),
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
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_expenses_status ON expenses(status, incurred_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS payouts (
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
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_payouts_status ON payouts(status, created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS payout_items (
  id TEXT PRIMARY KEY,
  payout_id TEXT NOT NULL REFERENCES payouts(id),
  source_type TEXT NOT NULL CHECK(source_type IN ('cost_approval','expense','commission')),
  source_id TEXT NOT NULL,
  booking_reference TEXT,
  booking_leg_id TEXT,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  UNIQUE(source_type, source_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS financial_ledger_entries (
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
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_ledger_occurred ON financial_ledger_entries(occurred_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_ledger_booking ON financial_ledger_entries(booking_reference, occurred_at DESC);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_ledger_no_update BEFORE UPDATE ON financial_ledger_entries BEGIN
  SELECT RAISE(ABORT, 'financial_ledger_entries is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_ledger_no_delete BEFORE DELETE ON financial_ledger_entries BEGIN
  SELECT RAISE(ABORT, 'financial_ledger_entries is append-only');
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  doc_type TEXT NOT NULL,
  owner_type TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  booking_reference TEXT,
  r2_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK(byte_size >= 0),
  sha256 TEXT NOT NULL,
  immutable INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_documents_booking ON documents(booking_reference, doc_type);
