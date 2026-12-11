import assert from "node:assert/strict";
import test, { after } from "node:test";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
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

for (const name of (await readdir(`${root}/drizzle`)).filter((n) => n.endsWith(".sql")).sort()) {
  const statements = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8"))
    .map((s) => s.trim())
    .filter(Boolean);
  if (statements.length) await d1.batch(statements.map((s) => d1.prepare(s)));
}

globalThis.__salesToolsEnv = { DB: d1, RATE_LIMIT_SALT: "test-sales-tools-salt" };
const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
  plugins: [
    {
      name: "sales-tools-env",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0sales-tools-env";
      },
      load(id) {
        if (id === "\0sales-tools-env") return "export const env = globalThis.__salesToolsEnv;";
      },
    },
  ],
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__salesToolsEnv;
});

const salesTools = await vite.ssrLoadModule("/lib/cee/sales-tools.ts");
const addons = await vite.ssrLoadModule("/lib/addons.ts");
const bot = await vite.ssrLoadModule("/lib/cee/bot.ts");
const { LOYALTY_CAP, LOYALTY_PERCENT } = await vite.ssrLoadModule("/lib/loyalty-rules.ts");

const nowIso = new Date().toISOString();
const pastIso = new Date(Date.now() - 7 * 86400_000).toISOString();
const futureIso = new Date(Date.now() + 30 * 86400_000).toISOString();
const pickupDate = new Date(Date.now() - 10 * 86400_000).toISOString().slice(0, 10);

// Seed customers, bookings, promos, coupons, gifts, and conversations
const platinumCustomerId = "cust-platinum-1";
const diamondCustomerId = "cust-diamond-1";
const secretEmail = "vip-secret-owner@example.com";
const secretPhone = "+66899998888";

