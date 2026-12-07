import { env } from "cloudflare:workers";
import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { storefronts } from "@/db/schema";
import { getWaydidiAdmin } from "@/lib/admin";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import {
  ensureStorefrontCobrandTables,
  isSafeStorefrontLogoUrl,
  settleStoreBookings,
  storeBalance,
  storeSlug,
  storefrontBookings,
  storefrontScanCounts,
} from "@/lib/storefront";
import type { SecurityDatabase } from "@/lib/worker-db";

const logoUrlSchema = z
  .string()
  .trim()
  .max(200)
  .nullable()
  .optional()
  .refine(
    (value) => !value || isSafeStorefrontLogoUrl(value),
    "Upload a valid JPG, PNG, or WebP store logo.",
  );

const fields = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/).optional(),
  logoUrl: logoUrlSchema,
  contactName: z.string().trim().max(80).optional().default(""),
  phone: z.string().trim().max(40).optional().default(""),
  area: z.string().trim().max(80).optional().default(""),
  discountPercent: z.number().min(0).max(50),
  commissionPercent: z.number().min(0).max(50),
  active: z.boolean().optional().default(true),
});

async function requireOwnerAdmin() {
  const admin = await getWaydidiAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (admin.role !== "owner") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return null;
}

async function guard(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  }
  return requireOwnerAdmin();
}

// List all co-branded QR storefronts with 30-day scans, collected transaction counts, revenue & balance stats.
export async function GET() {
  const blocked = await requireOwnerAdmin();
  if (blocked) return blocked;

  await ensureStorefrontCobrandTables();
  const [allStores, scanMap, allBookings, txAgg] = await Promise.all([
    getDb().select().from(storefronts).orderBy(desc(storefronts.createdAt)),
    storefrontScanCounts(30),
    storefrontBookings(),
    (env.DB as unknown as SecurityDatabase)
      .prepare(
        `SELECT storefront_id,
                COUNT(*) AS tx_count,
                COALESCE(SUM(CASE WHEN payment_status NOT IN ('cancelled', 'refunded') THEN total_paid ELSE 0 END), 0) AS revenue
         FROM storefront_transactions
         GROUP BY storefront_id`,
      )
      .all<{ storefront_id: string; tx_count: number; revenue: number }>()
      .catch(() => ({ results: [] })),
  ]);

  const txMap = new Map(
    txAgg.results.map((r) => [
      r.storefront_id,
      { transactionCount: Number(r.tx_count ?? 0), revenue: Number(r.revenue ?? 0) },
    ]),
  );

  const enriched = allStores.map((store) => {
    const mine = allBookings.filter((b) => b.storefrontId === store.id);
    const bal = storeBalance(mine);
    const tx = txMap.get(store.id) ?? { transactionCount: 0, revenue: 0 };
    return {
      ...store,
      scans30: scanMap.get(store.id) ?? 0,
      transactionCount: tx.transactionCount,
      revenue: tx.revenue,
      stats: {
        bookings: mine.length,
        earned: bal.earned,
        pendingCommission: bal.pendingCommission,
        cashHeld: bal.cashHeld,
        balance: bal.balance,
      },
    };
  });

  return NextResponse.json(
    { storefronts: enriched },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// Add a storefront partner.
export async function POST(request: Request) {
  const blocked = await guard(request);
  if (blocked) return blocked;

  const parsed = fields.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: `Check ${String(parsed.error.issues[0]?.path[0] ?? "the form")}.` },
      { status: 400 },
    );
  }
  const f = parsed.data;
  const slug = f.slug || storeSlug(f.name);
  await ensureStorefrontCobrandTables();

  const [taken] = await getDb()
    .select({ id: storefronts.id })
    .from(storefronts)
    .where(eq(storefronts.slug, slug))
    .limit(1);
  if (taken) {
    return NextResponse.json(
      { error: `The link code "${slug}" is already used. Choose another.` },
      { status: 409 },
    );
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  await getDb().insert(storefronts).values({
    id,
    slug,
    name: f.name,
    logoUrl: f.logoUrl || null,
    contactName: f.contactName || null,
    phone: f.phone || null,
    area: f.area || null,
    discountPercent: f.discountPercent,
    commissionPercent: f.commissionPercent,
    active: f.active,
    createdAt: now,
    updatedAt: now,
  });
  return NextResponse.json({ ok: true, id, slug });
}

// Edit a storefront, switch its QR on/off, or mark its commissions settled.
export async function PATCH(request: Request) {
  const blocked = await guard(request);
  if (blocked) return blocked;

  const input = (await request.json().catch(() => null)) as
    | ({ id?: unknown; settle?: unknown; toggle?: unknown; active?: unknown } & Record<string, unknown>)
    | null;
  const id = typeof input?.id === "string" ? input.id : "";
  if (!id) return NextResponse.json({ error: "Missing storefront." }, { status: 400 });

  await ensureStorefrontCobrandTables();
  if (input?.settle === true) {
    return NextResponse.json({ ok: true, settled: await settleStoreBookings(id) });
  }
  // Status switch in the list: only turns the QR on or off.
  if (input?.toggle === true && typeof input.active === "boolean") {
    await getDb()
      .update(storefronts)
      .set({ active: input.active, updatedAt: new Date().toISOString() })
      .where(eq(storefronts.id, id));
    return NextResponse.json({ ok: true });
  }

  const parsed = fields.omit({ slug: true }).safeParse(input);
  if (!parsed.success) {
    return NextResponse.json(
      { error: `Check ${String(parsed.error.issues[0]?.path[0] ?? "the form")}.` },
      { status: 400 },
    );
  }
  const f = parsed.data;
  // Rate changes apply to new bookings only; existing ones keep the rate they were booked at.
  await getDb()
    .update(storefronts)
    .set({
      name: f.name,
      ...(f.logoUrl !== undefined ? { logoUrl: f.logoUrl || null } : {}),
      contactName: f.contactName || null,
      phone: f.phone || null,
      area: f.area || null,
      discountPercent: f.discountPercent,
      commissionPercent: f.commissionPercent,
      active: f.active,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(storefronts.id, id));
  return NextResponse.json({ ok: true });
}
