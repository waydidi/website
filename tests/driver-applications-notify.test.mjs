import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { Miniflare } from "miniflare";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");

const env = {
  DB: db,
  WAYDIDI_PUBLIC_URL: "https://waydidi.com",
  RATE_LIMIT_SALT: "test-salt",
  TELEGRAM_BOT_TOKEN: "tg-test-token",
  TELEGRAM_CHAT_ID: "-100999",
  RESEND_API_KEY: "re_test_key",
  BOOKING_FROM_EMAIL: "Waydidi <bookings@waydidi.com>",
  BOOKING_ALERT_EMAIL: "ops@waydidi.com, fleet@waydidi.com",
};
let isAdminMock = true;
globalThis.__drvNotifyTest = { env, getAdmin: () => (isAdminMock ? { id: "admin-1", role: "owner" } : null) };

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "drv-notify-mocks",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0drv-env";
        if (id === "@/lib/admin" || id.endsWith("/lib/admin")) return "\0drv-admin";
        if (id === "@/lib/customer-auth" || id.endsWith("/lib/customer-auth")) return "\0drv-rate";
        if (id === "@/lib/turnstile" || id.endsWith("/lib/turnstile")) return "\0drv-turnstile";
      },
      load(id) {
        if (id === "\0drv-env") return "export const env = globalThis.__drvNotifyTest.env;";
        if (id === "\0drv-admin") return "export async function getWaydidiAdmin(){ return globalThis.__drvNotifyTest.getAdmin(); }";
        if (id === "\0drv-rate") return "export async function overRateLimit(){ return false; }";
        if (id === "\0drv-turnstile") return 'export const TURNSTILE_FAILED = { error: "Turnstile failed" }; export async function verifyTurnstile(){ return true; }';
      },
    },
  ],
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__drvNotifyTest;
});

await db.prepare(`CREATE TABLE IF NOT EXISTS driver_applications (
  id TEXT PRIMARY KEY,
  applicant_type TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  city TEXT NOT NULL,
  vehicle TEXT NOT NULL,
  vehicle_year TEXT,
  fleet_size TEXT,
  languages TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL
)`).run();

const refMod = await vite.ssrLoadModule("/lib/driver-application-ref.ts");
const emailMod = await vite.ssrLoadModule("/lib/email.ts");
const driversRoute = await vite.ssrLoadModule("/app/api/drivers/route.ts");
const adminRoute = await vite.ssrLoadModule("/app/api/admin/driver-applications/route.ts");

let fetchCalls = [];
let fetchResponder = async (url) => {
  if (String(url).includes("api.telegram.org")) {
    return Response.json({ ok: true, result: { message_id: 777, chat: { id: -100999 } } });
  }
  if (String(url).includes("api.resend.com")) {
    return Response.json({ id: "email_123" }, { status: 200 });
  }
  return Response.json({ ok: true });
};

globalThis.fetch = async (url, init) => {
  const headers = Object.fromEntries(new Headers(init?.headers ?? {}).entries());
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  fetchCalls.push({ url: String(url), headers, body });
  return fetchResponder(url, init, body);
};

beforeEach(async () => {
  await db.prepare("DELETE FROM driver_applications").run();
  fetchCalls = [];
  isAdminMock = true;
  env.TELEGRAM_BOT_TOKEN = "tg-test-token";
  env.TELEGRAM_CHAT_ID = "-100999";
  env.RESEND_API_KEY = "re_test_key";
  env.BOOKING_FROM_EMAIL = "Waydidi <bookings@waydidi.com>";
  env.BOOKING_ALERT_EMAIL = "ops@waydidi.com, fleet@waydidi.com";
  env.WAYDIDI_PUBLIC_URL = "https://waydidi.com";
  fetchResponder = async (url) => {
    if (String(url).includes("api.telegram.org")) {
      return Response.json({ ok: true, result: { message_id: 777, chat: { id: -100999 } } });
    }
    return Response.json({ id: "email_123" }, { status: 200 });
  };
});

