CREATE TABLE IF NOT EXISTS line_driver_groups (
  id TEXT PRIMARY KEY,
  line_group_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  region TEXT NOT NULL DEFAULT 'all',
  supplier_id TEXT REFERENCES transport_suppliers(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS line_driver_identities (
  id TEXT PRIMARY KEY,
  line_user_id TEXT NOT NULL UNIQUE,
  driver_id TEXT NOT NULL,
  display_name TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  linked_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_line_driver_identities_driver ON line_driver_identities(driver_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS line_job_offers (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL REFERENCES bookings(reference),
  booking_leg_id TEXT NOT NULL REFERENCES booking_legs(id),
  cost_approval_id TEXT NOT NULL REFERENCES supplier_cost_approvals(id),
  line_group_id TEXT NOT NULL,
  offer_round INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK(status IN ('open','accepted','expired','cancelled')),
  approved_cost_minor INTEGER NOT NULL CHECK(approved_cost_minor >= 0),
  timeout_minutes INTEGER NOT NULL DEFAULT 120 CHECK(timeout_minutes >= 5 AND timeout_minutes <= 1440),
  expires_at TEXT NOT NULL,
  accepted_by_line_user_id TEXT,
  accepted_driver_id TEXT,
  accepted_at TEXT,
  line_message_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS uidx_line_job_offers_accepted_leg ON line_job_offers(booking_leg_id) WHERE status = 'accepted';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_line_job_offers_status ON line_job_offers(status, expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS line_job_offer_events (
  id TEXT PRIMARY KEY,
  offer_id TEXT NOT NULL REFERENCES line_job_offers(id),
  line_user_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('accept_attempt','accepted','rejected','expired','cancelled','reassigned')),
  reason TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_line_job_offer_events_no_update BEFORE UPDATE ON line_job_offer_events BEGIN
  SELECT RAISE(ABORT, 'line_job_offer_events is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_line_job_offer_events_no_delete BEFORE DELETE ON line_job_offer_events BEGIN
  SELECT RAISE(ABORT, 'line_job_offer_events is append-only');
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS line_webhook_events (
  webhook_event_id TEXT PRIMARY KEY,
  source_type TEXT,
  received_at TEXT NOT NULL
);
