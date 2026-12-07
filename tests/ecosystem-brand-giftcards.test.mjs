import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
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
const d1 = await mf.getD1Database("DB");

for (const name of (await readdir(`${root}/drizzle`)).filter((n) => n.endsWith(".sql")).sort()) {
  const sql = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8"))
    .map((s) => s.trim())
    .filter(Boolean);
  if (sql.length) await d1.batch(sql.map((s) => d1.prepare(s)));
}

globalThis.__t6TestEnv = {
  DB: d1,
  RATE_LIMIT_SALT: "test-t6-giftcard-salt",
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "t6-cloudflare-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0t6-cf-env";
      },
      load(id) {
        if (id === "\0t6-cf-env") return "export const env = globalThis.__t6TestEnv;";
      },
    },
  ],
  server: { middlewareMode: true },
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__t6TestEnv;
});

const giftCardsMod = await vite.ssrLoadModule("/lib/modules/gift-cards/index.ts");
const widgetConfigMod = await vite.ssrLoadModule("/components/ecosystem/widget-config.ts");
const createRoute = await vite.ssrLoadModule("/app/api/gift-cards/route.ts");
const validateRoute = await vite.ssrLoadModule("/app/api/gift-cards/validate/route.ts");

const jsonRequest = (path, body, options = {}) => {
  const origin = options.origin ?? "https://waydidi.example";
  const contentType = options.contentType ?? "application/json";
  const ip = options.ip ?? "198.51.100.42";
  const headers = {
    "cf-connecting-ip": ip,
    ...(origin ? { origin } : {}),
    ...(contentType ? { "content-type": contentType } : {}),
  };
  return new Request(`https://waydidi.example${path}`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
};

test("drizzle/0145_gift_cards_widget.sql is idempotent and enforces schema constraints", async () => {
  const migrationSql = await readFile(join(root, "drizzle/0145_gift_cards_widget.sql"), "utf8");
  const stmts = migrationStatements(migrationSql).map((s) => s.trim()).filter(Boolean);
  assert.ok(stmts.length >= 4, "Expected CREATE TABLE and indexes in 0145_gift_cards_widget.sql");

  // Re-running migration must succeed cleanly (idempotent)
  await d1.batch(stmts.map((s) => d1.prepare(s)));

  // Reject invalid status via CHECK constraint
  await assert.rejects(
    d1
      .prepare(
        `INSERT INTO gift_cards (
          id, code, amount_minor, remaining_minor, currency,
          purchaser_name, purchaser_email, recipient_name, recipient_email,
          personal_message, status, expires_at, created_at
        ) VALUES ('bad-1', 'WDG-AAAA-BBBB-CCCC', 100000, 100000, 'THB', 'A', 'a@b.com', 'B', 'b@b.com', NULL, 'hacked', '2028-01-01T00:00:00Z', '2026-12-07T00:00:00Z')`,
      )
      .run(),
  );

  // Reject remaining_minor > amount_minor via CHECK constraint
  await assert.rejects(
    d1
      .prepare(
        `INSERT INTO gift_cards (
          id, code, amount_minor, remaining_minor, currency,
          purchaser_name, purchaser_email, recipient_name, recipient_email,
          personal_message, status, expires_at, created_at
        ) VALUES ('bad-2', 'WDG-AAAA-BBBB-CCCD', 100000, 200000, 'THB', 'A', 'a@b.com', 'B', 'b@b.com', NULL, 'active', '2028-01-01T00:00:00Z', '2026-12-07T00:00:00Z')`,
      )
      .run(),
  );
});

test("gift card code generation uses WDG-XXXX-XXXX-XXXX format, unambiguous charset, and constant-time equality", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const code = giftCardsMod.generateGiftCardCode();
    assert.match(code, /^WDG-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    seen.add(code);
  }
  assert.equal(seen.size, 200, "Generated 200 unique cryptographic codes");

  assert.equal(giftCardsMod.codesMatchConstantTime("WDG-7K9P-4M2X-8R5Q", "WDG-7K9P-4M2X-8R5Q"), true);
  assert.equal(giftCardsMod.codesMatchConstantTime("WDG-7K9P-4M2X-8R5Q", "WDG-7K9P-4M2X-8R5R"), false);
  assert.equal(giftCardsMod.codesMatchConstantTime("WDG-7K9P", "WDG-7K9P-4M2X-8R5Q"), false);
  assert.equal(giftCardsMod.normalizeGiftCardCode(" wdg7k9p4m2x8r5q "), "WDG-7K9P-4M2X-8R5Q");
  assert.equal(giftCardsMod.maskGiftCardCode("WDG-7K9P-4M2X-8R5Q"), "WDG-••••-••••-8R5Q");
});

