-- V2 Milestone 2: LINE LIFF Driver Binding, 30-Minute Sequential Waterfall Dispatch,
-- Urgent Multicast & Idempotent Telegram Ops Escalation.
-- Additive migration: coexists cleanly with 0133_line_driver_dispatch.sql and existing drivers/bookings tables.

CREATE TABLE IF NOT EXISTS driver_line_bindings (
  driver_id TEXT PRIMARY KEY NOT NULL REFERENCES drivers(id),
  line_user_id TEXT NOT NULL UNIQUE,
  phone_e164 TEXT NOT NULL,
  display_name TEXT,
  driver_score REAL NOT NULL DEFAULT 100.0 CHECK(driver_score >= 0.0),
  verified_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_driver_line_bindings_score ON driver_line_bindings(driver_score DESC, verified_at ASC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dispatch_waterfalls (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL REFERENCES bookings(reference),
  driver_id TEXT NOT NULL REFERENCES drivers(id),
  line_user_id TEXT NOT NULL,
  rank_order INTEGER NOT NULL CHECK(rank_order >= 1),
  offer_mode TEXT NOT NULL DEFAULT 'WATERFALL' CHECK(offer_mode IN ('WATERFALL','URGENT_MULTICAST')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACCEPTED','DECLINED','EXPIRED','SUPERSEDED','URGENT_MULTICAST')),
  payout_amount_satang INTEGER NOT NULL CHECK(payout_amount_satang >= 0),
  vehicle_class TEXT NOT NULL,
  service_area TEXT,
  offer_expires_at TEXT NOT NULL,
  notified_at TEXT,
  responded_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(booking_reference, driver_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_dispatch_waterfalls_status_exp ON dispatch_waterfalls(status, offer_expires_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_dispatch_waterfalls_booking ON dispatch_waterfalls(booking_reference, rank_order);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS uidx_dispatch_waterfalls_accepted_booking ON dispatch_waterfalls(booking_reference) WHERE status = 'ACCEPTED';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS dispatch_escalations (
  booking_reference TEXT PRIMARY KEY NOT NULL REFERENCES bookings(reference),
  reason TEXT NOT NULL,
  multicast_driver_count INTEGER NOT NULL DEFAULT 0,
  multicast_sent_at TEXT,
  telegram_alert_sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS line_webhook_events (
  webhook_event_id TEXT PRIMARY KEY,
  source_type TEXT,
  received_at TEXT NOT NULL
);
