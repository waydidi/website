import assert from "node:assert/strict";
import test, { after } from "node:test";
import { createServer } from "vite";
import { Miniflare } from "miniflare";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const d1 = await mf.getD1Database("DB");
for (const name of (await readdir(root + "/drizzle")).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(root + "/drizzle/" + name, "utf8"));
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}

const r2Files = new Map();
const sentEmails = [];
const state = (globalThis.__adminDashTest = {
  admin: { id: "staff-1", displayName: "Owner", email: "owner@example.invalid", fullName: "Owner", role: "owner" },
  emailBehavior: (input) => {
    sentEmails.push(input);
    if (input.to === "fail-copy@example.com") return { status: "failed" };
    return { status: "sent", providerId: "msg-" + sentEmails.length };
  },
  env: {
    DB: d1,
    TRIP_SECRET: "test-trip-secret-32-chars-minimum-0000",
    WAYDIDI_ADMIN_SESSION_SECRET: "test-admin-secret-32-chars-minimum-0000",
    BUCKET: {
      put: async (key, body) => {
        r2Files.set(key, new Uint8Array(body instanceof Uint8Array ? body : await new Response(body).arrayBuffer()));
      },
      get: async (key) => (r2Files.has(key) ? { arrayBuffer: async () => r2Files.get(key) } : null),
    },
  },
});

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "admin-dash-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0ad-env";
        const norm = id.replace(/\\/g, "/");
        if (norm === "@/lib/admin" || /\/lib\/admin(\.ts)?$/.test(norm)) return "\0ad-admin";
        if (norm === "@/lib/email" || /\/lib\/email(\.ts)?$/.test(norm)) return "\0ad-email";
      },
      load(id) {
        if (id === "\0ad-env") return "export const env = globalThis.__adminDashTest.env;";
        if (id === "\0ad-admin") return "export async function getWaydidiAdmin(){ return globalThis.__adminDashTest.admin; }";
        if (id === "\0ad-email") {
          return "export async function sendConfirmationEmail(input){ return globalThis.__adminDashTest.emailBehavior(input); }";
        }
      },
    },
  ],
  server: { middlewareMode: true },
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__adminDashTest;
});

const metrics = await vite.ssrLoadModule("/lib/admin-overview-metrics.ts");
const overviewMod = await vite.ssrLoadModule("/lib/admin-overview.ts");
const confirmRoute = await vite.ssrLoadModule("/app/api/admin/bookings/[reference]/confirmation/route.ts");
const refreshMod = await vite.ssrLoadModule("/lib/confirmation-refresh.ts");
const navCountsRoute = await vite.ssrLoadModule("/app/api/admin/nav-counts/route.ts");
const staffSecurity = await vite.ssrLoadModule("/lib/staff-security.ts");

async function insertBooking({
  ref,
  status = "confirmed",
  pickupDate,
  pickupTime = "10:00",
  total = 2500,
  createdAt,
  customerEmail = "lead@example.com",
  emailStatus = "sent",
  pdfKey = `confirmations/${ref}.pdf`,
  flightNumber = null,
  flightStatus = null,
  returnDate = null,
  returnTime = null,
}) {
  const now = createdAt ?? new Date().toISOString();
  await d1
    .prepare(
      "INSERT INTO bookings(reference,customer_name,customer_email,customer_phone,pickup,dropoff,pickup_date,pickup_time,passengers,luggage,vehicle,payment_method,total,status,email_status,created_at,access_token_hash,updated_at,pdf_key,flight_number,flight_status,return_date,return_time) VALUES(?,'Alex',?,'+66810000000','Suvarnabhumi Airport','Pattaya Hotel',?,?,2,2,'economy_sedan','card',?,?,?,?,?,?,?,?,?,?,?)",
    )
    .bind(ref, customerEmail, pickupDate, pickupTime, total, status, emailStatus, now, "tok-" + ref, now, pdfKey, flightNumber, flightStatus, returnDate, returnTime)
    .run();
}

