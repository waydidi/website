import { parseRouteStopSnapshots } from "@/lib/route-stops";
import { getMessages, translate } from "@/lib/i18n";
import { confirmationPdfName } from "@/lib/confirmation-pdf";
import type { BookingExtras } from "@/lib/booking-extras";
import { VEHICLES } from "@/lib/vehicles";
import { includesKohChangFerry } from "@/lib/booking-form";
import { env } from "cloudflare:workers";
import { emailProviderOutcome, type EmailDelivery } from "@/lib/email-delivery-rules";
export type { EmailDelivery } from "@/lib/email-delivery-rules";

import { publicSiteUrl } from "@/lib/site";
import { fullName as personFullName } from "@/lib/person-name";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import { offlineConfirmationLabel, paymentLabel } from "@/lib/payment-methods";
import {
  buildDriverApplicationAdminUrl,
  buildDriverDocsWhatsAppUrl,
  formatApplicantTypeLabel,
  formatVehicleLabel,
  type DriverApplicantType,
  type DriverApplicationSummary,
} from "@/lib/driver-application-ref";

type ConfirmationEmailInput = {
  routeStopsJson?: string | null;
  to: string;
  name: string;
  reference: string;
  pdf: Uint8Array;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  pickupTime: string;
  vehicle: string;
  customerPhone: string;
  passengers: number;
  luggage: number;
  total: number;
  paymentMethod: string;
  /** What has been paid: a transfer or cash booking marked paid is not described as waiting. */
  paymentStatus?: string | null;
  retryId?: string;
  serviceType?: string;
  bookedHours?: number | null;
  pricingArea?: string | null;
  returnPickup?: string | null;
  returnDropoff?: string | null;
  returnDate?: string | null;
  returnTime?: string | null;
  outboundTotal?: number | null;
  returnTotal?: number | null;
  extras?: BookingExtras;
  surname?: string | null;
  flightNumber?: string | null;
  subject?: string;
  /** The customer's ride status page (driver, live progress). */
  rideUrl?: string;
};

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character] ?? character);
}

function siteUrl() {
  return publicSiteUrl(env.WAYDIDI_PUBLIC_URL);
}

function displayDate(date: string, time: string) {
  const parsed = new Date(`${date}T${time}:00+07:00`);
  if (!Number.isFinite(parsed.getTime())) return `${date} at ${time}`;
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short", day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok",
  }).format(parsed);
}

function detailRow(label: string, value: string, valueColor = "#211726") {
  return `<tr><td style="padding:12px 0;border-bottom:1px solid #edf0f4;color:#8793a6;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;vertical-align:top">${escapeHtml(label)}</td><td style="padding:12px 0 12px 20px;border-bottom:1px solid #edf0f4;color:${valueColor};font-size:15px;font-weight:700;line-height:1.45;text-align:right;vertical-align:top">${escapeHtml(value)}</td></tr>`;
}

/** A rendered envelope that the durable outbox can persist unchanged. */
export type PreparedEmail = { payload: Record<string, unknown>; idempotencyKey: string };


async function resend(payload: Record<string, unknown>, idempotencyKey: string): Promise<EmailDelivery> {
  const body = { from: env.BOOKING_FROM_EMAIL, ...payload };
  if (!env.RESEND_API_KEY || !body.from) return { status: "pending_configuration", retryable: true, outcomeUnknown: false, failureCode: "configuration" };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey.slice(0, 256),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
      redirect: "manual",
    });
    const payloadResult: unknown = await response.json().catch(() => null);
    const outcome = emailProviderOutcome(response.status, payloadResult, response.headers.get("Retry-After"));
    if (outcome.status !== "sent") console.error("Email delivery not acknowledged", { status: response.status, code: outcome.failureCode });
    return outcome;
  } catch {
    console.error("Email delivery outcome unknown", { code: "network_unknown" });
    return emailProviderOutcome(0, null);
  }
}

// "28 December 2026 — 3:00 PM" in Bangkok time.
function letterDate(date: string, time: string) {
  const parsed = new Date(`${date}T${time}:00+07:00`);
  if (!Number.isFinite(parsed.getTime())) return `${date} — ${time}`;
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" }).format(parsed);
  const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Bangkok" }).format(parsed);
  return `${day} — ${clock}`;
}


