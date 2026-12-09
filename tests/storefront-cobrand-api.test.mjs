import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default { fetch() { return new Response("test"); } }',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");

for (const name of (await readdir(`${root}/drizzle`)).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8"))
    .map((s) => s.trim())
    .filter(Boolean);
  if (statements.length) await db.batch(statements.map((sql) => db.prepare(sql)));
}

globalThis.__storefrontTestEnv = {
  DB: db,
  RATE_LIMIT_SALT: "test-only-storefront-salt",
};
globalThis.__storefrontTestAdmin = { id: "owner-1", role: "owner", email: "owner@example.invalid" };

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "storefront-cobrand-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0sf-env";
        if (id.endsWith("/lib/admin")) return "\0sf-admin";
        if (id.endsWith("/lib/booking-fulfillment")) return "\0sf-fulfillment";
        if (id.endsWith("/lib/payments/provider")) return "\0sf-payment-provider";
      },
      load(id) {
        if (id === "\0sf-env") return "export const env = globalThis.__storefrontTestEnv;";
        if (id === "\0sf-admin") {
          return "export async function getWaydidiAdmin() { return globalThis.__storefrontTestAdmin; }";
        }
        if (id === "\0sf-fulfillment") {
          return 'export async function fulfillBooking() { return { emailStatus: "pending", pdfKey: null }; }';
        }
        if (id === "\0sf-payment-provider") {
          return `
            export function paymentProviderFor() {
              return {
                async createPayment({ reference }) {
                  return {
                    sessionId: "ps_test_" + reference,
                    checkoutUrl: "https://example.invalid/booking/confirmation/" + reference,
                  };
                },
                async retrievePayment(sessionId) {
                  return {
                    provider: "payso",
                    sessionId,
                    status: "pending",
                    providerStatus: "open",
                    amountMinor: 126000,
                    currency: "thb",
                  };
                },
              };
            }
          `;
        }
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__storefrontTestEnv;
  delete globalThis.__storefrontTestAdmin;
});

const storefrontLib = await vite.ssrLoadModule("/lib/storefront.ts");
const edgeCache = await vite.ssrLoadModule("/lib/edge-cache.ts");
const adminStorefronts = await vite.ssrLoadModule("/app/api/admin/storefronts/route.ts");
const adminLogoUpload = await vite.ssrLoadModule("/app/api/admin/storefronts/logos/route.ts");
const publicLogoServe = await vite.ssrLoadModule("/app/api/storefront-logos/[name]/route.ts");
const publicActive = await vite.ssrLoadModule("/app/api/storefronts/active/route.ts");
const publicScan = await vite.ssrLoadModule("/app/api/storefronts/[slug]/scan/route.ts");
const adminTransactions = await vite.ssrLoadModule(
  "/app/api/admin/storefronts/[id]/transactions/route.ts",
);
const checkoutRoute = await vite.ssrLoadModule("/app/api/checkout/route.ts");

const nowIso = new Date().toISOString();
const pickupDate = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
await db.prepare("UPDATE price_seasons SET active = 0").run();

const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
const JPEG_BYTES = new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1]);
const WEBP_BYTES = new Uint8Array([82, 73, 70, 70, 36, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 32]);

