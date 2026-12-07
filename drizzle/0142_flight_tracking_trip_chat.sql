CREATE TABLE IF NOT EXISTS trip_chat_messages (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL REFERENCES bookings(reference),
  sender_role TEXT NOT NULL CHECK(sender_role IN ('customer','driver','ops')),
  original_lang TEXT NOT NULL DEFAULT 'en',
  original_text TEXT NOT NULL,
  translated_lang TEXT NOT NULL DEFAULT 'th',
  translated_text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_trip_chat_messages_booking_created
  ON trip_chat_messages(booking_reference, created_at ASC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS trip_push_subscriptions (
  id TEXT PRIMARY KEY,
  booking_reference TEXT NOT NULL REFERENCES bookings(reference),
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_trip_push_subscriptions_booking
  ON trip_push_subscriptions(booking_reference, created_at DESC);