test("pure metrics: computeMargin30 sums confirmed/completed revenue, costs, counts, and net margin", () => {
  const result = metrics.computeMargin30(
    [
      { reference: "B1", status: "confirmed", total: 3000 },
      { reference: "B2", status: "completed", total: 5000 },
      { reference: "B3", status: "confirmed", total: 2000 },
      { reference: "B4", status: "pending_payment", total: 9999 },
      { reference: "B5", status: "cancelled", total: 4000 },
      { reference: "B6", status: "refunded", total: 1500 },
    ],
    [
      { bookingReference: "B1", totalDriverCost: 1800 },
      { bookingReference: "B2", totalDriverCost: 3100 },
      { bookingReference: "B3", totalDriverCost: null },
      { bookingReference: "ORPHAN", totalDriverCost: 700 },
    ],
  );
  assert.deepEqual(result, {
    revenue30: 10000,
    driverCost30: 4900,
    netMargin30: 5100,
    costedBookings: 2,
    revenueBookings: 3,
  });
});

test("pure metrics: computeTodayDispatch classifies all dispatch stages and excludes non-today rides", () => {
  const today = "2026-12-10";
  const summary = metrics.computeTodayDispatch(
    [
      { pickupDate: today, status: "confirmed", driverId: null, driverStatus: null },
      { pickupDate: today, status: "confirmed", driverId: "d1", driverStatus: "assigned" },
      { pickupDate: today, status: "confirmed", driverId: "d2", driverStatus: null },
      { pickupDate: today, status: "confirmed", driverId: "d3", driverStatus: "going_to_standby" },
      { pickupDate: today, status: "confirmed", driverId: "d4", driverStatus: "standby" },
      { pickupDate: today, status: "confirmed", driverId: "d5", driverStatus: "passenger_verified" },
      { pickupDate: today, status: "confirmed", driverId: "d6", driverStatus: "trip_started" },
      { pickupDate: today, status: "confirmed", driverId: "d7", driverStatus: "passenger_picked_up" },
      { pickupDate: today, status: "confirmed", driverId: "d8", driverStatus: "completed" },
      { pickupDate: today, status: "completed", driverId: null, driverStatus: null },
      { pickupDate: today, status: "pending_payment", driverId: null, driverStatus: null },
      { pickupDate: "2026-12-11", status: "confirmed", driverId: null, driverStatus: null },
    ],
    today,
    2,
  );
  assert.deepEqual(summary, {
    total: 12,
    unassigned: 1,
    assigned: 2,
    enRoute: 2,
    onBoard: 3,
    completed: 4,
  });
});

test("confirmation-refresh loads sightseeing routeStopsJson into refreshed R2 PDF", async () => {
  await insertBooking({ ref: "RS0001", pickupDate: "2099-12-20" });
  assert.equal(await refreshMod.refreshStoredConfirmationPdf("RS0001"), true);
  const withoutStops = r2Files.get("confirmations/RS0001.pdf");
  assert.ok(withoutStops);

  const stopsJson = JSON.stringify([
    { offerId: "stop-1", attractionId: "att-1", name: "Maeklong Railway Market", durationMinutes: 60, priceMinor: 60000 },
  ]);
  await d1
    .prepare("INSERT INTO booking_route_stops(booking_reference, route_stops_json) VALUES(?, ?)")
    .bind("RS0001", stopsJson)
    .run();

  assert.equal(await refreshMod.refreshStoredConfirmationPdf("RS0001"), true);
  const withStops = r2Files.get("confirmations/RS0001.pdf");
  assert.ok(withStops);
  const identical = withoutStops.length === withStops.length && withoutStops.every((b, i) => b === withStops[i]);
  assert.equal(identical, false, "refreshed PDF bytes must reflect loaded routeStopsJson");
});

