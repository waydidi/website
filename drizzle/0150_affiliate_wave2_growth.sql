-- Wave 2 Affiliate Program P1 Growth & Operations Upgrades:
-- SubID tracking, self-serve encrypted payout profiles, tier-upgrade notification dedupe,
-- and WhatsApp/Website Chat/CRM Quote attribution bridge.

CREATE TABLE IF NOT EXISTS partner_payout_profiles (
  owner_type TEXT NOT NULL CHECK (owner_type IN ('affiliate', 'partner_hub')),
  owner_id TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('promptpay', 'thai_bank', 'wise')),
  account_name TEXT NOT NULL,
  bank_name TEXT,
  account_number_enc TEXT NOT NULL,
  account_last4 TEXT NOT NULL,
  wht_entity_type TEXT NOT NULL DEFAULT 'thai_individual' CHECK (wht_entity_type IN ('thai_individual', 'thai_company', 'foreign_no_wht')),
  tax_id_enc TEXT,
  tax_id_last4 TEXT,
  min_payout_thb INTEGER NOT NULL DEFAULT 1000 CHECK (min_payout_thb >= 500 AND min_payout_thb <= 50000),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_type, owner_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS affiliate_subid_clicks (
  affiliate_id TEXT NOT NULL,
  day TEXT NOT NULL,
  sub_id TEXT NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (affiliate_id, day, sub_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_affiliate_subid_clicks_aff ON affiliate_subid_clicks(affiliate_id, day);
--> statement-breakpoint
ALTER TABLE booking_affiliates ADD COLUMN sub_id TEXT;
--> statement-breakpoint
ALTER TABLE partner_bookings ADD COLUMN sub_id TEXT;
--> statement-breakpoint
ALTER TABLE affiliates ADD COLUMN tier_notified TEXT;
--> statement-breakpoint
ALTER TABLE website_conversations ADD COLUMN ref_slug TEXT;
--> statement-breakpoint
ALTER TABLE website_conversations ADD COLUMN ref_sub_id TEXT;
--> statement-breakpoint
ALTER TABLE chat_payment_links ADD COLUMN ref_slug TEXT;
--> statement-breakpoint
ALTER TABLE chat_payment_links ADD COLUMN ref_sub_id TEXT;
--> statement-breakpoint
ALTER TABLE crm_quotes ADD COLUMN ref_slug TEXT;
--> statement-breakpoint
ALTER TABLE crm_quotes ADD COLUMN ref_sub_id TEXT;
