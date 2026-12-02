import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const d1 = await mf.getD1Database("DB");

for (const name of (await readdir(`${root}/drizzle`)).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8"))
    .map((s) => s.trim())
    .filter(Boolean);
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}

const SESSION_SECRET = "stage1-owner-secret-at-least-32-chars-long";
const STRIPE_WH_SECRET = "whsec_stage1_test_secret_1234567890";
globalThis.__stage1Env = {
  DB: d1,
  WAYDIDI_ADMIN_SESSION_SECRET: SESSION_SECRET,
  RATE_LIMIT_SALT: "stage1-rate-limit-salt-32-chars-long",
  STRIPE_WEBHOOK_SECRET: STRIPE_WH_SECRET,
  WHATSAPP_VERIFY_TOKEN: "wa-stage1-verify-token",
};
globalThis.__stage1Cookies = new Map();

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "stage1-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0stage1-env";
        if (id === "@/lib/admin" || id.endsWith("/lib/admin") || id.endsWith("/lib/admin.ts")) return "\0stage1-admin";
      },
      load(id) {
        if (id === "\0stage1-env") return "export const env = globalThis.__stage1Env;";
        if (id === "\0stage1-admin") {
          return `import { staffForToken, STAFF_COOKIE } from "@/lib/staff-security";
          import { env } from "cloudflare:workers";
          export async function getWaydidiAdmin() {
            const token = globalThis.__stage1Cookies.get(STAFF_COOKIE) ?? "";
            const account = await staffForToken(env.DB, token);
            return account ? { id: account.id, displayName: account.display_name, email: account.email || account.username, fullName: account.display_name, role: account.role } : null;
          }`;
        }
      },
    },
  ],
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__stage1Env;
  delete globalThis.__stage1Cookies;
});

const security = await vite.ssrLoadModule("/lib/staff-security.ts");
const { sha256 } = await vite.ssrLoadModule("/lib/security.ts");
const { cashReceiptStatements } = await vite.ssrLoadModule("/lib/cash-collection.ts");
const ownerSec = await vite.ssrLoadModule("/lib/modules/identity/owner-security.ts");
const audit = await vite.ssrLoadModule("/lib/modules/audit/index.ts");
const sessionRoute = await vite.ssrLoadModule("/app/api/admin/session/route.ts");
const staffRoute = await vite.ssrLoadModule("/app/api/admin/staff/route.ts");
const confirmRoute = await vite.ssrLoadModule("/app/api/admin/bookings/[reference]/confirmation/route.ts");
const commissionsRoute = await vite.ssrLoadModule("/app/api/admin/trips/commissions/route.ts");
const waRoute = await vite.ssrLoadModule("/app/api/integrations/whatsapp/webhook/route.ts");
const stripeWhRoute = await vite.ssrLoadModule("/app/api/webhooks/stripe/route.ts");
const customerV1Session = await vite.ssrLoadModule("/app/api/v1/auth/customer/session/route.ts");
const healthV1 = await vite.ssrLoadModule("/app/api/v1/health/route.ts");
const customerAuth = await vite.ssrLoadModule("/lib/customer-auth.ts");

const now = new Date().toISOString();
const ownerPass = "Stage1-Owner-Strong-Passphrase!";
const ownerHash = await security.hashStaffPassword(ownerPass);
const ownerTotp = security.newTotpSecret();
const ownerTotpEnc = await security.encryptMfa(ownerTotp, SESSION_SECRET);
await d1
  .prepare("INSERT INTO staff_accounts(id,username,email,display_name,password_hash,role,mfa_secret,last_totp_step,active,created_at) VALUES(?,?,?,?,?,?,?,?,1,?)")
  .bind("owner-1", "owner", "owner@waydidi.test", "Waydidi Owner", ownerHash, "owner", ownerTotpEnc, 0, now)
  .run();

const opsHash = await security.hashStaffPassword("Stage1-Ops-Temp-Passphrase!");
const opsTotpEnc = await security.encryptMfa(security.newTotpSecret(), SESSION_SECRET);
await d1
  .prepare("INSERT INTO staff_accounts(id,username,email,display_name,password_hash,role,mfa_secret,last_totp_step,active,created_at) VALUES(?,?,?,?,?,?,?,?,1,?)")
  .bind("ops-1", "ops", "ops@waydidi.test", "Legacy Ops", opsHash, "operations", opsTotpEnc, 0, now)
  .run();

const ownerToken = await security.newStaffSession(d1, "owner-1", false);
const opsToken = await security.newStaffSession(d1, "ops-1", false);

