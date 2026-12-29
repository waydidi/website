import { env } from "cloudflare:workers";
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { promoCodes, promoRedemptions } from "@/db/schema";
import type { SecurityDatabase } from "@/lib/worker-db";
import { isCodeShape, normalizeCode } from "./promo";
import { promotionPageSchema } from "./promotion-content";
import { ensurePromotionPages, type PromotionPage } from "./promotion-pages";

const promotionDb = (): SecurityDatabase => env.DB as unknown as SecurityDatabase;

export async function listPromotions() {
  const rows = await getDb().select().from(promoCodes).orderBy(desc(promoCodes.updatedAt));
  // Live uses (booking not expired/cancelled/refunded) and discount given.
  const usage = await getDb().all<{ promo_id: string; uses: number; given: number; all_uses: number }>(sql`
    select r.promo_id, sum(case when b.status not in ('expired','cancelled','refunded','payment_failed') then 1 else 0 end) as uses,
      sum(case when b.status in ('confirmed','completed') then r.discount else 0 end) as given, count(*) as all_uses
    from promo_redemptions r join bookings b on b.reference = r.booking_reference group by r.promo_id`);
  const byId = new Map(usage.map((u) => [u.promo_id, u]));
  return rows.map((row) => ({ ...row, uses: byId.get(row.id)?.uses ?? 0, discountGiven: byId.get(row.id)?.given ?? 0, attempts: byId.get(row.id)?.all_uses ?? 0 }));
}

export async function recentRedemptions(promoId: string) {
  return getDb().select().from(promoRedemptions).where(eq(promoRedemptions.promoId, promoId)).orderBy(desc(promoRedemptions.createdAt)).limit(20);
}

const optionalInt = z.union([z.number().int().min(0), z.null()]).optional();
export const promoInputSchema = z.object({
  id: z.string().max(64).optional(),
  code: z.string().max(40),
  title: z.string().trim().min(3).max(120),
  discountType: z.enum(["percent", "fixed"]),
  discountValue: z.number().int().min(1).max(1_000_000),
  maxDiscount: optionalInt,
  minFare: z.number().int().min(0).max(10_000_000),
  startsAt: z.string().max(40).nullable().optional(),
  endsAt: z.string().max(40).nullable().optional(),
  maxUses: optionalInt,
  perCustomerLimit: z.number().int().min(1).max(100),
  firstBookingOnly: z.boolean(),
  service: z.enum(["any", "transfer", "hourly", "return"]),
  vehicles: z.array(z.enum(["economy_sedan", "comfort_sedan", "comfort_suv", "premium_minivan", "luxury_minivan"])).max(5),
  offerTerms: z.array(z.string().trim().max(240)).max(8),
  showOnHomepage: z.boolean(),
  status: z.enum(["draft", "active", "paused"]),
  page: promotionPageSchema.optional(),
}).strict().superRefine((value, ctx) => {
  if (!isCodeShape(normalizeCode(value.code))) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["code"], message: "Use 3–32 letters, numbers, - or _." });
  if (value.discountType === "percent" && value.discountValue > 100) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["discountValue"], message: "A percentage can't be over 100." });
  for (const key of ["startsAt", "endsAt"] as const) {
    if (value[key] && !Number.isFinite(Date.parse(value[key]))) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: "Choose a valid date." });
    }
  }
  if (value.startsAt && value.endsAt && new Date(value.endsAt) <= new Date(value.startsAt)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["endsAt"], message: "End must be after start." });
});
export type PromoInput = z.infer<typeof promoInputSchema>;

/** Drops retired classes (Comfort BMW) from a saved promotion's car list so old promos still open in the editor. */
export function stripRetiredPromoVehicles(raw: unknown): { vehicles: string[]; strippedRetired: boolean; emptiedByStrip: boolean } {
  const list = Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
  const vehicles = list.filter((v) => v !== "comfort_bmw");
  return { vehicles, strippedRetired: vehicles.length !== list.length, emptiedByStrip: list.length > 0 && vehicles.length === 0 };
}

