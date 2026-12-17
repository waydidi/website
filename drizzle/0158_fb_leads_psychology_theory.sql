-- Multi-theory comment psychology tracking and selection mode on fb_leads (zero PII).
ALTER TABLE fb_leads ADD COLUMN psychology_theory TEXT;
--> statement-breakpoint
ALTER TABLE fb_leads ADD COLUMN selection_mode TEXT;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fb_leads_theory_status ON fb_leads(psychology_theory, status);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS fb_leads_group_theory ON fb_leads(group_key, psychology_theory, status);
