import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const vite = await createServer({
  appType: "custom",
  configFile: false,
  root,
  resolve: { alias: { "@": root } },
  server: { middlewareMode: true },
});

after(async () => vite.close());

const {
  DUMMY_PARTNER_PASSWORD_HASH,
  hashPartnerPassword,
  verifyPartnerPassword,
  normalizePartnerAccount,
  safePartnerNextPath,
  partnerSignInUrl,
  partnerSignInSchema,
  partnerPasswordChangeSchema,
  adminSetPartnerCredentialsSchema,
  partnerCookieOptions,
} = await vite.ssrLoadModule("/lib/partner-hub-auth-rules.ts");

const { partnerApplySchema } = await vite.ssrLoadModule("/lib/partner-hub-rules.ts");
const { allowedStaffRoute } = await vite.ssrLoadModule("/lib/staff-security.ts");

test("hashPartnerPassword & verifyPartnerPassword use salted PBKDF2-SHA256", async () => {
  const hash1 = await hashPartnerPassword("PartnerPass#2026");
  const hash2 = await hashPartnerPassword("PartnerPass#2026");

  assert.notEqual(hash1, hash2, "Different salts must produce distinct hashes");
  assert.match(hash1, /^pbkdf2-sha256\$100000\$[a-f0-9]{32}\$[a-f0-9]{64}$/);
  assert.equal(await verifyPartnerPassword("PartnerPass#2026", hash1), true);
  assert.equal(await verifyPartnerPassword("WrongPass#2026", hash1), false);
  assert.equal(await verifyPartnerPassword("", hash1), false);
  assert.equal(await verifyPartnerPassword("PartnerPass#2026", "invalid-hash"), false);
  assert.equal(await verifyPartnerPassword("PartnerPass#2026", DUMMY_PARTNER_PASSWORD_HASH), false);

  await assert.rejects(() => hashPartnerPassword("short"), /between 8 and 200/);
  await assert.rejects(() => hashPartnerPassword("x".repeat(201)), /between 8 and 200/);
});

test("safePartnerNextPath & partnerSignInUrl block open redirects", () => {
  assert.equal(safePartnerNextPath("/partner/hub"), "/partner/hub");
  assert.equal(safePartnerNextPath("/partner/hub/settings"), "/partner/hub/settings");
  assert.equal(safePartnerNextPath("/partner/hub/bookings?status=upcoming"), "/partner/hub/bookings?status=upcoming");

  for (const unsafe of [
    null,
    undefined,
    "",
    "https://evil.example/partner/hub",
    "//evil.example/partner/hub",
    "/\\evil.example",
    "/account",
    "/admin",
    "/partner/hub\r\nSet-Cookie: x=1",
    `/partner/hub/${"a".repeat(310)}`,
  ]) {
    assert.equal(safePartnerNextPath(unsafe), "/partner/hub/bookings", `Should fall back for ${String(unsafe)}`);
  }

  assert.equal(partnerSignInUrl("/partner/hub"), "/partner/sign-in");
  assert.equal(partnerSignInUrl("/partner/hub/bookings"), "/partner/sign-in");
  assert.equal(partnerSignInUrl("/partner/hub/settings"), "/partner/sign-in?next=%2Fpartner%2Fhub%2Fsettings");
  assert.equal(partnerSignInUrl("https://evil.example"), "/partner/sign-in");
});

test("partnerSignInSchema, password change, and admin credentials enforce strict validation", () => {
  assert.equal(normalizePartnerAccount("  Desk@Hotel.com "), "desk@hotel.com");

  const signInOk = partnerSignInSchema.safeParse({
    account: "frontdesk@siamhotel.co.th",
    password: "secret-password",
    remember: true,
    next: "/partner/hub/history",
  });
  assert.equal(signInOk.success, true);

  // Reject extra keys
  assert.equal(
    partnerSignInSchema.safeParse({
      account: "frontdesk@siamhotel.co.th",
      password: "secret-password",
      role: "admin",
    }).success,
    false,
  );

  // Password change requires >= 8 chars for new password
  assert.equal(
    partnerPasswordChangeSchema.safeParse({ currentPassword: "old-password", newPassword: "short" }).success,
    false,
  );
  assert.equal(
    partnerPasswordChangeSchema.safeParse({ currentPassword: "old-password", newPassword: "new-password-2026" }).success,
    true,
  );

  // Admin credentials validation
  assert.equal(adminSetPartnerCredentialsSchema.safeParse({ partnerId: "p1" }).success, false);
  assert.equal(
    adminSetPartnerCredentialsSchema.safeParse({
      partnerId: "p1",
      username: "Siam.Hotel_01",
      password: "PartnerPassword123",
      status: "approved",
    }).success,
    true,
  );
  assert.equal(
    adminSetPartnerCredentialsSchema.safeParse({
      partnerId: "p1",
      username: "has@at-sign",
      password: "PartnerPassword123",
    }).success,
    false,
  );
});

test("partnerApplySchema accepts optional password and rejects username without password", () => {
  const base = {
    businessName: "Andaman Hotel",
    contactName: "Somchai",
    email: "desk@andaman.co.th",
    phone: "+66 81 234 5678",
    address: "99 Beach Rd, Phuket 83150",
    category: "hotel",
    agree: true,
  };

  assert.equal(partnerApplySchema.safeParse({ ...base, password: "PartnerPassword2026" }).success, true);
  assert.equal(
    partnerApplySchema.safeParse({ ...base, username: "andaman.desk", password: "PartnerPassword2026" }).success,
    true,
  );
  assert.equal(partnerApplySchema.safeParse({ ...base, username: "andaman.desk" }).success, false);
  assert.equal(partnerApplySchema.safeParse({ ...base, password: "short" }).success, false);
});

test("partner session cookie enforces HttpOnly, Secure, SameSite=Lax", () => {
  const opts = partnerCookieOptions(43200);
  assert.equal(opts.httpOnly, true);
  assert.equal(opts.secure, true);
  assert.equal(opts.sameSite, "lax");
  assert.equal(opts.path, "/");
  assert.equal(opts.maxAge, 43200);
});

test("allowedStaffRoute restricts admin partner-hub credentials to owner and operations", () => {
  assert.equal(allowedStaffRoute("owner", "/api/admin/partner-hub/credentials", "POST"), true);
  assert.equal(allowedStaffRoute("operations", "/api/admin/partner-hub/credentials", "POST"), true);
  for (const role of ["support", "finance", "editor"]) {
    assert.equal(allowedStaffRoute(role, "/api/admin/partner-hub/credentials", "POST"), false);
  }
});

test("Partner Hub uses dedicated /partner/sign-in instead of consumer customer-auth", () => {
  const partnerHubSource = readFileSync(resolve(root, "lib/partner-hub.ts"), "utf8");
  assert.ok(!partnerHubSource.includes("requireCustomer"), "lib/partner-hub.ts must not redirect to /account/sign-in");
  assert.ok(partnerHubSource.includes("partnerSignInUrl"), "lib/partner-hub.ts must redirect via partnerSignInUrl");

  const shellSource = readFileSync(resolve(root, "components/partner-hub/partner-hub-shell.tsx"), "utf8");
  assert.ok(!shellSource.includes('href="/account"'), "Partner Hub shell must not link to consumer /account");
});
