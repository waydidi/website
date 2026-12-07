import { env } from "cloudflare:workers";
import type { SecurityDatabase } from "@/lib/worker-db";
import type { PromotionContent } from "./promotion-content";

const promotionDb = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;

export const PROMOTION_PAGE_DDL = `CREATE TABLE IF NOT EXISTS promotion_pages (
  promo_id TEXT PRIMARY KEY NOT NULL REFERENCES promo_codes(id), slug TEXT NOT NULL UNIQUE,
  excerpt TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', image_alt TEXT NOT NULL DEFAULT '',
  seo_title TEXT NOT NULL DEFAULT '', seo_description TEXT NOT NULL DEFAULT '', published INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
)`;

export const PROMOTION_PERMALINK_DDL = `CREATE TRIGGER IF NOT EXISTS promotion_permalink_locked BEFORE UPDATE OF slug ON promotion_pages
  WHEN OLD.published=1 AND OLD.slug<>NEW.slug BEGIN SELECT RAISE(ABORT, 'promotion_permalink_locked'); END`;

export async function ensurePromotionPages() {
  const db = promotionDb();
  await db.batch([db.prepare(PROMOTION_PAGE_DDL), db.prepare(PROMOTION_PERMALINK_DDL)]);
}

export type PromotionPage = {
  promo_id: string;
  slug: string;
  excerpt: string;
  body: string;
  image: string;
  image_alt: string;
  seo_title: string;
  seo_description: string;
  published: number;
  created_at: string;
  updated_at: string;
};

export type PublicPromotion = PromotionPage & {
  title: string;
  code: string;
  starts_at: string | null;
  ends_at: string | null;
  discount_type: string;
  discount_value: number;
  max_discount: number | null;
  min_fare: number;
  offer_terms_json: string | null;
  status: string;
  per_customer_limit: number;
  first_booking_only: number;
  service: string;
};

export type PublicMonthlyPromotion = {
  id: string;
  code: string;
  title: string;
  discount_type: string;
  discount_value: number;
  max_discount: number | null;
  min_fare: number;
  starts_at: string | null;
  ends_at: string | null;
  service: string;
  first_booking_only: number;
  per_customer_limit: number;
  offer_terms_json: string | null;
  slug: string | null;
  excerpt: string | null;
  image: string | null;
  image_alt: string | null;
  updated_at: string;
};

export async function promotionContent(id: string): Promise<PromotionContent | null> {
  await ensurePromotionPages();
  const row = await promotionDb()
    .prepare("SELECT * FROM promotion_pages WHERE promo_id=?")
    .bind(id)
    .first<PromotionPage>();
  return row
    ? {
        slug: row.slug,
        excerpt: row.excerpt,
        body: row.body,
        image: row.image,
        imageAlt: row.image_alt,
        seoTitle: row.seo_title,
        seoDescription: row.seo_description,
        published: Boolean(row.published),
      }
    : null;
}

const publicSelect = `SELECT p.*,c.title,c.code,c.starts_at,c.ends_at,c.discount_type,c.discount_value,c.max_discount,c.min_fare,c.offer_terms_json,c.status,c.per_customer_limit,c.first_booking_only,c.service
  FROM promotion_pages p JOIN promo_codes c ON c.id=p.promo_id WHERE p.published=1 AND c.status='active'
  AND (c.starts_at IS NULL OR c.starts_at<=?) AND (c.ends_at IS NULL OR c.ends_at>=?)`;

export async function publishedPromotionPages(): Promise<PublicPromotion[]> {
  await ensurePromotionPages();
  const now = new Date().toISOString();
  return (
    await promotionDb()
      .prepare(`${publicSelect} ORDER BY p.updated_at DESC`)
      .bind(now, now)
      .all<PublicPromotion>()
  ).results;
}

export async function publishedPromotionPage(slug: string): Promise<PublicPromotion | null> {
  await ensurePromotionPages();
  const now = new Date().toISOString();
  return promotionDb()
    .prepare(`${publicSelect} AND p.slug=? LIMIT 1`)
    .bind(now, now, slug)
    .first<PublicPromotion>();
}

/**
 * Active, currently valid promo codes for the quick-copy monthly summary table on /promotions.
 * Exposes promotion page metadata (slug, excerpt, image, image_alt) ONLY when p.published = 1.
 */
export async function publicMonthlyPromotions(): Promise<PublicMonthlyPromotion[]> {
  await ensurePromotionPages();
  const now = new Date().toISOString();
  return (
    await promotionDb()
      .prepare(
        `SELECT c.id, c.code, c.title, c.discount_type, c.discount_value, c.max_discount, c.min_fare,
          c.starts_at, c.ends_at, c.service, c.first_booking_only, c.per_customer_limit, c.offer_terms_json,
          CASE WHEN p.published=1 THEN p.slug ELSE NULL END AS slug,
          CASE WHEN p.published=1 THEN p.excerpt ELSE NULL END AS excerpt,
          CASE WHEN p.published=1 THEN p.image ELSE NULL END AS image,
          CASE WHEN p.published=1 THEN p.image_alt ELSE NULL END AS image_alt,
          COALESCE(CASE WHEN p.published=1 THEN p.updated_at ELSE NULL END, c.updated_at) AS updated_at
        FROM promo_codes c
        LEFT JOIN promotion_pages p ON p.promo_id=c.id
        WHERE c.status='active'
          AND (c.starts_at IS NULL OR c.starts_at<=?)
          AND (c.ends_at IS NULL OR c.ends_at>=?)
        ORDER BY c.first_booking_only DESC, c.updated_at DESC`,
      )
      .bind(now, now)
      .all<PublicMonthlyPromotion>()
  ).results;
}
