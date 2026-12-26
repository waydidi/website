-- Staging-first trip booking architecture: multi-variant sub-packages and server-priced optional add-ons.

ALTER TABLE trip_packages ADD COLUMN variants_json TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE trip_packages ADD COLUMN addons_json TEXT NOT NULL DEFAULT '[]';
