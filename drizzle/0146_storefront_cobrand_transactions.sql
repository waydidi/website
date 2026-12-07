-- Co-branded QR Storefront branding, daily QR scan analytics, and full transaction collection.
-- Additive migration extending storefronts with logo_url plus storefront_scans and storefront_transactions.

ALTER TABLE storefronts ADD COLUMN logo_url TEXT;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS storefront_scans (
  storefront_id TEXT NOT NULL,
  day TEXT NOT NULL,
  scans INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (storefront_id, day)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS storefront_transactions (
  booking_reference TEXT PRIMARY KEY,
  storefront_id TEXT NOT NULL,
  storefront_slug TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  service_type TEXT NOT NULL,
  vehicle TEXT NOT NULL,
  pickup TEXT NOT NULL,
  dropoff TEXT NOT NULL,
  pickup_date TEXT NOT NULL,
  pickup_time TEXT NOT NULL,
  fare_before_discount INTEGER NOT NULL,
  discount_percent REAL NOT NULL,
  discount INTEGER NOT NULL,
  total_paid INTEGER NOT NULL,
  commission_percent REAL NOT NULL,
  commission INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK(payment_status IN ('pending', 'paid', 'cash_at_store', 'cancelled', 'refunded')),
  paid_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_storefront_tx_store_created ON storefront_transactions(storefront_id, created_at DESC);
