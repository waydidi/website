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

const clientMod = await vite.ssrLoadModule("/components/driver/bind-line-client.tsx");

test("isValidThaiMobilePhone validates Thai mobile numbers (06x, 08x, 09x, +66) and rejects invalid formats", () => {
  for (const valid of [
    "081-234-5678",
    "0812345678",
    "090 123 4567",
    "062-999-8877",
    "+66812345678",
    "+66 91-234-5678",
    "66812345678",
  ]) {
    assert.equal(clientMod.isValidThaiMobilePhone(valid), true, `Expected valid phone: ${valid}`);
  }
  for (const invalid of ["", "12345", "02-123-4567", "0712345678", "+1-555-0100", "abc0812345678"]) {
    assert.equal(clientMod.isValidThaiMobilePhone(invalid), false, `Expected invalid phone: ${invalid}`);
  }
});

test("mapBindLineError maps every backend error code cleanly to bilingual Thai + English messages", () => {
  const codes = [
    "DRIVER_NOT_FOUND",
    "INVALID_PHONE",
    "EXPIRED_ID_TOKEN",
    "LINE_ALREADY_BOUND",
    "DRIVER_ALREADY_BOUND",
    "RATE_LIMITED",
    "LINE_LIFF_NOT_CONFIGURED",
  ];
  for (const code of codes) {
    const mapped = clientMod.mapBindLineError(code);
    assert.equal(mapped.code, code);
    assert.ok(mapped.th.length > 10, `Missing Thai message for ${code}`);
    assert.ok(mapped.en.length > 10, `Missing English message for ${code}`);
  }
});

test("app/driver/bind-line/page.tsx declares noindex metadata and resolves driver LIFF ID", async () => {
  const pageSrc = await readFile(`${root}/app/driver/bind-line/page.tsx`, "utf8");
  assert.match(pageSrc, /title:\s*"Connect Driver LINE Account \| Waydidi"/);
  assert.match(pageSrc, /robots:\s*\{\s*index:\s*false,\s*follow:\s*false\s*\}/);
  assert.match(pageSrc, /NEXT_PUBLIC_LINE_DRIVER_LIFF_ID/);
  assert.match(pageSrc, /NEXT_PUBLIC_LIFF_ID/);
  assert.match(pageSrc, /BindLineClient/);
});

test("BindLineClient loads LINE LIFF SDK v2, posts strictly { idToken, phone } with zero raw lineUserId, handles closeWindow, and stays mobile-first", async () => {
  const src = await readFile(`${root}/components/driver/bind-line-client.tsx`, "utf8");

  assert.match(src, /https:\/\/static\.line-scdn\.net\/liff\/edge\/2\/sdk\.js/);
  assert.match(src, /liff\.init\(\{\s*liffId:\s*resolvedLiffId\s*\}\)/);
  assert.match(src, /liff\.login\(/);
  assert.match(src, /liff\.getIDToken\(\)/);
  assert.match(src, /liff\.closeWindow\(\)/);
  assert.match(src, /\/api\/v1\/drivers\/bind-line/);
  assert.match(src, /body:\s*JSON\.stringify\(\{\s*idToken:\s*phase\.idToken,\s*phone:\s*trimmedPhone,?\s*\}\)/);
  assert.doesNotMatch(src, /lineUserId|getProfile/);
  assert.match(src, /min-h-\[100svh\]/);
  assert.match(src, /max-w-md/);
  assert.match(src, /Verify &amp; Connect LINE/);
  assert.match(src, /Close &amp; Return to LINE/);
});
