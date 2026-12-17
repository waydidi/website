-- Closed-loop comment conversion telemetry on fb_leads (zero PII).
ALTER TABLE fb_leads ADD COLUMN comment_archetype TEXT;
--> statement-breakpoint
ALTER TABLE fb_leads ADD COLUMN comment_has_price INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE fb_leads ADD COLUMN comment_word_count INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE fb_leads ADD COLUMN price_guard_hit INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fb_leads_group_created ON fb_leads(group_key, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fb_leads_archetype_status ON fb_leads(comment_archetype, status);