export function prepareConfirmationEmail(input: ConfirmationEmailInput): PreparedEmail {
  const roundTrip = Boolean(input.returnDate && input.returnTime);
  const payment = input.total === 0 ? "Nothing to pay" : offlineConfirmationLabel(input.paymentMethod, input.paymentStatus, input.total) ?? (input.paymentMethod === "manual" ? "Paid" : "Paid online");
  const addons = input.extras?.addons.map((line) => line.label.toLowerCase()) ?? [];
  const price = `${input.total.toLocaleString("en-US")} THB${addons.length ? ` (including ${addons.join(", ")}${roundTrip ? " for both ways" : ""})` : ""}`;
  const fullName = personFullName(input.name, input.surname);
  const greeting = input.name === "there" ? "Hello," : `Dear ${input.name},`;
  const flight = input.flightNumber?.trim();
  // Each block is a list of [label, value] lines; blocks are separated by a blank line.
  const outbound: [string, string][] = [
    ["Booking reference", input.reference],
    ...(input.name === "there" ? [] : [["Lead passenger name", fullName] as [string, string]]),
    ...(input.serviceType === "hourly" && input.bookedHours ? [["Service", `${input.bookedHours}-hour private driver${input.pricingArea ? ` · ${input.pricingArea}` : ""}`] as [string, string]] : []),
    ["Date/Time", letterDate(input.pickupDate, input.pickupTime)],
    ...(flight ? [["Flight number", flight] as [string, string]] : []),
    ["From", input.pickup],
    ...(input.dropoff ? [["To", input.dropoff] as [string, string]] : []),
  ];
  const stopMessages = getMessages("en");
  const frozenStops = parseRouteStopSnapshots(input.routeStopsJson);
  if (frozenStops.length) outbound.push([translate(stopMessages, "routeStops.snapshotHeading"), frozenStops.map(stop => `${stop.name} · ${translate(stopMessages, "routeStops.snapshotMinutes", { minutes: stop.durationMinutes })} · THB ${(stop.priceMinor / 100).toFixed(2)}`).join("; ")]);
  const back: [string, string][] = roundTrip ? [
    ["Date/Time", letterDate(input.returnDate!, input.returnTime!)],
    ["From", input.returnPickup ?? input.dropoff],
    ["To", input.returnDropoff ?? input.pickup],
  ] : [];
  // Koh Chang car ferry tickets are included per one-way trip, one ticket per seat of the vehicle class.
  const vehicleClass = Object.entries(VEHICLES).find(([id, v]) => id === input.vehicle || v.name === input.vehicle)?.[1];
  // Listed under the price: one line, "(both ways)" when both trips cross to or from Koh Chang.
  const outFerry = includesKohChangFerry(input.pickup, input.dropoff);
  const backFerry = roundTrip && includesKohChangFerry(input.returnPickup ?? input.dropoff, input.returnDropoff ?? input.pickup);
  const ferryLeg = outFerry && backFerry ? "both ways" : outFerry ? (roundTrip ? "outbound only" : "one way") : "return only";
  const ferry: [string, string][] = vehicleClass && (outFerry || backFerry) ? [["Included", `Koh Chang car ferry tickets for ${vehicleClass.passengers} people (${ferryLeg})`]] : [];
  const closing: [string, string][] = [["Price", price], ...ferry, ["Payment method", payment], ...(input.extras?.cancellationPolicy ? [["Cancellation option",input.extras.cancellationPolicy] as [string,string]] : [])];
  const blocks = roundTrip ? [outbound, [...back, ...closing]] : [[...outbound, ...closing]];
  const p = (inner: string, extra = "") => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#211726${extra}">${inner}</p>`;
  const blockHtml = (lines: [string, string][]) => p(lines.map(([label, value]) => `${escapeHtml(label)}: <strong>${escapeHtml(value)}</strong>`).join("<br>"));
  const html = `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"></head>
<body style="margin:0;background:#ffffff;color:#211726;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">Your Waydidi booking ${escapeHtml(input.reference)} is confirmed.</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="padding:24px 16px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px"><tr><td>
<p style="margin:0 0 24px;color:#e57a00;font-size:26px;font-weight:800;letter-spacing:-.02em;font-family:Arial,Helvetica,sans-serif">Waydidi Travel</p>
${p(escapeHtml(greeting))}
${p("Warm greetings from Waydidi Travel. We are pleased to confirm your booking with the following details:")}
${blocks.map(blockHtml).join("\n")}
${input.rideUrl ? `${p("Follow your ride here: your driver's name, car and live trip status appear on this page once a driver is assigned.")}
<p style="margin:0 0 20px"><a href="${escapeHtml(input.rideUrl)}" style="display:inline-block;background:#F27A1A;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:10px">Open your ride status</a></p>` : ""}
${p("Please find your official booking confirmation as a PDF file in this email.")}
${p(`If you have any questions before your trip, feel free to contact us via WhatsApp: <a href="https://wa.me/${WHATSAPP.replace(/\D/g, "")}" style="color:#C96100">${WHATSAPP}</a>`)}
${p("We look forward to taking care of your journey.")}
${p("Best regards,<br>Waydidi Team")}
</td></tr></table></td></tr></table></body></html>`;

  const text = [
    greeting, "", "Warm greetings from Waydidi Travel. We are pleased to confirm your booking with the following details:", "",
    ...blocks.flatMap((lines) => [...lines.map(([label, value]) => `${label}: ${value}`), ""]),
    ...(input.rideUrl ? [`Follow your ride status here: ${input.rideUrl}`, ""] : []),
    "Please find your official booking confirmation as a PDF file in this email.", "",
    `If you have any questions before your trip, feel free to contact us via WhatsApp: ${WHATSAPP}`, "",
    "We look forward to taking care of your journey.", "Best regards,", "Waydidi Team",
  ].join("\n");

  return { payload: {
    from: env.BOOKING_FROM_EMAIL ?? "",
    to: [input.to],
    // City-to-city hourly bookings ("Bangkok ↔ Pattaya") are a trip; everything else is a ride.
    subject: input.subject ?? `Reference ID: ${input.reference} (${input.pricingArea?.includes("↔") ? "Your Trip is Booked" : "Your Ride is Booked"})`,
    html,
    text,
    attachments: [
      { filename: confirmationPdfName(input.reference, input.pickupDate), content: toBase64(input.pdf), content_type: "application/pdf" },
    ],
  }, idempotencyKey: input.retryId ? `confirmation-retry-${input.reference}-${input.retryId}` : `confirmation-${input.reference}-${input.to.toLowerCase()}` };
}

