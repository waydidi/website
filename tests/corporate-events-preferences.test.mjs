import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  configFile: false,
  appType: "custom",
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true, hmr: false },
});
after(() => vite.close());

const prefsMod = await vite.ssrLoadModule("/lib/chauffeur-preferences.ts");
const corpMod = await vite.ssrLoadModule("/lib/modules/corporate/index.ts");

/** Minimal real SQLite adapter matching Cloudflare D1 SecurityDatabase contract. */
function createSqliteD1Adapter() {
  const sqlite = new DatabaseSync(":memory:");

  function createStatement(sql, bound = []) {
    return {
      bind(...values) {
        return createStatement(sql, values);
      },
      async first() {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...bound);
        return row ?? null;
      },
      async all() {
        const stmt = sqlite.prepare(sql);
        const results = stmt.all(...bound);
        return { results };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...bound);
        return { meta: { changes: Number(info.changes ?? 0) } };
      },
    };
  }

  return {
    sqlite,
    db: {
      prepare(sql) {
        return createStatement(sql);
      },
      async batch(statements) {
        const out = [];
        for (const statement of statements) {
          out.push(await statement.run());
        }
        return out;
      },
    },
  };
}

function seedCoreBookingTables(sqlite) {
  sqlite.exec(`
    CREATE TABLE bookings (
      reference TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      customer_surname TEXT,
      customer_email TEXT NOT NULL,
      pickup TEXT NOT NULL,
      dropoff TEXT NOT NULL,
      pickup_date TEXT NOT NULL,
      pickup_time TEXT NOT NULL,
      vehicle TEXT NOT NULL,
      total INTEGER NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE booking_tax_invoices (
      id TEXT PRIMARY KEY,
      booking_reference TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      tax_id TEXT NOT NULL,
      branch TEXT NOT NULL,
      address TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

test("formatChauffeurPreferencesThai auto-translates all selected chips into exact Thai driver brief", () => {
  const fullBrief = prefsMod.formatChauffeurPreferencesThai({
    acTemperature: "cool",
    atmosphere: "quiet",
    amenities: ["cold_water", "usb_charger"],
    airportNameSign: "",
    evHybridPreferred: true,
  });
  assert.equal(
    fullBrief,
    "แอร์เย็นสบาย (20°C) · เน้นความเงียบสงบ · เตรียมน้ำดื่มเย็น · สายชาร์จ USB-C · ต้องการรถ EV/Hybrid",
  );

  const warmMusicWithSign = prefsMod.formatChauffeurPreferencesThai({
    acTemperature: "warm",
    atmosphere: "light_music",
    amenities: ["usb_charger", "cold_water", "usb_charger"],
    airportNameSign: "  Dr. Somchai\t\nVIP  ",
    evHybridPreferred: false,
  });
  assert.equal(
    warmMusicWithSign,
    'แอร์อุ่นสบาย (25°C) · เปิดเพลงเบาๆ · เตรียมน้ำดื่มเย็น · สายชาร์จ USB-C · ป้ายรับสนามบิน: "Dr. Somchai VIP"',
  );

  assert.equal(
    prefsMod.formatChauffeurPreferencesThai({ acTemperature: "balanced" }),
    "แอร์พอดี (23°C)",
  );
  assert.equal(
    prefsMod.formatChauffeurPreferencesThai(prefsMod.DEFAULT_CHAUFFEUR_PREFERENCES),
    "",
  );
  assert.equal(prefsMod.formatChauffeurPreferencesThai(null), "");
});

test("validateDelegatedBooking enforces passenger name/phone when booking for someone else and validates Cost Center", () => {
  assert.deepEqual(
    prefsMod.validateDelegatedBooking(prefsMod.DEFAULT_DELEGATED_BOOKING),
    {},
  );

  const missingPassenger = prefsMod.validateDelegatedBooking({
    bookedForOther: true,
    passengerName: "A",
    passengerPhone: "123",
    hidePriceFromPassenger: true,
    costCenterCode: "BAD CODE!!",
  });
  assert.ok(missingPassenger.passengerName);
  assert.ok(missingPassenger.passengerPhone);
  assert.ok(missingPassenger.costCenterCode);

  const validDelegated = prefsMod.validateDelegatedBooking({
    bookedForOther: true,
    passengerName: "Dr. Ananya Srisuk",
    passengerPhone: "+66 81 555 0199",
    hidePriceFromPassenger: true,
    costCenterCode: "CC-BKK-401",
  });
  assert.deepEqual(validDelegated, {});

  const composed = prefsMod.composeSpecialRequestsWithMeta({
    baseNotes: ["Meet at Level 2 Gate 3"],
    delegated: {
      bookedForOther: true,
      passengerName: "Dr. Ananya Srisuk",
      passengerPhone: "+66 81 555 0199",
      hidePriceFromPassenger: true,
      costCenterCode: "cc-bkk-401",
    },
    preferences: {
      acTemperature: "cool",
      atmosphere: "quiet",
      amenities: ["cold_water", "usb_charger"],
      airportNameSign: "",
      evHybridPreferred: true,
    },
  });
  assert.match(composed, /Passenger: Dr\. Ananya Srisuk \(\+66 81 555 0199\)/);
  assert.match(composed, /Hide fare on passenger link/);
  assert.match(composed, /Cost Center\/PO: CC-BKK-401/);
  assert.match(composed, /แอร์เย็นสบาย \(20°C\)/);
  assert.ok(composed.length <= 500);
});

test("drizzle/0143_corporate_events_preferences.sql executes cleanly, is idempotent, and enforces CHECK constraints", async () => {
  const migrationSql = await readFile(
    `${root}/drizzle/0143_corporate_events_preferences.sql`,
    "utf8",
  );
  const statements = migrationSql
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter(Boolean);
  assert.ok(statements.length >= 6);

  const { sqlite } = createSqliteD1Adapter();
  // Run migration twice to prove full idempotency.
  for (let pass = 0; pass < 2; pass += 1) {
    for (const sql of statements) {
      sqlite.exec(sql);
    }
  }

  // Verify CHECK constraint rejects invalid event_type.
  assert.throws(() => {
    sqlite
      .prepare(
        `INSERT INTO event_fleet_inquiries (
          id, event_name, event_type, venue_city, start_date, end_date,
          vehicle_count, vehicle_mix_json, contact_name, contact_email, contact_phone, created_at
        ) VALUES ('evt_bad', 'Bad', 'concert', 'Bangkok', '2026-12-10', '2026-12-11', 2, '{}', 'A', 'a@b.com', '+66812345678', '2026-12-01T00:00:00Z')`,
      )
      .run();
  }, /CHECK constraint failed/);

  sqlite.close();
});

test("corporate & event fleet validation, honeypot rejection, and real SQLite persistence work end-to-end", async () => {
  // Corporate validation
  const badCorp = corpMod.corporateInquirySchema.safeParse({
    companyName: "A",
    taxId: "12345",
    contactName: "N",
    contactEmail: "not-an-email",
    contactPhone: "12",
    monthlyRidesEstimate: "25-60",
    billingCycle: "monthly_net_30",
    hp: "",
  });
  assert.equal(badCorp.success, false);

  const botCorp = corpMod.corporateInquirySchema.safeParse({
    companyName: "Siam Holdings Co., Ltd.",
    taxId: "010556-123-4567",
    contactName: "Pimchanok R.",
    contactEmail: "ea@siamholdings.co.th",
    contactPhone: "+66 2 123 4567",
    monthlyRidesEstimate: "60-150",
    billingCycle: "monthly_net_30",
    hp: "http://spam-bot.invalid",
  });
  assert.equal(botCorp.success, false);

  const validCorp = corpMod.corporateInquirySchema.parse({
    companyName: "  Siam Regional Holdings Co., Ltd.\u0007  ",
    taxId: "01055-6123-4567",
    contactName: "Pimchanok Rattanakul",
    contactEmail: "EA@SiamHoldings.co.th",
    contactPhone: "+66 81 234 5678",
    monthlyRidesEstimate: "60-150",
    billingCycle: "monthly_net_30",
  });
  assert.equal(validCorp.companyName, "Siam Regional Holdings Co., Ltd.");
  assert.equal(validCorp.taxId, "0105561234567");
  assert.equal(validCorp.contactEmail, "ea@siamholdings.co.th");

  // Event fleet validation
  const badEventDate = corpMod.eventFleetInquirySchema.safeParse({
    eventName: "ASEAN Summit",
    eventType: "conference",
    venueCity: "QSNCC Bangkok",
    startDate: "2026-12-20",
    endDate: "2026-12-18",
    vehicleMix: { sedans: 2, suvs: 0, commuters: 1, alphards: 0 },
    contactName: "Kanyawee",
    contactEmail: "k@events.th",
    contactPhone: "+66 81 999 0000",
  });
  assert.equal(badEventDate.success, false);

  const zeroFleet = corpMod.eventFleetInquirySchema.safeParse({
    eventName: "Zero Fleet",
    eventType: "wedding",
    venueCity: "Phuket",
    startDate: "2026-12-20",
    endDate: "2026-12-21",
    vehicleMix: { sedans: 0, suvs: 0, commuters: 0, alphards: 0 },
    contactName: "Kanyawee",
    contactEmail: "k@events.th",
    contactPhone: "+66 81 999 0000",
  });
  assert.equal(zeroFleet.success, false);

  const validEvent = corpMod.eventFleetInquirySchema.parse({
    eventName: "ASEAN FinTech Summit QSNCC",
    eventType: "conference",
    venueCity: "QSNCC · Bangkok",
    startDate: "2026-12-18",
    endDate: "2026-12-20",
    vehicleMix: { sedans: 4, suvs: 2, commuters: 6, alphards: 3 },
    contactName: "Kanyawee P.",
    contactEmail: "events@aseanfintech.org",
    contactPhone: "+66 81 999 0000",
    manifestNotes: "BKK arrivals wave 1 at 10:00.\r\nBranded sign: ASEAN FinTech.",
  });

  const { sqlite, db } = createSqliteD1Adapter();
  const corpRow = await corpMod.createCorporateAccountInquiry(db, validCorp);
  assert.match(corpRow.id, /^corp_[a-f0-9]{16}$/);
  assert.equal(corpRow.status, "pending_review");

  const listedCorps = await corpMod.listCorporateAccounts(db);
  assert.equal(listedCorps.length, 1);
  assert.equal(listedCorps[0].taxId, "0105561234567");

  const eventRow = await corpMod.createEventFleetInquiry(db, validEvent);
  assert.match(eventRow.id, /^evt_[a-f0-9]{16}$/);
  assert.equal(eventRow.vehicleCount, 15); // Server-derived: 4+2+6+3
  const listedEvents = await corpMod.listEventFleetInquiries(db);
  assert.equal(listedEvents.length, 1);
  assert.equal(listedEvents[0].vehicleCount, 15);
  assert.deepEqual(listedEvents[0].vehicleMix, { sedans: 4, suvs: 2, commuters: 6, alphards: 3 });

  // Booking chauffeur meta upsert & read
  await corpMod.saveBookingChauffeurMeta(db, {
    bookingReference: "WD-90001",
    delegated: {
      bookedForOther: true,
      passengerName: "Ambassador Erik Lind",
      passengerPhone: "+66 89 111 2222",
      hidePriceFromPassenger: true,
      costCenterCode: "EMB-WIRELESS-01",
    },
    preferences: {
      acTemperature: "cool",
      atmosphere: "quiet",
      amenities: ["cold_water", "usb_charger"],
      airportNameSign: "Nordic Mission VIP",
      evHybridPreferred: true,
    },
  });
  const storedMeta = await corpMod.getBookingChauffeurMeta(db, "WD-90001");
  assert.ok(storedMeta);
  assert.equal(storedMeta.delegated.bookedForOther, true);
  assert.equal(storedMeta.delegated.hidePriceFromPassenger, true);
  assert.equal(storedMeta.delegated.costCenterCode, "EMB-WIRELESS-01");
  assert.equal(storedMeta.preferences.evHybridPreferred, true);
  assert.match(storedMeta.preferencesThaiSummary, /แอร์เย็นสบาย \(20°C\)/);
  assert.match(storedMeta.preferencesThaiSummary, /ต้องการรถ EV\/Hybrid/);

  sqlite.close();
});

test("Monthly Thai 7% VAT invoice summary & CSV export enforce exact satang math, filtering, and formula-injection escaping", async () => {
  // Exact satang arithmetic check across multiple amounts
  for (const fareThb of [0, 999, 1500, 2800, 4800, 12345]) {
    const split = corpMod.splitThaiVatInclusiveThb(fareThb);
    assert.equal(split.preVatSatang + split.vat7Satang, split.grossSatang);
    assert.equal(split.grossSatang, fareThb * 100);
  }

  const { sqlite, db } = createSqliteD1Adapter();
  seedCoreBookingTables(sqlite);
  await corpMod.ensureCorporateTables(db);

  // Seed bookings across statuses, months, and an adversarial formula-injection company name
  sqlite.exec(`
    INSERT INTO bookings (reference, customer_name, customer_surname, customer_email, pickup, dropoff, pickup_date, pickup_time, vehicle, total, status) VALUES
      ('WD-1001', 'Pimchanok', 'R.', 'ea@siam.co.th', 'Suvarnabhumi Airport (BKK)', 'Park Hyatt Bangkok', '2026-12-03', '09:30', 'comfort_sedan', 1500, 'completed'),
      ('WD-1002', 'Pimchanok', 'R.', 'ea@siam.co.th', 'Sathorn Square', 'Amata City Chonburi', '2026-12-12', '08:00', 'luxury_minivan', 4800, 'confirmed'),
      ('WD-1003', 'Pimchanok', 'R.', 'ea@siam.co.th', 'Silom', 'DMK Airport', '2026-12-15', '14:00', 'comfort_sedan', 1200, 'cancelled'),
      ('WD-1004', 'Pimchanok', 'R.', 'ea@siam.co.th', 'BKK', 'Asoke', '2026-11-29', '10:00', 'comfort_sedan', 1500, 'completed'),
      ('WD-1005', 'Attack', 'Test', 'bad@evil.test', '=CMD("calc")', '+SUM(A1:A2)', '2026-12-18', '11:00', 'comfort_suv', 2000, 'confirmed');

    INSERT INTO booking_tax_invoices (id, booking_reference, name, tax_id, branch, address, created_at) VALUES
      ('ti_1', 'WD-1001', 'Siam Regional Holdings Co., Ltd.', '0105561234567', 'Head office', '98 Wireless Rd, Bangkok', '2026-12-03T00:00:00Z'),
      ('ti_2', 'WD-1002', 'Siam Regional Holdings Co., Ltd.', '0105561234567', 'Head office', '98 Wireless Rd, Bangkok', '2026-12-12T00:00:00Z'),
      ('ti_3', 'WD-1003', 'Siam Regional Holdings Co., Ltd.', '0105561234567', 'Head office', '98 Wireless Rd, Bangkok', '2026-12-15T00:00:00Z'),
      ('ti_4', 'WD-1004', 'Siam Regional Holdings Co., Ltd.', '0105561234567', 'Head office', '98 Wireless Rd, Bangkok', '2026-11-29T00:00:00Z'),
      ('ti_5', 'WD-1005', '  =HYPERLINK("http://evil.invalid","Click")\r\n@BAD', '0999999999999', '-0001', '123 Evil St', '2026-12-18T00:00:00Z');
  `);

  await corpMod.saveBookingChauffeurMeta(db, {
    bookingReference: "WD-1001",
    delegated: {
      bookedForOther: true,
      passengerName: "Dr. Ananya S.",
      passengerPhone: "+66 81 000 1111",
      hidePriceFromPassenger: true,
      costCenterCode: "CC-BKK-EXEC",
    },
    preferences: {
      acTemperature: "cool",
      atmosphere: "quiet",
      amenities: ["cold_water"],
      airportNameSign: "",
      evHybridPreferred: true,
    },
  });

  // Filtered by company Tax ID for 2026-12: excludes WD-1003 (cancelled), WD-1004 (Nov), WD-1005 (other company)
  const siamSummary = await corpMod.buildMonthlyCorporateInvoiceSummary(db, {
    month: "2026-12",
    company: "0105561234567",
  });
  assert.equal(siamSummary.totals.rideCount, 2);
  assert.equal(siamSummary.totals.evHybridRideCount, 1);
  assert.equal(siamSummary.totals.evHybridSharePercent, 50);
  assert.equal(siamSummary.totals.grossThb, "6300.00");
  assert.equal(
    siamSummary.totals.preVatSatang + siamSummary.totals.vat7Satang,
    siamSummary.totals.grossSatang,
  );
  assert.equal(siamSummary.lines[0].costCenterCode, "CC-BKK-EXEC");
  assert.match(siamSummary.lines[0].passengerLabel, /Dr\. Ananya S\./);

  // Full month export includes WD-1005 with formula injection payloads — verify CSV neutralizes every trigger!
  const allSummary = await corpMod.buildMonthlyCorporateInvoiceSummary(db, {
    month: "2026-12",
  });
  assert.equal(allSummary.totals.rideCount, 3);
  const csv = corpMod.formatMonthlyCorporateInvoiceCsv(allSummary);
  assert.ok(csv.startsWith("\uFEFF"), "CSV should begin with UTF-8 BOM for Thai Excel compatibility");
  // Formula triggers MUST be prefixed with leading apostrophe and quoted; raw =HYPERLINK or =CMD or -0001 must not sit unescaped at cell start!
  assert.match(csv, /"'  =HYPERLINK\(""http:\/\/evil\.invalid"",""Click""\) @BAD"/);
  assert.match(csv, /"'-0001"/);
  assert.match(csv, /"'=CMD\(""calc""\) -> \+SUM\(A1:A2\)"/);
  assert.doesNotMatch(csv, /[\r\n]@BAD/); // Embedded CRLF neutralized so no row injection occurs

  sqlite.close();
});

test("constant-time token verification & API route security boundaries are enforced", async () => {
  assert.equal(corpMod.verifyConstantTimeToken("", "super-secret-token-value-1234"), false);
  assert.equal(corpMod.verifyConstantTimeToken("short", "short"), false);
  assert.equal(
    corpMod.verifyConstantTimeToken("wrong-secret-token-value-1234", "right-secret-token-value-1234"),
    false,
  );
  assert.equal(
    corpMod.verifyConstantTimeToken("right-secret-token-value-1234", "right-secret-token-value-1234"),
    true,
  );
  assert.equal(corpMod.extractBearerToken("Bearer abcdef1234567890"), "abcdef1234567890");
  assert.equal(corpMod.extractBearerToken("Basic dXNlcjpwYXNz"), null);

  const corpInqRoute = await readFile(`${root}/app/api/corporate/inquiries/route.ts`, "utf8");
  const corpInvRoute = await readFile(`${root}/app/api/corporate/invoices/route.ts`, "utf8");
  const evtInqRoute = await readFile(`${root}/app/api/events/inquiries/route.ts`, "utf8");

  for (const src of [corpInqRoute, evtInqRoute]) {
    assert.match(src, /sameOrigin\(request\)/);
    assert.match(src, /isJsonRequest\(request\)/);
    assert.match(src, /overRateLimit\(/);
    assert.match(src, /Cache-Control.*no-store/);
  }
  assert.match(corpInvRoute, /getWaydidiAdmin\(\)/);
  assert.match(corpInvRoute, /admin\.role !== "owner" && admin\.role !== "finance"/);
  assert.match(corpInvRoute, /verifyConstantTimeToken\(/);
  assert.match(corpInvRoute, /formatMonthlyCorporateInvoiceCsv\(/);
  assert.match(corpInvRoute, /X-Content-Type-Options.*nosniff/);
});

test("BookingFlow, /corporate, and /events UI contracts preserve design system and strict boundaries", async () => {
  const flowSrc = await readFile(`${root}/components/home/booking-flow.tsx`, "utf8");
  const delegatedSrc = await readFile(`${root}/components/home/delegated-booking-fields.tsx`, "utf8");
  const prefsSrc = await readFile(`${root}/components/home/chauffeur-preferences-panel.tsx`, "utf8");
  const corporateSrc = await readFile(`${root}/app/corporate/page.tsx`, "utf8");
  const eventsSrc = await readFile(`${root}/app/events/page.tsx`, "utf8");
  const eventsFormSrc = await readFile(`${root}/app/events/events-fleet-form.tsx`, "utf8");

  assert.match(flowSrc, /import \{ DelegatedBookingFields \} from "\.\/delegated-booking-fields"/);
  assert.match(flowSrc, /import \{ ChauffeurPreferencesPanel \} from "\.\/chauffeur-preferences-panel"/);
  assert.match(flowSrc, /<ChauffeurPreferencesPanel[\s\S]*value=\{chauffeurPreferences\}/);
  assert.doesNotMatch(flowSrc, /Prefer a low-emission EV or Hybrid vehicle\?/);

  assert.match(delegatedSrc, /Booking for someone else \(Executive \/ Guest \/ Family\)/);
  assert.match(delegatedSrc, /Hide fare price on passenger tracking link/);
  assert.doesNotMatch(delegatedSrc, /Cost Center \/ PO Reference/);

  assert.match(prefsSrc, /In-Car Chauffeur Preferences/);
  assert.match(prefsSrc, /EV \/ Hybrid Vehicle Preferred/);
  assert.match(prefsSrc, /formatChauffeurPreferencesThai/);
  assert.doesNotMatch(prefsSrc, /dangerouslySetInnerHTML/);

  assert.match(corporateSrc, /Waydidi for Business/);
  assert.match(corporateSrc, /Consolidated Monthly Thai VAT Invoices/);
  assert.match(corporateSrc, /<PublicFooter \/>/);
  assert.doesNotMatch(corporateSrc, /<SiteHeader/);
  assert.doesNotMatch(corporateSrc, /dangerouslySetInnerHTML/);

  assert.match(eventsSrc, /QSNCC/);
  assert.match(eventsSrc, /BITEC/);
  assert.match(eventsSrc, /IMPACT/);
  assert.match(eventsSrc, /<PublicFooter \/>/);
  assert.doesNotMatch(eventsSrc, /<SiteHeader/);
  assert.match(eventsFormSrc, /Toyota Commuter Vans/);
  assert.match(eventsFormSrc, /VIP Toyota Alphards/);
});
