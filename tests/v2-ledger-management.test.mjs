import assert from "node:assert/strict";
import test, { after } from "node:test";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import { readFile, readdir } from "node:fs/promises";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("test")}}',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const db = await mf.getD1Database("DB");

for (const name of (await readdir(root + "/drizzle")).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(root + "/drizzle/" + name, "utf8"));
  if (statements.length) await db.batch(statements.map((sql) => db.prepare(sql)));
}

globalThis.__v2LedgerEnv = {
  DB: db,
  PII_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  RATE_LIMIT_SALT: "v2-ledger-test-salt",
};
globalThis.__v2LedgerAdmin = {
  id: "owner-1",
  displayName: "Owner",
  email: "owner@waydidi.test",
  fullName: "Owner",
  role: "owner",
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "v2-ledger-test-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0v2-ledger-env";
        if (id.endsWith("/lib/admin") || id === "@/lib/admin") return "\0v2-ledger-admin";
      },
      load(id) {
        if (id === "\0v2-ledger-env") return "export const env = globalThis.__v2LedgerEnv;";
        if (id === "\0v2-ledger-admin") return "export async function getWaydidiAdmin(){ return globalThis.__v2LedgerAdmin; }";
      },
    },
  ],
  server: { middlewareMode: true, hmr: false },
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__v2LedgerEnv;
  delete globalThis.__v2LedgerAdmin;
});

const ledger = await vite.ssrLoadModule("/lib/modules/finance/double-entry.ts");
const bankCsv = await vite.ssrLoadModule("/lib/modules/finance/bank-csv.ts");
const pii = await vite.ssrLoadModule("/lib/pii.ts");
const txRoute = await vite.ssrLoadModule("/app/api/v1/admin/ledger/transactions/route.ts");
const payablesRoute = await vite.ssrLoadModule("/app/api/v1/admin/ledger/driver-payables/route.ts");
const profitRoute = await vite.ssrLoadModule("/app/api/v1/admin/ledger/profit-summary/route.ts");
const batchRoute = await vite.ssrLoadModule("/app/api/v1/admin/payouts/batches/route.ts");
const markPaidRoute = await vite.ssrLoadModule("/app/api/v1/admin/payouts/[id]/mark-paid/route.ts");
const exportRoute = await vite.ssrLoadModule("/app/api/v1/admin/payouts/export/route.ts");

function postJson(path, body, origin = "https://waydidi.com") {
  return new Request(`https://waydidi.com${path}`, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      "cf-connecting-ip": "203.0.113.10",
    },
    body: JSON.stringify(body),
  });
}

function getReq(path) {
  return new Request(`https://waydidi.com${path}`, {
    method: "GET",
    headers: { "cf-connecting-ip": "203.0.113.10" },
  });
}

// Seed two active drivers (one with normal Thai name, one with CSV formula-injection payload in account name)
const RAW_ACC_1 = "123-4-56789-0";
const RAW_ACC_2 = "987-6-54321-0";
const sealedDriverAcc1 = await pii.sealPii(RAW_ACC_1, pii.PII_COLUMNS.driverAccount);
const sealedDriverAcc2 = await pii.sealPii(RAW_ACC_2, pii.PII_COLUMNS.driverAccount);

