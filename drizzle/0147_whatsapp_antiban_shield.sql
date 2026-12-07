-- Wave 1 Meta Anti-Ban Shield: opt-out state, pause reasons, recipient guards, circuit breaker & extended delivery statuses.
ALTER TABLE website_conversations ADD COLUMN whatsapp_opted_out INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE website_conversations ADD COLUMN whatsapp_opted_out_at TEXT;
--> statement-breakpoint
ALTER TABLE website_conversations ADD COLUMN bot_pause_reason TEXT;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS whatsapp_recipient_guards (
  channel_user_id TEXT PRIMARY KEY,
  opted_out INTEGER NOT NULL DEFAULT 0,
  opted_out_at TEXT,
  undeliverable INTEGER NOT NULL DEFAULT 0,
  undeliverable_at TEXT,
  marketing_cooldown_until TEXT,
  pair_cooldown_until TEXT,
  last_error_code TEXT,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS whatsapp_circuit_state (
  key TEXT PRIMARY KEY,
  tripped_until TEXT,
  error_count INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT,
  last_error_code TEXT,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS channel_delivery_status_v2 (
  channel_message_id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('sent','delivered','read','failed','outside_window','suppressed_opt_out','suppressed_circuit_breaker')),
  error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
INSERT OR IGNORE INTO channel_delivery_status_v2 (channel_message_id, channel, status, error_code, created_at, updated_at)
SELECT channel_message_id, channel, status, error_code, created_at, updated_at FROM channel_delivery_status;
--> statement-breakpoint
DROP TABLE channel_delivery_status;
--> statement-breakpoint
ALTER TABLE channel_delivery_status_v2 RENAME TO channel_delivery_status;