function jsonReq(url, method, body, headers = {}) {
  return new Request(url, {
    method,
    headers: {
      origin: "https://waydidi.com",
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function logoUploadReq(bytes, mime = "image/png", name = "logo.png", origin = "https://waydidi.com") {
  const form = new FormData();
  form.set("file", new File([bytes], name, { type: mime }));
  return new Request("https://waydidi.com/api/admin/storefronts/logos", {
    method: "POST",
    headers: { origin },
    body: form,
  });
}

async function seedFareQuote(fare = 1400) {
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO fare_quotes (
         id, pickup_place_id, dropoff_place_id, pickup_text, dropoff_text,
         area_id, area_name, distance_meters, duration_seconds,
         vehicle_prices_json, pricing_version, departure_date, departure_time,
         timezone, expires_at, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      "place-bkk",
      "place-pattaya",
      "Suvarnabhumi Airport",
      "Pattaya Beach",
      "sample-pattaya",
      "Pattaya",
      125000,
      6000,
      JSON.stringify({ economy_sedan: { total: fare, basePrice: fare, distanceSurcharge: 0 } }),
      1,
      pickupDate,
      "10:00",
      "Asia/Bangkok",
      new Date(Date.now() + 1_800_000).toISOString(),
      nowIso,
    )
    .run();
  return id;
}

let bookingSeq = 0;
async function runCheckout(extraBody = {}, extraHeaders = {}) {
  bookingSeq += 1;
  const body = {
    checkoutAttemptId: crypto.randomUUID(),
    customerName: "Suda",
    customerSurname: `Guest${bookingSeq}`,
    customerEmail: `suda${bookingSeq}@example.invalid`,
    customerPhone: `+6681000${String(bookingSeq).padStart(4, "0")}`,
    pickup: "Suvarnabhumi Airport",
    dropoff: "Pattaya Beach",
    pickupDate,
    pickupTime: "10:00",
    timezone: "Asia/Bangkok",
    passengers: 2,
    luggage: 2,
    vehicle: "economy_sedan",
    childSeats: 0,
    exchangeStop: false,
    oversizedLuggage: false,
    termsAccepted: true,
    paymentMethod: "cash",
    fareQuoteId: await seedFareQuote(1400),
    ...extraBody,
  };
  const res = await checkoutRoute.POST(
    new Request("https://waydidi.com/api/checkout", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
        "cf-connecting-ip": `198.51.100.${(bookingSeq % 240) + 1}`,
        ...extraHeaders,
      },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json(), body };
}

test("schema bootstrap is idempotent and logo URL allowlist rejects unsafe URLs", async () => {
  await storefrontLib.ensureStorefrontCobrandTables();
  await storefrontLib.ensureStorefrontCobrandTables();

  const validLogo = `/api/storefront-logos/${crypto.randomUUID()}.png`;
  assert.equal(storefrontLib.isSafeStorefrontLogoUrl(validLogo), true);
  assert.equal(
    storefrontLib.isSafeStorefrontLogoUrl(`/api/storefront-logos/${crypto.randomUUID()}.jpg`),
    true,
  );
  assert.equal(
    storefrontLib.isSafeStorefrontLogoUrl(`/api/storefront-logos/${crypto.randomUUID()}.webp`),
    true,
  );
  for (const bad of [
    "https://evil.example/logo.png",
    "javascript:alert(1)",
    "/api/storefront-logos/../../secret.png",
    "/api/storefront-logos/not-a-uuid.png",
    `/api/storefront-logos/${crypto.randomUUID()}.svg`,
    "",
  ]) {
    assert.equal(storefrontLib.isSafeStorefrontLogoUrl(bad), false, bad);
  }
});

test("logo upload enforces owner auth, same-origin, magic bytes & size, and serves with strict headers", async () => {
  try {
    globalThis.__storefrontTestAdmin = null;
    assert.equal((await adminLogoUpload.POST(logoUploadReq(PNG_BYTES))).status, 401);

    globalThis.__storefrontTestAdmin = { id: "ops-1", role: "operations" };
    assert.equal((await adminLogoUpload.POST(logoUploadReq(PNG_BYTES))).status, 403);

    globalThis.__storefrontTestAdmin = { id: "owner-1", role: "owner" };
    assert.equal(
      (await adminLogoUpload.POST(logoUploadReq(PNG_BYTES, "image/png", "a.png", "https://evil.example"))).status,
      403,
    );

    // Spoofed MIME with SVG bytes rejected
    const spoofed = await adminLogoUpload.POST(
      logoUploadReq(new TextEncoder().encode("<svg onload=alert(1)>"), "image/png", "fake.png"),
    );
    assert.equal(spoofed.status, 400);

    // Oversized file (> 5 MB) rejected
    const huge = new Uint8Array(5 * 1024 * 1024 + 32);
    huge.set(PNG_BYTES, 0);
    assert.equal((await adminLogoUpload.POST(logoUploadReq(huge, "image/png", "huge.png"))).status, 400);

    // Real PNG, JPEG, and WebP upload and serve cleanly
    for (const [bytes, mime, ext] of [
      [PNG_BYTES, "image/png", "png"],
      [JPEG_BYTES, "image/jpeg", "jpg"],
      [WEBP_BYTES, "image/webp", "webp"],
    ]) {
      const uploaded = await adminLogoUpload.POST(logoUploadReq(bytes, mime, `store.${ext}`));
      assert.equal(uploaded.status, 200);
      assert.equal(uploaded.headers.get("cache-control"), "no-store");
      const payload = await uploaded.json();
      assert.match(payload.url, new RegExp(`^/api/storefront-logos/[0-9a-f-]{36}\\.${ext}$`));

      const name = payload.url.slice("/api/storefront-logos/".length);
      const served = await publicLogoServe.GET(new Request(`https://waydidi.com${payload.url}`), {
        params: Promise.resolve({ name }),
      });
      assert.equal(served.status, 200);
      assert.equal(served.headers.get("content-type"), mime);
      assert.equal(served.headers.get("x-content-type-options"), "nosniff");
      assert.match(served.headers.get("cache-control") ?? "", /immutable/);
    }

    // Path traversal & invalid names rejected with 404
    for (const badName of ["../../secret.png", "not-a-uuid.png", "evil.svg"]) {
      const res = await publicLogoServe.GET(
        new Request(`https://waydidi.com/api/storefront-logos/${encodeURIComponent(badName)}`),
        { params: Promise.resolve({ name: badName }) },
      );
      assert.equal(res.status, 404, badName);
    }
  } finally {
    globalThis.__storefrontTestAdmin = { id: "owner-1", role: "owner", email: "owner@example.invalid" };
  }
});

test("admin storefronts CRUD enforces RBAC & logo allowlist, and public scan/active endpoints never leak PII", async () => {
  // Upload a valid logo first
  const logoRes = await adminLogoUpload.POST(logoUploadReq(PNG_BYTES, "image/png", "siam.png"));
  assert.equal(logoRes.status, 200);
  const { url: logoUrl } = await logoRes.json();

  try {
    // Signed out & non-owner blocked on GET/POST/PATCH
    globalThis.__storefrontTestAdmin = null;
    assert.equal((await adminStorefronts.GET()).status, 401);
    assert.equal(
      (
        await adminStorefronts.POST(
          jsonReq("https://waydidi.com/api/admin/storefronts", "POST", {
            name: "Blocked Store",
            discountPercent: 10,
            commissionPercent: 5,
          }),
        )
      ).status,
      401,
    );

    globalThis.__storefrontTestAdmin = { id: "finance-1", role: "finance" };
    assert.equal((await adminStorefronts.GET()).status, 403);
    assert.equal(
      (
        await adminStorefronts.PATCH(
          jsonReq("https://waydidi.com/api/admin/storefronts", "PATCH", {
            id: "any",
            toggle: true,
            active: false,
          }),
        )
      ).status,
      403,
    );

    globalThis.__storefrontTestAdmin = { id: "owner-1", role: "owner" };

    // External arbitrary logoUrl is rejected
    const badCreate = await adminStorefronts.POST(
      jsonReq("https://waydidi.com/api/admin/storefronts", "POST", {
        name: "Bad Logo Hotel",
        slug: "bad-logo-hotel",
        logoUrl: "https://evil.example/tracker.png",
        discountPercent: 10,
        commissionPercent: 5,
      }),
    );
    assert.equal(badCreate.status, 400);

    // Valid owner create with uploaded logo + internal contact/phone/commission
    const created = await adminStorefronts.POST(
      jsonReq("https://waydidi.com/api/admin/storefronts", "POST", {
        name: "Siam Boutique Hotel",
        slug: "siam-hotel",
        logoUrl,
        contactName: "Khun Somchai Private",
        phone: "+66899998888",
        area: "Sukhumvit",
        discountPercent: 10,
        commissionPercent: 8,
      }),
    );
    assert.equal(created.status, 200);
    const { id: storeId, slug } = await created.json();
    assert.equal(slug, "siam-hotel");

    // Inactive store for isolation checks
    const pausedRes = await adminStorefronts.POST(
      jsonReq("https://waydidi.com/api/admin/storefronts", "POST", {
        name: "Paused Villa",
        slug: "paused-villa",
        discountPercent: 10,
        commissionPercent: 5,
        active: false,
      }),
    );
    assert.equal(pausedRes.status, 200);

    // Public scan rejects cross-origin, unknown, and inactive stores
    assert.equal(
      (
        await publicScan.POST(
          new Request("https://waydidi.com/api/storefronts/siam-hotel/scan", {
            method: "POST",
            headers: { origin: "https://evil.example" },
          }),
          { params: Promise.resolve({ slug: "siam-hotel" }) },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await publicScan.POST(
          new Request("https://waydidi.com/api/storefronts/paused-villa/scan", {
            method: "POST",
            headers: { origin: "https://waydidi.com" },
          }),
          { params: Promise.resolve({ slug: "paused-villa" }) },
        )
      ).status,
      404,
    );

    // Valid scan sets HttpOnly wd_store cookie and increments scan count
    const scan1 = await publicScan.POST(
      new Request("https://waydidi.com/api/storefronts/siam-hotel/scan", {
        method: "POST",
        headers: { origin: "https://waydidi.com" },
      }),
      { params: Promise.resolve({ slug: "siam-hotel" }) },
    );
    assert.equal(scan1.status, 200);
    assert.equal(scan1.headers.get("cache-control"), "no-store");
    const cookie = scan1.headers.get("set-cookie") ?? "";
    assert.match(cookie, /^wd_store=siam-hotel;/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.match(cookie, /Secure/);
    const scanBody = await scan1.json();
    assert.equal(scanBody.ok, true);
    assert.deepEqual(Object.keys(scanBody.store).sort(), ["discountPercent", "logoUrl", "name", "slug"]);

    // Second scan increments daily counter to 2
    await publicScan.POST(
      new Request("https://waydidi.com/api/storefronts/siam-hotel/scan", {
        method: "POST",
        headers: { origin: "https://waydidi.com" },
      }),
      { params: Promise.resolve({ slug: "siam-hotel" }) },
    );

    // GET /api/storefronts/active with no cookie -> inactive
    const emptyActive = await publicActive.GET(new Request("https://waydidi.com/api/storefronts/active"));
    assert.equal(emptyActive.status, 200);
    assert.equal(emptyActive.headers.get("cache-control"), "no-store");
    assert.deepEqual(await emptyActive.json(), { active: false, store: null });

    // GET /api/storefronts/active with paused store -> inactive
    const pausedActive = await publicActive.GET(
      new Request("https://waydidi.com/api/storefronts/active", {
        headers: { cookie: "wd_store=paused-villa" },
      }),
    );
    assert.deepEqual(await pausedActive.json(), { active: false, store: null });

    // GET /api/storefronts/active via cookie AND via ?slug= returns ONLY safe public branding
    for (const req of [
      new Request("https://waydidi.com/api/storefronts/active", {
        headers: { cookie: "wd_store=siam-hotel" },
      }),
      new Request("https://waydidi.com/api/storefronts/active?slug=siam-hotel"),
    ]) {
      const res = await publicActive.GET(req);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("cache-control"), "no-store");
      const body = await res.json();
      assert.equal(body.active, true);
      assert.deepEqual(body.store, {
        slug: "siam-hotel",
        name: "Siam Boutique Hotel",
        logoUrl,
        discountPercent: 10,
      });
      const raw = JSON.stringify(body);
      assert.equal(raw.includes("Somchai"), false, "contactName must never leak");
      assert.equal(raw.includes("899998888"), false, "phone must never leak");
      assert.equal(raw.includes("commissionPercent"), false, "commissionPercent must never leak");
      assert.equal(raw.includes(storeId), false, "internal store ID must never leak");
    }

    // PATCH validates logoUrl and allows updating/clearing logoUrl
    const badPatch = await adminStorefronts.PATCH(
      jsonReq("https://waydidi.com/api/admin/storefronts", "PATCH", {
        id: storeId,
        name: "Siam Boutique Hotel",
        logoUrl: "https://evil.example/hack.png",
        discountPercent: 10,
        commissionPercent: 8,
      }),
    );
    assert.equal(badPatch.status, 400);

    const goodPatch = await adminStorefronts.PATCH(
      jsonReq("https://waydidi.com/api/admin/storefronts", "PATCH", {
        id: storeId,
        name: "Siam Boutique Hotel",
        logoUrl,
        contactName: "Khun Somchai Private",
        phone: "+66899998888",
        area: "Sukhumvit",
        discountPercent: 10,
        commissionPercent: 8,
        active: true,
      }),
    );
    assert.equal(goodPatch.status, 200);
  } finally {
    globalThis.__storefrontTestAdmin = { id: "owner-1", role: "owner", email: "owner@example.invalid" };
  }
});

test("checkout attributes via explicit source AND wd_store cookie, collects transactions, syncs payment status, and reports to admin", async () => {
  const [store] = (
    await db.prepare("SELECT id, slug FROM storefronts WHERE slug = 'siam-hotel'").all()
  ).results;
  assert.ok(store?.id);

  // 1) Explicit store:<slug> source with cash payment -> payment_status = 'cash_at_store'
  const cashBooking = await runCheckout({ source: "store:siam-hotel", paymentMethod: "cash" });
  assert.equal(cashBooking.status, 200, JSON.stringify(cashBooking.json));
  const refCash = cashBooking.json.reference;

  const cashTx = await db
    .prepare("SELECT * FROM storefront_transactions WHERE booking_reference = ?")
    .bind(refCash)
    .first();
  assert.ok(cashTx);
  assert.equal(cashTx.storefront_id, store.id);
  assert.equal(cashTx.storefront_slug, "siam-hotel");
  assert.equal(cashTx.fare_before_discount, 1400);
  assert.equal(cashTx.discount_percent, 10);
  assert.equal(cashTx.discount, 140);
  assert.equal(cashTx.total_paid, 1260);
  assert.equal(cashTx.commission_percent, 8);
  assert.equal(cashTx.commission, 101);
  assert.equal(cashTx.payment_method, "cash");
  assert.equal(cashTx.payment_status, "cash_at_store");
  assert.equal(cashTx.paid_at, null);

  // 2) Online card checkout fails closed with 503; cookie-only attribution with bank transfer -> payment_status = 'pending'
  const cardBlocked = await runCheckout(
    { paymentMethod: "card" },
    { cookie: "wd_store=siam-hotel" },
  );
  assert.equal(cardBlocked.status, 503);
  assert.equal(cardBlocked.json.code, "ONLINE_PAYMENT_UNAVAILABLE");

  const cookieTransferBooking = await runCheckout(
    { paymentMethod: "transfer" },
    { cookie: "wd_store=siam-hotel" },
  );
  assert.equal(cookieTransferBooking.status, 200, JSON.stringify(cookieTransferBooking.json));
  const refTransfer = cookieTransferBooking.json.reference;

  const sourceRow = await db
    .prepare("SELECT source FROM booking_sources WHERE booking_reference = ?")
    .bind(refTransfer)
    .first();
  assert.equal(sourceRow?.source, "store:siam-hotel");

  const linkRow = await db
    .prepare("SELECT storefront_id, discount, commission FROM booking_storefronts WHERE booking_reference = ?")
    .bind(refTransfer)
    .first();
  assert.equal(linkRow?.storefront_id, store.id);
  assert.equal(linkRow?.discount, 140);
  assert.equal(linkRow?.commission, 101);

  const transferTxBefore = await db
    .prepare("SELECT * FROM storefront_transactions WHERE booking_reference = ?")
    .bind(refTransfer)
    .first();
  assert.equal(transferTxBefore?.payment_method, "transfer");
  assert.equal(transferTxBefore?.payment_status, "pending");
  assert.equal(transferTxBefore?.paid_at, null);

  // Payment completes -> payment_status transitions to 'paid' with paid_at preserved across retries
  const paidAt = "2026-12-07T08:00:00.000Z";
  await storefrontLib.syncStorefrontTransactionPayment(refTransfer, "paid", paidAt);
  await storefrontLib.syncStorefrontTransactionPayment(refTransfer, "paid", "2026-12-08T09:00:00.000Z");
  const transferTxPaid = await db
    .prepare("SELECT payment_status, paid_at FROM storefront_transactions WHERE booking_reference = ?")
    .bind(refTransfer)
    .first();
  assert.equal(transferTxPaid?.payment_status, "paid");
  assert.equal(transferTxPaid?.paid_at, paidAt);

  // 3) Third cookie-attributed booking that gets refunded (must be excluded from revenue/commission totals)
  const refundedBooking = await runCheckout(
    { paymentMethod: "transfer" },
    { cookie: "wd_store=siam-hotel" },
  );
  assert.equal(refundedBooking.status, 200);
  const refRefunded = refundedBooking.json.reference;
  await storefrontLib.syncStorefrontTransactionPayment(refRefunded, "paid", paidAt);
  await storefrontLib.syncStorefrontTransactionPayment(refRefunded, "refunded");
  const refundedTx = await db
    .prepare("SELECT payment_status FROM storefront_transactions WHERE booking_reference = ?")
    .bind(refRefunded)
    .first();
  assert.equal(refundedTx?.payment_status, "refunded");

  // 4) Admin transactions endpoint RBAC & exact summary aggregation
  try {
    globalThis.__storefrontTestAdmin = null;
    assert.equal(
      (
        await adminTransactions.GET(
          new Request(`https://waydidi.com/api/admin/storefronts/${store.id}/transactions`),
          { params: Promise.resolve({ id: store.id }) },
        )
      ).status,
      401,
    );

    globalThis.__storefrontTestAdmin = { id: "ops-1", role: "operations" };
    assert.equal(
      (
        await adminTransactions.GET(
          new Request(`https://waydidi.com/api/admin/storefronts/${store.id}/transactions`),
          { params: Promise.resolve({ id: store.id }) },
        )
      ).status,
      403,
    );

    globalThis.__storefrontTestAdmin = { id: "owner-1", role: "owner" };
    assert.equal(
      (
        await adminTransactions.GET(
          new Request("https://waydidi.com/api/admin/storefronts/missing-store/transactions"),
          { params: Promise.resolve({ id: "missing-store" }) },
        )
      ).status,
      404,
    );

    const txRes = await adminTransactions.GET(
      new Request(`https://waydidi.com/api/admin/storefronts/${store.id}/transactions`),
      { params: Promise.resolve({ id: store.id }) },
    );
    assert.equal(txRes.status, 200);
    assert.equal(txRes.headers.get("cache-control"), "no-store");
    const txData = await txRes.json();
    assert.equal(txData.store.slug, "siam-hotel");
    assert.equal(txData.transactions.length, 3);
    assert.deepEqual(txData.summary, {
      scans30: 2,
      totalTransactions: 3,
      paidTransactions: 1,
      totalRevenue: 2520,
      totalDiscount: 280,
      totalCommission: 202,
    });

    // GET /api/admin/storefronts reflects live scans30, transactionCount & revenue
    const listRes = await adminStorefronts.GET();
    assert.equal(listRes.status, 200);
    assert.equal(listRes.headers.get("cache-control"), "no-store");
    const { storefronts } = await listRes.json();
    const siam = storefronts.find((s) => s.slug === "siam-hotel");
    assert.ok(siam);
    assert.equal(siam.scans30, 2);
    assert.equal(siam.transactionCount, 3);
    assert.equal(siam.revenue, 2520);
    assert.equal(siam.stats.bookings, 3);
  } finally {
    globalThis.__storefrontTestAdmin = { id: "owner-1", role: "owner", email: "owner@example.invalid" };
  }
});

test("edge-cache bypasses /s/*, ?store=*, and wd_store cookies; Worker sets wd_store cookie and counts QR scans", async () => {
  // Pure edge-cache helper assertions
  assert.equal(edgeCache.edgeTtl(new URL("https://waydidi.com/")), 300);
  assert.equal(edgeCache.edgeTtl(new URL("https://waydidi.com/s/siam-hotel")), 0);
  assert.equal(edgeCache.edgeTtl(new URL("https://waydidi.com/th/s/siam-hotel")), 0);
  assert.equal(edgeCache.edgeTtl(new URL("https://waydidi.com/?store=siam-hotel")), 0);
  assert.equal(edgeCache.edgeTtl(new URL("https://waydidi.com/th?store=siam-hotel")), 0);
  assert.equal(
    edgeCache.mayFillEdgeCache(
      new Request("https://waydidi.com/", { headers: { cookie: "wd_store=siam-hotel" } }),
    ),
    false,
  );
  assert.equal(
    edgeCache.mayFillEdgeCache(
      new Request("https://waydidi.com/", { headers: { cookie: "wd_store=" } }),
    ),
    true,
  );

  // Real bundled Worker test with Miniflare D1
  const stubs = {
    "vinext/server/image-optimization":
      "export const DEFAULT_DEVICE_SIZES=[];export const DEFAULT_IMAGE_SIZES=[];export async function handleImageOptimization(){return new Response('image')}",
    "vinext/server/app-router-entry":
      "let n = 0; export default { async fetch(request) { n += 1; const u = new URL(request.url); return new Response('render-' + n + ':' + u.pathname + u.search, { headers: { 'content-type': 'text/html' } }); } }",
    "../lib/site-translate": "export async function cachedTranslations(){return new Map()}",
    "../lib/staff-security":
      "export const STAFF_COOKIE='staff';export function readCookie(){return ''}export async function staffForToken(){return null}export function allowedStaffRoute(){return false}",
    "../lib/operations-automation": "export async function runOperationsAutomation(){}",
    "../lib/cee/bot": "export async function runCee(){}",
    "../lib/cee/schedule": "export const WAIT_MS=5000;",
    "../lib/storefront": `
      import { env } from "cloudflare:workers";
      export async function recordStorefrontScan(slug) {
        const store = await env.DB.prepare("SELECT id, slug FROM storefronts WHERE slug = ? AND active = 1").bind(slug).first();
        if (!store) return null;
        await env.DB.prepare("INSERT INTO storefront_scans (storefront_id, day, scans) VALUES (?, '2026-12-07', 1) ON CONFLICT(storefront_id, day) DO UPDATE SET scans = scans + 1").bind(store.id).run();
        return store;
      }
    `,
  };
  const realModules = new Set([
    "../lib/worker-db",
    "../lib/admin-gate",
    "../lib/site",
    "../lib/edge-cache",
    "../lib/language-delivery",
    "../lib/language-html",
    "../lib/language-urls",
    "../lib/maintenance-paths",
  ]);
  const bundled = await build({
    entryPoints: [`${root}/worker/index.ts`],
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    external: ["cloudflare:workers", "node:*"],
    plugins: [
      {
        name: "worker-storefront-test",
        setup(b) {
          b.onResolve({ filter: /.*/ }, (args) => {
            if (
              (args.importer.endsWith("/worker/index.ts") || args.importer.endsWith("\\worker\\index.ts")) &&
              args.path.startsWith("../lib/") &&
              !realModules.has(args.path) &&
              !stubs[args.path]
            ) {
              stubs[args.path] = "export default {}";
            }
            return stubs[args.path] ? { path: args.path, namespace: "worker-stub" } : null;
          });
          b.onLoad({ filter: /.*/, namespace: "worker-stub" }, (args) => ({
            contents: stubs[args.path],
            loader: "js",
          }));
        },
      },
    ],
  });

  const workerMf = new Miniflare({
    modules: true,
    script: bundled.outputFiles[0].text,
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    bindings: { PUBLIC_LANGUAGE_URLS: "1" },
    d1Databases: ["DB"],
  });
  try {
    const wDb = await workerMf.getD1Database("DB");
    await wDb.batch([
      wDb.prepare("CREATE TABLE site_settings (key TEXT PRIMARY KEY, value TEXT)"),
      wDb.prepare(
        "CREATE TABLE storefronts (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1)",
      ),
      wDb.prepare(
        "CREATE TABLE storefront_scans (storefront_id TEXT NOT NULL, day TEXT NOT NULL, scans INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (storefront_id, day))",
      ),
      wDb.prepare("INSERT INTO storefronts (id, slug, name, active) VALUES ('w-store-1', 'siam-hotel', 'Siam Hotel', 1)"),
    ]);

    // GET /s/siam-hotel sets wd_store cookie and increments scan count
    const resSlug = await workerMf.dispatchFetch("https://waydidi.com/s/siam-hotel");
    assert.equal(resSlug.status, 200);
    const setCookie1 = resSlug.headers.get("set-cookie") ?? "";
    assert.match(setCookie1, /wd_store=siam-hotel;/);
    assert.match(setCookie1, /HttpOnly/);
    assert.match(setCookie1, /SameSite=Lax/);
    assert.match(setCookie1, /Secure/);
    await resSlug.text();

    // GET /?store=siam-hotel sets wd_store cookie and increments scan count
    const resQuery = await workerMf.dispatchFetch("https://waydidi.com/?store=siam-hotel");
    assert.equal(resQuery.status, 200);
    assert.match(resQuery.headers.get("set-cookie") ?? "", /wd_store=siam-hotel;/);
    await resQuery.text();

    // Unknown slug does NOT set wd_store cookie
    const resUnknown = await workerMf.dispatchFetch("https://waydidi.com/s/no-such-store");
    assert.equal(resUnknown.status, 200);
    assert.equal(resUnknown.headers.get("set-cookie"), null);
    await resUnknown.text();

    const scanCount = await wDb
      .prepare("SELECT scans FROM storefront_scans WHERE storefront_id = 'w-store-1'")
      .first();
    assert.equal(scanCount?.scans, 2);

    // Fill edge cache on "/" without cookie, then verify wd_store cookie bypasses cached HTML
    const anon1 = await workerMf.dispatchFetch("https://waydidi.com/");
    const body1 = await anon1.text();
    await new Promise((r) => setTimeout(r, 150));
    const anon2 = await workerMf.dispatchFetch("https://waydidi.com/");
    const body2 = await anon2.text();
    assert.equal(body2, body1, "anonymous visitor gets edge-cached response");

    const cobrandVisit = await workerMf.dispatchFetch("https://waydidi.com/", {
      headers: { cookie: "wd_store=siam-hotel" },
    });
    const cobrandBody = await cobrandVisit.text();
    assert.notEqual(cobrandBody, body1, "wd_store visitor must bypass edge cache");
  } finally {
    await workerMf.dispose();
  }
});