await db
  .prepare(
    `INSERT INTO drivers(id, full_name, phone, base_location, vehicle, bank_code, bank_account_number, bank_account_name, status, created_at, updated_at)
     VALUES(?, ?, ?, 'Bangkok', 'Camry', 'KBANK', ?, ?, 'active', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
  )
  .bind("drv-001", "Somchai Jaidee", "0811111111", sealedDriverAcc1, "Somchai Jaidee")
  .run();

await db
  .prepare(
    `INSERT INTO drivers(id, full_name, phone, base_location, vehicle, bank_code, bank_account_number, bank_account_name, status, created_at, updated_at)
     VALUES(?, ?, ?, 'Phuket', 'Alphard', 'SCB', ?, ?, 'active', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
  )
  .bind("drv-002", "Injected Driver", "0822222222", sealedDriverAcc2, "=CMD|' /C calc'!A0")
  .run();

test("assertBalancedEntries rejects unbalanced, zero, float, and single-line entries before DB write", async () => {
  await ledger.ensureDoubleEntryLedgerSchema(db);
  await ledger.ensureDoubleEntryLedgerSchema(db);

  assert.throws(
    () =>
      ledger.assertBalancedEntries([
        { accountId: "sys:stripe_clearing", amountSatang: 10000 },
        { accountId: "sys:revenue", amountSatang: -9900 },
      ]),
    /sum to 0 satang/,
  );
  assert.throws(
    () =>
      ledger.assertBalancedEntries([
        { accountId: "sys:stripe_clearing", amountSatang: 100.5 },
        { accountId: "sys:revenue", amountSatang: -100.5 },
      ]),
    /non-zero safe integer/,
  );
  assert.throws(
    () =>
      ledger.assertBalancedEntries([
        { accountId: "sys:stripe_clearing", amountSatang: 0 },
        { accountId: "sys:revenue", amountSatang: 0 },
      ]),
    /non-zero safe integer/,
  );
  assert.throws(
    () => ledger.assertBalancedEntries([{ accountId: "sys:stripe_clearing", amountSatang: 100 }]),
    /at least 2/,
  );

  // API rejects unbalanced manual adjustment before inserting anything into ledger_transactions
  const beforeCount = (await db.prepare("SELECT COUNT(*) AS c FROM ledger_transactions").first()).c;
  const badRes = await txRoute.POST(
    postJson("/api/v1/admin/ledger/transactions", {
      txType: "ADJUSTMENT",
      idempotencyKey: "adj-unbalanced-1",
      description: "Must fail unbalanced",
      entries: [
        { accountId: "sys:company_bank", amountSatang: 5000 },
        { accountId: "sys:revenue", amountSatang: -4000 },
      ],
    }),
  );
  assert.equal(badRes.status, 400);
  const badBody = await badRes.json();
  assert.equal(badBody.ok, false);
  assert.equal(badBody.error.code, "UNBALANCED_LEDGER_ENTRIES");
  const afterCount = (await db.prepare("SELECT COUNT(*) AS c FROM ledger_transactions").first()).c;
  assert.equal(afterCount, beforeCount);
});

test("recordBookingPayment is idempotent, ledger_entries triggers block UPDATE/DELETE, and refunds fail closed on over-refund", async () => {
  // Booking WD-1001: 1,400 THB gross (140,000 satang), 100 THB promo (10,000), 39 THB fee (3,900), 1,000 THB driver share (100,000)
  // Clearing debit = 140,000 - 10,000 - 3,900 = 126,100; gateway_fee = +3,900; promo_expense = +10,000; driver:drv-001 = -100,000; revenue = -40,000 (sum = 0)
  const pay1 = await txRoute.POST(
    postJson("/api/v1/admin/ledger/transactions", {
      txType: "BOOKING_PAYMENT",
      idempotencyKey: "pay-WD-1001",
      bookingId: "WD-1001",
      gateway: "stripe",
      grossFareSatang: 140000,
      promoDiscountSatang: 10000,
      gatewayFeeSatang: 3900,
      driverId: "drv-001",
      driverPayableSatang: 100000,
    }),
  );
  assert.equal(pay1.status, 201);
  const pay1Json = await pay1.json();
  assert.equal(pay1Json.ok, true);
  assert.equal(pay1Json.data.duplicate, false);

  // Replay with same idempotencyKey returns duplicate=true with identical transactionId
  const pay1Dup = await txRoute.POST(
    postJson("/api/v1/admin/ledger/transactions", {
      txType: "BOOKING_PAYMENT",
      idempotencyKey: "pay-WD-1001",
      bookingId: "WD-1001",
      gateway: "stripe",
      grossFareSatang: 140000,
      promoDiscountSatang: 10000,
      gatewayFeeSatang: 3900,
      driverId: "drv-001",
      driverPayableSatang: 100000,
    }),
  );
  assert.equal(pay1Dup.status, 200);
  const pay1DupJson = await pay1Dup.json();
  assert.equal(pay1DupJson.data.duplicate, true);
  assert.equal(pay1DupJson.data.transactionId, pay1Json.data.transactionId);

  // Immutability triggers on ledger_entries MUST abort both UPDATE and DELETE
  const anyEntry = await db.prepare("SELECT id FROM ledger_entries LIMIT 1").first();
  await assert.rejects(
    db.prepare("UPDATE ledger_entries SET amount_satang = 1 WHERE id = ?").bind(anyEntry.id).run(),
    /ledger_entries_immutable/,
  );
  await assert.rejects(
    db.prepare("DELETE FROM ledger_entries WHERE id = ?").bind(anyEntry.id).run(),
    /ledger_entries_immutable/,
  );

  // Booking WD-1002 for partial + full refund tests (customer paid 100,000 satang via payso, fee 2,000, no driver assigned)
  const pay2 = await ledger.recordBookingPayment(
    {
      idempotencyKey: "pay-WD-1002",
      bookingId: "WD-1002",
      gateway: "payso",
      grossFareSatang: 100000,
      gatewayFeeSatang: 2000,
      createdBy: "owner-1",
    },
    db,
  );
  assert.equal(pay2.ok, true);

  // Partial refund 40,000 satang succeeds (remaining = 60,000)
  const partialRes = await txRoute.POST(
    postJson("/api/v1/admin/ledger/transactions", {
      txType: "REFUND_PARTIAL",
      idempotencyKey: "ref-WD-1002-1",
      bookingId: "WD-1002",
      gateway: "payso",
      refundSatang: 40000,
    }),
  );
  assert.equal(partialRes.status, 201);
  assert.equal((await partialRes.json()).data.remainingNetPaidSatang, 60000);

  // Over-refund 60,001 satang fails closed with 409 OVER_REFUND
  const overRes = await txRoute.POST(
    postJson("/api/v1/admin/ledger/transactions", {
      txType: "REFUND_PARTIAL",
      idempotencyKey: "ref-WD-1002-over",
      bookingId: "WD-1002",
      gateway: "payso",
      refundSatang: 60001,
    }),
  );
  assert.equal(overRes.status, 409);
  assert.equal((await overRes.json()).error.code, "OVER_REFUND");

  // Full refund remaining 60,000 satang succeeds (remaining = 0)
  const fullRes = await txRoute.POST(
    postJson("/api/v1/admin/ledger/transactions", {
      txType: "REFUND_FULL",
      idempotencyKey: "ref-WD-1002-2",
      bookingId: "WD-1002",
      gateway: "payso",
      refundSatang: 60000,
    }),
  );
  assert.equal(fullRes.status, 201);
  assert.equal((await fullRes.json()).data.remainingNetPaidSatang, 0);

  // Any further refund fails closed
  const postFullOver = await ledger.recordRefund(
    {
      idempotencyKey: "ref-WD-1002-3",
      bookingId: "WD-1002",
      gateway: "payso",
      refundSatang: 1,
      createdBy: "owner-1",
    },
    db,
  );
  assert.equal(postFullOver.ok, false);
  assert.equal(postFullOver.code, "OVER_REFUND");
});

test("driver payout batch enforces integer WHT, UNIQUE(booking_id), sealed PII, atomic mark-paid, CSV formula defense, and reconciliation", async () => {
  // Accrue additional booking WD-1003 for drv-001 (33,333 satang driver share) and WD-1004 for drv-002 (50,000 satang driver share)
  const p3 = await ledger.recordBookingPayment(
    {
      idempotencyKey: "pay-WD-1003",
      bookingId: "WD-1003",
      gateway: "stripe",
      grossFareSatang: 45000,
      driverId: "drv-001",
      driverPayableSatang: 33333,
      createdBy: "owner-1",
    },
    db,
  );
  assert.equal(p3.ok, true);

  const p4 = await ledger.recordBookingPayment(
    {
      idempotencyKey: "pay-WD-1004",
      bookingId: "WD-1004",
      gateway: "bank",
      grossFareSatang: 65000,
      driverId: "drv-002",
      driverPayableSatang: 50000,
      createdBy: "owner-1",
    },
    db,
  );
  assert.equal(p4.ok, true);

  // Create payout batch for drv-001 covering WD-1001 (100,000) + WD-1003 (33,333) = 133,333 gross @ 3% WHT (300 bps)
  // WHT = floor((133333 * 300 + 5000) / 10000) = floor(40004900 / 10000) = 4000 satang; Net = 129,333 satang
  const batch1Res = await batchRoute.POST(
    postJson("/api/v1/admin/payouts/batches", {
      batchId: "BATCH-20261206-A",
      driverId: "drv-001",
      whtBps: 300,
      items: [
        { bookingId: "WD-1001", amountSatang: 100000 },
        { bookingId: "WD-1003", amountSatang: 33333 },
      ],
    }),
  );
  assert.equal(batch1Res.status, 201);
  const batch1 = (await batch1Res.json()).data;
  assert.equal(batch1.grossAmountSatang, 133333);
  assert.equal(batch1.whtAmountSatang, 4000);
  assert.equal(batch1.netAmountSatang, 129333);
  assert.equal(batch1.status, "PENDING");

  // Stored bank_account_no MUST be sealed (not plaintext!) in driver_payouts
  const storedPayout1 = await db
    .prepare("SELECT bank_account_no FROM driver_payouts WHERE id = ?")
    .bind(batch1.payoutId)
    .first();
  assert.notEqual(storedPayout1.bank_account_no, RAW_ACC_1);
  assert.equal(storedPayout1.bank_account_no.includes("56789"), false);

  // Create second payout in same batch for drv-002 (whose account name contains formula-injection payload "=CMD|' /C calc'!A0")
  const batch2Res = await batchRoute.POST(
    postJson("/api/v1/admin/payouts/batches", {
      batchId: "BATCH-20261206-A",
      driverId: "drv-002",
      whtBps: 300,
      items: [{ bookingId: "WD-1004", amountSatang: 50000 }],
    }),
  );
  assert.equal(batch2Res.status, 201);
  const batch2 = (await batch2Res.json()).data;
  assert.equal(batch2.whtAmountSatang, 1500);
  assert.equal(batch2.netAmountSatang, 48500);

  // Duplicate booking_id payout MUST be rejected (409)
  const dupItemRes = await batchRoute.POST(
    postJson("/api/v1/admin/payouts/batches", {
      batchId: "BATCH-20261206-DUP",
      driverId: "drv-001",
      whtBps: 300,
      items: [{ bookingId: "WD-1001", amountSatang: 1000 }],
    }),
  );
  assert.equal(dupItemRes.status, 409);

  // DB-level UNIQUE(booking_id) constraint also rejects direct duplicate insert
  await assert.rejects(
    db
      .prepare("INSERT INTO driver_payout_items(payout_id, booking_id, amount_satang) VALUES(?, 'WD-1001', 100)")
      .bind(batch2.payoutId)
      .run(),
    /UNIQUE/i,
  );

  // Export KBANK, KTB, BAY CSVs: decrypts sealed account numbers, neutralizes formula injection, sets strict headers
  for (const bank of ["KBANK", "KTB", "BAY"]) {
    const expRes = await exportRoute.GET(getReq(`/api/v1/admin/payouts/export?batch_id=BATCH-20261206-A&bank=${bank}`));
    assert.equal(expRes.status, 200, bank);
    assert.equal(expRes.headers.get("content-type"), "text/csv; charset=utf-8");
    assert.equal(expRes.headers.get("cache-control"), "no-store");
    assert.equal(expRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(
      expRes.headers.get("content-disposition"),
      `attachment; filename="waydidi-payout-BATCH-20261206-A-${bank}.csv"`,
    );
    const csvText = await expRes.text();
    assert.ok(csvText.includes(RAW_ACC_1), `${bank} CSV must contain decrypted account 1`);
    assert.ok(csvText.includes(RAW_ACC_2), `${bank} CSV must contain decrypted account 2`);
    assert.ok(csvText.includes("1293.33"), `${bank} CSV must format net satang to THB`);
    assert.ok(csvText.includes("485.00"), `${bank} CSV must format drv-002 net satang`);
    // Formula payload must be prefixed with single quote and never appear unescaped after a comma
    assert.ok(csvText.includes(`"'=CMD|' /C calc'!A0"`), `${bank} CSV must neutralize formula injection`);
    assert.equal(csvText.includes(",=CMD|"), false);
  }

  // Unit check extra formula triggers (+, -, @, tab, CR/LF)
  assert.equal(bankCsv.escapeCsvCell("+12345"), `"'` + `+12345"`);
  assert.equal(bankCsv.escapeCsvCell("@SUM(A1:A2)"), `"'@SUM(A1:A2)"`);
  assert.equal(bankCsv.escapeCsvCell("-1+1"), `"'-1+1"`);
  assert.equal(bankCsv.escapeCsvCell("line1\r\n=evil").includes("\n"), false);

  // Mark payout 1 PAID atomically -> posts DRIVER_PAYOUT ledger tx and zeroes drv-001 owed balance
  const paidRes = await markPaidRoute.POST(
    postJson(`/api/v1/admin/payouts/${batch1.payoutId}/mark-paid`, {
      slipUrl: "https://waydidi.com/slips/batch-a-1.jpg",
      referenceId: "KBANK-REF-001",
    }),
    { params: Promise.resolve({ id: batch1.payoutId }) },
  );
  assert.equal(paidRes.status, 200);
  const paidJson = await paidRes.json();
  assert.equal(paidJson.data.status, "PAID");
  assert.ok(paidJson.data.ledgerTransactionId);

  // Double mark-paid MUST fail closed with 409 ALREADY_PAID
  const doublePaidRes = await markPaidRoute.POST(
    postJson(`/api/v1/admin/payouts/${batch1.payoutId}/mark-paid`, {}),
    { params: Promise.resolve({ id: batch1.payoutId }) },
  );
  assert.equal(doublePaidRes.status, 409);
  assert.equal((await doublePaidRes.json()).error.code, "ALREADY_PAID");

  // Reconcile driver payables summary: drv-001 owed = 0, drv-002 owed = 50,000 (50,000 pending -> 0 available)
  const payablesRes = await payablesRoute.GET(getReq("/api/v1/admin/ledger/driver-payables"));
  assert.equal(payablesRes.status, 200);
  const payables = (await payablesRes.json()).data;
  const drv1 = payables.drivers.find((d) => d.driverId === "drv-001");
  const drv2 = payables.drivers.find((d) => d.driverId === "drv-002");
  assert.equal(drv1.owedSatang, 0);
  assert.equal(drv1.pendingPayoutSatang, 0);
  assert.equal(drv2.owedSatang, 50000);
  assert.equal(drv2.pendingPayoutSatang, 50000);
  assert.equal(drv2.availableToPayoutSatang, 0);
  assert.equal(payables.totalOwedSatang, 50000);
  // Raw bank account numbers must never appear in payables summary JSON
  assert.equal(JSON.stringify(payables).includes(RAW_ACC_1), false);
  assert.equal(JSON.stringify(payables).includes(RAW_ACC_2), false);

  // Reconcile profit summary:
  // WD-1001: revenue 40,000, fee 3,900, promo 10,000
  // WD-1002: revenue 100,000 - 40,000 - 60,000 = 0, fee 2,000, promo 0
  // WD-1003: revenue 45,000 - 33,333 = 11,667, fee 0, promo 0
  // WD-1004: revenue 65,000 - 50,000 = 15,000, fee 0, promo 0
  // Total revenue = 66,667; fee = 5,900; promo = 10,000; netProfit = 50,767
  // WHT payable = 4,000; driverPayables = 50,000
  const profitRes = await profitRoute.GET(getReq("/api/v1/admin/ledger/profit-summary"));
  assert.equal(profitRes.status, 200);
  const profit = (await profitRes.json()).data;
  assert.equal(profit.revenueSatang, 66667);
  assert.equal(profit.gatewayFeeSatang, 5900);
  assert.equal(profit.promoExpenseSatang, 10000);
  assert.equal(profit.netProfitSatang, 50767);
  assert.equal(profit.liabilitiesSatang.whtPayable, 4000);
  assert.equal(profit.liabilitiesSatang.driverPayables, 50000);

  // Global ledger invariant: SUM(amount_satang) across ALL ledger_entries MUST equal 0
  const globalSum = (await db.prepare("SELECT COALESCE(SUM(amount_satang), 0) AS s FROM ledger_entries").first()).s;
  assert.equal(globalSum, 0);

  // Audit log assertions: mutations + export recorded and ZERO raw bank account numbers logged
  const { results: auditRows } = await db.prepare("SELECT action, after_json, metadata_json FROM audit_logs").all();
  const actions = new Set(auditRows.map((r) => r.action));
  assert.ok(actions.has("ledger.booking_payment.recorded"));
  assert.ok(actions.has("ledger.refund.recorded"));
  assert.ok(actions.has("payout.batch.created"));
  assert.ok(actions.has("payout.marked_paid"));
  assert.ok(actions.has("payout.batch.exported"));
  const allAuditText = JSON.stringify(auditRows);
  assert.equal(allAuditText.includes(RAW_ACC_1), false, "Audit logs must never contain raw bank account 1");
  assert.equal(allAuditText.includes(RAW_ACC_2), false, "Audit logs must never contain raw bank account 2");
});

test("RBAC enforces owner+finance on read/export, owner-only on mutations, blocks operations/support/unauthenticated, and blocks cross-origin", async () => {
  const prevAdmin = globalThis.__v2LedgerAdmin;
  try {
    // 1. finance role: ALLOWED on GET reports & export, BLOCKED (403) on POST mutations
    globalThis.__v2LedgerAdmin = { id: "fin-1", displayName: "Finance", email: "fin@waydidi.test", fullName: "Finance", role: "finance" };
    assert.equal((await payablesRoute.GET(getReq("/api/v1/admin/ledger/driver-payables"))).status, 200);
    assert.equal((await profitRoute.GET(getReq("/api/v1/admin/ledger/profit-summary"))).status, 200);
    assert.equal((await exportRoute.GET(getReq("/api/v1/admin/payouts/export?batch_id=BATCH-20261206-A&bank=KBANK"))).status, 200);

    for (const res of [
      await txRoute.POST(
        postJson("/api/v1/admin/ledger/transactions", {
          txType: "ADJUSTMENT",
          idempotencyKey: "fin-denied-adj",
          description: "Should be forbidden",
          entries: [
            { accountId: "sys:company_bank", amountSatang: 100 },
            { accountId: "sys:revenue", amountSatang: -100 },
          ],
        }),
      ),
      await batchRoute.POST(
        postJson("/api/v1/admin/payouts/batches", {
          driverId: "drv-001",
          items: [{ bookingId: "WD-9999", amountSatang: 100 }],
        }),
      ),
      await markPaidRoute.POST(postJson("/api/v1/admin/payouts/any-id/mark-paid", {}), {
        params: Promise.resolve({ id: "any-id" }),
      }),
    ]) {
      assert.equal(res.status, 403);
      const body = await res.json();
      assert.equal(body.ok, false);
      assert.equal(body.error.code, "FORBIDDEN");
      assert.ok(body.meta?.requestId);
    }

    // 2. operations, support, editor: BLOCKED (403) on ALL ledger & payout endpoints
    for (const role of ["operations", "support", "editor"]) {
      globalThis.__v2LedgerAdmin = { id: `${role}-1`, displayName: role, email: `${role}@waydidi.test`, fullName: role, role };
      assert.equal((await payablesRoute.GET(getReq("/api/v1/admin/ledger/driver-payables"))).status, 403, role);
      assert.equal((await profitRoute.GET(getReq("/api/v1/admin/ledger/profit-summary"))).status, 403, role);
      assert.equal((await exportRoute.GET(getReq("/api/v1/admin/payouts/export?batch_id=BATCH-20261206-A&bank=KBANK"))).status, 403, role);
      assert.equal(
        (
          await txRoute.POST(
            postJson("/api/v1/admin/ledger/transactions", {
              txType: "ADJUSTMENT",
              idempotencyKey: `${role}-denied`,
              description: "Denied",
              entries: [
                { accountId: "sys:company_bank", amountSatang: 100 },
                { accountId: "sys:revenue", amountSatang: -100 },
              ],
            }),
          )
        ).status,
        403,
        role,
      );
    }

    // 3. Unauthenticated: BLOCKED (401)
    globalThis.__v2LedgerAdmin = null;
    assert.equal((await payablesRoute.GET(getReq("/api/v1/admin/ledger/driver-payables"))).status, 401);
    assert.equal((await profitRoute.GET(getReq("/api/v1/admin/ledger/profit-summary"))).status, 401);
    assert.equal((await exportRoute.GET(getReq("/api/v1/admin/payouts/export?batch_id=BATCH-20261206-A&bank=KBANK"))).status, 401);
    assert.equal(
      (
        await batchRoute.POST(
          postJson("/api/v1/admin/payouts/batches", {
            driverId: "drv-001",
            items: [{ bookingId: "WD-9999", amountSatang: 100 }],
          }),
        )
      ).status,
      401,
    );

    // 4. Cross-origin mutation blocked (403) even for owner
    globalThis.__v2LedgerAdmin = prevAdmin;
    const xOrigin = await batchRoute.POST(
      postJson(
        "/api/v1/admin/payouts/batches",
        { driverId: "drv-001", items: [{ bookingId: "WD-9999", amountSatang: 100 }] },
        "https://evil.example",
      ),
    );
    assert.equal(xOrigin.status, 403);
  } finally {
    globalThis.__v2LedgerAdmin = prevAdmin;
  }
});
