-- Singleton remote collect settings set from Telegram (/collect_switch). Never purged by purgeOldLeads().
-- Zero PII: stores only boolean toggle, integer lead target (5..100), monotonic revision, and admin display name.
CREATE TABLE IF NOT EXISTS fb_leads_remote_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  collect_auto_switch INTEGER NOT NULL DEFAULT 0 CHECK(collect_auto_switch IN (0, 1)),
  collect_target INTEGER NOT NULL DEFAULT 50 CHECK(collect_target BETWEEN 5 AND 100),
  revision INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
ALTER TABLE fb_leads_remote_clients ADD COLUMN collect_auto_switch INTEGER;
--> statement-breakpoint
ALTER TABLE fb_leads_remote_clients ADD COLUMN collect_target INTEGER;
--> statement-breakpoint
ALTER TABLE fb_leads_remote_clients ADD COLUMN settings_revision INTEGER NOT NULL DEFAULT 0;
