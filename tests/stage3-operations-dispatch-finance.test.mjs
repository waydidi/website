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

const LINE_SECRET = "line-driver-channel-secret-stage3-test";
globalThis.__stage3Env = {
  DB: d1,
  WAYDIDI_ADMIN_SESSION_SECRET: "stage3-owner-secret-at-least-32-chars-long",
  RATE_LIMIT_SALT: "stage3-rate-limit-salt-32-chars-long",
  LINE_DRIVER_CHANNEL_SECRET: LINE_SECRET,
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "stage3-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0stage3-env";
      },
      load(id) {
        if (id === "\0stage3-env") return "export const env = globalThis.__stage3Env;";
      },
    },
  ],
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__stage3Env;
});

const bookingsMod = await vite.ssrLoadModule("/lib/modules/bookings/index.ts");
const suppliersMod = await vite.ssrLoadModule("/lib/modules/suppliers/index.ts");
const dispatchMod = await vite.ssrLoadModule("/lib/modules/dispatch/line-dispatch.ts");
const ledgerMod = await vite.ssrLoadModule("/lib/modules/finance/ledger.ts");
const lineWebhookRoute = await vite.ssrLoadModule("/app/api/v1/webhooks/line/driver/route.ts");

async function signLine(body, secret = LINE_SECRET) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  let bin = "";
  for (const b of sig) bin += String.fromCharCode(b);
  return btoa(bin);
}

test("Stage 3 Critical Scenarios #3, #6, #15: Owner-only cost approval, AI blocked, cost edit invalidates prior approval", async () => {
  const supplier = await suppliersMod.createTransportSupplier({
    name: "Bangkok VIP Fleet Co., Ltd.",
    lineGroupId: "Cgroup_bkk_01",
    serviceAreas: ["Bangkok", "Pattaya"],
    ownerId: "owner-1",
  }, d1);
  assert.ok(supplier.id);

  const vehicle = await suppliersMod.createVehicle({
    supplierId: supplier.id,
    vehicleClass: "premium_minivan",
    plateNumber: "กข 8899",
    make: "Toyota",
    model: "Commuter",
    year: 2025,
    seatCapacity: 9,
    luggageCapacity: 8,
    ownerId: "owner-1",
  }, d1);
  assert.ok(vehicle.id);

  const b = await bookingsMod.createMultiLegBooking({
    customerName: "Private Customer",
    customerEmail: "vip@example.invalid",
    customerPhone: "+66899998888",
    paymentMethod: "transfer",
    legs: [
      { legType: "transfer", serviceDate: "2026-12-26", serviceTime: "09:30", pickupLabel: "Suvarnabhumi Airport, Gate 4, Private Villa 99/1", dropoffLabel: "Pattaya Beach Road, Hilton", vehicleClass: "premium_minivan", customerPriceMinor: 250000 },
    ],
  }, d1);

  // AI can propose a supplier cost, NEVER approve it
  const rev1 = await suppliersMod.proposeSupplierCost({
    bookingReference: b.reference,
    bookingLegId: b.legIds[0],
    supplierId: supplier.id,
    costMinor: 160000,
    proposedByActorType: "ai",
    proposedByActorId: "sales-ai",
  }, d1);
  assert.equal(rev1.ok, true);
  assert.equal(rev1.status, "pending");

  // Critical Scenario #3 & #15: AI attempt to approve supplier cost is rejected 403
  const aiApprove = await suppliersMod.approveSupplierCost({
    approvalId: rev1.id,
    actorType: "ai",
    ownerId: "sales-ai",
  }, d1);
  assert.equal(aiApprove.ok, false);
  assert.equal(aiApprove.status, 403);
  assert.equal(aiApprove.code, "OWNER_APPROVAL_REQUIRED");

  // Dispatch is blocked before Owner approves cost
  await dispatchMod.registerLineDriverGroup({ lineGroupId: "Cgroup_bkk_01", name: "BKK VIP Drivers", supplierId: supplier.id }, d1);
  const preOffer = await dispatchMod.createLineJobOffer({
    bookingReference: b.reference,
    bookingLegId: b.legIds[0],
    lineGroupId: "Cgroup_bkk_01",
    ownerId: "owner-1",
  }, d1);
  assert.equal(preOffer.ok, false);
  assert.equal(preOffer.code, "COST_APPROVAL_REQUIRED");

  // Owner approves revision 1
  const ownerApprove1 = await suppliersMod.approveSupplierCost({
    approvalId: rev1.id,
    actorType: "owner",
    ownerId: "owner-1",
  }, d1);
  assert.equal(ownerApprove1.ok, true);

  // Critical Scenario #6: Changing cost invalidates revision 1 ('superseded') and blocks dispatch until re-approved!
  const rev2 = await suppliersMod.proposeSupplierCost({
    bookingReference: b.reference,
    bookingLegId: b.legIds[0],
    supplierId: supplier.id,
    costMinor: 175000,
    proposedByActorType: "owner",
    proposedByActorId: "owner-1",
  }, d1);
  assert.equal(rev2.ok, true);
  assert.equal(rev2.revision, 2);

  const oldRow = await d1.prepare("SELECT status FROM supplier_cost_approvals WHERE id=?").bind(rev1.id).first();
  assert.equal(oldRow.status, "superseded");
  const blockedAgain = await dispatchMod.createLineJobOffer({
    bookingReference: b.reference,
    bookingLegId: b.legIds[0],
    lineGroupId: "Cgroup_bkk_01",
    ownerId: "owner-1",
  }, d1);
  assert.equal(blockedAgain.ok, false);
  assert.equal(blockedAgain.code, "COST_APPROVAL_REQUIRED");

  // Owner approves revision 2 -> dispatch succeeds!
  assert.equal((await suppliersMod.approveSupplierCost({ approvalId: rev2.id, actorType: "owner", ownerId: "owner-1" }, d1)).ok, true);
  const offer = await dispatchMod.createLineJobOffer({
    bookingReference: b.reference,
    bookingLegId: b.legIds[0],
    lineGroupId: "Cgroup_bkk_01",
    timeoutMinutes: 120,
    ownerId: "owner-1",
  }, d1);
  assert.equal(offer.ok, true);

  // Critical Scenario #4: Flex Job Offer Card NEVER discloses customer name, phone, email, or exact address
  const flexStr = JSON.stringify(offer.flexMessage);
  assert.doesNotMatch(flexStr, /Private Customer/);
  assert.doesNotMatch(flexStr, /\+66899998888/);
  assert.doesNotMatch(flexStr, /vip@example\.invalid/);
  assert.doesNotMatch(flexStr, /Private Villa 99\/1/);
  assert.doesNotMatch(flexStr, /2,500/); // Customer-paid price hidden
  assert.match(flexStr, /1,750/); // Approved driver cost shown
});