test("driver-application-ref: deterministic ref formatting, Telegram HTML escaping, vehicle labels, and inline admin button", () => {
  assert.equal(refMod.formatDriverApplicationRef("a1b2-c3d4-e5f6-7890"), "DRV-A1B2C3");
  assert.equal(refMod.formatDriverApplicationRef("9f8e7d6c-5b4a-4321-8888-111122223333"), "DRV-9F8E7D");
  assert.equal(refMod.formatVehicleLabel("van", "2024", "6"), "Van / minivan (2024) · Fleet size: 6");
  assert.equal(refMod.formatVehicleLabel("none"), "No vehicle yet");

  const longNote = "<b>Note</b> & " + "x".repeat(450);
  const card = refMod.buildDriverApplicationTelegramCard(
    {
      id: "a1b2-c3d4-e5f6",
      reference: "DRV-A1B2C3",
      applicantType: "fleet",
      fullName: 'Somchai <script>"Boss"</script>',
      email: "somchai@example.com",
      phone: "+66 81-234-5678",
      city: "Phuket & Krabi",
      vehicle: "van",
      vehicleYear: "2024",
      fleetSize: "5",
      languages: "Thai, English <EN>",
      message: longNote,
    },
    "https://waydidi.com/",
  );

  assert.match(card.text, /^<b>New Waydidi driver application · DRV-A1B2C3<\/b>/);
  assert.match(card.text, /Type: Fleet owner/);
  assert.match(card.text, /Name: Somchai &lt;script&gt;&quot;Boss&quot;&lt;\/script&gt;/);
  assert.match(card.text, /City: Phuket &amp; Krabi/);
  assert.match(card.text, /Vehicle: Van \/ minivan \(2024\) · Fleet size: 5/);
  assert.match(card.text, /Languages: Thai, English &lt;EN&gt;/);
  assert.doesNotMatch(card.text, /<script>/);
  const notesLine = card.text.split("\n").find((l) => l.startsWith("Notes: ")) ?? "";
  assert.ok(notesLine.length < 430, "notes must be capped to first 400 raw chars before escaping");
  assert.deepEqual(card.keyboard, [[{ text: "Review in Admin", url: "https://waydidi.com/admin/drivers?tab=applications" }]]);

  const wa = refMod.buildDriverDocsWhatsAppUrl("DRV-A1B2C3", "Somchai");
  assert.ok(wa.startsWith("https://wa.me/66632064884?text="));
  assert.match(decodeURIComponent(wa), /DRV-A1B2C3/);
  assert.match(decodeURIComponent(wa), /Somchai/);
});

test("email helpers: confirmation checklist, ops comma-split recipients, idempotency keys, HTML escaping, and missing-config safety", async () => {
  const summary = {
    id: "11223344-5566-7788-9900-aabbccddeeff",
    reference: "DRV-112233",
    applicantType: "individual",
    fullName: "Niran <Driver>",
    email: "niran@example.com",
    phone: "+66 89 111 2222",
    city: "Bangkok",
    vehicle: "suv",
    vehicleYear: "2023",
    fleetSize: null,
    languages: "Thai, English",
    message: "Airport & city transfers",
  };

  const cRes = await emailMod.sendDriverApplicationConfirmationEmail(summary);
  assert.equal(cRes.status, "sent");
  const confirmCall = fetchCalls[0];
  assert.equal(confirmCall.headers["idempotency-key"], `driver-apply-confirm-${summary.id}`);
  assert.deepEqual(confirmCall.body.to, ["niran@example.com"]);
  assert.match(confirmCall.body.html, /DRV-112233/);
  assert.match(confirmCall.body.html, /Niran &lt;Driver&gt;/);
  assert.doesNotMatch(confirmCall.body.html, /<Driver>/);
  assert.match(confirmCall.body.html, /Valid Thai public driving licence/);
  assert.match(confirmCall.body.html, /ID card or passport/);
  assert.match(confirmCall.body.html, /Vehicle registration/);
  assert.match(confirmCall.body.html, /Passenger-covering insurance/);
  assert.match(confirmCall.body.html, /https:\/\/wa\.me\/66632064884\?text=/);
  assert.match(confirmCall.body.html, /support@waydidi\.com/);

  const oRes = await emailMod.sendDriverApplicationOpsAlertEmail({ ...summary, origin: "https://waydidi.com" });
  assert.equal(oRes.status, "sent");
  const opsCall = fetchCalls[1];
  assert.equal(opsCall.headers["idempotency-key"], `driver-apply-ops-${summary.id}`);
  assert.deepEqual(opsCall.body.to, ["ops@waydidi.com", "fleet@waydidi.com"]);
  assert.equal(opsCall.body.subject, "New driver application · Niran <Driver> (Bangkok) · DRV-112233");
  assert.match(opsCall.body.html, /https:\/\/waydidi\.com\/admin\/drivers\?tab=applications/);

  // Missing config fails cleanly without calling fetch
  fetchCalls = [];
  env.BOOKING_ALERT_EMAIL = "";
  const noOps = await emailMod.sendDriverApplicationOpsAlertEmail(summary);
  assert.equal(noOps.status, "pending_configuration");
  assert.equal(fetchCalls.length, 0);

  env.RESEND_API_KEY = "";
  const noKey = await emailMod.sendDriverApplicationConfirmationEmail(summary);
  assert.equal(noKey.status, "pending_configuration");
  assert.equal(fetchCalls.length, 0);
});

