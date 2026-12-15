import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  configFile: false,
  appType: "custom",
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});
after(() => vite.close());

const sendEmailMod = await vite.ssrLoadModule("/components/bookings-admin/send-email-button.tsx");
const attentionMod = await vite.ssrLoadModule("/components/admin-overview/needs-attention-bar.tsx");
const dispatchMod = await vite.ssrLoadModule("/components/admin-overview/today-dispatch-strip.tsx");
const ridesMod = await vite.ssrLoadModule("/components/admin-overview/upcoming-rides.tsx");

test("SendEmailButton formats Asia/Bangkok HH:MM time, enforces 15s cooldown, supports link & pill variants, and posts to confirmation endpoint", async () => {
  assert.equal(sendEmailMod.SEND_EMAIL_COOLDOWN_MS, 15_000);
  // 2026-12-10T07:35:00Z is 14:35 in Asia/Bangkok (UTC+7)
  assert.equal(sendEmailMod.formatBangkokTime("2026-12-10T07:35:00.000Z"), "14:35");
  assert.match(sendEmailMod.formatBangkokTime("not-a-date"), /^\d{2}:\d{2}$/);

  const src = await readFile(`${root}/components/bookings-admin/send-email-button.tsx`, "utf8");
  assert.match(src, /\/api\/admin\/bookings\/\$\{encodeURIComponent\(reference\)\}\/confirmation/);
  assert.match(src, /method:\s*"POST"/);
  assert.match(src, /"Content-Type":\s*"application\/json"/);
  assert.match(src, /body:\s*"\{\}"/);
  assert.match(src, /variant\?:\s*"link"\s*\|\s*"pill"/);
  assert.match(src, /Sent · \{sentLabel\}/);
  assert.match(src, /role="alert"/);
  assert.match(src, /LoaderCircle/);
  assert.match(src, /lastSentAt\?:/);
  assert.match(src, /customerEmail\?:/);
});

test("NeedsAttentionBar filters zero counts, maps routes accurately, and renders calm all-clear status when empty", async () => {
  const empty = attentionMod.buildAttentionItems({
    unassignedSoon: 0,
    attention: 0,
    changeRequests: 0,
    operationsAlerts: 0,
    ticketsToArrange: 0,
    agencyApplications: 0,
    driverApplications: 0,
  });
  assert.equal(empty.length, 0);

  const active = attentionMod.buildAttentionItems({
    unassignedSoon: 2,
    attention: 1,
    changeRequests: 3,
    operationsAlerts: 4,
    ticketsToArrange: 1,
    agencyApplications: 2,
    driverApplications: 5,
  });
  assert.deepEqual(
    active.map((i) => [i.key, i.count, i.href, i.label]),
    [
      ["unassignedSoon", 2, "/admin/bookings", "Unassigned <24h"],
      ["operationsAlerts", 4, "/admin/operations", "Open ops alerts"],
      ["attention", 1, "/admin/bookings", "Needs attention"],
      ["changeRequests", 3, "/admin/bookings", "Change requests"],
      ["ticketsToArrange", 1, "/admin/gifts", "Tickets to arrange"],
      ["agencyApplications", 2, "/admin/agencies", "New agencies"],
      ["driverApplications", 5, "/admin/drivers?tab=applications", "New drivers"],
    ],
  );

  const src = await readFile(`${root}/components/admin-overview/needs-attention-bar.tsx`, "utf8");
  assert.match(src, /All clear · No urgent items/);
});

test("TodayDispatchStrip computes 5-stage pipeline counts for today's rides and links to operations/bookings", async () => {
  const counts = dispatchMod.computeTodayDispatchFromRides(
    [
      { pickupDate: "2026-12-10", status: "confirmed", driverId: null, driverStatus: null },
      { pickupDate: "2026-12-10", status: "confirmed", driverId: "d1", driverStatus: "assigned" },
      { pickupDate: "2026-12-10", status: "confirmed", driverId: "d2", driverStatus: "going_to_standby" },
      { pickupDate: "2026-12-10", status: "confirmed", driverId: "d3", driverStatus: "standby" },
      { pickupDate: "2026-12-10", status: "confirmed", driverId: "d4", driverStatus: "trip_started" },
      { pickupDate: "2026-12-10", status: "completed", driverId: "d5", driverStatus: "completed" },
      // Excluded: cancelled and tomorrow
      { pickupDate: "2026-12-10", status: "cancelled", driverId: null, driverStatus: null },
      { pickupDate: "2026-12-11", status: "confirmed", driverId: null, driverStatus: null },
    ],
    "2026-12-10",
  );
  assert.deepEqual(counts, {
    total: 6,
    unassigned: 1,
    assigned: 1,
    enRoute: 2,
    onBoard: 1,
    completed: 1,
  });

  const src = await readFile(`${root}/components/admin-overview/today-dispatch-strip.tsx`, "utf8");
  assert.match(src, /export type TodayDispatchCounts/);
  assert.match(src, /grid-cols-2[\s\S]*sm:grid-cols-5/);
  for (const label of ["Unassigned", "Assigned", "En Route", "On Board", "Completed"]) {
    assert.ok(src.includes(label), `Missing stage label ${label}`);
  }
  assert.match(src, /\/admin\/operations/);
  assert.match(src, /\/admin\/bookings/);
});

