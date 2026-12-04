CREATE TABLE IF NOT EXISTS partner_credentials (
  partner_id TEXT PRIMARY KEY REFERENCES partner_profiles(id) ON DELETE CASCADE,
  username TEXT,
  password_hash TEXT NOT NULL,
  password_updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS uidx_partner_credentials_username
  ON partner_credentials(lower(username))
  WHERE username IS NOT NULL AND username != '';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS partner_sessions (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL REFERENCES partner_profiles(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  revoked_at TEXT
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_partner_sessions_partner
  ON partner_sessions(partner_id, expires_at DESC);