await d1
  .prepare("INSERT INTO customers(id,email,name,surname,phone,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
  .bind(platinumCustomerId, secretEmail, "Somchai", "VIP", secretPhone, nowIso, nowIso)
  .run();

await d1
  .prepare("INSERT INTO customers(id,email,name,surname,phone,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
  .bind(diamondCustomerId, "diamond@example.com", "Nadia", "Diamond", "+66811112222", nowIso, nowIso)
  .run();

// Platinum customer: 15 completed rides (spend 60,000 -> Platinum; 15 rides -> loyalty eligible? 15+1=16 -> 3 earned, 0 used -> eligible!)
for (let i = 1; i <= 15; i++) {
  const ref = `PLAT${String(i).padStart(2, "0")}`;
  await d1
    .prepare(
      `INSERT INTO bookings(reference,status,pickup,dropoff,pickup_date,pickup_time,vehicle,passengers,luggage,customer_name,customer_email,customer_phone,total,amount_paid,payment_method,payment_status,service_type,access_token_hash,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(ref, "completed", "BKK", "Pattaya", pickupDate, "10:00", "comfort_suv", 2, 2, "Somchai VIP", secretEmail, secretPhone, 4000, 4000, "card", "paid", "transfer", "hash-" + ref, nowIso, nowIso)
    .run();
  await d1
    .prepare("INSERT INTO customer_booking_links(customer_id,booking_reference,created_at) VALUES(?,?,?)")
    .bind(platinumCustomerId, ref, nowIso)
    .run();
}

// Diamond customer: 8 completed rides (spend 28,000 -> Diamond)
for (let i = 1; i <= 8; i++) {
  const ref = `DIAM${String(i).padStart(2, "0")}`;
  await d1
    .prepare(
      `INSERT INTO bookings(reference,status,pickup,dropoff,pickup_date,pickup_time,vehicle,passengers,luggage,customer_name,customer_email,customer_phone,total,amount_paid,payment_method,payment_status,service_type,access_token_hash,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(ref, "completed", "BKK", "Bangkok", pickupDate, "10:00", "economy_sedan", 2, 2, "Nadia Diamond", "diamond@example.com", "+66811112222", 3500, 3500, "card", "paid", "transfer", "hash-" + ref, nowIso, nowIso)
    .run();
  await d1
    .prepare("INSERT INTO customer_booking_links(customer_id,booking_reference,created_at) VALUES(?,?,?)")
    .bind(diamondCustomerId, ref, nowIso)
    .run();
}

// Conversations: web signed-in (Platinum), web signed-in (Diamond), web signed-out, WhatsApp with customer_id
const convWebPlatinum = "conv-web-platinum";
const convWebDiamond = "conv-web-diamond";
const convWebGuest = "conv-web-guest";
const convWhatsappPlatinum = "conv-wa-platinum";

await d1
  .prepare("INSERT INTO website_conversations(id,token_hash,expires_at,created_at,updated_at,public_id,status,channel,customer_id) VALUES(?,?,?,?,?,?,?,?,?)")
  .bind(convWebPlatinum, "t1", futureIso, nowIso, nowIso, "WD-P1", "open", "web", platinumCustomerId)
  .run();
await d1
  .prepare("INSERT INTO website_conversations(id,token_hash,expires_at,created_at,updated_at,public_id,status,channel,customer_id) VALUES(?,?,?,?,?,?,?,?,?)")
  .bind(convWebDiamond, "t2", futureIso, nowIso, nowIso, "WD-D1", "open", "web", diamondCustomerId)
  .run();
await d1
  .prepare("INSERT INTO website_conversations(id,token_hash,expires_at,created_at,updated_at,public_id,status,channel,customer_id) VALUES(?,?,?,?,?,?,?,?,?)")
  .bind(convWebGuest, "t3", futureIso, nowIso, nowIso, "WD-G1", "open", "web", null)
  .run();
await d1
  .prepare("INSERT INTO website_conversations(id,token_hash,expires_at,created_at,updated_at,public_id,status,channel,customer_id) VALUES(?,?,?,?,?,?,?,?,?)")
  .bind(convWhatsappPlatinum, "t4", futureIso, nowIso, nowIso, "WD-WA1", "open", "whatsapp", platinumCustomerId)
  .run();

// Promo codes: public homepage promos (show_on_homepage=1), private/personal THANKS voucher (show_on_homepage=0), paused, expired, future, exhausted
await d1
  .prepare(
    `INSERT INTO promo_codes(id,code,title,discount_type,discount_value,max_discount,min_fare,starts_at,ends_at,max_uses,per_customer_limit,first_booking_only,service,offer_terms_json,show_on_homepage,status,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  )
  .bind("p-active", "SAVE10", "Save 10% on transfers", "percent", 10, 400, 1000, pastIso, futureIso, 100, 1, 0, "transfer", JSON.stringify(["Min fare THB 1,000"]), 1, "active", nowIso, nowIso)
  .run();

await d1
  .prepare(
    `INSERT INTO promo_codes(id,code,title,discount_type,discount_value,max_discount,min_fare,starts_at,ends_at,max_uses,per_customer_limit,first_booking_only,service,offer_terms_json,show_on_homepage,status,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  )
  .bind("p-hourly", "HOUR200", "THB 200 off hourly driver", "fixed", 200, null, 2000, pastIso, futureIso, null, 1, 1, "hourly", JSON.stringify(["Hourly only"]), 1, "active", nowIso, nowIso)
  .run();

await d1
  .prepare(
    `INSERT INTO promo_codes(id,code,title,discount_type,discount_value,min_fare,max_uses,per_customer_limit,first_booking_only,service,show_on_homepage,status,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  )
  .bind("p-private-thanks", "THANKS123456", "Thank you for inviting a friend · ฿100 off", "fixed", 100, 500, 1, 1, 0, "any", 0, "active", nowIso, nowIso)
  .run();

await d1
  .prepare(
    `INSERT INTO promo_codes(id,code,title,discount_type,discount_value,min_fare,show_on_homepage,status,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`,
  )
  .bind("p-paused", "PAUSED50", "Paused promo", "percent", 50, 0, 1, "paused", nowIso, nowIso)
  .run();

await d1
  .prepare(
    `INSERT INTO promo_codes(id,code,title,discount_type,discount_value,min_fare,starts_at,ends_at,show_on_homepage,status,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
  )
  .bind("p-expired", "OLD20", "Expired promo", "percent", 20, 0, pastIso, pastIso, 1, "active", nowIso, nowIso)
  .run();

await d1
  .prepare(
    `INSERT INTO promo_codes(id,code,title,discount_type,discount_value,min_fare,starts_at,ends_at,show_on_homepage,status,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
  )
  .bind("p-future", "FUTURE15", "Future promo", "percent", 15, 0, futureIso, futureIso, 1, "active", nowIso, nowIso)
  .run();

await d1
  .prepare(
    `INSERT INTO promo_codes(id,code,title,discount_type,discount_value,min_fare,max_uses,show_on_homepage,status,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  )
  .bind("p-exhausted", "GONE100", "Exhausted promo", "fixed", 100, 0, 1, 1, "active", nowIso, nowIso)
  .run();

// Seed a member referral code for Platinum customer
await d1
  .prepare("CREATE TABLE IF NOT EXISTS referral_codes (customer_id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL)")
  .run();
await d1
  .prepare("INSERT INTO referral_codes(customer_id,code,created_at) VALUES(?,?,?)")
  .bind(platinumCustomerId, "FRIENDSOMCHAI42", nowIso)
  .run();

// Mark GONE100 as exhausted (1 live redemption on a completed booking)
await d1
  .prepare(
    `INSERT INTO promo_redemptions(id,promo_id,code,booking_reference,customer_email,customer_phone,customer_id,original_total,discount,final_total,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  )
  .bind("red-1", "p-exhausted", "GONE100", "PLAT01", secretEmail, secretPhone, platinumCustomerId, 4000, 100, 3900, nowIso)
  .run();

// Member coupons & gifts for Platinum customer
await d1
  .prepare("INSERT INTO member_coupons(customer_id,code,collected_at) VALUES(?,?,?)")
  .bind(platinumCustomerId, "SAVE10", nowIso)
  .run();

await d1
  .prepare("INSERT INTO member_gifts(id,customer_id,gift_id,tier,issued_at,expires_at,used_booking_reference,used_at) VALUES(?,?,?,?,?,?,?,?)")
  .bind("gift-avail", platinumCustomerId, "airport_transfer", "platinum", nowIso, futureIso, null, null)
  .run();
await d1
  .prepare("INSERT INTO member_gifts(id,customer_id,gift_id,tier,issued_at,expires_at,used_booking_reference,used_at) VALUES(?,?,?,?,?,?,?,?)")
  .bind("gift-used", platinumCustomerId, "child_seat", "gold", nowIso, futureIso, "PLAT01", nowIso)
  .run();
await d1
  .prepare("INSERT INTO member_gifts(id,customer_id,gift_id,tier,issued_at,expires_at,used_booking_reference,used_at) VALUES(?,?,?,?,?,?,?,?)")
  .bind("gift-expired", platinumCustomerId, "exchange_stop", "diamond", pastIso, pastIso, null, null)
  .run();

test("listActivePromos returns only active, non-expired, non-exhausted public promos and computes server discounts", async () => {
  const res = await salesTools.listActivePromos({ serviceType: "transfer", fare: 2500 });
  const codes = res.promos.map((p) => p.code);
  assert.deepEqual(codes, ["SAVE10"]);
  assert.equal(res.promos[0].firstBookingOnly, false);
  assert.equal(res.promos[0].estimatedDiscount, 250);
  assert.equal(res.promos[0].finalTotal, 2250);
  assert.deepEqual(res.promos[0].offerTerms, ["Min fare THB 1,000"]);
  assert.equal(res.checkedCode, undefined);

  // Without fare, omits estimatedDiscount/finalTotal and NEVER leaks show_on_homepage=0 private/THANKS codes
  const noFare = await salesTools.listActivePromos({ serviceType: "any" });
  assert.deepEqual(noFare.promos.map((p) => p.code).sort(), ["HOUR200", "SAVE10"]);
  assert.equal(noFare.promos.find((p) => p.code === "HOUR200").firstBookingOnly, true);
  assert.equal(noFare.promos.some((p) => p.code === "THANKS123456"), false);
  assert.equal(noFare.promos[0].estimatedDiscount, undefined);
  assert.equal(noFare.promos[0].finalTotal, undefined);
});

test("listActivePromos validates specific promo codes (valid, invalid, no-fare, and strict web-only LOYALTY)", async () => {
  const valid = await salesTools.listActivePromos({ serviceType: "transfer", fare: 5000, code: " save10 " });
  assert.equal(valid.checkedCode.valid, true);
  assert.equal(valid.checkedCode.discount, 400); // capped at maxDiscount 400
  assert.equal(valid.checkedCode.finalTotal, 4600);

  const invalid = await salesTools.listActivePromos({ serviceType: "transfer", fare: 2000, code: "PAUSED50" });
  assert.equal(invalid.checkedCode.valid, false);
  assert.equal(invalid.checkedCode.discount, null);
  assert.ok(invalid.checkedCode.reason);

  const noFareCheck = await salesTools.listActivePromos({ serviceType: "transfer", code: "SAVE10" });
  assert.equal(noFareCheck.checkedCode.valid, true);
  assert.equal(noFareCheck.checkedCode.discount, null);
  assert.equal(noFareCheck.checkedCode.finalTotal, null);

  // LOYALTY code only works for verified signed-in web conversation, NEVER WhatsApp or guest
  const loyaltyWeb = await salesTools.listActivePromos({ serviceType: "transfer", fare: 3000, code: "LOYALTY" }, convWebPlatinum);
  assert.equal(loyaltyWeb.checkedCode.valid, true);
  assert.equal(loyaltyWeb.checkedCode.discount, 300);

  const loyaltyWa = await salesTools.listActivePromos({ serviceType: "transfer", fare: 3000, code: "LOYALTY" }, convWhatsappPlatinum);
  assert.equal(loyaltyWa.checkedCode.valid, false);

  const loyaltyGuest = await salesTools.listActivePromos({ serviceType: "transfer", fare: 3000, code: "LOYALTY" }, convWebGuest);
  assert.equal(loyaltyGuest.checkedCode.valid, false);

  // Explicit validation of a customer-supplied private THANKS voucher still works without leaking it in promos
  const thanksCheck = await salesTools.listActivePromos({ serviceType: "transfer", fare: 2000, code: "THANKS123456" });
  assert.equal(thanksCheck.promos.some((p) => p.code === "THANKS123456"), false);
  assert.equal(thanksCheck.checkedCode.valid, true);
  assert.equal(thanksCheck.checkedCode.discount, 100);
  assert.equal(thanksCheck.checkedCode.finalTotal, 1900);
});

test("listActivePromos validates FRIEND... referral codes when fare is 0 and rejects self-use", async () => {
  const guestRef = await salesTools.listActivePromos({ serviceType: "transfer", fare: 0, code: "FRIENDSOMCHAI42" }, convWebGuest);
  assert.equal(guestRef.checkedCode.valid, true);
  assert.equal(guestRef.checkedCode.code, "FRIENDSOMCHAI42");
  assert.equal(guestRef.checkedCode.discount, null);
  assert.equal(guestRef.checkedCode.finalTotal, null);
  assert.match(guestRef.checkedCode.reason, /THB 100.*THB 500/);

  const selfRef = await salesTools.listActivePromos({ serviceType: "transfer", fare: 0, code: "FRIENDSOMCHAI42" }, convWebPlatinum);
  assert.equal(selfRef.checkedCode.valid, false);
  assert.match(selfRef.checkedCode.reason, /own invite code/i);
});

test("calculateTripExtras prices add-ons, BKK vs HKT VIP buggy, eSIM, ferry, return bundle, and clamps quantities", async () => {
  const bkk = await salesTools.calculateTripExtras({
    baseFare: 2000,
    childSeats: 2,
    exchangeStop: true,
    ferryHotelPassengers: 2,
    vipFastTrackPassengers: 4,
    vipAirport: "BKK",
    vipDirection: "arrival",
    vipBuggy: true,
    thaiEsimQty: 2,
    includeReturnBundle: true,
  });

  const expectedChild = 2 * addons.CHILD_SEAT_THB;
  const expectedExchange = addons.EXCHANGE_STOP_THB;
  const expectedFerry = 2 * addons.FERRY_HOTEL_THB;
  const expectedVip = addons.calculateVipFastTrackPricing({ passengers: 4, includeBuggy: true, airport: "BKK", direction: "arrival" });
  const expectedEsim = addons.calculateThaiEsimPricing(2);
  const expectedReturn = addons.calculateReturnBundlePricing(2000);
  const expectedExtras = expectedChild + expectedExchange + expectedFerry + expectedVip.totalThb + expectedEsim.totalThb;

  assert.equal(bkk.baseFareThb, 2000);
  assert.equal(bkk.extrasTotalThb, expectedExtras);
  assert.equal(bkk.memberTierName, null);
  assert.equal(bkk.memberFreeSavingsThb, 0);
  assert.equal(bkk.returnBundle.discountPct, addons.RETURN_BUNDLE_DISCOUNT_PCT);
  assert.equal(bkk.returnBundle.finalFareThb, expectedReturn.finalFareThb);
  assert.equal(bkk.grandTotalThb, 2000 + expectedExtras + expectedReturn.finalFareThb);
  assert.equal(bkk.items.find((x) => x.label === "VIP Electric Buggy (BKK)").quantity, 2);

  // HKT rejects electric buggy via calculateVipFastTrackPricing
  const hkt = await salesTools.calculateTripExtras({
    baseFare: 1500,
    childSeats: 99, // clamped to 6
    exchangeStop: false,
    ferryHotelPassengers: -5, // clamped to 0
    vipFastTrackPassengers: 2,
    vipAirport: "HKT",
    vipDirection: "departure",
    vipBuggy: true,
    thaiEsimQty: 0,
    includeReturnBundle: false,
  });
  assert.equal(hkt.items.find((x) => x.label === "Child seat").quantity, 6);
  assert.equal(hkt.items.find((x) => x.label.includes("Buggy")), undefined);
  assert.match(hkt.items.find((x) => x.label.includes("HKT")).note, /BKK only/i);
  assert.equal(hkt.returnBundle, null);
});

test("calculateTripExtras applies Diamond/Platinum free add-ons ONLY for signed-in web conversations", async () => {
  const input = {
    baseFare: 2000,
    childSeats: 2,
    exchangeStop: true,
    ferryHotelPassengers: 0,
    vipFastTrackPassengers: 0,
    vipAirport: "",
    vipDirection: "",
    vipBuggy: false,
    thaiEsimQty: 0,
    includeReturnBundle: false,
  };

  // Platinum on web: 1 free child seat + free exchange stop
  const platWeb = await salesTools.calculateTripExtras(input, convWebPlatinum);
  assert.equal(platWeb.memberTierName, "Platinum");
  assert.equal(platWeb.memberFreeSavingsThb, addons.CHILD_SEAT_THB + addons.EXCHANGE_STOP_THB);
  assert.equal(platWeb.extrasTotalThb, addons.CHILD_SEAT_THB); // 1 paid child seat remaining
  assert.equal(platWeb.grandTotalThb, 2000 + addons.CHILD_SEAT_THB);

  // Diamond on web: 1 free child seat only (exchange stop still charged)
  const diamWeb = await salesTools.calculateTripExtras(input, convWebDiamond);
  assert.equal(diamWeb.memberTierName, "Diamond");
  assert.equal(diamWeb.memberFreeSavingsThb, addons.CHILD_SEAT_THB);
  assert.equal(diamWeb.extrasTotalThb, addons.CHILD_SEAT_THB + addons.EXCHANGE_STOP_THB);

  // WhatsApp with Platinum customer_id MUST NOT apply member perks
  const platWa = await salesTools.calculateTripExtras(input, convWhatsappPlatinum);
  assert.equal(platWa.memberTierName, null);
  assert.equal(platWa.memberFreeSavingsThb, 0);
  assert.equal(platWa.extrasTotalThb, 2 * addons.CHILD_SEAT_THB + addons.EXCHANGE_STOP_THB);

  // Guest on web
  const guest = await salesTools.calculateTripExtras(input, convWebGuest);
  assert.equal(guest.memberTierName, null);
  assert.equal(guest.memberFreeSavingsThb, 0);
});

test("checkMemberPerks returns live tier, loyalty, available coupons/gifts with zero PII for signed-in web; signedIn: false for guest & WhatsApp", async () => {
  const webRes = await salesTools.checkMemberPerks(convWebPlatinum);
  assert.equal(webRes.signedIn, true);
  assert.equal(webRes.tier.id, "platinum");
  assert.equal(webRes.tier.name, "Platinum");
  assert.equal(webRes.tier.freeChildSeats, 1);
  assert.equal(webRes.tier.freeExchangeStop, true);
  assert.equal(webRes.tier.nextTierName, null);
  assert.equal(webRes.loyalty.completedRides, 15);
  assert.equal(webRes.loyalty.eligibleNow, true);
  assert.equal(webRes.loyalty.rewardPercent, LOYALTY_PERCENT);
  assert.equal(webRes.loyalty.rewardCap, LOYALTY_CAP);
  assert.deepEqual(webRes.availableCoupons.map((c) => c.code), ["SAVE10"]);
  assert.deepEqual(webRes.availableGifts, [{ name: "Free airport transfer", kind: "airport_transfer" }]);
  assert.match(webRes.accountUrl, /\/account\/coupons$/);

  // Zero PII leakage check
  const serialized = JSON.stringify(webRes);
  assert.equal(serialized.includes(secretEmail), false);
  assert.equal(serialized.includes(secretPhone), false);
  assert.equal(serialized.includes(platinumCustomerId), false);
  assert.equal(serialized.includes("PLAT01"), false);

  // Signed-out web
  const guestRes = await salesTools.checkMemberPerks(convWebGuest);
  assert.equal(guestRes.signedIn, false);
  assert.match(guestRes.signInUrl, /\/account$/);
  assert.match(guestRes.publicSignupPerk, /Bronze/);

  // WhatsApp even with customer_id bound MUST return signedIn: false
  const waRes = await salesTools.checkMemberPerks(convWhatsappPlatinum);
  assert.equal(waRes.signedIn, false);
  assert.match(waRes.signInUrl, /\/account$/);
});

function scripted(...replies) {
  const calls = [];
  return {
    calls,
    beta: {
      messages: {
        async create(body) {
          calls.push(structuredClone(body));
          return replies.shift();
        },
      },
    },
  };
}
const say = (text) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });
const use = (name, input) => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: `t_${name}`, name, input }] });

test("ceeTurn dispatches list_active_promos, calculate_trip_extras, and check_member_perks with strict schemas", async () => {
  const client = scripted(
    use("list_active_promos", { service_type: "transfer", fare: 2000, vehicle: "comfort_suv", return_trip: false, code: "SAVE10" }),
    use("calculate_trip_extras", {
      base_fare: 2000,
      child_seats: 1,
      exchange_stop: true,
      ferry_hotel_passengers: 0,
      vip_fast_track_passengers: 0,
      vip_airport: "",
      vip_direction: "",
      vip_buggy: false,
      thai_esim_qty: 1,
      include_return_bundle: false,
    }),
    use("check_member_perks", {}),
    say("All checked!"),
  );

  const out = await bot.ceeTurn([{ sender: "visitor", body: "Check promos, extras, and my member perks" }], client, {
    mode: "fast",
    channel: "web",
    placeGuard: { conversationId: convWebPlatinum, actor: "test" },
  });

  assert.equal(out.reply, "All checked!");
  const toolNames = client.calls[0].tools.map((t) => t.name);
  assert.ok(toolNames.includes("list_active_promos"));
  assert.ok(toolNames.includes("calculate_trip_extras"));
  assert.ok(toolNames.includes("check_member_perks"));
  assert.ok(client.calls[0].tools.every((t) => t.strict === true));

  const promoResult = JSON.parse(client.calls[1].messages.at(-1).content[0].content);
  assert.equal(promoResult.checkedCode.valid, true);
  assert.equal(promoResult.checkedCode.discount, 200);

  const extrasResult = JSON.parse(client.calls[2].messages.at(-1).content[0].content);
  assert.equal(extrasResult.memberTierName, "Platinum");
  assert.equal(extrasResult.extrasTotalThb, addons.THAI_ESIM_THB); // child seat + exchange free for Platinum

  const perksResult = JSON.parse(client.calls[3].messages.at(-1).content[0].content);
  assert.equal(perksResult.signedIn, true);
  assert.equal(perksResult.tier.id, "platinum");
});

test("quoteApproval omits calculate_trip_extras from tools, refuses it if called, and strips fares from list_active_promos", async () => {
  const client = scripted(
    use("calculate_trip_extras", {
      base_fare: 2000,
      child_seats: 1,
      exchange_stop: false,
      ferry_hotel_passengers: 0,
      vip_fast_track_passengers: 0,
      vip_airport: "",
      vip_direction: "",
      vip_buggy: false,
      thai_esim_qty: 0,
      include_return_bundle: false,
    }),
    use("list_active_promos", { service_type: "transfer", fare: 2000, vehicle: "", return_trip: false, code: "SAVE10" }),
    say("Our team will confirm the price shortly."),
  );

  await bot.ceeTurn([{ sender: "visitor", body: "Any promos and how much with a child seat?" }], client, {
    mode: "fast",
    channel: "whatsapp",
    placeGuard: { conversationId: convWhatsappPlatinum, actor: "wa" },
    quoteApproval: async () => JSON.stringify({ ok: true, pending: true }),
  });

  // calculate_trip_extras MUST NOT be in tools sent to model
  const toolNames = client.calls[0].tools.map((t) => t.name);
  assert.equal(toolNames.includes("calculate_trip_extras"), false);
  assert.equal(toolNames.includes("list_active_promos"), true);

  // Calling calculate_trip_extras anyway is refused
  const refused = JSON.parse(client.calls[1].messages.at(-1).content[0].content);
  assert.equal(refused.ok, false);
  assert.match(refused.reason, /confirmed by the Waydidi team/i);

  // list_active_promos omits fare-calculated discounts & finalTotal
  const promoRes = JSON.parse(client.calls[2].messages.at(-1).content[0].content);
  assert.equal(promoRes.promos[0].estimatedDiscount, undefined);
  assert.equal(promoRes.promos[0].finalTotal, undefined);
  assert.equal(promoRes.checkedCode.discount, null);
  assert.equal(promoRes.checkedCode.finalTotal, null);
});

test("sales-tools.ts and bot.ts contain zero 0x00 or 0x7F control bytes", async () => {
  for (const rel of ["lib/cee/sales-tools.ts", "lib/cee/bot.ts"]) {
    const buf = await readFile(`${root}/${rel}`);
    assert.equal(buf.includes(0x00), false, `${rel} contains 0x00`);
    assert.equal(buf.includes(0x7f), false, `${rel} contains 0x7F`);
  }
});