/** The durable outbox can reuse exactly this envelope instead of re-rendering it. */
export async function sendPreparedEmail(email: PreparedEmail) {
  return resend(email.payload, email.idempotencyKey);
}

export async function sendConfirmationEmail(input: ConfirmationEmailInput) {
  return sendPreparedEmail(prepareConfirmationEmail(input));
}

export async function sendOperationsAlert(booking: {
  reference: string; customerName: string; customerEmail: string; customerPhone: string; pickup: string; dropoff: string;
  pickupDate: string; pickupTime: string; passengers: number; luggage: number; vehicle: string; total: number; paymentMethod: string;
  returnPickup?: string | null; returnDropoff?: string | null; returnDate?: string | null; returnTime?: string | null;
  serviceType?: string | null; bookedHours?: number | null; pricingArea?: string | null; childSeats?: number | null; specialRequests?: string | null; flightNumber?: string | null;
}) {
  if (!env.BOOKING_ALERT_EMAIL) return { status: "pending_configuration" } as EmailDelivery;
  const payment = booking.paymentMethod === "transfer" ? paymentLabel("transfer", "pending", booking.total) : booking.total === 0 ? "Nothing to pay" : booking.paymentMethod === "cash" ? "Cash at pickup" : booking.paymentMethod === "manual" ? "Paid" : "Paid online";
  const cash = booking.paymentMethod === "cash" && booking.total > 0;
  // Same look as the customer's confirmation page: stacked label / value blocks.
  const field = (label: string, value: string) => `<tr><td style="padding:0 0 22px"><p style="margin:0 0 6px;color:#8793a6;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase">${escapeHtml(label)}</p><p style="margin:0;color:#211726;font-size:17px;font-weight:700;line-height:1.4">${escapeHtml(value)}</p></td></tr>`;
  const fields = [
    field("Service", booking.serviceType === "hourly" ? `${booking.bookedHours}-hour private driver${booking.pricingArea ? ` · ${booking.pricingArea}` : ""}` : "Private transfer"),
    field("Passenger", booking.customerName), field("Email", booking.customerEmail), field("Phone / WhatsApp", booking.customerPhone),
    field("Pickup", booking.pickup), field("Drop-off", booking.dropoff),
    field("Date & time", `${booking.pickupDate} at ${booking.pickupTime}`),
    booking.flightNumber ? field("Flight", booking.flightNumber) : "",
    booking.returnDate && booking.returnTime ? field("Return", `${booking.returnPickup ?? booking.dropoff} to ${booking.returnDropoff ?? booking.pickup}, ${booking.returnDate} at ${booking.returnTime}`) : "",
    field("Travelers", `${booking.passengers} passengers · ${booking.luggage} bags`), field("Vehicle", booking.vehicle), field("Payment", payment),
    booking.childSeats ? field("Child seats", String(booking.childSeats)) : "",
    booking.specialRequests ? field("Special requests", booking.specialRequests) : "",
    field("Total", `฿${booking.total.toLocaleString("en-US")}`),
  ].join("");
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"></head>
<body style="margin:0;background:#f3f5f8;color:#211726;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5f8"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#fff;border-radius:28px;overflow:hidden;box-shadow:0 8px 30px rgba(43,25,10,.08)">
<tr><td style="background:#ff8a05;padding:36px 38px 40px;color:#fff">
<p style="margin:0 0 38px;color:#ffffff;font-size:30px;font-weight:800;letter-spacing:-.02em;font-family:Arial,Helvetica,sans-serif">Waydidi Travel</p>
<div style="width:52px;height:52px;border-radius:50%;background:#ffa84d;color:#fff;font-size:30px;line-height:52px;text-align:center;font-weight:700">✓</div>
<p style="margin:28px 0 8px;color:#ffe1c2;font-size:13px;font-weight:700;letter-spacing:.14em;text-transform:uppercase">${cash ? "Booking confirmed" : "Payment received"}</p>
<h1 style="margin:0;color:#fff;font-size:38px;line-height:1.08;letter-spacing:-.03em">Your ride is booked.</h1>
<p style="margin:15px 0 0;color:#ffe5cc;font-size:16px">Booking reference <strong style="color:#fff">${escapeHtml(booking.reference)}</strong></p>
</td></tr>
<tr><td style="padding:34px 38px 30px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${fields}</table>
<a href="${siteUrl()}/admin/journeys/${encodeURIComponent(booking.reference)}" style="display:block;margin-top:8px;background:#211726;color:#fff;text-align:center;text-decoration:none;font-size:17px;font-weight:700;padding:16px 24px;border-radius:999px">Open booking</a>
</td></tr></table></td></tr></table></body></html>`;
  return resend({
    to: [env.BOOKING_ALERT_EMAIL],
    subject: `New confirmed booking · ${booking.reference}`,
    html,
    text: `New confirmed booking ${booking.reference}\n${booking.customerName} · ${booking.customerPhone}\n${booking.pickup} to ${booking.dropoff}\n${booking.pickupDate} at ${booking.pickupTime}${booking.returnDate && booking.returnTime ? `\nReturn: ${booking.returnPickup ?? booking.dropoff} to ${booking.returnDropoff ?? booking.pickup}\n${booking.returnDate} at ${booking.returnTime}` : ""}\n${booking.vehicle} · THB ${booking.total.toLocaleString("en-US")} · ${payment}\nOpen booking: ${siteUrl()}/admin/journeys/${booking.reference}`,
  }, `operations-${booking.reference}`);
}

/** Tells operations a customer filled in a form link, so it can be booked. */
export async function sendFormAlert(input: {
  token: string; service: string; agency: string | null; note: string | null; price: number | null; origin?: string;
  answers: { name: string; phone: string; email: string; pickup: string; dropoff?: string; hours?: number; date: string; time: string; returnTrip?: boolean; returnDate?: string; returnTime?: string; passengers: number; luggage: number; vehicle: string };
}) {
  if (!env.BOOKING_ALERT_EMAIL) return { status: "pending_configuration" } as EmailDelivery;
  const a = input.answers;
  // Link back to the site the customer used (falls back to the configured address).
  const base = (input.origin || siteUrl()).replace(/\/$/, "");
  const rows = [
    detailRow("Name", a.name), detailRow("WhatsApp", a.phone), detailRow("Email", a.email),
    detailRow("From", a.pickup), a.dropoff ? detailRow("To", a.dropoff) : detailRow("Hours", String(a.hours ?? "")),
    detailRow("Date & time", displayDate(a.date, a.time)),
    a.returnTrip && a.returnDate && a.returnTime ? detailRow("Return", displayDate(a.returnDate, a.returnTime)) : "",
    detailRow("Travelers", `${a.passengers} passengers - ${a.luggage} bags`), detailRow("Vehicle", VEHICLES[a.vehicle as keyof typeof VEHICLES]?.name ?? a.vehicle),
    input.price != null ? detailRow("Agreed price", `THB ${input.price.toLocaleString("en-US")}`) : "",
    input.agency ? detailRow("Agency", input.agency) : "", input.note ? detailRow("Note", input.note) : "",
    `<tr><td colspan="2" style="padding:28px 0 4px"><a href="${base}/admin/bookings?type=${encodeURIComponent(input.service)}&form=${encodeURIComponent(input.token)}" style="display:block;background:#ff8a05;color:#ffffff;text-align:center;text-decoration:none;font-size:17px;font-weight:700;padding:16px 24px;border-radius:14px">Complete booking</a></td></tr>`,
  ].join("");
  const html = reminderShell("", `${a.name} filled in their ride details`, "", rows);
  return resend({
    to: [env.BOOKING_ALERT_EMAIL],
    subject: `Form answers in · ${a.name}${input.agency ? ` (${input.agency})` : ""}`,
    html,
    text: `${a.name} filled in the form.\nComplete booking: ${base}/admin/bookings?type=${encodeURIComponent(input.service)}&form=${encodeURIComponent(input.token)}\n${a.pickup}${a.dropoff ? ` to ${a.dropoff}` : ""}\n${a.date} at ${a.time}\n${a.passengers} passengers, ${a.luggage} bags · ${a.vehicle}`,
  }, `form-${input.token}`);
}

type TripReminderInput = {
  reference: string;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  pickupTime: string;
  vehicle: string;
};

function reminderShell(kicker: string, title: string, intro: string, rows: string) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f3f5f8;color:#211726;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;background:#fff;border-radius:24px;overflow:hidden"><tr><td style="background:#ff8a05;padding:30px 34px;color:#fff"><p style="margin:0 0 28px;color:#ffffff;font-size:28px;font-weight:800;letter-spacing:-.02em;font-family:Arial,Helvetica,sans-serif">Waydidi Travel</p>${kicker ? `<p style="margin:0 0 8px;color:#ffe1c2;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase">${escapeHtml(kicker)}</p>` : ""}<h1 style="margin:0;color:#fff;font-size:32px;line-height:1.12">${escapeHtml(title)}</h1></td></tr><tr><td style="padding:30px 34px">${intro ? `<p style="margin:0 0 22px;color:#586579;font-size:16px;line-height:1.6">${escapeHtml(intro)}</p>` : ""}<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows}</table></td></tr></table></td></tr></table></body></html>`;
}