export async function savePromotion(input: PromoInput) {
  const now = new Date().toISOString();
  const values = {
    code: normalizeCode(input.code),
    title: input.title,
    discountType: input.discountType,
    discountValue: input.discountValue,
    maxDiscount: input.discountType === "percent" ? input.maxDiscount ?? null : null,
    minFare: input.minFare,
    startsAt: input.startsAt ? new Date(input.startsAt).toISOString() : null,
    endsAt: input.endsAt ? new Date(input.endsAt).toISOString() : null,
    maxUses: input.maxUses ?? null,
    perCustomerLimit: input.perCustomerLimit,
    firstBookingOnly: input.firstBookingOnly,
    service: input.service,
    vehiclesJson: input.vehicles.length ? JSON.stringify(input.vehicles) : null,
    offerTermsJson: JSON.stringify(input.offerTerms.filter(Boolean)),
    showOnHomepage: input.showOnHomepage,
    status: input.status,
    updatedAt: now,
  };
  const [clash] = await getDb().select({ id: promoCodes.id }).from(promoCodes).where(eq(promoCodes.code, values.code)).limit(1);
  if (clash && clash.id !== input.id) return { ok: false as const, error: "Another promotion already uses this code." };
  if (input.page) {
    await ensurePromotionPages();
    const db = promotionDb();
    const oldPage = input.id
      ? await db.prepare("SELECT * FROM promotion_pages WHERE promo_id=?").bind(input.id).first<PromotionPage>()
      : null;
    if (oldPage?.published && oldPage.slug !== input.page.slug) {
      return { ok: false as const, error: "Published page addresses are permanent. Keep this address so shared links continue to work." };
    }
    const slugClash = await db.prepare("SELECT promo_id FROM promotion_pages WHERE slug=?").bind(input.page.slug).first<{ promo_id: string }>();
    if (slugClash && slugClash.promo_id !== input.id) {
      return { ok: false as const, error: "Another promotion already uses this page address." };
    }
    if (input.id && !(await db.prepare("SELECT id FROM promo_codes WHERE id=?").bind(input.id).first())) {
      return { ok: false as const, error: "Promotion not found." };
    }
    const id = input.id || crypto.randomUUID();
    const p = input.page;
    const keys = "code,title,discount_type,discount_value,max_discount,min_fare,starts_at,ends_at,max_uses,per_customer_limit,first_booking_only,service,vehicles_json,offer_terms_json,show_on_homepage,status,updated_at";
    const args = [values.code, values.title, values.discountType, values.discountValue, values.maxDiscount, values.minFare, values.startsAt, values.endsAt, values.maxUses, values.perCustomerLimit, Number(values.firstBookingOnly), values.service, values.vehiclesJson, values.offerTermsJson, Number(values.showOnHomepage), values.status, now];
    const rule = input.id
      ? db.prepare(`UPDATE promo_codes SET ${keys.split(",").map((key) => `${key}=?`).join(",")} WHERE id=?`).bind(...args, id)
      : db.prepare(`INSERT INTO promo_codes(id,${keys},created_at) VALUES(${Array(19).fill("?").join(",")})`).bind(id, ...args, now);
    try {
      await db.batch([
        rule,
        db
          .prepare(
            `INSERT INTO promotion_pages(promo_id,slug,excerpt,body,image,image_alt,seo_title,seo_description,published,created_at,updated_at)
             VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(promo_id) DO UPDATE SET
               slug=excluded.slug,excerpt=excluded.excerpt,body=excluded.body,image=excluded.image,
               image_alt=excluded.image_alt,seo_title=excluded.seo_title,seo_description=excluded.seo_description,
               published=excluded.published,updated_at=excluded.updated_at`,
          )
          .bind(id, p.slug, p.excerpt, p.body, p.image, p.imageAlt, p.seoTitle, p.seoDescription, Number(p.published), oldPage?.created_at ?? now, now),
      ]);
      return { ok: true as const, id, slug: p.slug };
    } catch (error) {
      if (error instanceof Error && /promotion_permalink_locked/i.test(error.message)) {
        return { ok: false as const, error: "This page was published while you were editing. Reload to keep its permanent address." };
      }
      if (error instanceof Error && /unique/i.test(error.message)) {
        return { ok: false as const, error: "This code or page address was just used by another promotion. Choose another." };
      }
      throw error;
    }
  }
  if (input.id) {
    const updated = await getDb().update(promoCodes).set(values).where(eq(promoCodes.id, input.id)).returning({ id: promoCodes.id });
    if (!updated.length) return { ok: false as const, error: "Promotion not found." };
    return { ok: true as const, id: input.id };
  }
  const id = crypto.randomUUID();
  await getDb().insert(promoCodes).values({ id, ...values, createdAt: now });
  return { ok: true as const, id };
}
