import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";
import { createServer } from "vite";
import { migrationStatements } from "./helpers/migrations.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const mf = new Miniflare({
  modules: true,
  script: 'export default { fetch() { return new Response("test"); } }',
  compatibilityDate: "2026-05-22",
  d1Databases: ["DB"],
});
const d1 = await mf.getD1Database("DB");

for (const name of (await readdir(`${root}/drizzle`)).filter((n) => n.endsWith(".sql")).sort()) {
  const sql = migrationStatements(await readFile(`${root}/drizzle/${name}`, "utf8"))
    .map((s) => s.trim())
    .filter(Boolean);
  if (sql.length) await d1.batch(sql.map((s) => d1.prepare(s)));
}

globalThis.__partnerAuthTestEnv = {
  DB: d1,
  RATE_LIMIT_SALT: "test-partner-salt",
};

const vite = await createServer({
  root,
  configFile: false,
  appType: "custom",
  resolve: { alias: { "@": root } },
  plugins: [
    {
      name: "partner-auth-boundaries",
      enforce: "pre",
      resolveId(id) {
        if (id === "cloudflare:workers") return "\0partner-auth-env";
      },
      load(id) {
        if (id === "\0partner-auth-env") return "export const env = globalThis.__partnerAuthTestEnv;";
      },
    },
  ],
  server: { middlewareMode: true },
});

after(async () => {
  await vite.close();
  await mf.dispose();
  delete globalThis.__partnerAuthTestEnv;
});

const { createPartnerApplication } = await vite.ssrLoadModule("/lib/partner-hub.ts");
const { adminSetPartnerCredentials } = await vite.ssrLoadModule("/lib/partner-hub-auth.ts");
const signInRoute = await vite.ssrLoadModule("/app/api/partner-hub/auth/sign-in/route.ts");
const signOutRoute = await vite.ssrLoadModule("/app/api/partner-hub/auth/sign-out/route.ts");
const passwordRoute = await vite.ssrLoadModule("/app/api/partner-hub/auth/password/route.ts");
const meRoute = await vite.ssrLoadModule("/app/api/partner-hub/me/route.ts");
const settingsRoute = await vite.ssrLoadModule("/app/api/partner-hub/settings/route.ts");

