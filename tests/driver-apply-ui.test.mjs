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

const driverFormMod = await vite.ssrLoadModule("/components/drivers/driver-form.tsx");
const workspaceMod = await vite.ssrLoadModule("/components/drivers-admin/drivers-workspace.tsx");

test("DriverForm builds pre-filled WhatsApp document handoff links with and without a reference", () => {
  const withRef = driverFormMod.buildDriverWhatsAppUrl({
    reference: "DRV-AB12CD",
    fullName: "Somchai Jaidee",
    city: "Bangkok",
  });
  assert.match(withRef, /^https:\/\/wa\.me\/66632064884\?text=/);
  const decodedWithRef = decodeURIComponent(withRef.split("?text=")[1]);
  assert.match(decodedWithRef, /Reference: DRV-AB12CD/);
  assert.match(decodedWithRef, /Name: Somchai Jaidee/);
  assert.match(decodedWithRef, /City: Bangkok/);

  const withoutRef = driverFormMod.buildDriverWhatsAppUrl({
    reference: null,
    fullName: "Nida S.",
    city: "Phuket",
  });
  const decodedWithoutRef = decodeURIComponent(withoutRef.split("?text=")[1]);
  assert.doesNotMatch(decodedWithoutRef, /Reference:/);
  assert.match(decodedWithoutRef, /Name: Nida S\./);
  assert.match(decodedWithoutRef, /City: Phuket/);

  assert.deepEqual(driverFormMod.DRIVER_DOCUMENT_CHECKLIST, [
    "Valid Thai public (commercial) driving licence",
    "Thai ID card or passport",
    "Vehicle registration book (Blue book / Green book)",
    "Insurance covering paying passengers",
  ]);
});

test("DriverForm renders upgraded confirmation screen with reference copy, checklist, WhatsApp CTA, and reset", async () => {
  const src = await readFile(`${root}/components/drivers/driver-form.tsx`, "utf8");
  assert.match(src, /import \{ WHATSAPP, WHATSAPP_URL \} from "@\/lib\/contact"/);
  assert.match(src, /Application received/);
  assert.match(src, /Reference:/);
  assert.match(src, /Copied!/);
  assert.match(src, /We&apos;ve sent a confirmation email to/);
  assert.match(src, /Our operations team has received your application\./);
  assert.match(src, /Step 2: Prepare your documents/);
  assert.match(src, /Send documents on WhatsApp/);
  assert.match(src, /rel="noopener noreferrer"/);
  assert.match(src, /Submit another application/);
  assert.match(src, /body\.notifications\?\.applicantEmail/);
});

test("DriverCreateForm supports optional initialValues pre-fill without breaking default callers", async () => {
  const src = await readFile(`${root}/components/driver-create-form.tsx`, "utf8");
  assert.match(src, /initialValues\?:\s*DriverCreateInitialValues/);
  for (const field of ["fullName", "phone", "baseLocation", "vehicle", "vehicleType", "email"]) {
    assert.match(
      src,
      new RegExp(`defaultValue=\\{initialValues\\?\\.${field} \\?\\? ""\\}`),
      `Missing defaultValue pre-fill for ${field}`,
    );
  }
});

test("DriversWorkspace formats deterministic reference codes and maps approved applications to pre-fill values", async () => {
  assert.equal(
    workspaceMod.formatDriverApplicationReference("ab-12_cd34ef56"),
    "DRV-AB12CD",
  );
  assert.equal(
    workspaceMod.formatDriverApplicationReference("9f8e7d6c-1234"),
    "DRV-9F8E7D",
  );

  const vanPrefill = workspaceMod.buildDriverPrefillFromApplication({
    kind: "application",
    id: "app-001",
    name: "Anan Rattanakorn",
    phone: "+66812345678",
    email: "anan@example.com",
    area: "Pattaya",
    vehicle: "van",
    joined: "2026-12-15T00:00:00.000Z",
    status: "approved",
    applicantType: "individual",
    fleetSize: null,
    languages: "Thai, English",
    message: null,
    vehicleYear: "2023",
  });
  assert.deepEqual(vanPrefill, {
    fullName: "Anan Rattanakorn",
    phone: "+66812345678",
    email: "anan@example.com",
    baseLocation: "Pattaya",
    vehicle: "Van / minivan",
    vehicleType: "minivan",
  });

  const nonePrefill = workspaceMod.buildDriverPrefillFromApplication({
    kind: "application",
    id: "app-002",
    name: "Kanya P.",
    phone: "+66899998888",
    email: "kanya@example.com",
    area: "Bangkok",
    vehicle: "none",
    joined: "2026-12-15T00:00:00.000Z",
    status: "approved",
    applicantType: "individual",
    fleetSize: null,
    languages: null,
    message: null,
    vehicleYear: null,
  });
  assert.deepEqual(nonePrefill, {
    fullName: "Kanya P.",
    phone: "+66899998888",
    email: "kanya@example.com",
    baseLocation: "Bangkok",
    vehicle: "",
    vehicleType: "",
  });

  const src = await readFile(`${root}/components/drivers-admin/drivers-workspace.tsx`, "utf8");
  assert.match(src, /Email applicant when approving or declining/);
  assert.match(src, /JSON\.stringify\(\{ id: app\.id, status, notifyApplicant \}\)/);
  assert.match(src, /formatDriverApplicationReference\(viewing\.id\)/);
  assert.match(src, /Confirmation email sent to driver/);
  assert.match(src, /key=\{prefillDriver\?\.email \?\? "new"\}/);
  assert.match(src, /initialValues=\{prefillDriver \?\? undefined\}/);
});
