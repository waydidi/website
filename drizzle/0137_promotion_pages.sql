CREATE TABLE IF NOT EXISTS promotion_pages (
  promo_id TEXT PRIMARY KEY NOT NULL REFERENCES promo_codes(id),
  slug TEXT NOT NULL UNIQUE,
  excerpt TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  image_alt TEXT NOT NULL DEFAULT '',
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  published INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS promotion_permalink_locked BEFORE UPDATE OF slug ON promotion_pages
WHEN OLD.published=1 AND OLD.slug<>NEW.slug BEGIN SELECT RAISE(ABORT, 'promotion_permalink_locked'); END;
