CREATE TABLE IF NOT EXISTS owner_recovery_codes (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES staff_accounts(id),
  code_hash TEXT NOT NULL UNIQUE,
  used_at TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_owner_recovery_codes_owner ON owner_recovery_codes(owner_id, used_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS owner_login_history (
  id TEXT PRIMARY KEY,
  owner_id TEXT REFERENCES staff_accounts(id),
  username_attempted TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('success','bad_password','bad_mfa','recovery_code','locked','revoked','logout')),
  ip_hash TEXT NOT NULL,
  country TEXT,
  user_agent TEXT,
  suspicious INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_owner_login_history_created ON owner_login_history(created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_owner_login_history_owner ON owner_login_history(owner_id, created_at DESC);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_owner_login_history_no_update BEFORE UPDATE ON owner_login_history BEGIN
  SELECT RAISE(ABORT, 'owner_login_history is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_owner_login_history_no_delete BEFORE DELETE ON owner_login_history BEGIN
  SELECT RAISE(ABORT, 'owner_login_history is append-only');
END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK(actor_type IN ('owner','customer','driver','system','ai','webhook')),
  actor_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  metadata_json TEXT,
  ip_hash TEXT,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action, created_at DESC);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update BEFORE UPDATE ON audit_logs BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete BEFORE DELETE ON audit_logs BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;