test("RevenueTrendChart provides 14d/30d and Revenue/Bookings toggles with interactive SVG readout and tabular-nums", async () => {
  const src = await readFile(`${root}/components/admin-overview/revenue-trend-chart.tsx`, "utf8");
  assert.match(src, /"use client"/);
  assert.match(src, /14d/);
  assert.match(src, /30d/);
  assert.match(src, /Revenue/);
  assert.match(src, /Bookings/);
  assert.match(src, /<svg/);
  assert.match(src, /onMouseEnter/);
  assert.match(src, /onFocus/);
  assert.match(src, /tabular-nums/);
  assert.match(src, /className="sr-only"/);
});

test("UpcomingRides removes noAssign, wires AddDriverDialog state, shows flight badges, and integrates SendEmailButton", async () => {
  assert.match(ridesMod.flightBadgeMeta("delayed").className, /amber/);
  assert.match(ridesMod.flightBadgeMeta("cancelled").className, /red/);
  assert.match(ridesMod.flightBadgeMeta("landed").className, /emerald/);
  assert.match(ridesMod.flightBadgeMeta("on_time").className, /emerald/);
  assert.equal(ridesMod.flightBadgeMeta(null).label, null);

  const src = await readFile(`${root}/components/admin-overview/upcoming-rides.tsx`, "utf8");
  assert.match(src, /flightNumber\?:\s*string \| null/);
  assert.match(src, /flightStatus\?:\s*string \| null/);
  assert.match(src, /customerEmail\?:\s*string \| null/);
  assert.match(src, /emailStatus\?:\s*string \| null/);
  assert.match(src, /lastEmailSentAt\?:\s*string \| null/);
  assert.match(src, /SendEmailButton/);
  assert.match(src, /variant="link"/);
  assert.match(src, /variant="pill"/);
  assert.match(src, /const \[addFor, setAddFor\] = useState/);
  assert.match(src, /<AddDriverDialog reference=\{addFor\.reference\} leg=\{addFor\.leg\}/);
  // UpcomingRides must not pass noAssign or no-op onAddDriver
  const upcomingFn = src.slice(src.indexOf("export function UpcomingRides"), src.indexOf("function ImageField"));
  assert.doesNotMatch(upcomingFn, /\bnoAssign\b/);
  assert.doesNotMatch(upcomingFn, /onAddDriver=\{\(\) => undefined\}/);
});

test("AdminShell polls /api/admin/nav-counts with chat fallback, adds Quick Create menu, and supports Cmd/Ctrl+K with Quick jumps", async () => {
  const src = await readFile(`${root}/components/admin-shell.tsx`, "utf8");

  // Live sidebar badge polling + fallback
  assert.match(src, /\/api\/admin\/nav-counts/);
  assert.match(src, /25_000|25000/);
  assert.match(src, /\/api\/admin\/chat\?summary=1/);
  for (const field of ["bookingsUnassignedSoon", "chatUnread", "costApprovalsPending", "quotationsWaiting"]) {
    assert.ok(src.includes(field), `Missing nav count field ${field}`);
  }
  assert.match(src, /99\+/);

  // Global + Quick Create dropdown
  assert.match(src, /function QuickCreateMenu/);
  assert.match(src, /allowedStaffRoute\(role,\s*item\.href,\s*"GET"\)/);
  for (const [label, href] of [
    ["New booking", "/admin/bookings"],
    ["New quotation", "/admin/quotations"],
    ["New smart trip", "/admin/trips"],
    ["Add driver", "/admin/drivers"],
    ["New promotion", "/admin/promotions"],
  ]) {
    assert.ok(src.includes(label), `Missing quick create item ${label}`);
    assert.ok(src.includes(href), `Missing quick create href ${href}`);
  }

  // Cmd/Ctrl + K + Quick jumps
  assert.match(src, /\(e\.metaKey \|\| e\.ctrlKey\) && e\.key\.toLowerCase\(\) === "k"/);
  assert.match(src, /⌘K/);
  assert.match(src, /Quick jumps/);
});

test("Admin overview page wires NeedsAttentionBar, server todayDispatch, Net margin (30d) KPI, RevenueTrendChart, and UpcomingRides while preserving auth", async () => {
  const src = await readFile(`${root}/app/admin/page.tsx`, "utf8");
  assert.match(src, /requireWaydidiAdmin\("\/admin"\)/);
  assert.match(src, /<AdminKeyLogin configured=\{access\.configured\} \/>/);
  assert.match(src, /access\.user\.role !== "owner" && access\.user\.role !== "operations"/);
  assert.match(src, /<NeedsAttentionBar alerts=\{o\.alerts\} \/>/);
  assert.match(src, /<TodayDispatchStrip dispatch=\{o\.todayDispatch\} \/>/);
  assert.doesNotMatch(src, /computeTodayDispatchFromRides/);
  assert.match(src, /Net margin \(30d\)/);
  assert.match(src, /o\.margin\.netMargin30/);
  assert.match(src, /o\.margin\.driverCost30/);
  assert.match(src, /o\.margin\.costedBookings/);
  assert.match(src, /o\.margin\.revenueBookings/);
  assert.match(src, /grid-cols-2[\s\S]*sm:grid-cols-3[\s\S]*lg:grid-cols-5/);
  assert.match(src, /<RevenueTrendChart trend=\{o\.trend\} \/>/);
  assert.match(src, /<UpcomingRides rides=\{o\.rides\} drivers=\{o\.drivers\} \/>/);
  assert.match(src, /tabular-nums/);
});