export async function sendCustomerTripReminder(input: TripReminderInput & { to: string; name: string; hoursBefore: 24 | 3; tripKey?: string; leg?: "outbound" | "return" }) {
  const tripUrl = input.tripKey ? `${siteUrl()}/trip/${encodeURIComponent(input.reference)}?key=${input.tripKey}&leg=${input.leg ?? "outbound"}` : null;
  const when = displayDate(input.pickupDate, input.pickupTime);
  // Said by the calendar date in Thailand, so an evening ride booked the same day isn't "tomorrow".
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  const title = input.hoursBefore === 3 ? "Your ride is coming up soon." : input.pickupDate === today ? "Your ride is today." : "Your ride is tomorrow.";
  const html = reminderShell(
    "",
    title,
    `Hi ${input.name}, this is a reminder for your confirmed Waydidi transfer.`,
    `${detailRow("Booking", input.reference)}${detailRow("Pickup", input.pickup)}${detailRow("Drop-off", input.dropoff)}${detailRow("Date & time", when)}${detailRow("Vehicle", input.vehicle)}${tripUrl ? `<tr><td colspan="2" align="center" style="padding-top:26px"><a href="${escapeHtml(tripUrl)}" style="display:inline-block;background:#ff8a05;color:#21140a;text-decoration:none;border-radius:999px;padding:14px 24px;font-size:15px;font-weight:700">Track your trip</a></td></tr>` : ""}`,
  );
  return resend({
    to: [input.to],
    subject: `${title} · ${input.reference}`,
    html,
    text: `${title}\nBooking ${input.reference}\nPickup: ${input.pickup}\nDrop-off: ${input.dropoff}\nDate and time: ${when}\nVehicle: ${input.vehicle}${tripUrl ? `\nTrack your trip: ${tripUrl}` : ""}`,
  }, `customer-reminder-${input.hoursBefore}h-${input.reference}`);
}