test("Stage 3 Critical Scenarios #5 & #12: LINE webhook signature validation, replay dedupe, and concurrent 2-driver accept race", async () => {
  await dispatchMod.registerLineDriverGroup({ lineGroupId: "Cgroup_race", name: "Race Group" }, d1);
  await dispatchMod.registerLineDriverIdentity({ lineUserId: "U_drv_1", driverId: "drv-1", displayName: "Somchai D1", verified: true }, d1);
  await dispatchMod.registerLineDriverIdentity({ lineUserId: "U_drv_2", driverId: "drv-2", displayName: "Niran D2", verified: true }, d1);

  const b = await bookingsMod.createMultiLegBooking({
    customerName: "Race Guest",
    customerEmail: "race@example.invalid",
    customerPhone: "+66822223333",
    paymentMethod: "cash",
    legs: [
      { legType: "transfer", serviceDate: "2026-12-27", serviceTime: "11:00", pickupLabel: "DMK Airport", dropoffLabel: "Asok Bangkok", vehicleClass: "economy_sedan", customerPriceMinor: 100000 },
    ],
  }, d1);
  const prop = await suppliersMod.proposeSupplierCost({ bookingReference: b.reference, bookingLegId: b.legIds[0], costMinor: 65000, proposedByActorType: "owner", proposedByActorId: "owner-1" }, d1);
  await suppliersMod.approveSupplierCost({ approvalId: prop.id, actorType: "owner", ownerId: "owner-1" }, d1);
  const offer = await dispatchMod.createLineJobOffer({ bookingReference: b.reference, bookingLegId: b.legIds[0], lineGroupId: "Cgroup_race", ownerId: "owner-1" }, d1);

  // Scenario #12: Bad LINE signature rejected 401
  const payload1 = JSON.stringify({
    events: [{ type: "postback", webhookEventId: "evt-race-1", source: { type: "group", groupId: "Cgroup_race", userId: "U_drv_1" }, postback: { data: `wd_job:accept:${offer.offerId}` } }],
  });
  const payload2 = JSON.stringify({
    events: [{ type: "postback", webhookEventId: "evt-race-2", source: { type: "group", groupId: "Cgroup_race", userId: "U_drv_2" }, postback: { data: `wd_job:accept:${offer.offerId}` } }],
  });
  const badSig = await lineWebhookRoute.POST(new Request("https://waydidi.test/api/v1/webhooks/line/driver", { method: "POST", headers: { "x-line-signature": "invalid" }, body: payload1 }));
  assert.equal(badSig.status, 401);

  // Scenario #5: Concurrent accept race — exactly ONE driver wins!
  const [sig1, sig2] = await Promise.all([signLine(payload1), signLine(payload2)]);
  const [r1, r2] = await Promise.all([
    lineWebhookRoute.POST(new Request("https://waydidi.test/api/v1/webhooks/line/driver", { method: "POST", headers: { "x-line-signature": sig1 }, body: payload1 })),
    lineWebhookRoute.POST(new Request("https://waydidi.test/api/v1/webhooks/line/driver", { method: "POST", headers: { "x-line-signature": sig2 }, body: payload2 })),
  ]);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  const [j1, j2] = await Promise.all([r1.json(), r2.json()]);
  const outcomes = [j1.data.outcomes[0], j2.data.outcomes[0]];
  assert.equal(outcomes.filter((o) => o.ok && o.outcome === "accepted").length, 1, "exactly one driver must win");
  assert.equal(outcomes.filter((o) => !o.ok && o.code === "JOB_ALREADY_TAKEN").length, 1, "second driver must get JOB_ALREADY_TAKEN");

  // Replaying webhookEventId is safely deduplicated
  const replay = await lineWebhookRoute.POST(new Request("https://waydidi.test/api/v1/webhooks/line/driver", { method: "POST", headers: { "x-line-signature": sig1 }, body: payload1 }));
  const replayJson = await replay.json();
  assert.equal(replayJson.data.outcomes[0].duplicate, true);
});

