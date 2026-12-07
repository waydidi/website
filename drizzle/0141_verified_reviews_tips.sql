-- Track 1: Verified Trip Reviews, V2 Driver Score Feedback Loop & Cashless Driver Tipping.
-- Additive, idempotent migration (coexists cleanly with bookings, drivers, and driver_line_bindings).

CREATE TABLE IF NOT EXISTS trip_reviews (
  id TEXT PRIMARY KEY,
  booking_id INTEGER NOT NULL UNIQUE REFERENCES bookings(id),
  booking_reference TEXT NOT NULL UNIQUE,
  driver_id TEXT REFERENCES drivers(id),
  route_slug TEXT,
  rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
  punctuality_rating INTEGER CHECK(punctuality_rating IS NULL OR (punctuality_rating >= 1 AND punctuality_rating <= 5)),
  vehicle_rating INTEGER CHECK(vehicle_rating IS NULL OR (vehicle_rating >= 1 AND vehicle_rating <= 5)),
  driver_rating INTEGER CHECK(driver_rating IS NULL OR (driver_rating >= 1 AND driver_rating <= 5)),
  comment TEXT NOT NULL DEFAULT '',
  reviewer_name TEXT NOT NULL,
  reviewer_country TEXT,
  verified INTEGER NOT NULL DEFAULT 1 CHECK(verified IN (0, 1)),
  published INTEGER NOT NULL DEFAULT 1 CHECK(published IN (0, 1)),
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_trip_reviews_published_created ON trip_reviews(published, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_trip_reviews_route_published ON trip_reviews(route_slug, published, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_trip_reviews_driver ON trip_reviews(driver_id, created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS driver_tips (
  id TEXT PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  booking_reference TEXT NOT NULL,
  driver_id TEXT REFERENCES drivers(id),
  amount_minor INTEGER NOT NULL CHECK(amount_minor >= 5000 AND amount_minor <= 500000),
  currency TEXT NOT NULL DEFAULT 'THB' CHECK(currency = 'THB'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'failed')),
  stripe_session_id TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_driver_tips_booking ON driver_tips(booking_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_driver_tips_driver_status ON driver_tips(driver_id, status, created_at DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS uidx_driver_tips_stripe_session ON driver_tips(stripe_session_id) WHERE stripe_session_id IS NOT NULL;
