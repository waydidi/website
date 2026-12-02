CREATE TABLE IF NOT EXISTS transport_suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  legal_name TEXT,
  contact_name TEXT,
  phone TEXT,
  email TEXT,
  line_group_id TEXT,
  line_user_id TEXT,
  service_areas_json TEXT NOT NULL DEFAULT '[]',
  bank_code TEXT,
  bank_account_name TEXT,
  bank_account_number_enc TEXT,
  tax_id_enc TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','suspended')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_transport_suppliers_status ON transport_suppliers(status, name);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS vehicles (
  id TEXT PRIMARY KEY,
  supplier_id TEXT REFERENCES transport_suppliers(id),
  driver_id TEXT,
  vehicle_class TEXT NOT NULL,
  plate_number TEXT NOT NULL,
  plate_province TEXT,
  make TEXT,
  model TEXT,
  year INTEGER,
  seat_capacity INTEGER NOT NULL DEFAULT 4,
  luggage_capacity INTEGER NOT NULL DEFAULT 3,
  insurance_expires_at TEXT,
  registration_expires_at TEXT,
  photo_key TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','maintenance','inactive')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_vehicles_supplier ON vehicles(supplier_id, status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_vehicles_driver ON vehicles(driver_id, status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS supplier_cost_approvals (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL REFERENCES bookings(reference),
  booking_leg_id TEXT NOT NULL REFERENCES booking_legs(id),
  supplier_id TEXT REFERENCES transport_suppliers(id),
  driver_id TEXT,
  revision INTEGER NOT NULL CHECK(revision >= 1),
  approved_cost_minor INTEGER NOT NULL CHECK(approved_cost_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'THB',
  status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','superseded')),
  cost_snapshot_json TEXT NOT NULL,
  proposed_by_actor_type TEXT NOT NULL DEFAULT 'owner' CHECK(proposed_by_actor_type IN ('owner','ai','supplier','system')),
  proposed_by_actor_id TEXT,
  approved_by_owner_id TEXT,
  approved_at TEXT,
  rejected_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(booking_leg_id, revision)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_cost_approvals_leg_status ON supplier_cost_approvals(booking_leg_id, status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_cost_approvals_ref ON supplier_cost_approvals(booking_reference, created_at DESC);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_cost_approvals_no_delete BEFORE DELETE ON supplier_cost_approvals BEGIN
  SELECT RAISE(ABORT, 'supplier_cost_approvals history cannot be deleted');
END;