export async function sendDriverAssignmentEmail(input: TripReminderInput & { to: string; driverName: string; driverUrl: string }) {
  const when = displayDate(input.pickupDate, input.pickupTime);
  const html = reminderShell(
    "New assignment",
    "You have a new Waydidi trip.",
    `Hi ${input.driverName}, keep the secure trip link below for status updates.`,
    `${detailRow("Booking", input.reference)}${detailRow("Pickup", input.pickup)}${detailRow("Drop-off", input.dropoff)}${detailRow("Date & time", when)}${detailRow("Vehicle", input.vehicle)}<tr><td colspan="2" align="center" style="padding-top:26px"><a href="${escapeHtml(input.driverUrl)}" style="display:inline-block;background:#ff8a05;color:#fff;text-decoration:none;border-radius:999px;padding:14px 24px;font-size:15px;font-weight:700">Open driver trip</a></td></tr>`,
  );
  return resend({
    to: [input.to],
    subject: `New Waydidi trip · ${input.reference}`,
    html,
    text: `New Waydidi trip ${input.reference}\nPickup: ${input.pickup}\nDrop-off: ${input.dropoff}\nDate and time: ${when}\nOpen trip: ${input.driverUrl}`,
  }, `driver-assignment-${input.reference}-${input.to.toLowerCase()}`);
}

export async function sendDriverTripReminder(input: TripReminderInput & { to: string; driverName: string }) {
  const when = displayDate(input.pickupDate, input.pickupTime);
  const html = reminderShell(
    "Driver reminder",
    "Your trip starts in about 3 hours.",
    `Hi ${input.driverName}, prepare for this assignment and use the secure link from your assignment email to update each trip stage.`,
    `${detailRow("Booking", input.reference)}${detailRow("Pickup", input.pickup)}${detailRow("Drop-off", input.dropoff)}${detailRow("Date & time", when)}${detailRow("Vehicle", input.vehicle)}`,
  );
  return resend({
    to: [input.to],
    subject: `Driver reminder · ${input.reference}`,
    html,
    text: `Your trip starts in about 3 hours.\nBooking ${input.reference}\nPickup: ${input.pickup}\nDrop-off: ${input.dropoff}\nDate and time: ${when}`,
  }, `driver-reminder-3h-${input.reference}-${input.to.toLowerCase()}`);
}

export async function sendLateJourneyAlert(input: TripReminderInput & { alertType: string; title: string; details: string }) {
  if (!env.BOOKING_ALERT_EMAIL) return { status: "pending_configuration" } as EmailDelivery;
  const html = reminderShell(
    "Operations alert",
    input.title,
    input.details,
    `${detailRow("Booking", input.reference)}${detailRow("Pickup", input.pickup)}${detailRow("Drop-off", input.dropoff)}${detailRow("Date & time", displayDate(input.pickupDate, input.pickupTime))}${detailRow("Vehicle", input.vehicle)}`,
  );
  return resend({
    to: [env.BOOKING_ALERT_EMAIL],
    subject: `${input.title} · ${input.reference}`,
    html,
    text: `${input.title}\n${input.details}\nBooking ${input.reference}\n${input.pickup} to ${input.dropoff}\n${displayDate(input.pickupDate, input.pickupTime)}`,
  }, `late-alert-${input.alertType}-${input.reference}`);
}

export async function sendBookingManagementEmail(input: TripReminderInput & { to: string; name: string; action: "rescheduled" | "cancelled"; refundStatus?: string }) {
  const cancelled = input.action === "cancelled";
  const title = cancelled ? "Your booking is cancelled." : "Your pickup time is updated.";
  const intro = cancelled
    ? `Hi ${input.name}, booking ${input.reference} has been cancelled.${input.refundStatus === "awaiting_approval" ? " Your refund request is awaiting Waydidi administrator approval." : input.refundStatus && input.refundStatus !== "not_required" ? ` Refund status: ${input.refundStatus.replaceAll("_", " ")}.` : ""}`
    : `Hi ${input.name}, we saved the new pickup date and time for booking ${input.reference}.`;
  const html = reminderShell(cancelled ? "Cancellation confirmed" : "Schedule updated", title, intro, `${detailRow("Booking", input.reference)}${detailRow("Pickup", input.pickup)}${detailRow("Drop-off", input.dropoff)}${detailRow("Date & time", displayDate(input.pickupDate, input.pickupTime))}${detailRow("Vehicle", input.vehicle)}`);
  return resend({to:[input.to],subject:`${title} · ${input.reference}`,html,text:`${title}\n${intro}\nPickup: ${input.pickup}\nDrop-off: ${input.dropoff}\nDate and time: ${displayDate(input.pickupDate,input.pickupTime)}`},`booking-${input.action}-${input.reference}-${Date.now()}`);
}

