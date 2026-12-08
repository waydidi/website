import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import {
  affiliateBookings,
  affiliateSummaries,
  canAdminEditAffiliateTransition,
  cleanCode,
  cleanSlug,
  dashboardPath,
  ensureAffiliateTables,
  executeAffiliatePayout,
  findCodeCollision,
  isSlug,
  kitPrices,
  payoutList,
  saveKitPrices,
  type Affiliate,
} from "@/lib/affiliates";
import { sendTripEmail } from "@/lib/email";
import { KIT_ROUTES } from "@/lib/partner-kit";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { SITE_URL } from "@/lib/site";
import { WHATSAPP } from "@/lib/contact";

type Stmt = { bind: (...v: unknown[]) => Stmt; first: <T>() => Promise<T | null>; run: () => Promise<{ meta: { changes: number } }> };
const db = () => env.DB as unknown as { prepare: (sql: string) => Stmt };
const headers = { "Cache-Control": "no-store" };
const reply = (error: string, status = 400) => NextResponse.json({ error }, { status, headers });

function collisionErrorMessage(source: "affiliate" | "promo" | "referral" | "partner_hub") {
  if (source === "promo") return "That code is already a promo code. Choose another.";
  if (source === "referral") return "That code is already a member referral code. Choose another.";
  if (source === "partner_hub") return "That code is already used by a Business Partner Hub account. Choose another.";
  return "That link name or code is already used by another partner.";
}

/** Admin → Partners → Affiliates: list (with clicks, bookings, commission) or one partner's bookings (?id=). Owner-only. */
export async function GET(request: Request) {
  const staff = await getWaydidiAdmin();
  if (!staff) return reply("Staff access required.", 403);
  if (staff.role !== "owner") return reply("Owner access required.", 403);
  const params = new URL(request.url).searchParams;
  if (params.get("kit")) return NextResponse.json({ prices: await kitPrices() }, { headers });
  const payouts = params.get("payouts");
  if (payouts) return NextResponse.json({ payouts: await payoutList(payouts) }, { headers });
  const id = params.get("id");
  if (id) return NextResponse.json({ bookings: await affiliateBookings(id) }, { headers });
  const list = await affiliateSummaries().catch(() => []);
  // Each partner's private dashboard link uses the canonical live origin (never preview/workers.dev host).
  const affiliates = await Promise.all(
    list.map(async (a) => ({ ...a, dashboardUrl: `${SITE_URL}${await dashboardPath(a).catch(() => "")}` })),
  );
  return NextResponse.json({ affiliates }, { headers });
}