test("Stage 3 Critical Scenarios #11 & #15: Deposit/balance split, Owner-only expenses & payouts, double-pay blocked, immutable ledger", async () => {
  // Exact integer satang deposit + balance split (30% deposit of 333,333 satang)
  const split = ledgerMod.splitDepositAndBalanceMinor(333333, 3000);
  assert.equal(split.depositMinor + split.balanceMinor, 333333);
  assert.equal(Number.isSafeInteger(split.depositMinor), true);
  assert.equal(Number.isSafeInteger(split.balanceMinor), true);

  // AI cannot approve expenses or execute payouts
  const aiExp = await ledgerMod.recordAndApproveExpense({
    category: "tolls",
    amountMinor: 15000,
    description: "Motorway toll",
    incurredAt: new Date().toISOString(),
    actorType: "ai",
    approveNow: true,
  }, d1);
  assert.equal(aiExp.ok, false);
  assert.equal(aiExp.status, 403);

  const aiPay = await ledgerMod.executeOwnerPayoutBatch({
    idempotencyKey: "pay-ai-blocked",
    payeeType: "driver",
    payeeId: "drv-1",
    items: [{ sourceType: "cost_approval", sourceId: "ca-1", amountMinor: 65000 }],
    actorType: "ai",
  }, d1);
  assert.equal(aiPay.ok, false);
  assert.equal(aiPay.status, 403);

  // Post customer revenue + Owner expense + Owner payout with 3% WHT
  await ledgerMod.postLedgerEntry({
    idempotencyKey: "rev-stage3-1",
    entryType: "customer_payment",
    direction: "credit",
    amountMinor: 250000,
    sourceTable: "booking_payments",
    sourceId: "bp-1",
  }, d1);

  const exp = await ledgerMod.recordAndApproveExpense({
    category: "tolls",
    amountMinor: 15000,
    description: "Expressway toll",
    incurredAt: new Date().toISOString(),
    actorType: "owner",
    ownerId: "owner-1",
    approveNow: true,
  }, d1);
  assert.equal(exp.ok, true);

  const payout = await ledgerMod.executeOwnerPayoutBatch({
    idempotencyKey: "payout-batch-1",
    payeeType: "driver",
    payeeId: "drv-1",
    whtBps: 300, // 3% WHT
    transferReference: "KBNK-998877",
    items: [{ sourceType: "cost_approval", sourceId: "ca-1", amountMinor: 100000 }],
    actorType: "owner",
    ownerId: "owner-1",
  }, d1);
  assert.equal(payout.ok, true);
  assert.equal(payout.grossMinor, 100000);
  assert.equal(payout.whtMinor, 3000);
  assert.equal(payout.netMinor, 97000);

  // Attempting to pay the same source item in a DIFFERENT payout batch is blocked by UNIQUE(source_type, source_id)
  const doublePay = await ledgerMod.executeOwnerPayoutBatch({
    idempotencyKey: "payout-batch-2",
    payeeType: "driver",
    payeeId: "drv-1",
    items: [{ sourceType: "cost_approval", sourceId: "ca-1", amountMinor: 100000 }],
    actorType: "owner",
    ownerId: "owner-1",
  }, d1);
  assert.equal(doublePay.ok, false);
  assert.equal(doublePay.code, "DUPLICATE_PAYOUT_ITEM");

  // Ledger summary computes exact integer satang profit
  const summary = await ledgerMod.getLedgerSummary(d1);
  assert.equal(summary.revenueMinor, 250000);
  assert.equal(summary.expensesMinor, 15000);
  assert.equal(summary.payoutsMinor, 97000);
  assert.equal(summary.estimatedProfitMinor, 250000 - 15000 - 97000);

  // Immutability trigger blocks modifying or deleting ledger entries
  await assert.rejects(
    () => d1.prepare("UPDATE financial_ledger_entries SET amount_minor=1 WHERE idempotency_key='rev-stage3-1'").run(),
    /append-only/,
  );
  await assert.rejects(
    () => d1.prepare("DELETE FROM financial_ledger_entries WHERE idempotency_key='rev-stage3-1'").run(),
    /append-only/,
  );
});