test("POST /api/admin/bookings/[reference]/confirmation enforces auth/origin, resends with retryId + rideUrl + secondary copies, refreshes PDF, and audits event", async () => {
  await insertBooking({
    ref: "CF0001",
    pickupDate: "2099-12-21",
    customerEmail: "Primary@Example.com",
    emailStatus: "failed",
  });
  const now = new Date().toISOString();
  await d1.batch([
    d1.prepare("INSERT INTO booking_contacts(id, booking_reference, email, role, created_at) VALUES('c1','CF0001','primary@example.com','booker',?)").bind(now),
    d1.prepare("INSERT INTO booking_contacts(id, booking_reference, email, role, created_at) VALUES('c2','CF0001','assistant@example.com','copy',?)").bind(now),
    d1.prepare("INSERT INTO booking_contacts(id, booking_reference, email, role, created_at) VALUES('c3','CF0001','ASSISTANT@example.com','copy',?)").bind(now),
    d1.prepare("INSERT INTO booking_contacts(id, booking_reference, email, role, created_at) VALUES('c4','CF0001','fail-copy@example.com','copy',?)").bind(now),
    d1.prepare("INSERT INTO booking_contacts(id, booking_reference, email, role, created_at) VALUES('c5','CF0001','partner@example.com','copy',?)").bind(now),
    d1.prepare("INSERT INTO booking_contacts(id, booking_reference, email, role, created_at) VALUES('c6','CF0001','not-an-email','copy',?)").bind(now),
  ]);

  // Cross-origin blocked (403)
  const crossReq = new Request("https://waydidi.com/api/admin/bookings/CF0001/confirmation", {
    method: "POST",
    headers: { origin: "https://evil.example" },
  });
  const crossRes = await confirmRoute.POST(crossReq, { params: Promise.resolve({ reference: "CF0001" }) });
  assert.equal(crossRes.status, 403);

  // Unauthenticated blocked (401)
  const savedAdmin = state.admin;
  state.admin = null;
  try {
    const unauthReq = new Request("https://waydidi.com/api/admin/bookings/CF0001/confirmation", {
      method: "POST",
      headers: { origin: "https://waydidi.com" },
    });
    const unauthRes = await confirmRoute.POST(unauthReq, { params: Promise.resolve({ reference: "CF0001" }) });
    assert.equal(unauthRes.status, 401);
  } finally {
    state.admin = savedAdmin;
  }

  // Happy path resend
  sentEmails.length = 0;
  r2Files.delete("confirmations/CF0001.pdf");
  const req = new Request("https://waydidi.com/api/admin/bookings/CF0001/confirmation", {
    method: "POST",
    headers: { origin: "https://waydidi.com" },
  });
  const res = await confirmRoute.POST(req, { params: Promise.resolve({ reference: "CF0001" }) });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.sentTo, "Primary@Example.com");
  assert.deepEqual(body.copyTo.map((e) => e.toLowerCase()).sort(), ["assistant@example.com", "partner@example.com"]);
  assert.ok(typeof body.sentAt === "string" && !Number.isNaN(Date.parse(body.sentAt)));

  // 1 primary + 3 distinct secondary attempts (primary case-insensitive duplicate & assistant case-insensitive duplicate excluded)
  assert.equal(sentEmails.length, 4);
  assert.equal(sentEmails[0].to, "Primary@Example.com");
  assert.deepEqual(
    sentEmails.slice(1).map((e) => e.to.toLowerCase()).sort(),
    ["assistant@example.com", "fail-copy@example.com", "partner@example.com"],
  );
  const retryIds = new Set(sentEmails.map((e) => e.retryId));
  assert.equal(retryIds.size, 4, "every send must receive its own fresh retryId");
  for (const e of sentEmails) {
    assert.match(e.retryId, /^[0-9a-f-]{36}$/i);
    assert.match(e.rideUrl, /^https:\/\/waydidi\.com\/trip\/CF0001\?ride=[0-9a-f]{32}$/);
  }

  // R2 PDF refreshed best-effort
  assert.ok(r2Files.has("confirmations/CF0001.pdf"));

  // Audit event inserted into booking_events
  const ev = await d1
    .prepare("SELECT event_type, provider_event_id, created_at FROM booking_events WHERE booking_reference = 'CF0001' AND event_type = 'confirmation_email_resent'")
    .first();
  assert.ok(ev);
  assert.match(ev.provider_event_id, /^admin-resend:[0-9a-f-]{36}$/i);
  assert.equal(ev.created_at, body.sentAt);
});

