-- Wave 1 Affiliate Program hardening: refund/cancellation clawback adjustments,
-- dedicated developer inquiry leads (separated from affiliates), and payout linkage.
CREATE TABLE IF NOT EXISTS affiliate_adjustments (
  id TEXT PRIMARY KEY,
  affiliate_id TEXT NOT NULL,
  booking_reference TEXT,
  amount_thb INTEGER NOT NULL,
  reason TEXT NOT NULL,
  dedupe_key TEXT UNIQUE,
  settled_payout_id TEXT,
  settled_at TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_affiliate_adjustments_aff ON affiliate_adjustments(affiliate_id, settled_payout_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS developer_inquiries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  website TEXT,
  audience TEXT,
  pitch TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_developer_inquiries_created ON developer_inquiries(created_at DESC);
--> statement-breakpoint
ALTER TABLE booking_affiliates ADD COLUMN payout_id TEXT;
--> statement-breakpoint
ALTER TABLE partner_bookings ADD COLUMN original_commission_minor INTEGER;
