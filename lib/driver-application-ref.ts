import { WHATSAPP_URL } from "@/lib/contact";

export type DriverApplicantType = "individual" | "fleet";
export type DriverVehicleType = "sedan" | "suv" | "van" | "none";

export type DriverApplicationSummary = {
  id: string;
  reference: string;
  applicantType: DriverApplicantType;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  vehicle: DriverVehicleType;
  vehicleYear?: string | null;
  fleetSize?: string | null;
  languages?: string | null;
  message?: string | null;
};

/** Deterministic short reference derived from the UUID primary key (no schema change needed). */
export function formatDriverApplicationRef(id: string): string {
  const token = String(id).replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase();
  return `DRV-${token}`;
}

export function escapeTelegramHtml(value: string): string {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[ch] ?? ch);
}

export function formatApplicantTypeLabel(applicantType: DriverApplicantType | string): string {
  return applicantType === "fleet" ? "Fleet owner" : "Individual driver";
}

export function formatVehicleLabel(
  vehicle: DriverVehicleType | string,
  vehicleYear?: string | null,
  fleetSize?: string | null,
): string {
  const base = vehicle === "sedan"
    ? "Sedan"
    : vehicle === "suv"
      ? "SUV"
      : vehicle === "van"
        ? "Van / minivan"
        : vehicle === "none"
          ? "No vehicle yet"
          : String(vehicle || "Not specified");
  const year = vehicleYear?.trim();
  const fleet = fleetSize?.trim();
  const withYear = year ? `${base} (${year})` : base;
  return fleet ? `${withYear} · Fleet size: ${fleet}` : withYear;
}

export function buildDriverApplicationAdminUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, "")}/admin/drivers?tab=applications`;
}

export function buildDriverDocsWhatsAppUrl(reference: string, fullName: string): string {
  const text = `Hi Waydidi, I applied to drive (Ref: ${reference}, Name: ${fullName}). Here are my documents for Step 2 verification:`;
  return `${WHATSAPP_URL}?text=${encodeURIComponent(text)}`;
}

export function buildDriverApplicationTelegramCard(
  app: DriverApplicationSummary,
  baseUrl: string,
): { text: string; keyboard: { text: string; url: string }[][] } {
  const lines = [
    `<b>New Waydidi driver application · ${escapeTelegramHtml(app.reference)}</b>`,
    `Type: ${escapeTelegramHtml(formatApplicantTypeLabel(app.applicantType))}`,
    `Name: ${escapeTelegramHtml(app.fullName)}`,
    `Phone: ${escapeTelegramHtml(app.phone)}`,
    `Email: ${escapeTelegramHtml(app.email)}`,
    `City: ${escapeTelegramHtml(app.city)}`,
    `Vehicle: ${escapeTelegramHtml(formatVehicleLabel(app.vehicle, app.vehicleYear, app.fleetSize))}`,
  ];
  const languages = app.languages?.trim();
  if (languages) lines.push(`Languages: ${escapeTelegramHtml(languages)}`);
  const notes = app.message?.trim();
  if (notes) lines.push(`Notes: ${escapeTelegramHtml(notes.slice(0, 400))}`);
  return {
    text: lines.join("\n"),
    keyboard: [[{ text: "Review in Admin", url: buildDriverApplicationAdminUrl(baseUrl) }]],
  };
}