const jsonRequest = (path, method, body, cookie = "", ip = "203.0.113.10") =>
  new Request(`https://waydidi.example${path}`, {
    method,
    headers: {
      origin: "https://waydidi.example",
      "content-type": "application/json",
      "cf-connecting-ip": ip,
      ...(cookie ? { cookie } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

const extractPartnerCookie = (response) => {
  const header = response.headers.get("set-cookie") ?? "";
  const match = /waydidi_partner_session=([^;]+)/.exec(header);
  return match ? `waydidi_partner_session=${match[1]}` : "";
};

test("Business Partner auth end-to-end: apply -> approval -> email & username login -> settings -> password change -> sign-out", async () => {
  const initialPassword = "HotelPassword#2026";
  const applied = await createPartnerApplication({
    businessName: "Siam River Hotel",
    contactName: "Niran S.",
    email: "desk@siamriver.co.th",
    phone: "+66 2 123 4567",
    address: "88 Charoen Krung Rd, Bang Rak, Bangkok 10500",
    category: "hotel",
    password: initialPassword,
    agree: true,
  });
  assert.equal(applied.ok, true);

  // Pending partner cannot sign in yet (403, no cookie)
  const pendingAttempt = await signInRoute.POST(
    jsonRequest("/api/partner-hub/auth/sign-in", "POST", {
      account: "desk@siamriver.co.th",
      password: initialPassword,
    }),
  );
  assert.equal(pendingAttempt.status, 403);
  assert.equal(extractPartnerCookie(pendingAttempt), "");
  const pendingBody = await pendingAttempt.json();
  assert.equal(pendingBody.partnerStatus, "pending");

  // Wrong password returns 401 (no status leak)
  const wrongPwPending = await signInRoute.POST(
    jsonRequest("/api/partner-hub/auth/sign-in", "POST", {
      account: "desk@siamriver.co.th",
      password: "WrongPassword#999",
    }),
  );
  assert.equal(wrongPwPending.status, 401);

  // Unknown account returns 401
  const unknownAccount = await signInRoute.POST(
    jsonRequest("/api/partner-hub/auth/sign-in", "POST", {
      account: "nobody@nowhere.invalid",
      password: initialPassword,
    }),
  );
  assert.equal(unknownAccount.status, 401);

  // Staff approves partner and assigns a Partner ID (username)
  const approved = await adminSetPartnerCredentials("staff-owner-1", {
    partnerId: applied.applicationId,
    username: "siam.river",
    status: "approved",
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.status, "approved");
  assert.equal(approved.username, "siam.river");

  // Session 1: sign in using work email (default 12h session)
  const loginByEmail = await signInRoute.POST(
    jsonRequest("/api/partner-hub/auth/sign-in", "POST", {
      account: "  DESK@SIAMRIVER.CO.TH ",
      password: initialPassword,
      next: "/partner/hub/settings",
    }),
  );
  assert.equal(loginByEmail.status, 200);
  const emailSetCookie = loginByEmail.headers.get("set-cookie") ?? "";
  assert.match(emailSetCookie, /HttpOnly/i);
  assert.match(emailSetCookie, /Secure/i);
  assert.match(emailSetCookie, /SameSite=Lax/i);
  assert.match(emailSetCookie, /Max-Age=43200/i);
  const emailLoginJson = await loginByEmail.json();
  assert.equal(emailLoginJson.redirectTo, "/partner/hub/settings");
  assert.equal(emailLoginJson.partner.username, "siam.river");
  assert.equal("passwordHash" in emailLoginJson.partner, false);
  const sessionCookie1 = extractPartnerCookie(loginByEmail);
  assert.ok(sessionCookie1.startsWith("waydidi_partner_session="));

  // Session 2: sign in using Partner ID (username) + remember 30 days + open-redirect attempt blocked
  const loginByUsername = await signInRoute.POST(
    jsonRequest("/api/partner-hub/auth/sign-in", "POST", {
      account: "SIAM.RIVER",
      password: initialPassword,
      remember: true,
      next: "https://evil.example/phish",
    }),
  );
  assert.equal(loginByUsername.status, 200);
  const usernameSetCookie = loginByUsername.headers.get("set-cookie") ?? "";
  assert.match(usernameSetCookie, /Max-Age=2592000/i);
  const usernameLoginJson = await loginByUsername.json();
  assert.equal(usernameLoginJson.redirectTo, "/partner/hub/bookings");
  const sessionCookie2 = extractPartnerCookie(loginByUsername);
  assert.notEqual(sessionCookie1, sessionCookie2);

  // Authenticated GET /api/partner-hub/me succeeds
  const meOk = await meRoute.GET(jsonRequest("/api/partner-hub/me", "GET", undefined, sessionCookie2));
  assert.equal(meOk.status, 200);
  const meBody = await meOk.json();
  assert.equal(meBody.partner.businessName, "Siam River Hotel");
  assert.equal(meBody.partner.username, "siam.river");

  // Authenticated GET /api/partner-hub/settings returns admin-fixed profile details
  const settingsGetOk = await settingsRoute.GET(
    jsonRequest("/api/partner-hub/settings", "GET", undefined, sessionCookie2),
  );
  assert.equal(settingsGetOk.status, 200);
  const settingsBody = await settingsGetOk.json();
  assert.equal(settingsBody.name, "Siam River Hotel");
  assert.equal(settingsBody.address, "88 Charoen Krung Rd, Bang Rak, Bangkok 10500");
  assert.equal(settingsBody.phone, "+66 2 123 4567");
  assert.equal(settingsBody.category, "hotel");
  assert.equal(settingsBody.managedByAdmin, true);

  // Partner self-edits via PATCH /api/partner-hub/settings are rejected (fixed by Waydidi admin)
  const patchBlocked = await settingsRoute.PATCH(
    jsonRequest("/api/partner-hub/settings", "PATCH", { phone: "+66 81 999 8888" }, sessionCookie2),
  );
  assert.equal(patchBlocked.status, 403);

  // Change password from session 2 -> revokes session 1, keeps session 2 valid
  const newPassword = "UpdatedPartner#2027";
  const pwChangeOk = await passwordRoute.POST(
    jsonRequest(
      "/api/partner-hub/auth/password",
      "POST",
      { currentPassword: initialPassword, newPassword },
      sessionCookie2,
    ),
  );
  assert.equal(pwChangeOk.status, 200);

  // Session 1 must now be revoked (401)
  const meRevoked1 = await meRoute.GET(jsonRequest("/api/partner-hub/me", "GET", undefined, sessionCookie1));
  assert.equal(meRevoked1.status, 401);

  // Session 2 must still work (200)
  const meStillValid2 = await meRoute.GET(jsonRequest("/api/partner-hub/me", "GET", undefined, sessionCookie2));
  assert.equal(meStillValid2.status, 200);

  // Old password rejected, new password works
  const oldPwAttempt = await signInRoute.POST(
    jsonRequest("/api/partner-hub/auth/sign-in", "POST", {
      account: "siam.river",
      password: initialPassword,
    }),
  );
  assert.equal(oldPwAttempt.status, 401);

  const newPwAttempt = await signInRoute.POST(
    jsonRequest("/api/partner-hub/auth/sign-in", "POST", {
      account: "siam.river",
      password: newPassword,
    }),
  );
  assert.equal(newPwAttempt.status, 200);

  // Sign out revokes session 2 and clears cookie
  const signOutRes = await signOutRoute.POST(
    jsonRequest("/api/partner-hub/auth/sign-out", "POST", undefined, sessionCookie2),
  );
  assert.equal(signOutRes.status, 200);
  assert.match(signOutRes.headers.get("set-cookie") ?? "", /Max-Age=0/i);

  const meAfterSignOut = await meRoute.GET(jsonRequest("/api/partner-hub/me", "GET", undefined, sessionCookie2));
  assert.equal(meAfterSignOut.status, 401);
});