test("POST /api/drivers: inserts row, fires Telegram + applicant email + ops email in parallel, and stays 200 OK on provider failures", async () => {
  const payload = {
    applicantType: "individual",
    fullName: "Arthit S.",
    email: "arthit@example.com",
    phone: "+66 81 555 0199",
    city: "Chiang Mai",
    vehicle: "sedan",
    vehicleYear: "2022",
    languages: "Thai, English",
    message: "Available for airport & day tours.",
  };

  const makeReq = () =>
    new Request("https://waydidi.com/api/drivers", {
      method: "POST",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
    });

  // 1) All 3 notifications succeed
  const res = await driversRoute.POST(makeReq());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.match(data.reference, /^DRV-[A-Z0-9]{6}$/);
  assert.equal(data.reference, refMod.formatDriverApplicationRef(data.id));
  assert.deepEqual(data.notifications, { telegram: true, applicantEmail: true, opsEmail: true });

  const row = await db.prepare("SELECT id, full_name, status FROM driver_applications WHERE id=?").bind(data.id).first();
  assert.equal(row.full_name, "Arthit S.");
  assert.equal(row.status, "new");

  const tgCall = fetchCalls.find((c) => c.url.includes("api.telegram.org/bot"));
  assert.ok(tgCall, "Telegram card sent");
  assert.match(tgCall.body.text, new RegExp(data.reference));
  assert.equal(fetchCalls.filter((c) => c.url.includes("api.resend.com")).length, 2);

  // 2) Provider failures NEVER cause 500 after DB insert
  fetchCalls = [];
  fetchResponder = async (url) => {
    if (String(url).includes("api.telegram.org")) throw new Error("network down");
    return Response.json({ message: "provider outage" }, { status: 500 });
  };
  const resDegraded = await driversRoute.POST(makeReq());
  assert.equal(resDegraded.status, 200);
  assert.equal(resDegraded.headers.get("cache-control"), "no-store");
  const dataDegraded = await resDegraded.json();
  assert.equal(dataDegraded.ok, true);
  assert.deepEqual(dataDegraded.notifications, { telegram: false, applicantEmail: false, opsEmail: false });
  const totalRows = await db.prepare("SELECT COUNT(*) AS n FROM driver_applications").first();
  assert.equal(totalRows.n, 2);
});

test("PATCH /api/admin/driver-applications: enforces auth/404 and gates approval/decline emails strictly on status change & notifyApplicant", async () => {
  const appId = "abcdef12-3456-4789-abcd-ef0123456789";
  const expectedRef = "DRV-ABCDEF";
  await db
    .prepare("INSERT INTO driver_applications(id,applicant_type,full_name,email,phone,city,vehicle,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
    .bind(appId, "individual", "Kanya P.", "kanya@example.com", "+66 82 333 4444", "Phuket", "suv", "new", new Date().toISOString())
    .run();

  const patchReq = (body) =>
    new Request("https://waydidi.com/api/admin/driver-applications", {
      method: "PATCH",
      headers: {
        origin: "https://waydidi.com",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });

  // Unauthenticated -> 401
  isAdminMock = false;
  assert.equal((await adminRoute.PATCH(patchReq({ id: appId, status: "approved" }))).status, 401);
  isAdminMock = true;

  // Missing row -> 404
  assert.equal((await adminRoute.PATCH(patchReq({ id: "missing-id", status: "approved" }))).status, 404);

  // new -> approved (default notifyApplicant=true) -> sends approved email once
  const r1 = await adminRoute.PATCH(patchReq({ id: appId, status: "approved" }));
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get("cache-control"), "no-store");
  assert.deepEqual(await r1.json(), { ok: true, reference: expectedRef, emailSent: true });
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].headers["idempotency-key"], `driver-apply-status-${appId}-approved`);
  assert.deepEqual(fetchCalls[0].body.to, ["kanya@example.com"]);
  assert.match(fetchCalls[0].body.html, /https:\/\/wa\.me\/66632064884\?text=/);

  // Re-sending same status (approved -> approved) -> ZERO duplicate email
  fetchCalls = [];
  const r2 = await adminRoute.PATCH(patchReq({ id: appId, status: "approved" }));
  assert.equal(r2.status, 200);
  assert.deepEqual(await r2.json(), { ok: true, reference: expectedRef, emailSent: false });
  assert.equal(fetchCalls.length, 0);

  // Non-terminal transition (approved -> reviewed) -> ZERO email
  const r3 = await adminRoute.PATCH(patchReq({ id: appId, status: "reviewed" }));
  assert.equal(r3.status, 200);
  assert.deepEqual(await r3.json(), { ok: true, reference: expectedRef, emailSent: false });
  assert.equal(fetchCalls.length, 0);

  // reviewed -> declined with notifyApplicant: false -> updates DB, ZERO email
  const r4 = await adminRoute.PATCH(patchReq({ id: appId, status: "declined", notifyApplicant: false }));
  assert.equal(r4.status, 200);
  assert.deepEqual(await r4.json(), { ok: true, reference: expectedRef, emailSent: false });
  assert.equal(fetchCalls.length, 0);
  const afterSilent = await db.prepare("SELECT status FROM driver_applications WHERE id=?").bind(appId).first();
  assert.equal(afterSilent.status, "declined");

  // Reset to reviewed, then transition reviewed -> declined with notifyApplicant omitted (default true) -> sends declined email
  await db.prepare("UPDATE driver_applications SET status='reviewed' WHERE id=?").bind(appId).run();
  const r5 = await adminRoute.PATCH(patchReq({ id: appId, status: "declined" }));
  assert.equal(r5.status, 200);
  assert.deepEqual(await r5.json(), { ok: true, reference: expectedRef, emailSent: true });
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].headers["idempotency-key"], `driver-apply-status-${appId}-declined`);
  assert.match(fetchCalls[0].body.html, /unable to move forward right now/);
});
