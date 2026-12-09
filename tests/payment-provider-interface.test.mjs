import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const types = await readFile(new URL("../lib/payments/types.ts", import.meta.url), "utf8");
const registry = await readFile(new URL("../lib/payments/provider.ts", import.meta.url), "utf8");
const checkout = await readFile(new URL("../app/api/checkout/route.ts", import.meta.url), "utf8");
const reconciliation = await readFile(new URL("../lib/payment-reconciliation.ts", import.meta.url), "utf8");
const payso = await readFile(new URL("../lib/payments/payso-provider.ts", import.meta.url), "utf8");

test("payment providers implement one shared contract with Stripe removed", async () => {
  for (const method of ["createPayment", "retrievePayment", "refundPayment", "verifyWebhook"]) assert.match(types, new RegExp(`${method}\\(`));
  for (const provider of ["payso", "cash"]) assert.match(registry, new RegExp(`${provider}:`));
  assert.doesNotMatch(registry, /stripe/i);
  await assert.rejects(access(new URL("../lib/payments/stripe-provider.ts", import.meta.url)));
  await assert.rejects(access(new URL("../app/api/webhooks/stripe/route.ts", import.meta.url)));
});

test("checkout and reconciliation use provider adapters", () => {
  assert.match(checkout, /paymentProviderFor\("payso"\)\.createPayment/);
  assert.match(checkout, /paymentProviderFor\("cash"\)\.createPayment/);
  assert.match(reconciliation, /paymentProviderFor\(provider\)\.retrievePayment/);
});

test("PaySolutions remains explicitly disabled until credentials and signed API integration exist", () => {
  assert.match(payso, /name: "payso"/);
  assert.match(payso, /enabled: false/);
  assert.match(payso, /PAYSO_NOT_CONFIGURED/);
});

test("customers can't refund themselves; only an authenticated admin can submit a refund", async () => {
  await assert.rejects(access(new URL("../app/api/bookings/manage/cancel/route.ts", import.meta.url)));
  const route = await readFile(new URL("../app/api/admin/refunds/route.ts", import.meta.url), "utf8");
  assert.match(route, /getWaydidiAdmin\(\)/);
  assert.match(route, /sameOrigin\(request\)/);
  // The amount comes from the server-side quote, never from the request body.
  assert.doesNotMatch(route, /amountMinor:\s*z\./);
});