test("POST /api/gift-cards enforces CSRF, JSON content-type, server-side denominations, and strict Zod schema", async () => {
  // Cross-origin blocked
  const corsRes = await createRoute.POST(
    jsonRequest(
      "/api/gift-cards",
      {
        denominationThb: 2500,
        purchaserName: "Alice",
        purchaserEmail: "alice@example.com",
        recipientName: "Bob",
        recipientEmail: "bob@example.com",
      },
      { origin: "https://evil.example" },
    ),
  );
  assert.equal(corsRes.status, 403);

  // Non-JSON blocked
  const nonJsonRes = await createRoute.POST(
    jsonRequest("/api/gift-cards", "denominationThb=2500", { contentType: "text/plain" }),
  );
  assert.equal(nonJsonRes.status, 403);

  // Client-tampered denomination rejected (never trust client price)
  for (const badAmount of [1, 500, 999, 1500, -1000, 999999]) {
    const res = await createRoute.POST(
      jsonRequest("/api/gift-cards", {
        denominationThb: badAmount,
        purchaserName: "Alice",
        purchaserEmail: "alice@example.com",
        recipientName: "Bob",
        recipientEmail: "bob@example.com",
      }),
    );
    assert.equal(res.status, 400, `Expected 400 for arbitrary denomination ${badAmount}`);
  }

  // Mass-assignment attempt (status: "active" or amountMinor injection) rejected
  const massAssignRes = await createRoute.POST(
    jsonRequest("/api/gift-cards", {
      denominationThb: 1000,
      purchaserName: "Alice",
      purchaserEmail: "alice@example.com",
      recipientName: "Bob",
      recipientEmail: "bob@example.com",
      status: "active",
      amountMinor: 100,
    }),
  );
  assert.equal(massAssignRes.status, 400);

  // HTML/XSS in personalMessage rejected
  const xssRes = await createRoute.POST(
    jsonRequest("/api/gift-cards", {
      denominationThb: 1000,
      purchaserName: "Alice",
      purchaserEmail: "alice@example.com",
      recipientName: "Bob",
      recipientEmail: "bob@example.com",
      personalMessage: "<img src=x onerror=alert(1)>",
    }),
  );
  assert.equal(xssRes.status, 400);

  // Honeypot filled rejected
  const botRes = await createRoute.POST(
    jsonRequest("/api/gift-cards", {
      denominationThb: 1000,
      purchaserName: "Bot User",
      purchaserEmail: "bot@example.com",
      recipientName: "Target",
      recipientEmail: "target@example.com",
      company: "Spam Corp",
    }),
  );
  assert.equal(botRes.status, 400);
});

