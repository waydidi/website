-- /add_trip v2: single-use Telegram price/missing-rate prompts and email-itinerary dedupe/rate-limit log.
CREATE TABLE IF NOT EXISTS telegram_trip_prompts (
  telegram_message_id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('draft_price','missing_rate')),
  target_id TEXT NOT NULL,
  expected_version TEXT NOT NULL,
  telegram_user_id TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_telegram_trip_prompts_created ON telegram_trip_prompts(created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS telegram_trip_emails (
  trip_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  recipient_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('sending','sent','failed')),
  sent_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (trip_id, version)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_telegram_trip_emails_created ON telegram_trip_emails(created_at);
