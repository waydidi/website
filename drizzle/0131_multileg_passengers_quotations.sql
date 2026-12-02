CREATE TABLE IF NOT EXISTS booking_legs (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL REFERENCES bookings(reference),
  leg_index INTEGER NOT NULL CHECK(leg_index >= 1 AND leg_index <= 30),
  leg_type TEXT NOT NULL CHECK(leg_type IN ('transfer','return','hourly','tour_day','multi_stop')),
  service_date TEXT NOT NULL,
  service_time TEXT NOT NULL,
  pickup_label TEXT NOT NULL,
  pickup_place_id TEXT,
  pickup_lat REAL,
  pickup_lng REAL,
  dropoff_label TEXT NOT NULL,
  dropoff_place_id TEXT,
  dropoff_lat REAL,
  dropoff_lng REAL,
  route_polyline TEXT,
  distance_meters INTEGER,
  duration_seconds INTEGER,
  vehicle_class TEXT NOT NULL,
  assigned_supplier_id TEXT,
  assigned_driver_id TEXT,
  assigned_vehicle_id TEXT,
  customer_price_minor INTEGER NOT NULL CHECK(customer_price_minor >= 0),
  cost_approval_status TEXT NOT NULL DEFAULT 'unapproved' CHECK(cost_approval_status IN ('unapproved','pending','approved','rejected','superseded')),
  supplier_acceptance_status TEXT NOT NULL DEFAULT 'unassigned' CHECK(supplier_acceptance_status IN ('unassigned','offered','accepted','rejected','cancelled')),
  operational_status TEXT NOT NULL DEFAULT 'scheduled' CHECK(operational_status IN ('scheduled','going_to_standby','standby','passenger_verified','trip_started','completed','cancelled','no_show')),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(booking_reference, leg_index)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_booking_legs_reference ON booking_legs(booking_reference, leg_index);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_booking_legs_date ON booking_legs(service_date, service_time);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS booking_passengers (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL REFERENCES bookings(reference),
  booking_leg_id TEXT REFERENCES booking_legs(id),
  full_name TEXT NOT NULL,
  phone TEXT,
  nationality TEXT,
  is_lead INTEGER NOT NULL DEFAULT 0,
  child_seat_type TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_booking_passengers_ref ON booking_passengers(booking_reference);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS supplier_contracts (
  id TEXT PRIMARY KEY,
  supplier_id TEXT,
  agency_id TEXT,
  contract_type TEXT NOT NULL CHECK(contract_type IN ('supplier_cost','agency_rate')),
  name TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  currency TEXT NOT NULL DEFAULT 'THB',
  rate_card_json TEXT NOT NULL,
  terms_json TEXT NOT NULL DEFAULT '{}',
  document_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','expired')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_supplier_contracts_agency ON supplier_contracts(agency_id, contract_type, status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_supplier_contracts_supplier ON supplier_contracts(supplier_id, contract_type, status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS quotations (
  id TEXT PRIMARY KEY,
  quote_number TEXT NOT NULL UNIQUE,
  customer_id TEXT,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT,
  agency_id TEXT,
  contract_id TEXT REFERENCES supplier_contracts(id),
  title TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'THB',
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','sent','accepted','converted','expired','rejected')),
  token_hash TEXT UNIQUE,
  expires_at TEXT NOT NULL,
  selected_option_id TEXT,
  converted_booking_reference TEXT,
  notes TEXT,
  created_by TEXT NOT NULL,
  approved_by_owner_id TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_quotations_status ON quotations(status, created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS quotation_versions (
  id TEXT PRIMARY KEY,
  quotation_id TEXT NOT NULL REFERENCES quotations(id),
  version INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(quotation_id, version)
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_quotation_versions_no_update BEFORE UPDATE ON quotation_versions BEGIN
  SELECT RAISE(ABORT, 'quotation_versions is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_quotation_versions_no_delete BEFORE DELETE ON quotation_versions BEGIN
  SELECT RAISE(ABORT, 'quotation_versions is immutable');
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS quotation_options (
  id TEXT PRIMARY KEY,
  quotation_id TEXT NOT NULL REFERENCES quotations(id),
  vehicle_class TEXT NOT NULL,
  label TEXT NOT NULL,
  price_minor INTEGER NOT NULL CHECK(price_minor >= 0),
  discount_minor INTEGER NOT NULL DEFAULT 0 CHECK(discount_minor >= 0),
  additional_charges_minor INTEGER NOT NULL DEFAULT 0 CHECK(additional_charges_minor >= 0),
  total_minor INTEGER NOT NULL CHECK(total_minor >= 0),
  inclusions_json TEXT NOT NULL DEFAULT '[]',
  recommended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_quotation_options_qid ON quotation_options(quotation_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS quotation_legs (
  id TEXT PRIMARY KEY,
  quotation_id TEXT NOT NULL REFERENCES quotations(id),
  leg_index INTEGER NOT NULL CHECK(leg_index >= 1 AND leg_index <= 30),
  leg_type TEXT NOT NULL CHECK(leg_type IN ('transfer','return','hourly','tour_day','multi_stop')),
  service_date TEXT NOT NULL,
  service_time TEXT NOT NULL,
  pickup_label TEXT NOT NULL,
  dropoff_label TEXT NOT NULL,
  passengers INTEGER NOT NULL DEFAULT 2,
  luggage INTEGER NOT NULL DEFAULT 2,
  notes TEXT,
  UNIQUE(quotation_id, leg_index)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#FF8A05',
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS crm_contact_tags (
  contact_id TEXT NOT NULL,
  tag_id TEXT NOT NULL REFERENCES crm_tags(id),
  created_at TEXT NOT NULL,
  PRIMARY KEY(contact_id, tag_id)
);