test("POST /api/gift-cards & POST /api/gift-cards/validate lifecycle: pending -> active -> expired/redeemed/void with zero PII leakage", async () => {
  const createRes = await createRoute.POST(
    jsonRequest(
      "/api/gift-cards",
      {
        denominationThb: 2500,
        purchaserName: "Somchai SecretSender",
        purchaserEmail: "secret.sender@private-domain.example",
        recipientName: "Nadia SecretRecipient",
        recipientEmail: "secret.recipient@private-domain.example",
        personalMessage: "Confidential birthday surprise message 42!",
      },
      { ip: "198.51.100.77" },
    ),
  );
  assert.equal(createRes.status, 201);
  assert.equal(createRes.headers.get("cache-control"), "private, no-store");

  const created = await createRes.json();
  assert.equal(created.ok, true);
  assert.equal(created.giftCard.status, "pending_payment");
  assert.equal(created.giftCard.currency, "THB");
  assert.equal(created.giftCard.amountMinor, 250_000);
  assert.equal(created.giftCard.remainingMinor, 250_000);
  assert.equal(created.giftCard.amountThb, 2500);
  assert.match(created.giftCard.code, /^WDG-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);

  const code = created.giftCard.code;

  // Validate while pending_payment -> not redeemable yet, zero PII
  const pendingRes = await validateRoute.POST(
    jsonRequest("/api/gift-cards/validate", { code }, { ip: "198.51.100.78" }),
  );
  assert.equal(pendingRes.status, 200);
  const pendingRaw = await pendingRes.text();
  const pendingJson = JSON.parse(pendingRaw);
  assert.equal(pendingJson.valid, false);
  assert.equal(pendingJson.redeemable, false);
  assert.equal(pendingJson.status, "pending_payment");
  for (const sensitive of [
    "Somchai",
    "SecretSender",
    "secret.sender@private-domain.example",
    "Nadia",
    "SecretRecipient",
    "secret.recipient@private-domain.example",
    "Confidential birthday",
  ]) {
    assert.equal(pendingRaw.includes(sensitive), false, `PII leaked in pending validate response: ${sensitive}`);
  }

  // Activate in D1 (simulating confirmed payment)
  await d1.prepare("UPDATE gift_cards SET status = 'active' WHERE code = ?").bind(code).run();

  // Validate active card using compact lowercase input without hyphens
  const compactCode = code.replace(/-/g, "").toLowerCase();
  const activeRes = await validateRoute.POST(
    jsonRequest("/api/gift-cards/validate", { code: compactCode }, { ip: "198.51.100.79" }),
  );
  assert.equal(activeRes.status, 200);
  const activeRaw = await activeRes.text();
  const activeJson = JSON.parse(activeRaw);
  assert.equal(activeJson.valid, true);
  assert.equal(activeJson.redeemable, true);
  assert.equal(activeJson.status, "active");
  assert.equal(activeJson.remainingMinor, 250_000);
  assert.equal(activeJson.remainingThb, 2500);
  assert.equal(activeJson.currency, "THB");
  assert.equal(activeJson.codeMasked, `WDG-••••-••••-${code.slice(-4)}`);
  for (const sensitive of [
    "Somchai",
    "secret.sender",
    "Nadia",
    "secret.recipient",
    "Confidential birthday",
  ]) {
    assert.equal(activeRaw.includes(sensitive), false, `PII leaked in active validate response: ${sensitive}`);
  }

  // Unknown code fails closed
  const unknownRes = await validateRoute.POST(
    jsonRequest("/api/gift-cards/validate", { code: "WDG-ZZZZ-ZZZZ-ZZZZ" }, { ip: "198.51.100.80" }),
  );
  assert.equal(unknownRes.status, 200);
  const unknownJson = await unknownRes.json();
  assert.equal(unknownJson.valid, false);
  assert.equal(unknownJson.status, "invalid");

  // Expired active card fails closed
  await d1
    .prepare("UPDATE gift_cards SET expires_at = '2020-01-01T00:00:00.000Z' WHERE code = ?")
    .bind(code)
    .run();
  const expiredRes = await validateRoute.POST(
    jsonRequest("/api/gift-cards/validate", { code }, { ip: "198.51.100.81" }),
  );
  const expiredJson = await expiredRes.json();
  assert.equal(expiredJson.valid, false);
  assert.equal(expiredJson.status, "expired");

  // Redeemed card fails closed with 0 remaining
  await d1
    .prepare("UPDATE gift_cards SET status = 'redeemed', remaining_minor = 0, expires_at = '2029-01-01T00:00:00.000Z' WHERE code = ?")
    .bind(code)
    .run();
  const redeemedRes = await validateRoute.POST(
    jsonRequest("/api/gift-cards/validate", { code }, { ip: "198.51.100.82" }),
  );
  const redeemedJson = await redeemedRes.json();
  assert.equal(redeemedJson.valid, false);
  assert.equal(redeemedJson.status, "redeemed");
  assert.equal(redeemedJson.remainingMinor, 0);

  // Voided card fails closed with 0 remaining
  await d1.prepare("UPDATE gift_cards SET status = 'void', remaining_minor = 250000 WHERE code = ?").bind(code).run();
  const voidRes = await validateRoute.POST(
    jsonRequest("/api/gift-cards/validate", { code }, { ip: "198.51.100.83" }),
  );
  const voidJson = await voidRes.json();
  assert.equal(voidJson.valid, false);
  assert.equal(voidJson.status, "void");
  assert.equal(voidJson.remainingMinor, 0);
});