export async function sendAccountSignInCode(input: { to: string; code: string; codeId: string }) {
  const html = reminderShell(
    "Waydidi account",
    `Your sign-in code is ${input.code}`,
    "Enter this code on the Waydidi sign-in page. It expires in 10 minutes. If you did not ask for it, you can ignore this email.",
    detailRow("Code", input.code),
  );
  return resend({
    to: [input.to],
    subject: `${input.code} is your Waydidi sign-in code`,
    html,
    text: `Your Waydidi sign-in code is ${input.code}. It expires in 10 minutes. If you did not ask for it, you can ignore this email.`,
  }, `account-code-${input.codeId}`);
}

// One friendly nudge to a signed-in member whose booking stopped at payment.
export async function sendUnfinishedBookingEmail(input: { to: string; name: string; reference: string; destination: string; pickupDate: string; pickupTime: string; path: string }) {
  const link = `${siteUrl()}${input.path}`;
  const place = input.destination.split(",")[0]?.trim() || input.destination;
  const title = `Your ride to ${place} is waiting.`;
  const when = displayDate(input.pickupDate, input.pickupTime);
  const html = reminderShell(
    "Finish your booking",
    title,
    `Hi ${input.name}, you started booking a private ride but didn't finish paying. Your trip details are saved, so it only takes a moment to complete.`,
    `${detailRow("To", input.destination)}${detailRow("Date & time", when)}<tr><td colspan="2" align="center" style="padding-top:26px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#ff8a05;color:#21140a;text-decoration:none;border-radius:999px;padding:14px 24px;font-size:15px;font-weight:700">Finish booking</a></td></tr><tr><td colspan="2" style="padding-top:22px;color:#8a94a6;font-size:12px;line-height:1.5">You're getting this one-time email because you started this booking while signed in to Waydidi. Prices are re-checked when you finish.</td></tr>`,
  );
  return resend({
    to: [input.to],
    subject: title,
    html,
    text: `${title}\nYou started booking a ride to ${input.destination} on ${when} but didn't finish paying.\nFinish booking: ${link}`,
  }, `member-unfinished-${input.reference}`);
}


// Member reward emails: almost at the next badge, new badge + mystery box, gift expiring.
export async function sendRewardEmail(input: { to: string; kicker: string; title: string; intro: string; cta: string; path: string; tag: string; unsubscribePath?: string }) {
  const link = `${siteUrl()}${input.path}`;
  const html = reminderShell(
    input.kicker,
    input.title,
    input.intro,
    `<tr><td colspan="2" align="center" style="padding-top:18px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#ff8a05;color:#21140a;text-decoration:none;border-radius:999px;padding:14px 24px;font-size:15px;font-weight:700">${escapeHtml(input.cta)}</a></td></tr><tr><td colspan="2" style="padding-top:22px;color:#8a94a6;font-size:12px;line-height:1.5">${input.unsubscribePath ? `You agreed to receive Waydidi offers. <a href="${escapeHtml(siteUrl()+input.unsubscribePath)}">Unsubscribe</a>.` : "You're getting this because you have a Waydidi member account. Manage emails in your account settings."}</td></tr>`,
  );
  return resend({ to: [input.to], subject: input.title, html, text: `${input.title}\n${input.intro}\n${input.cta}: ${link}` }, input.tag);
}

// Smart Trip emails (itinerary sent, thank-you and review request): one layout, varied words.
export async function sendTripEmail(input: { to: string; kicker: string; title: string; intro: string; rows: [string, string][]; cta: string; link: string; footer: string; tag: string }) {
  const html = reminderShell(
    input.kicker,
    input.title,
    input.intro,
    `${input.rows.map(([k, v]) => detailRow(k, v)).join("")}<tr><td colspan="2" align="center" style="padding-top:26px"><a href="${escapeHtml(input.link)}" style="display:inline-block;background:#ff8a05;color:#21140a;text-decoration:none;border-radius:999px;padding:14px 24px;font-size:15px;font-weight:700">${escapeHtml(input.cta)}</a></td></tr><tr><td colspan="2" style="padding-top:22px;color:#8a94a6;font-size:12px;line-height:1.5">${escapeHtml(input.footer)}</td></tr>`,
  );
  return resend({ to: [input.to], subject: input.title, html, text: `${input.title}\n${input.intro}\n${input.rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n${input.cta}: ${input.link}` }, input.tag);
}