/** Create or update a partner; or settle their earned commission via the V2 Finance Ledger. Owner-only. */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) return reply("Request blocked", 403);
  const staff = await getWaydidiAdmin();
  if (!staff) return reply("Staff access required.", 403);
  if (staff.role !== "owner") return reply("Owner access required.", 403);
  await ensureAffiliateTables();
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return reply("Nothing to save.");
  const now = new Date().toISOString();

  if ((b.action === "approve" || b.action === "decline") && typeof b.id === "string") {
    const a = await db().prepare("SELECT * FROM affiliates WHERE id=? AND status='applied'").bind(b.id).first<Affiliate>();
    if (!a) return reply("This application was already handled.", 409);
    const status = b.action === "approve" ? "active" : "declined";
    await db()
      .prepare("UPDATE affiliates SET status=?,decided_at=?,decided_by=?,updated_at=? WHERE id=? AND status='applied'")
      .bind(status, now, staff.displayName, now, a.id)
      .run();
    let emailed = false;
    if (status === "active" && a.email) {
      // Welcome email always uses canonical SITE_URL (https://waydidi.com), never request origin.
      const r = await sendTripEmail({
        to: a.email,
        kicker: "Waydidi Partners",
        title: "Welcome to Waydidi Partners",
        intro: `Hi ${a.name}, your partner account is ready. Share your link or code: you earn ${a.commission_percent}% of every completed ride, and your customers get ${a.discount_percent}% off with your code.`,
        rows: [
          ["Your link", `${SITE_URL}/?ref=${a.slug}`],
          ["Your code", a.code],
          ["You earn", `${a.commission_percent}% per completed ride`],
          ["Customer discount", `${a.discount_percent}% with your code`],
        ],
        cta: "Open my partner dashboard",
        link: `${SITE_URL}${await dashboardPath(a)}`,
        footer: `Keep the dashboard link private: it opens your account without a password. Questions? WhatsApp ${WHATSAPP}.`,
        tag: `partner-welcome-${a.id}`,
      }).catch(() => null);
      emailed = r?.status === "sent";
    }
    return NextResponse.json({ ok: true, emailed }, { headers });
  }

  if (b.action === "new-link" && typeof b.id === "string") {
    await db().prepare("UPDATE affiliates SET link_version=COALESCE(link_version,0)+1,updated_at=? WHERE id=?").bind(now, b.id).run();
    return NextResponse.json({ ok: true }, { headers });
  }

  if (b.action === "kit-prices" && b.prices && typeof b.prices === "object") {
    // "From" prices for the content kit captions (empty = not shown).
    const prices: Record<string, number> = {};
    for (const r of KIT_ROUTES) {
      const v = Math.round(Number((b.prices as Record<string, unknown>)[r.id]));
      if (v > 0 && v < 1_000_000) prices[r.id] = v;
    }
    await saveKitPrices(prices, staff.displayName);
    return NextResponse.json({ ok: true, prices }, { headers });
  }

  if (b.action === "pay" && typeof b.id === "string") {
    const month = typeof b.month === "string" && /^\d{4}-\d{2}$/.test(b.month) ? b.month : undefined;
    const rawWht = b.whtBps === undefined || b.whtBps === null || b.whtBps === "" ? 0 : Number(b.whtBps);
    if (!Number.isInteger(rawWht) || rawWht < 0 || rawWht > 1500) {
      return reply("WHT basis points must be an integer between 0 and 1500 (0–15%).");
    }
    const transferReference = typeof b.transferReference === "string" ? b.transferReference.trim().slice(0, 120) : null;
    const idempotencyKey = typeof b.idempotencyKey === "string" ? b.idempotencyKey.trim().slice(0, 120) : undefined;
    const payout = await executeAffiliatePayout({
      affiliateId: b.id,
      ownerId: staff.id,
      month,
      whtBps: rawWht,
      transferReference,
      idempotencyKey,
    });
    if (!payout.ok) return reply(payout.error, payout.status);
    return NextResponse.json(
      {
        ok: true,
        paid: payout.paid,
        payoutId: payout.payoutId,
        grossMinor: payout.grossMinor,
        whtMinor: payout.whtMinor,
        netMinor: payout.netMinor,
        adjustmentsSettled: payout.adjustmentsSettled,
        duplicate: payout.duplicate,
      },
      { headers },
    );
  }

  const name = String(b.name ?? "").trim().slice(0, 80);
  const slug = cleanSlug(String(b.slug ?? ""));
  const code = cleanCode(String(b.code ?? ""));
  const commission = Number(b.commissionPercent);
  const discount = Number(b.discountPercent);
  if (name.length < 2) return reply("Enter the partner's name.");
  if (!isSlug(slug)) return reply("Link name: 2–40 lowercase letters, numbers or dashes, e.g. mint or koh-chang-guide.");
  if (code.length < 3) return reply("Code: at least 3 letters or numbers, e.g. MINT5.");
  if (!(commission >= 0 && commission <= 30)) return reply("Commission must be 0–30%.");
  if (!(discount >= 0 && discount <= 30)) return reply("Customer discount must be 0–30%.");

  const status =
    b.status === "applied"
      ? "applied"
      : b.status === "declined"
        ? "declined"
        : b.status === "paused"
          ? "paused"
          : "active";
  const kind = ["creator", "hotel", "guide", "business", "other"].includes(String(b.kind)) ? String(b.kind) : "other";
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 254) || null;
  const phone = String(b.phone ?? "").trim().slice(0, 40) || null;
  const notes = String(b.notes ?? "").trim().slice(0, 500) || null;

  const editId = typeof b.id === "string" && b.id ? b.id : undefined;
  if (editId) {
    const existing = await db().prepare("SELECT id, status FROM affiliates WHERE id=?").bind(editId).first<{ id: string; status: string }>();
    if (!existing) return reply("Partner not found.", 404);
    if (!canAdminEditAffiliateTransition(existing.status, status)) {
      return reply("Pending applications must be approved via the Approve action so welcome links and audit fields are recorded.", 400);
    }
  }

  const clash = await findCodeCollision(code, { slug, excludeAffiliateId: editId });
  if (clash) return reply(collisionErrorMessage(clash));

  try {
    if (editId) {
      await db()
        .prepare("UPDATE affiliates SET name=?,slug=?,code=?,email=?,phone=?,kind=?,commission_percent=?,discount_percent=?,status=?,notes=?,updated_at=? WHERE id=?")
        .bind(name, slug, code, email, phone, kind, commission, discount, status, notes, now, editId)
        .run();
      return NextResponse.json({ ok: true, id: editId }, { headers });
    }
    const id = crypto.randomUUID();
    await db()
      .prepare("INSERT INTO affiliates(id,slug,code,name,email,phone,kind,commission_percent,discount_percent,status,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id, slug, code, name, email, phone, kind, commission, discount, status, notes, now, now)
      .run();
    return NextResponse.json({ ok: true, id }, { headers });
  } catch (e) {
    return reply(/UNIQUE/i.test(e instanceof Error ? e.message : "") ? "That link name or code is already used by another partner." : "Couldn't save.");
  }
}
