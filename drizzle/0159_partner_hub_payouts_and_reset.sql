-- Partner Hub Completion: Admin payout settlement linkage (`partner_bookings.payout_id`)
-- and self-service single-use password reset tokens (`partner_password_resets`).

ALTER TABLE partner_bookings ADD COLUMN payout_id TEXT;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_partner_bookings_payout ON partner_bookings(payout_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS partner_password_resets (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL REFERENCES partner_profiles(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  requested_ip_hash TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_partner_password_resets_partner
  ON partner_password_resets(partner_id, created_at DESC);
