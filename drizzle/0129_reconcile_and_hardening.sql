CREATE TABLE IF NOT EXISTS post_helper_topics (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS post_helper_knowledge (
  id TEXT PRIMARY KEY,
  topic_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS post_helper_usage (
  day TEXT PRIMARY KEY,
  calls INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_microusd INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS post_helper_drafts (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  message_id INTEGER,
  prompt TEXT NOT NULL,
  draft TEXT NOT NULL,
  topic_id TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_payment_slips_booking_reference ON payment_slips(booking_reference, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_drivers_phone ON drivers(phone);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_cash_receipts_no_update BEFORE UPDATE ON cash_receipts BEGIN
  SELECT RAISE(ABORT, 'cash_receipts is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_cash_receipts_no_delete BEFORE DELETE ON cash_receipts BEGIN
  SELECT RAISE(ABORT, 'cash_receipts is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_hourly_overtime_receipts_no_update BEFORE UPDATE ON hourly_overtime_receipts BEGIN
  SELECT RAISE(ABORT, 'hourly_overtime_receipts is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_hourly_overtime_receipts_no_delete BEFORE DELETE ON hourly_overtime_receipts BEGIN
  SELECT RAISE(ABORT, 'hourly_overtime_receipts is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_booking_receipt_documents_no_update BEFORE UPDATE ON booking_receipt_documents BEGIN
  SELECT RAISE(ABORT, 'booking_receipt_documents is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_booking_receipt_documents_no_delete BEFORE DELETE ON booking_receipt_documents BEGIN
  SELECT RAISE(ABORT, 'booking_receipt_documents is immutable');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_sensitive_access_log_no_update BEFORE UPDATE ON sensitive_access_log BEGIN
  SELECT RAISE(ABORT, 'sensitive_access_log is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_sensitive_access_log_no_delete BEFORE DELETE ON sensitive_access_log BEGIN
  SELECT RAISE(ABORT, 'sensitive_access_log is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_ai_activity_log_no_update BEFORE UPDATE ON ai_activity_log BEGIN
  SELECT RAISE(ABORT, 'ai_activity_log is append-only');
END;
