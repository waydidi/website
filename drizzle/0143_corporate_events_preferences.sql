CREATE TABLE IF NOT EXISTS corporate_accounts (
  id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  tax_id TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  monthly_rides_estimate TEXT NOT NULL,
  billing_cycle TEXT NOT NULL DEFAULT 'monthly_net_30' CHECK(billing_cycle IN ('monthly_net_30','monthly_net_15','biweekly','per_ride_card')),
  status TEXT NOT NULL DEFAULT 'pending_review' CHECK(status IN ('pending_review','approved','active','paused','declined')),
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_corporate_accounts_status_created
  ON corporate_accounts(status, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_corporate_accounts_tax_id
  ON corporate_accounts(tax_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_corporate_accounts_email
  ON corporate_accounts(contact_email);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS event_fleet_inquiries (
  id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('conference','roadshow','wedding','diplomatic','other')),
  venue_city TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  vehicle_count INTEGER NOT NULL CHECK(vehicle_count >= 1 AND vehicle_count <= 200),
  vehicle_mix_json TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  manifest_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','quoting','confirmed','completed','cancelled')),
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_event_fleet_inquiries_status_start
  ON event_fleet_inquiries(status, start_date);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_event_fleet_inquiries_type_created
  ON event_fleet_inquiries(event_type, created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS booking_chauffeur_meta (
  booking_reference TEXT PRIMARY KEY,
  booked_for_other INTEGER NOT NULL DEFAULT 0 CHECK(booked_for_other IN (0, 1)),
  passenger_name TEXT,
  passenger_phone TEXT,
  hide_price_from_passenger INTEGER NOT NULL DEFAULT 0 CHECK(hide_price_from_passenger IN (0, 1)),
  cost_center_code TEXT,
  preferences_json TEXT NOT NULL DEFAULT '{}',
  preferences_thai_summary TEXT NOT NULL DEFAULT '',
  ev_hybrid_preferred INTEGER NOT NULL DEFAULT 0 CHECK(ev_hybrid_preferred IN (0, 1)),
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_booking_chauffeur_meta_cost_center
  ON booking_chauffeur_meta(cost_center_code);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_booking_chauffeur_meta_ev_hybrid
  ON booking_chauffeur_meta(ev_hybrid_preferred, created_at DESC);
