-- Facebook leads follow-up monitor (lib/telegram/fb-leads.ts): traveler replies detected under Waydidi's posted comments.
-- Strict PDPA: zero commenter names, profile URLs, or Facebook user IDs. Reply snippets are cleared after LEAD_KEEP_DAYS (90).
CREATE TABLE IF NOT EXISTS fb_lead_followups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id TEXT NOT NULL,
  reply_hash TEXT NOT NULL,
  reply_snippet TEXT NOT NULL,
  telegram_message_id INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(lead_id, reply_hash)
);
CREATE INDEX IF NOT EXISTS fb_lead_followups_lead ON fb_lead_followups(lead_id, created_at);
CREATE INDEX IF NOT EXISTS fb_lead_followups_created ON fb_lead_followups(created_at);
