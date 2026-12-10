-- Telegram remote control for the Waydidi Facebook Leads Chrome extension (lib/telegram/fb-leads.ts).
-- Zero PII: stores only command metadata, validated Facebook group keys, and extension heartbeat state.
CREATE TABLE IF NOT EXISTS fb_leads_remote_commands (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('collect_next','collect_group','reply_start','reply_stop')),
  group_key TEXT,
  chat_id TEXT NOT NULL,
  reply_message_id INTEGER,
  status_message_id INTEGER,
  requested_by TEXT NOT NULL,
  requested_by_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','claimed','completed','failed','expired')),
  client_id TEXT,
  result_json TEXT,
  expires_at TEXT NOT NULL,
  claimed_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fb_leads_rc_status_exp ON fb_leads_remote_commands(status, expires_at, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fb_leads_rc_kind_status ON fb_leads_remote_commands(kind, status, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fb_leads_rc_created ON fb_leads_remote_commands(created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fb_leads_remote_clients (
  client_id TEXT PRIMARY KEY,
  last_seen_at TEXT NOT NULL,
  active_state TEXT NOT NULL CHECK(active_state IN ('idle','collecting','replying','followup','paused')),
  active_command_id TEXT,
  collect_runs_today INTEGER NOT NULL DEFAULT 0,
  collect_groups_enabled INTEGER NOT NULL DEFAULT 0,
  reply_active INTEGER NOT NULL DEFAULT 0,
  reply_mode TEXT NOT NULL DEFAULT 'telegram' CHECK(reply_mode IN ('telegram','direct')),
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fb_leads_clients_seen ON fb_leads_remote_clients(last_seen_at);
