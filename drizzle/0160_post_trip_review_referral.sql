-- Auto Post-Trip Review & Referral Loop: additive sidecar table only (ZERO ALTER TABLE on core tables).

CREATE TABLE IF NOT EXISTS post_trip_followups (
  booking_reference TEXT PRIMARY KEY REFERENCES bookings(reference),
  id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
    'pending',
    'sending',
    'sent',
    'outcome_unknown',
    'failed_retryable',
    'failed',
    'skipped_reviewed',
    'skipped_ineligible'
  )),
  channel TEXT NOT NULL DEFAULT 'email' CHECK(channel IN ('email')),
  completed_at TEXT NOT NULL,
  eligible_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TEXT,
  next_retry_at TEXT,
  sent_at TEXT,
  last_error TEXT,
  referral_code TEXT,
  referral_kind TEXT CHECK(referral_kind IS NULL OR referral_kind IN ('member_friend', 'guest_share')),
  customer_id TEXT,
  owner_email_hash TEXT,
  owner_phone_last9 TEXT,
  referral_discount_thb INTEGER NOT NULL DEFAULT 100,
  referral_min_fare_thb INTEGER NOT NULL DEFAULT 500,
  referral_max_uses INTEGER NOT NULL DEFAULT 5,
  referral_expires_at TEXT,
  reviewed_at TEXT,
  review_id TEXT,
  review_rating INTEGER CHECK(review_rating IS NULL OR (review_rating >= 1 AND review_rating <= 5)),
  low_rating_alert_sent_at TEXT,
  triggered_by TEXT NOT NULL DEFAULT 'cron',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_post_trip_followups_status_eligible
  ON post_trip_followups(status, eligible_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_post_trip_followups_sent_at
  ON post_trip_followups(sent_at DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS uidx_post_trip_followups_guest_code
  ON post_trip_followups(referral_code)
  WHERE referral_kind = 'guest_share' AND referral_code IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_post_trip_followups_referral_code
  ON post_trip_followups(referral_code)
  WHERE referral_code IS NOT NULL;