test("adminOverview returns margin, todayDispatch, and enriched ride email fields", async () => {
  const at = new Date("2026-11-15T03:00:00Z"); // 2026-11-15 10:00 Bangkok (isolated from wall-clock today)
  const today = overviewMod.bangkokDate(0, at);
  const recentTs = new Date(at.getTime() - 2 * 3600_000).toISOString();

  await d1
    .prepare("INSERT INTO drivers(id, full_name, phone, status, created_at, updated_at) VALUES('drv-1','Somchai','+66899999999','active',?,?)")
    .bind(recentTs, recentTs)
    .run();

  await insertBooking({
    ref: "OV0001",
    pickupDate: today,
    pickupTime: "14:00",
    total: 3000,
    createdAt: recentTs,
    customerEmail: "ov1@example.com",
    emailStatus: "sent",
    flightNumber: "TG123",
    flightStatus: "scheduled",
  });
  await insertBooking({
    ref: "OV0002",
    pickupDate: today,
    pickupTime: "16:00",
    total: 4000,
    createdAt: recentTs,
    customerEmail: "ov2@example.com",
    emailStatus: "failed",
  });
  await insertBooking({
    ref: "OV0003",
    status: "completed",
    pickupDate: today,
    pickupTime: "08:00",
    total: 2500,
    createdAt: recentTs,
    customerEmail: "ov3@example.com",
  });

  await d1.batch([
    d1.prepare("INSERT INTO booking_assignments(id, booking_reference, leg, driver_id, token_hash, current_status, assigned_by, assigned_at, token_expires_at, updated_at) VALUES('asg-1','OV0002','outbound','drv-1','th-ov2','trip_started','owner',?,'2099-01-01T00:00:00Z',?)").bind(recentTs, recentTs),
    d1.prepare("INSERT INTO booking_costs(booking_reference, agreed_driver_cost, additional_costs, total_driver_cost, updated_by, created_at, updated_at) VALUES('OV0001',1500,0,1500,'owner',?,?)").bind(recentTs, recentTs),
    d1.prepare("INSERT INTO booking_costs(booking_reference, agreed_driver_cost, additional_costs, total_driver_cost, updated_by, created_at, updated_at) VALUES('OV0003',1200,0,1200,'owner',?,?)").bind(recentTs, recentTs),
    d1.prepare("INSERT INTO booking_events(booking_reference, event_type, provider_event_id, created_at) VALUES('OV0001','confirmation_email_sent','ev-1','2026-11-15T01:00:00.000Z')"),
    d1.prepare("INSERT INTO booking_events(booking_reference, event_type, provider_event_id, created_at) VALUES('OV0001','confirmation_email_resent','ev-2','2026-11-15T02:30:00.000Z')"),
  ]);

  const data = await overviewMod.adminOverview(at);
  assert.ok(data.margin.revenue30 >= 9500);
  assert.equal(data.margin.driverCost30, 2700);
  assert.equal(data.margin.costedBookings, 2);
  assert.equal(data.margin.netMargin30, data.margin.revenue30 - data.margin.driverCost30);

  assert.deepEqual(data.todayDispatch, {
    total: 3,
    unassigned: 1,
    assigned: 0,
    enRoute: 0,
    onBoard: 1,
    completed: 1,
  });

  const ov1 = data.rides.find((r) => r.reference === "OV0001");
  assert.ok(ov1);
  assert.equal(ov1.customerEmail, "ov1@example.com");
  assert.equal(ov1.emailStatus, "sent");
  assert.equal(ov1.lastEmailSentAt, "2026-11-15T02:30:00.000Z");
  assert.equal(ov1.flightNumber, "TG123");
  assert.equal(ov1.flightStatus, "scheduled");
});