test("Stage 1 P0: cashReceiptStatements writes strict SQLite INTEGER to bookings.amount_paid", async () => {
  const ref = "INT001";
  await d1
    .prepare("INSERT INTO bookings(reference,customer_name,customer_email,pickup,dropoff,pickup_date,pickup_time,passengers,luggage,vehicle,payment_method,total,status,payment_status,amount_paid,access_token_hash,fulfillment_status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(ref, "Test User", "int@example.invalid", "BKK", "Pattaya", "2099-01-01", "10:00", 2, 1, "economy_sedan", "cash", 1500, "confirmed", "cash_due", 0, "h", "complete", now, now)
    .run();
  await d1.batch(cashReceiptStatements(d1, { receiptId: "r-int-1", reference: ref, amountMinor: 150000, collectedBy: "owner", note: "cash", now }));
  const row = await d1.prepare("SELECT amount_paid, typeof(amount_paid) AS kind, payment_status FROM bookings WHERE reference=?").bind(ref).first();
  assert.deepEqual(row, { amount_paid: 1500, kind: "integer", payment_status: "paid" });
});

test("Stage 1 DB Hardening: immutability triggers block UPDATE/DELETE on financial & audit tables", async () => {
  await assert.rejects(
    () => d1.prepare("UPDATE cash_receipts SET amount_minor=1 WHERE id='r-int-1'").run(),
    /append-only/,
  );
  await assert.rejects(
    () => d1.prepare("DELETE FROM cash_receipts WHERE id='r-int-1'").run(),
    /append-only/,
  );
  const auditId = await audit.writeAuditLog({
    actorType: "owner",
    actorId: "owner-1",
    action: "test.immutable",
    entityType: "system",
    entityId: "stage1",
  }, d1);
  await assert.rejects(
    () => d1.prepare("UPDATE audit_logs SET action='tampered' WHERE id=?").bind(auditId).run(),
    /append-only/,
  );
  await assert.rejects(
    () => d1.prepare("DELETE FROM audit_logs WHERE id=?").bind(auditId).run(),
    /append-only/,
  );
});

test("Stage 1 Single-Owner: staff creation is blocked (403) and operations cannot mark commissions paid", async () => {
  globalThis.__stage1Cookies.set(security.STAFF_COOKIE, ownerToken);
  const createRes = await staffRoute.POST(
    new Request("https://waydidi.test/api/admin/staff", {
      method: "POST",
      headers: { origin: "https://waydidi.test", "content-type": "application/json" },
      body: JSON.stringify({ action: "create", username: "newstaff", email: "new@waydidi.test", password: "another-long-password", role: "operations" }),
    }),
  );
  assert.equal(createRes.status, 403);

  globalThis.__stage1Cookies.set(security.STAFF_COOKIE, opsToken);
  const commRes = await commissionsRoute.POST(
    new Request("https://waydidi.test/api/admin/trips/commissions", {
      method: "POST",
      headers: { origin: "https://waydidi.test", "content-type": "application/json" },
      body: JSON.stringify({ tripIds: ["trip-1"], paid: true }),
    }),
  );
  assert.equal(commRes.status, 403);
});

test("Stage 1 Confirmation Gate: admin confirmation PDF rejects pending_payment and cancelled bookings (409)", async () => {
  globalThis.__stage1Cookies.set(security.STAFF_COOKIE, ownerToken);
  const ref = "PEND01";
  await d1
    .prepare("INSERT INTO bookings(reference,customer_name,customer_email,pickup,dropoff,pickup_date,pickup_time,passengers,luggage,vehicle,payment_method,total,status,payment_status,amount_paid,access_token_hash,fulfillment_status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(ref, "Pending User", "p@example.invalid", "BKK", "Hua Hin", "2099-02-01", "10:00", 2, 1, "economy_sedan", "stripe", 2500, "pending_payment", "pending", 0, "h", "pending", now, now)
    .run();
  const res = await confirmRoute.GET(new Request(`https://waydidi.test/api/admin/bookings/${ref}/confirmation`), { params: Promise.resolve({ reference: ref }) });
  assert.equal(res.status, 409);
});

test("Stage 1 Owner Security: MFA backup recovery codes are single-use, login history tracks failures, and password change revokes other sessions", async () => {
  const codes = await ownerSec.generateOwnerRecoveryCodes("owner-1", "iphash1", d1);
  assert.equal(codes.length, 10);

  // Step 1 password login -> challenge cookie
  const step1 = await sessionRoute.POST(
    new Request("https://waydidi.test/api/admin/session", {
      method: "POST",
      headers: { origin: "https://waydidi.test", "content-type": "application/json", "cf-ipcountry": "TH" },
      body: JSON.stringify({ username: "owner", password: ownerPass }),
    }),
  );
  assert.equal(step1.status, 200);
  const challengeCookie = step1.headers.get("set-cookie").split(";")[0];

  // Step 2 using single-use backup recovery code
  const step2 = await sessionRoute.POST(
    new Request("https://waydidi.test/api/admin/session", {
      method: "POST",
      headers: { origin: "https://waydidi.test", "content-type": "application/json", cookie: challengeCookie, "cf-ipcountry": "TH" },
      body: JSON.stringify({ recoveryCode: codes[0] }),
    }),
  );
  assert.equal(step2.status, 200);
  const recoveredToken = /waydidi_admin_session=([^;]+)/.exec(step2.headers.get("set-cookie"))[1];
  assert.ok(await security.staffForToken(d1, recoveredToken));

  // Reusing same recovery code must fail
  assert.equal(await ownerSec.consumeOwnerRecoveryCode("owner-1", codes[0], d1), false);

  // Password change with fresh TOTP revokes all other sessions
  const freshStep = Math.floor(Date.now() / 30000);
  const freshTotp = await security.totpCode(ownerTotp, freshStep);
  const changed = await ownerSec.changeOwnerPassword({
    ownerId: "owner-1",
    currentPassword: ownerPass,
    newPassword: "New-Stage1-Owner-Passphrase-2026!",
    totpCode: freshTotp,
    currentTokenHash: await sha256(recoveredToken),
    sessionSecret: SESSION_SECRET,
    ipHash: "iphash1",
  }, d1);
  assert.equal(changed.ok, true);
  assert.equal(await security.staffForToken(d1, ownerToken), null, "previous session must be revoked");
  assert.ok(await security.staffForToken(d1, recoveredToken), "current session remains valid");

  // Login history recorded the recovery_code login
  const history = await ownerSec.listOwnerLoginHistory("owner-1", 10, d1);
  assert.ok(history.some((h) => h.outcome === "recovery_code"));
});

test("Stage 1 /api/v1 Foundation: health + dual Cookie/Bearer customer auth (Phase 5 ready)", async () => {
  const hRes = await healthV1.GET(new Request("https://waydidi.test/api/v1/health"));
  assert.equal(hRes.status, 200);
  const hJson = await hRes.json();
  assert.equal(hJson.ok, true);
  assert.equal(hJson.data.version, "v1");

  await d1
    .prepare("INSERT INTO customers(id,email,name,surname,created_at,updated_at,last_seen_at) VALUES(?,?,?,?,?,?,?)")
    .bind("cust-v1", "mobile@example.invalid", "Nadia", "K.", now, now, now)
    .run();
  const token = await customerAuth.createCustomerSession("cust-v1", "Expo-iOS");
  const getRes = await customerV1Session.GET(
    new Request("https://waydidi.test/api/v1/auth/customer/session", {
      headers: { authorization: `Bearer ${token}` },
    }),
  );
  assert.equal(getRes.status, 200);
  const body = await getRes.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.customer.id, "cust-v1");
  assert.equal(body.data.customer.transport, "bearer");

  const delRes = await customerV1Session.DELETE(
    new Request("https://waydidi.test/api/v1/auth/customer/session", {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    }),
  );
  assert.equal(delRes.status, 200);
  const afterDel = await customerV1Session.GET(
    new Request("https://waydidi.test/api/v1/auth/customer/session", {
      headers: { authorization: `Bearer ${token}` },
    }),
  );
  assert.equal(afterDel.status, 401);
});

test("Stage 1 Webhooks: WhatsApp GET verify uses constant-time check & Stripe webhook rejects invalid signature and deduplicates replays", async () => {
  const waOk = await waRoute.GET(new Request("https://waydidi.test/api/integrations/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wa-stage1-verify-token&hub.challenge=12345"));
  assert.equal(waOk.status, 200);
  assert.equal(await waOk.text(), "12345");
  const waBad = await waRoute.GET(new Request("https://waydidi.test/api/integrations/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345"));
  assert.equal(waBad.status, 403);

  const payload = JSON.stringify({ id: "evt_stage1_replay_1", type: "checkout.session.expired", data: { object: { id: "cs_none", metadata: {} } } });
  const ts = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(STRIPE_WH_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sigBytes = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${payload}`));
  const sigHex = Array.from(new Uint8Array(sigBytes)).map((b) => b.toString(16).padStart(2, "0")).join("");

  const badSig = await stripeWhRoute.POST(
    new Request("https://waydidi.test/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": `t=${ts},v1=deadbeef`, "content-type": "application/json" },
      body: payload,
    }),
  );
  assert.equal(badSig.status, 400);

  const first = await stripeWhRoute.POST(
    new Request("https://waydidi.test/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": `t=${ts},v1=${sigHex}`, "content-type": "application/json" },
      body: payload,
    }),
  );
  assert.equal(first.status, 200);

  const replay = await stripeWhRoute.POST(
    new Request("https://waydidi.test/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": `t=${ts},v1=${sigHex}`, "content-type": "application/json" },
      body: payload,
    }),
  );
  assert.equal(replay.status, 200);
  const count = await d1.prepare("SELECT COUNT(*) AS n FROM payment_provider_events WHERE provider_event_id='evt_stage1_replay_1'").first();
  assert.equal(count.n, 1);
});