test("POST /api/gift-cards/validate enforces rate limit to prevent code enumeration", async () => {
  const ip = "198.51.100.200";
  let lastStatus = 200;
  for (let i = 0; i < 22; i += 1) {
    const res = await validateRoute.POST(
      jsonRequest("/api/gift-cards/validate", { code: `WDG-2222-3333-${String(i).padStart(4, "2")}` }, { ip }),
    );
    lastStatus = res.status;
  }
  assert.equal(lastStatus, 429, "Expected 429 Too Many Requests after exceeding validation rate limit");
});

test("White-label widget config sanitizes partner slugs, builds safe iframe HTML, and preserves ?ref attribution", () => {
  assert.equal(widgetConfigMod.sanitizePartnerSlug("  Phuket Pearl Resort!! "), "phuket-pearl-resort");
  assert.equal(widgetConfigMod.sanitizePartnerSlug('"><script>alert(1)</script>'), "script-alert-1-script");
  assert.equal(widgetConfigMod.normalizeWidgetTheme("DARK"), "dark");
  assert.equal(widgetConfigMod.normalizeWidgetTheme("javascript:alert(1)"), "light");

  const snippet = widgetConfigMod.buildEmbedIframeSnippet({
    partner: 'andaman-resort" onload="alert(1)',
    origin: "Phuket International Airport (HKT)",
    theme: "dark",
    height: 480,
  });
  assert.ok(snippet.startsWith('<iframe src="https://waydidi.com/embed/quote?'));
  assert.ok(snippet.includes("partner=andaman-resort-onload-alert-1"));
  assert.ok(snippet.includes("theme=dark"));
  assert.ok(snippet.includes('height="480"'));
  assert.equal(snippet.includes("<script"), false);
  assert.equal(snippet.includes('onload="'), false);

  const handoff = new URL(
    widgetConfigMod.buildBookingHandoffUrl({
      partner: "samui-villas",
      origin: "Samui International Airport (USM)",
      destination: "Bophut / Chaweng / Choeng Mon Villa",
      pickupDate: "2026-12-25",
      passengers: 4,
      vehicleId: "comfort_suv",
    }),
  );
  assert.equal(handoff.origin, "https://waydidi.com");
  assert.equal(handoff.searchParams.get("ref"), "samui-villas");
  assert.equal(handoff.searchParams.get("pickup"), "Samui International Airport (USM)");
  assert.equal(handoff.searchParams.get("passengers"), "4");
  assert.equal(handoff.searchParams.get("vehicle"), "comfort_suv");
  assert.equal(handoff.searchParams.get("utm_source"), "embed_widget");
});

test("All Track 6 pages and components meet static security, metadata, and copy quality contracts", async () => {
  const ownedPages = [
    "app/hotels/page.tsx",
    "app/vacation-rentals/page.tsx",
    "app/embed/quote/page.tsx",
    "app/creators/page.tsx",
    "app/developers/page.tsx",
    "app/gift-cards/page.tsx",
    "app/sustainability/page.tsx",
    "app/press/page.tsx",
    "app/careers/page.tsx",
  ];
  const ownedComponents = [
    "components/ecosystem/widget-config.ts",
    "components/ecosystem/embed-quote-widget.tsx",
    "components/ecosystem/widget-builder.tsx",
    "components/ecosystem/commission-calculator.tsx",
    "components/ecosystem/creator-apply-form.tsx",
    "components/ecosystem/developers-portal.tsx",
    "components/ecosystem/gift-card-studio.tsx",
    "components/ecosystem/copy-text-button.tsx",
  ];

  for (const relPath of ownedPages) {
    const content = await readFile(join(root, relPath), "utf8");
    assert.ok(content.includes("export const metadata"), `${relPath} must export Next.js metadata`);
    assert.equal(content.includes("dangerouslySetInnerHTML"), false, `${relPath} must not use dangerouslySetInnerHTML`);
    assert.equal(/lorem ipsum/i.test(content), false, `${relPath} must not contain lorem ipsum`);
  }

  for (const relPath of [...ownedPages, ...ownedComponents]) {
    const content = await readFile(join(root, relPath), "utf8");
    assert.equal(content.includes("dangerouslySetInnerHTML"), false, `${relPath} must not use dangerouslySetInnerHTML`);
    assert.equal(/sk_live_|pk_live_|whsec_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,}/.test(content), false, `${relPath} must not contain hardcoded secrets`);
  }
});