// First-time admin setup: a one-time link to the business inbox, used only while no staff account exists.
export async function sendOwnerSetupLink(input: { url: string; expires: number }) {
  const to = (env.BOOKING_ALERT_EMAIL ?? "").split(",").map((x: string) => x.trim()).filter(Boolean);
  if (!to.length) return { status: "pending_configuration" } as EmailDelivery;
  const html = reminderShell("Waydidi admin", "Set up your admin account",
    "Open this link to choose your admin ID and password. It works for 30 minutes and only until the first owner account exists. If you did not ask for it, you can ignore this email.",
    `<tr><td colspan="2" align="center" style="padding-top:20px"><a href="${escapeHtml(input.url)}" style="display:inline-block;background:#ff8a05;color:#21140a;text-decoration:none;border-radius:999px;padding:14px 24px;font-size:15px;font-weight:700">Set up admin account</a></td></tr>`);
  return resend({ to, subject: "Set up your Waydidi admin account", html, text: `Set up your Waydidi admin account (works for 30 minutes): ${input.url}` }, `owner-setup-${input.expires}`);
}

const DRIVER_DOC_CHECKLIST = [
  "Valid Thai public driving licence",
  "ID card or passport",
  "Vehicle registration",
  "Passenger-covering insurance",
] as const;

export async function sendDriverApplicationConfirmationEmail(input: DriverApplicationSummary): Promise<EmailDelivery> {
  const typeLabel = formatApplicantTypeLabel(input.applicantType);
  const vehicleLabel = formatVehicleLabel(input.vehicle, input.vehicleYear, input.fleetSize);
  const whatsappLink = buildDriverDocsWhatsAppUrl(input.reference, input.fullName);
  const checklistHtml = DRIVER_DOC_CHECKLIST
    .map((item) => `<li style="margin:0 0 6px;color:#211726;font-size:14px;line-height:1.5">${escapeHtml(item)}</li>`)
    .join("");
  const rows = [
    detailRow("Reference", input.reference),
    detailRow("Applicant type", typeLabel),
    detailRow("Name", input.fullName),
    detailRow("City", input.city),
    detailRow("Vehicle", vehicleLabel),
    `<tr><td colspan="2" style="padding:20px 0 8px"><p style="margin:0 0 8px;color:#211726;font-size:15px;font-weight:700">Step 2: Send your verification documents</p><p style="margin:0 0 10px;color:#586579;font-size:14px;line-height:1.5">To speed up your review, send clear photos of the following 4 documents on WhatsApp:</p><ol style="margin:0;padding-left:20px">${checklistHtml}</ol></td></tr>`,
    `<tr><td colspan="2" align="center" style="padding-top:22px"><a href="${escapeHtml(whatsappLink)}" style="display:inline-block;background:#ff8a05;color:#ffffff;text-decoration:none;border-radius:999px;padding:14px 24px;font-size:15px;font-weight:700">Send documents on WhatsApp</a></td></tr>`,
    `<tr><td colspan="2" style="padding-top:22px;color:#8a94a6;font-size:12px;line-height:1.6">Questions? Message us on WhatsApp at <a href="${escapeHtml(WHATSAPP_URL)}" style="color:#C96100">${escapeHtml(WHATSAPP)}</a> or email <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}" style="color:#C96100">${escapeHtml(SUPPORT_EMAIL)}</a>.</td></tr>`,
  ].join("");
  const html = reminderShell(
    "Driver application received",
    `We received your application (${input.reference})`,
    `Hi ${input.fullName}, thank you for applying to drive with Waydidi. Our operations team has your details and will review your application shortly.`,
    rows,
  );
  const text = [
    `Hi ${input.fullName},`,
    "",
    `Thank you for applying to drive with Waydidi. Your application reference is ${input.reference}.`,
    "",
    `Reference: ${input.reference}`,
    `Applicant type: ${typeLabel}`,
    `Name: ${input.fullName}`,
    `City: ${input.city}`,
    `Vehicle: ${vehicleLabel}`,
    "",
    "Step 2: Send these 4 documents on WhatsApp to complete verification:",
    ...DRIVER_DOC_CHECKLIST.map((item, idx) => `${idx + 1}. ${item}`),
    "",
    `Send documents on WhatsApp: ${whatsappLink}`,
    `WhatsApp: ${WHATSAPP} · Email: ${SUPPORT_EMAIL}`,
  ].join("\n");
  return resend({
    to: [input.email],
    subject: `We received your Waydidi driver application · ${input.reference}`,
    html,
    text,
  }, `driver-apply-confirm-${input.id}`);
}

