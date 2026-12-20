import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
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

const {
  destinationCityPhoto,
  formatAccountGateDestination,
  DEFAULT_DESTINATION_PHOTO,
} = await vite.ssrLoadModule("/lib/destination-city-photo.ts");
const { isStagingOnlyBuild } = await vite.ssrLoadModule("/lib/staging-only.ts");

test("destinationCityPhoto maps Thailand cities, beaches, and airports to existing local /destinations/*.webp files", () => {
  const cases = [
    ["Pattaya, Chon Buri, Thailand", "/destinations/pattaya.webp"],
    ["Jomtien Beach, Thailand", "/destinations/pattaya.webp"],
    ["Ao Nang, Krabi, Thailand", "/destinations/krabi.webp"],
    ["Railay Beach", "/destinations/krabi.webp"],
    ["Patong Beach, Phuket, Thailand", "/destinations/phuket.webp"],
    ["Kata Noi Beach", "/destinations/phuket.webp"],
    ["Suvarnabhumi Airport (BKK)", "/destinations/bangkok.webp"],
    ["Don Mueang International Airport (DMK)", "/destinations/bangkok.webp"],
    ["Sukhumvit Soi 11, Bangkok", "/destinations/bangkok.webp"],
    ["Hua Hin Clock Tower, Prachuap Khiri Khan", "/destinations/hua-hin.webp"],
    ["Cha-Am Beach", "/destinations/hua-hin.webp"],
    ["Chiang Mai Old City", "/destinations/chiang-mai.webp"],
    ["Chiang Rai, Thailand", "/destinations/chiang-rai.webp"],
    ["Ayutthaya Historical Park", "/destinations/ayutthaya.webp"],
    ["Kanchanaburi, Thailand", "/destinations/kanchanaburi.webp"],
    ["Khao Yai National Park", "/destinations/khao-yai.webp"],
    ["Koh Chang Ferry Pier", "/destinations/koh-chang.webp"],
    ["Koh Kood, Trat", "/destinations/koh-kood.webp"],
    ["Khao Lak, Phang Nga", "/destinations/phang-nga.webp"],
    ["Koh Samui, Surat Thani", "/destinations/surat-thani.webp"],
    ["Koh Samet, Rayong", "/destinations/rayong.webp"],
    ["Bang Saen Beach, Chonburi", "/destinations/chonburi.webp"],
    ["Trat Town", "/destinations/trat.webp"],
    ["Lamphun, Thailand", "/destinations/lamphun.webp"],
    ["Saraburi, Thailand", "/destinations/saraburi.webp"],
    ["Unknown Resort Village", DEFAULT_DESTINATION_PHOTO],
    ["", DEFAULT_DESTINATION_PHOTO],
  ];

  for (const [input, expected] of cases) {
    const resolved = destinationCityPhoto(input);
    assert.equal(resolved, expected, `Input "${input}" expected ${expected}, got ${resolved}`);
    assert.match(resolved, /^\/destinations\/[a-z0-9-]+\.webp$/);
    assert.equal(
      existsSync(path.join(root, "public", resolved)),
      true,
      `Missing destination asset on disk: ${resolved}`,
    );
  }
});

test("formatAccountGateDestination formats transfer and hourly summaries cleanly", () => {
  assert.equal(
    formatAccountGateDestination({
      serviceType: "transfer",
      pickup: "Bangkok, Thailand",
      dropoff: "Pattaya, Chon Buri, Thailand",
      bookedHours: 4,
    }),
    "Bangkok to Pattaya",
  );

  assert.equal(
    formatAccountGateDestination({
      serviceType: "transfer",
      pickup: "Suvarnabhumi Airport, Samut Prakan, Thailand",
      dropoff: "Patong Beach, Phuket, Thailand",
      bookedHours: 4,
    }),
    "Suvarnabhumi Airport to Patong Beach",
  );

  assert.equal(
    formatAccountGateDestination({
      serviceType: "hourly",
      pickup: "Bangkok, Thailand",
      dropoff: "",
      bookedHours: 6,
    }),
    "Bangkok (6 hours)",
  );
});

test("AccountGateStep matches IMG_6501 copy & geometry with YOUR DESTINATION card and no top progress bar", async () => {
  const gateSrc = await readFile(
    path.join(root, "components", "home", "account-gate-step.tsx"),
    "utf8",
  );

  // Faithful copy & controls
  assert.match(gateSrc, /YOUR ACCOUNT/);
  assert.match(gateSrc, /Log in to complete your booking/);
  assert.match(
    gateSrc,
    /Your selection is saved\. Log in or create an account to enter traveler[\s\S]*details and pay\./,
  );
  assert.match(
    gateSrc,
    /New here\? 10% off \(up to ฿300\) on your first booking/,
  );
  assert.match(gateSrc, /Continue with Google/);
  assert.match(gateSrc, /Log in with email/);
  assert.match(gateSrc, /Create an account/);
  assert.match(
    gateSrc,
    /We need an account to send your voucher and let you manage the[\s\S]*booking\. Prices and availability are confirmed after you log in\./,
  );
  assert.match(gateSrc, /YOUR DESTINATION/);
  assert.match(gateSrc, /aria-label="Change destination"/);

  // Uses existing Waydidi auth endpoints and Turnstile without external URLs
  assert.match(gateSrc, /\/api\/account\/oauth\/google\/start\?next=/);
  assert.match(gateSrc, /\/api\/account\/code/);
  assert.match(gateSrc, /\/api\/account\/verify/);
  assert.match(gateSrc, /useTurnstile\("sign_in",\s*\{\s*visible:\s*true\s*\}\)/);
  assert.doesNotMatch(gateSrc, /https?:\/\//i);

  // Strictly NO top progress bar or YOUR SELECTION label
  assert.doesNotMatch(gateSrc, /YOUR SELECTION/);
  assert.doesNotMatch(gateSrc, /\bCart\b[\s\S]*\bCheckout\b[\s\S]*\bPayment\b[\s\S]*\bConfirmed\b/);
});

test("BookingFlow strictly gates the pre-vehicle account step behind isStagingOnlyBuild()", async () => {
  const flowSrc = await readFile(
    path.join(root, "components", "home", "booking-flow.tsx"),
    "utf8",
  );

  assert.equal(isStagingOnlyBuild(undefined), false);
  assert.equal(isStagingOnlyBuild("0"), false);
  assert.equal(isStagingOnlyBuild("1"), true);

  assert.match(flowSrc, /import \{ isStagingOnlyBuild \} from "@\/lib\/staging-only";/);
  assert.match(flowSrc, /if \(raw === "account"\) return isStagingOnlyBuild\(\) \? "account" : "vehicle";/);
  assert.match(flowSrc, /if \(!isStagingOnlyBuild\(\)\) return "vehicle";/);
  assert.match(flowSrc, /\{stage === "account" && isStagingOnlyBuild\(\) && \(/);
  assert.match(flowSrc, /onBeforeGoogleOAuth=\{\(\) => persistRecoveryDraft\("vehicle"\)\}/);
  assert.match(flowSrc, /if \(stage === "account" && signedIn\)/);
});
