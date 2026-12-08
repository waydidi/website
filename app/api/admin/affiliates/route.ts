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
  kitPriceOverrides,
  kitPrices,
  payoutList,
  saveKitPrices,
  validatePostbackUrl,
  type Affiliate,
} from "@/lib/affiliates";
import {
  sendPartnerDeclineEmail,
  sendPartnerLinkRotatedEmail,
  sendPartnerWelcomeEmail,
} from "@/lib/affiliate-emails";
import { listPostbackDeliveries, sendTestPostback } from "@/lib/affiliate-postbacks";
import { KIT_DEFAULT_PRICES, KIT_ROUTES } from "@/lib/partner-kit";
import { getPayoutProfile } from "@/lib/payout-profiles";
import { PII_COLUMNS, sealPii } from "@/lib/pii";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { SITE_URL } from "@/lib/site";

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

/** Admin → Partners → Affiliates: list (with clicks, bookings, commission, postback metadata) or one partner's bookings/deliveries. Owner-only. */
export async function GET(request: Request) {
  const staff = await getWaydidiAdmin();
  if (!staff) return reply("Staff access required.", 403);
  if (staff.role !== "owner") return reply("Owner access required.", 403);
  const params = new URL(request.url).searchParams;
  if (params.get("kit")) {
    const [prices, overrides] = await Promise.all([kitPrices(), kitPriceOverrides()]);
    return NextResponse.json({ prices, overrides, defaults: KIT_DEFAULT_PRICES }, { headers });
  }
  const payouts = params.get("payouts");
  if (payouts) return NextResponse.json({ payouts: await payoutList(payouts) }, { headers });
  const deliveriesFor = params.get("deliveries");
  if (deliveriesFor) return NextResponse.json({ deliveries: await listPostbackDeliveries(deliveriesFor, 20) }, { headers });
  const id = params.get("id");
  if (id) return NextResponse.json({ bookings: await affiliateBookings(id) }, { headers });
  const list = await affiliateSummaries().catch(() => []);
  // Each partner's private dashboard link uses the canonical live origin; never expose encrypted postback secrets.
  const affiliates = await Promise.all(
    list.map(async (a) => {
      const { postback_secret_enc, postback_secret_last4, postback_url, auto_apply_discount, ...safe } = a;
      return {
        ...safe,
        autoApplyDiscount: Boolean(auto_apply_discount),
        postbackUrl: postback_url ?? null,
        hasPostbackSecret: Boolean(postback_secret_enc),
        postbackSecretLast4: postback_secret_last4 ?? null,
        dashboardUrl: `${SITE_URL}${await dashboardPath(a).catch(() => "")}`,
      };
    }),
  );
  return NextResponse.json({ affiliates }, { headers });
}