export async function sendDriverApplicationOpsAlertEmail(
  input: DriverApplicationSummary & { origin?: string },
): Promise<EmailDelivery> {
  const to = (env.BOOKING_ALERT_EMAIL ?? "").split(",").map((x: string) => x.trim()).filter(Boolean);
  if (!to.length) return { status: "pending_configuration", retryable: true, outcomeUnknown: false, failureCode: "configuration" };
  const typeLabel = formatApplicantTypeLabel(input.applicantType);
  const vehicleLabel = formatVehicleLabel(input.vehicle, input.vehicleYear, input.fleetSize);
  const adminUrl = buildDriverApplicationAdminUrl(input.origin || siteUrl());
  const rows = [
    detailRow("Reference", input.reference),
    detailRow("Applicant type", typeLabel),
    detailRow("Name", input.fullName),
    detailRow("Phone", input.phone),
    detailRow("Email", input.email),
    detailRow("City", input.city),
    detailRow("Vehicle", vehicleLabel),
    input.languages?.trim() ? detailRow("Languages", input.languages.trim()) : "",
    input.message?.trim() ? detailRow("Notes", input.message.trim().slice(0, 1000)) : "",
    `<tr><td colspan="2" align="center" style="padding-top:26px"><a href="${escapeHtml(adminUrl)}" style="display:inline-block;background:#211726;color:#ffffff;text-decoration:none;border-radius:999px;padding:14px 24px;font-size:15px;font-weight:700">Review in Admin</a></td></tr>`,
  ].join("");
  const html = reminderShell(
    "Driver recruitment",
    `New driver application · ${input.reference}`,
    `${input.fullName} applied as a ${typeLabel.toLowerCase()} in ${input.city}.`,
    rows,
  );
  const text = [
    `New Waydidi driver application · ${input.reference}`,
    `Applicant type: ${typeLabel}`,
    `Name: ${input.fullName}`,
    `Phone: ${input.phone}`,
    `Email: ${input.email}`,
    `City: ${input.city}`,
    `Vehicle: ${vehicleLabel}`,
    ...(input.languages?.trim() ? [`Languages: ${input.languages.trim()}`] : []),
    ...(input.message?.trim() ? [`Notes: ${input.message.trim().slice(0, 1000)}`] : []),
    `Review in Admin: ${adminUrl}`,
  ].join("\n");
  return resend({
    to,
    subject: `New driver application · ${input.fullName} (${input.city}) · ${input.reference}`,
    html,
    text,
  }, `driver-apply-ops-${input.id}`);
}

export async function sendDriverApplicationStatusEmail(input: {
  id: string;
  reference: string;
  to: string;
  fullName: string;
  city: string;
  applicantType: DriverApplicantType | string;
  status: "approved" | "declined";
}): Promise<EmailDelivery> {
  const approved = input.status === "approved";
  const typeLabel = formatApplicantTypeLabel(input.applicantType);
  if (approved) {
    const whatsappLink = buildDriverDocsWhatsAppUrl(input.reference, input.fullName);
    const rows = [
      detailRow("Reference", input.reference),
      detailRow("Applicant type", typeLabel),
      detailRow("City", input.city),
      `<tr><td colspan="2" style="padding:20px 0 8px;color:#586579;font-size:14px;line-height:1.6">Next step: message our operations team on WhatsApp with your reference ID so we can finish your document verification and activate your onboarding.</td></tr>`,
      `<tr><td colspan="2" align="center" style="padding-top:20px"><a href="${escapeHtml(whatsappLink)}" style="display:inline-block;background:#ff8a05;color:#ffffff;text-decoration:none;border-radius:999px;padding:14px 24px;font-size:15px;font-weight:700">Continue onboarding on WhatsApp</a></td></tr>`,
      `<tr><td colspan="2" style="padding-top:22px;color:#8a94a6;font-size:12px;line-height:1.6">WhatsApp: <a href="${escapeHtml(WHATSAPP_URL)}" style="color:#C96100">${escapeHtml(WHATSAPP)}</a> · Email: <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}" style="color:#C96100">${escapeHtml(SUPPORT_EMAIL)}</a></td></tr>`,
    ].join("");
    const html = reminderShell(
      "Application approved",
      "Welcome to Waydidi!",
      `Hi ${input.fullName}, great news — your Waydidi driver application (${input.reference}) has been approved.`,
      rows,
    );
    const text = [
      `Hi ${input.fullName},`,
      "",
      `Great news — your Waydidi driver application (${input.reference}) has been approved.`,
      `Reference: ${input.reference}`,
      `City: ${input.city}`,
      "",
      "Next step: message our operations team on WhatsApp to finish your document verification and onboarding:",
      whatsappLink,
      `WhatsApp: ${WHATSAPP} · Email: ${SUPPORT_EMAIL}`,
    ].join("\n");
    return resend({
      to: [input.to],
      subject: `Your Waydidi driver application is approved · ${input.reference}`,
      html,
      text,
    }, `driver-apply-status-${input.id}-${input.status}`);
  }

  const rows = [
    detailRow("Reference", input.reference),
    detailRow("City", input.city),
    `<tr><td colspan="2" style="padding:20px 0 8px;color:#586579;font-size:14px;line-height:1.6">We appreciate your interest in driving with Waydidi. If your availability or vehicle details change in the future, you are welcome to apply again anytime.</td></tr>`,
    `<tr><td colspan="2" style="padding-top:20px;color:#8a94a6;font-size:12px;line-height:1.6">Questions? Email <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}" style="color:#C96100">${escapeHtml(SUPPORT_EMAIL)}</a>.</td></tr>`,
  ].join("");
  const html = reminderShell(
    "Application update",
    `Update on your Waydidi application (${input.reference})`,
    `Hi ${input.fullName}, thank you for applying to drive with Waydidi. After reviewing your application, we are unable to move forward right now.`,
    rows,
  );
  const text = [
    `Hi ${input.fullName},`,
    "",
    `Thank you for applying to drive with Waydidi (${input.reference}). After reviewing your application, we are unable to move forward right now.`,
    "You are welcome to apply again in the future.",
    "",
    `Email: ${SUPPORT_EMAIL}`,
  ].join("\n");
  return resend({
    to: [input.to],
    subject: `Update on your Waydidi driver application · ${input.reference}`,
    html,
    text,
  }, `driver-apply-status-${input.id}-${input.status}`);
}