test("GET /api/admin/nav-counts enforces auth, RBAC gating via allowedStaffRoute, Cache-Control, and accurate counts", async () => {
  const now = new Date();
  const futureDate = new Date(now.getTime() + 4 * 3600_000);
  const soonBkkDate = overviewMod.bangkokDate(0, futureDate);
  const soonBkkTime = new Date(futureDate.getTime() + 7 * 3600_000).toISOString().slice(11, 16);
  const nowIso = now.toISOString();
  const futureIso = new Date(now.getTime() + 86_400_000).toISOString();
  const pastIso = new Date(now.getTime() - 86_400_000).toISOString();

  // 1 unassigned confirmed booking within 24h + 1 assigned confirmed booking within 24h
  await insertBooking({ ref: "NC0001", pickupDate: soonBkkDate, pickupTime: soonBkkTime, createdAt: nowIso });
  await insertBooking({ ref: "NC0002", pickupDate: soonBkkDate, pickupTime: soonBkkTime, createdAt: nowIso });
  await d1
    .prepare("INSERT INTO booking_assignments(id, booking_reference, leg, driver_id, token_hash, current_status, assigned_by, assigned_at, token_expires_at, updated_at) VALUES('asg-nc2','NC0002','outbound','drv-1','th-nc2','assigned','owner',?,'2099-01-01T00:00:00Z',?)")
    .bind(nowIso, nowIso)
    .run();

  // Website chat: 2 unread visitor messages in open conv + 0 in closed conv + 0 in expired conv
  await d1.batch([
    d1.prepare("INSERT INTO website_conversations(id, token_hash, expires_at, status, read_seq, created_at, updated_at) VALUES('conv-1','cth-1',?,'open',0,?,?)").bind(futureIso, nowIso, nowIso),
    d1.prepare("INSERT INTO website_conversations(id, token_hash, expires_at, status, read_seq, created_at, updated_at) VALUES('conv-closed','cth-2',?,'closed',0,?,?)").bind(futureIso, nowIso, nowIso),
    d1.prepare("INSERT INTO website_conversations(id, token_hash, expires_at, status, read_seq, created_at, updated_at) VALUES('conv-exp','cth-3',?,'open',0,?,?)").bind(pastIso, nowIso, nowIso),
    d1.prepare("INSERT INTO website_chat_messages(id, conversation_id, sender, body, is_bot, created_at) VALUES('m1','conv-1','visitor','Hello',0,?)").bind(nowIso),
    d1.prepare("INSERT INTO website_chat_messages(id, conversation_id, sender, body, is_bot, created_at) VALUES('m2','conv-1','staff','Bot reply',1,?)").bind(nowIso),
    d1.prepare("INSERT INTO website_chat_messages(id, conversation_id, sender, body, is_bot, created_at) VALUES('m3','conv-1','visitor','Anyone there?',0,?)").bind(nowIso),
    d1.prepare("INSERT INTO website_chat_messages(id, conversation_id, sender, body, is_bot, created_at) VALUES('m4','conv-closed','visitor','Closed msg',0,?)").bind(nowIso),
    d1.prepare("INSERT INTO website_chat_messages(id, conversation_id, sender, body, is_bot, created_at) VALUES('m5','conv-exp','visitor','Expired msg',0,?)").bind(nowIso),
  ]);

  // Supplier cost approvals: 1 pending, 1 approved
  await d1.batch([
    d1.prepare("INSERT INTO booking_legs(id, booking_reference, leg_index, leg_type, service_date, service_time, pickup_label, dropoff_label, vehicle_class, customer_price_minor, created_at, updated_at) VALUES('leg-nc1','NC0001',1,'transfer',?,?,'A','B','sedan',250000,?,?)").bind(soonBkkDate, soonBkkTime, nowIso, nowIso),
    d1.prepare("INSERT INTO booking_legs(id, booking_reference, leg_index, leg_type, service_date, service_time, pickup_label, dropoff_label, vehicle_class, customer_price_minor, created_at, updated_at) VALUES('leg-nc2','NC0002',1,'transfer',?,?,'A','B','sedan',250000,?,?)").bind(soonBkkDate, soonBkkTime, nowIso, nowIso),
    d1.prepare("INSERT INTO supplier_cost_approvals(id, booking_reference, booking_leg_id, revision, approved_cost_minor, status, cost_snapshot_json, created_at, updated_at) VALUES('ca-1','NC0001','leg-nc1',1,150000,'pending','{}',?,?)").bind(nowIso, nowIso),
    d1.prepare("INSERT INTO supplier_cost_approvals(id, booking_reference, booking_leg_id, revision, approved_cost_minor, status, cost_snapshot_json, created_at, updated_at) VALUES('ca-2','NC0002','leg-nc2',1,150000,'approved','{}',?,?)").bind(nowIso, nowIso),
  ]);

  // Quotations: 2 waiting (draft + sent unexpired), 1 expired draft (excluded), 1 accepted (excluded)
  await d1.batch([
    d1.prepare("INSERT INTO quotations(id, quote_number, customer_name, customer_email, title, status, expires_at, created_by, created_at, updated_at) VALUES('q1','Q-001','A','a@e.com','Trip 1','draft',?,'owner',?,?)").bind(futureIso, nowIso, nowIso),
    d1.prepare("INSERT INTO quotations(id, quote_number, customer_name, customer_email, title, status, expires_at, created_by, created_at, updated_at) VALUES('q2','Q-002','B','b@e.com','Trip 2','sent',?,'owner',?,?)").bind(futureIso, nowIso, nowIso),
    d1.prepare("INSERT INTO quotations(id, quote_number, customer_name, customer_email, title, status, expires_at, created_by, created_at, updated_at) VALUES('q3','Q-003','C','c@e.com','Trip 3','draft',?,'owner',?,?)").bind(pastIso, nowIso, nowIso),
    d1.prepare("INSERT INTO quotations(id, quote_number, customer_name, customer_email, title, status, expires_at, created_by, created_at, updated_at) VALUES('q4','Q-004','D','d@e.com','Trip 4','accepted',?,'owner',?,?)").bind(futureIso, nowIso, nowIso),
  ]);

  // 401 when unauthenticated
  const saved = state.admin;
  state.admin = null;
  try {
    const unauth = await navCountsRoute.GET();
    assert.equal(unauth.status, 401);
    assert.equal(unauth.headers.get("cache-control"), "private, no-store");
  } finally {
    state.admin = saved;
  }

  // Owner sees all 4 counts
  state.admin = { ...saved, role: "owner" };
  const ownerRes = await navCountsRoute.GET();
  assert.equal(ownerRes.status, 200);
  assert.equal(ownerRes.headers.get("cache-control"), "private, no-store");
  const ownerCounts = await ownerRes.json();
  assert.deepEqual(ownerCounts, {
    bookingsUnassignedSoon: 1,
    chatUnread: 2,
    costApprovalsPending: 1,
    quotationsWaiting: 2,
  });

  // Operations sees bookings + chat, zero for owner-only cost-approvals & quotations
  state.admin = { ...saved, role: "operations" };
  const opsRes = await navCountsRoute.GET();
  assert.equal(opsRes.status, 200);
  assert.deepEqual(await opsRes.json(), {
    bookingsUnassignedSoon: 1,
    chatUnread: 2,
    costApprovalsPending: 0,
    quotationsWaiting: 0,
  });

  // Support sees bookings + chat, zero for restricted sections
  state.admin = { ...saved, role: "support" };
  const supRes = await navCountsRoute.GET();
  assert.equal(supRes.status, 200);
  assert.deepEqual(await supRes.json(), {
    bookingsUnassignedSoon: 1,
    chatUnread: 2,
    costApprovalsPending: 0,
    quotationsWaiting: 0,
  });

  // Finance and Editor get 0 for all 4 counters
  for (const role of ["finance", "editor"]) {
    state.admin = { ...saved, role };
    const r = await navCountsRoute.GET();
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), {
      bookingsUnassignedSoon: 0,
      chatUnread: 0,
      costApprovalsPending: 0,
      quotationsWaiting: 0,
    });
  }
});