/** Create or update a partner; test postback; or settle earned commission via the V2 Finance Ledger. Owner-only. */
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
      emailed = await sendPartnerWelcomeEmail(a).catch(() => false);
    } else if (status === "declined" && a.email) {
      emailed = await sendPartnerDeclineEmail(a).catch(() => false);
    }
    return NextResponse.json({ ok: true, emailed }, { headers });
  }

  if (b.action === "new-link" && typeof b.id === "string") {
    const existing = await db()
      .prepare("SELECT id, name, email, link_version FROM affiliates WHERE id=?")
      .bind(b.id)
      .first<Pick<Affiliate, "id" | "name" | "email" | "link_version">>();
    if (!existing) return reply("Partner not found.", 404);
    const nextVersion = Number(existing.link_version ?? 0) + 1;
    await db().prepare("UPDATE affiliates SET link_version=?,updated_at=? WHERE id=?").bind(nextVersion, now, b.id).run();
    const emailed = existing.email ? await sendPartnerLinkRotatedEmail(existing, nextVersion).catch(() => false) : false;
    return NextResponse.json({ ok: true, emailed, linkVersion: nextVersion }, { headers });
  }

  if (b.action === "test-postback" && typeof b.id === "string") {
    const result = await sendTestPostback(b.id);
    return NextResponse.json(
      {
        ok: result.ok,
        statusCode: result.statusCode,
        durationMs: result.durationMs,
        error: result.error,
      },
      { headers },
    );
  }

  if (b.action === "kit-prices" && b.prices && typeof b.prices === "object") {
    // "From" prices for the content kit captions (empty = falls back to KIT_DEFAULT_PRICES).
    const prices: Record<string, number> = {};
    for (const r of KIT_ROUTES) {
      const v = Math.round(Number((b.prices as Record<string, unknown>)[r.id]));
      if (v > 0 && v < 1_000_000) prices[r.id] = v;
    }
    await saveKitPrices(prices, staff.displayName);
    return NextResponse.json({ ok: true, prices: await kitPrices(), overrides: prices }, { headers });
  }

  if (b.action === "pay" && typeof b.id === "string") {
    const month = typeof b.month === "string" && /^\d{4}-\d{2}$/.test(b.month) ? b.month : undefined;
    const includeHeld = Boolean(b.includeHeld);
    let rawWht: number;
    if (b.whtBps === undefined || b.whtBps === null || b.whtBps === "") {
      const profile = await getPayoutProfile("affiliate", b.id).catch(() => null);
      rawWht = profile?.configured ? profile.defaultWhtBps : 0;
    } else {
      rawWht = Number(b.whtBps);
    }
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
      includeHeld,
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
  let existingRow:
    | Pick<Affiliate, "id" | "status" | "auto_apply_discount" | "postback_url" | "postback_secret_enc" | "postback_secret_last4">
    | null = null;
  if (editId) {
    existingRow = await db()
      .prepare("SELECT id, status, auto_apply_discount, postback_url, postback_secret_enc, postback_secret_last4 FROM affiliates WHERE id=?")
      .bind(editId)
      .first<Pick<Affiliate, "id" | "status" | "auto_apply_discount" | "postback_url" | "postback_secret_enc" | "postback_secret_last4">>();
    if (!existingRow) return reply("Partner not found.", 404);
    if (!canAdminEditAffiliateTransition(existingRow.status, status)) {
      return reply("Pending applications must be approved via the Approve action so welcome links and audit fields are recorded.", 400);
    }
  }

  // Auto-apply link discount flag (defaults to existing value on edit when omitted, 0 on create).
  const autoApplyDiscount =
    b.autoApplyDiscount === undefined
      ? Number(existingRow?.auto_apply_discount ?? 0)
      : b.autoApplyDiscount
        ? 1
        : 0;

  // Postback URL validation (empty string clears; omitted on edit preserves existing).
  let nextPostbackUrl: string | null = existingRow?.postback_url ?? null;
  if (b.postbackUrl !== undefined) {
    const rawUrl = b.postbackUrl === null ? "" : String(b.postbackUrl).trim();
    if (!rawUrl) {
      nextPostbackUrl = null;
    } else {
      const checked = validatePostbackUrl(rawUrl);
      if (!checked.ok) return reply(checked.error, 400);
      nextPostbackUrl = checked.url;
    }
  }

  // Postback HMAC signing secret (sealed via PII_COLUMNS.affiliatePostbackSecret; never returned in plaintext).
  let nextSecretEnc: string | null = existingRow?.postback_secret_enc ?? null;
  let nextSecretLast4: string | null = existingRow?.postback_secret_last4 ?? null;
  if (b.clearPostbackSecret === true) {
    nextSecretEnc = null;
    nextSecretLast4 = null;
  } else if (typeof b.postbackSecret === "string" && b.postbackSecret.trim().length > 0) {
    const rawSecret = b.postbackSecret.trim();
    if (rawSecret.length < 16 || rawSecret.length > 256) {
      return reply("Postback signing secret must be 16–256 characters.", 400);
    }
    nextSecretEnc = await sealPii(rawSecret, PII_COLUMNS.affiliatePostbackSecret);
    nextSecretLast4 = rawSecret.slice(-4);
  }

  const clash = await findCodeCollision(code, { slug, excludeAffiliateId: editId });
  if (clash) return reply(collisionErrorMessage(clash));

  try {
    if (editId) {
      await db()
        .prepare(
          `UPDATE affiliates
           SET name=?,slug=?,code=?,email=?,phone=?,kind=?,commission_percent=?,discount_percent=?,status=?,notes=?,
               auto_apply_discount=?,postback_url=?,postback_secret_enc=?,postback_secret_last4=?,updated_at=?
           WHERE id=?`,
        )
        .bind(
          name,
          slug,
          code,
          email,
          phone,
          kind,
          commission,
          discount,
          status,
          notes,
          autoApplyDiscount,
          nextPostbackUrl,
          nextSecretEnc,
          nextSecretLast4,
          now,
          editId,
        )
        .run();
      return NextResponse.json({ ok: true, id: editId }, { headers });
    }
    const id = crypto.randomUUID();
    await db()
      .prepare(
        `INSERT INTO affiliates(
          id,slug,code,name,email,phone,kind,commission_percent,discount_percent,status,notes,
          auto_apply_discount,postback_url,postback_secret_enc,postback_secret_last4,created_at,updated_at
        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        slug,
        code,
        name,
        email,
        phone,
        kind,
        commission,
        discount,
        status,
        notes,
        autoApplyDiscount,
        nextPostbackUrl,
        nextSecretEnc,
        nextSecretLast4,
        now,
        now,
      )
      .run();
    const emailed =
      status === "active" && email
        ? await sendPartnerWelcomeEmail({
            id,
            name,
            email,
            slug,
            code,
            commission_percent: commission,
            discount_percent: discount,
            link_version: 0,
          }).catch(() => false)
        : false;
    return NextResponse.json({ ok: true, id, emailed }, { headers });
  } catch (e) {
    return reply(/UNIQUE/i.test(e instanceof Error ? e.message : "") ? "That link name or code is already used by another partner." : "Couldn't save.");
  }
}
