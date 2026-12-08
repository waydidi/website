-- Wave 3 Affiliate Program P2 Growth Multipliers:
-- Auto-apply link discounts, S2S postback webhooks + delivery audit logs,
-- and Partner Hub ?ref= click + SubID click tracking for conversion analytics.

ALTER TABLE affiliates ADD COLUMN auto_apply_discount INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE affiliates ADD COLUMN postback_url TEXT;
--> statement-breakpoint
ALTER TABLE affiliates ADD COLUMN postback_secret_enc TEXT;
--> statement-breakpoint
ALTER TABLE affiliates ADD COLUMN postback_secret_last4 TEXT;
--> statement-breakpoint
ALTER TABLE partner_profiles ADD COLUMN auto_apply_discount INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS affiliate_postback_deliveries (
  id TEXT PRIMARY KEY,
  affiliate_id TEXT NOT NULL,
  event TEXT NOT NULL,
  booking_reference TEXT,
  url TEXT NOT NULL,
  status_code INTEGER,
  ok INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  duration_ms INTEGER,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_affiliate_postback_deliveries_aff ON affiliate_postback_deliveries(affiliate_id, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS partner_hub_clicks (
  partner_id TEXT NOT NULL,
  day TEXT NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (partner_id, day)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS partner_hub_subid_clicks (
  partner_id TEXT NOT NULL,
  day TEXT NOT NULL,
  sub_id TEXT NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (partner_id, day, sub_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_partner_hub_subid_clicks_p ON partner_hub_subid_clicks(partner_id, day);
