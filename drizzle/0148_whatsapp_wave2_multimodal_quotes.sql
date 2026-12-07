-- Wave 2: WhatsApp multimodal intake columns on whatsapp_media + hourly/multi-leg quote support on ai_quote_drafts and crm_quotes.
ALTER TABLE whatsapp_media ADD COLUMN media_category TEXT;
--> statement-breakpoint
ALTER TABLE whatsapp_media ADD COLUMN status TEXT NOT NULL DEFAULT 'received';
--> statement-breakpoint
ALTER TABLE whatsapp_media ADD COLUMN file_key TEXT;
--> statement-breakpoint
ALTER TABLE whatsapp_media ADD COLUMN extracted_json TEXT;
--> statement-breakpoint
ALTER TABLE whatsapp_media ADD COLUMN slip_id TEXT;
--> statement-breakpoint
ALTER TABLE whatsapp_media ADD COLUMN processed_at TEXT;
--> statement-breakpoint
ALTER TABLE ai_quote_drafts ADD COLUMN service_type TEXT NOT NULL DEFAULT 'transfer';
--> statement-breakpoint
ALTER TABLE ai_quote_drafts ADD COLUMN city TEXT;
--> statement-breakpoint
ALTER TABLE ai_quote_drafts ADD COLUMN hours INTEGER;
--> statement-breakpoint
ALTER TABLE ai_quote_drafts ADD COLUMN legs_json TEXT;
--> statement-breakpoint
ALTER TABLE crm_quotes ADD COLUMN service_type TEXT NOT NULL DEFAULT 'transfer';
--> statement-breakpoint
ALTER TABLE crm_quotes ADD COLUMN hours INTEGER;
--> statement-breakpoint
ALTER TABLE crm_quotes ADD COLUMN legs_json TEXT;
