CREATE TABLE IF NOT EXISTS booking_upsell_orders (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL REFERENCES bookings(reference),
  upsell_type TEXT NOT NULL CHECK(upsell_type IN ('vip_fast_track', 'thai_esim', 'return_bundle')),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK(typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 20),
  amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor) = 'integer' AND amount_minor BETWEEN 0 AND 100000000),
  currency TEXT NOT NULL DEFAULT 'THB',
  details_json TEXT,
  status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested', 'confirmed', 'fulfilled', 'cancelled')),
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_booking_upsell_orders_ref_created
  ON booking_upsell_orders(booking_reference, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_booking_upsell_orders_type_status
  ON booking_upsell_orders(upsell_type, status);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS booking_self_edits (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL REFERENCES bookings(reference),
  field_changed TEXT NOT NULL CHECK(field_changed IN ('flight_number', 'pickup_notes', 'special_requests', 'pickup_time')),
  old_value TEXT,
  new_value TEXT,
  auto_applied INTEGER NOT NULL DEFAULT 1 CHECK(auto_applied IN (0, 1)),
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_booking_self_edits_ref_created
  ON booking_self_edits(booking_reference, created_at DESC);