test("allowedStaffRoute allows GET and denies POST/DELETE on /api/admin/nav-counts for non-owner roles", () => {
  for (const role of ["operations", "support", "finance", "editor"]) {
    assert.equal(staffSecurity.allowedStaffRoute(role, "/api/admin/nav-counts", "GET"), true, role + " GET allowed");
    assert.equal(staffSecurity.allowedStaffRoute(role, "/api/admin/nav-counts", "POST"), false, role + " POST denied");
    assert.equal(staffSecurity.allowedStaffRoute(role, "/api/admin/nav-counts", "DELETE"), false, role + " DELETE denied");
  }
  assert.equal(staffSecurity.allowedStaffRoute("owner", "/api/admin/nav-counts", "GET"), true);
});

test("POST /api/admin/bookings/[reference]/confirmation caps secondary copy recipients at 10", async () => {
  await insertBooking({ ref: "CF0010", pickupDate: "2099-12-22", customerEmail: "lead10@example.com" });
  const now = new Date().toISOString();
  const inserts = [];
  for (let i = 1; i <= 13; i++) {
    inserts.push(
      d1
        .prepare("INSERT INTO booking_contacts(id, booking_reference, email, role, created_at) VALUES(?, 'CF0010', ?, 'copy', ?)")
        .bind("cap-" + i, `copy${String(i).padStart(2, "0")}@example.com`, now),
    );
  }
  await d1.batch(inserts);

  sentEmails.length = 0;
  const req = new Request("https://waydidi.com/api/admin/bookings/CF0010/confirmation", {
    method: "POST",
    headers: { origin: "https://waydidi.com" },
  });
  const res = await confirmRoute.POST(req, { params: Promise.resolve({ reference: "CF0010" }) });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.copyTo.length, 10, "secondary copies capped at 10");
  assert.equal(sentEmails.length, 11, "1 primary + 10 secondary sends");
});
