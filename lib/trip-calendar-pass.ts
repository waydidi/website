import { z } from "zod";
import { SUPPORT_EMAIL, WHATSAPP, WHATSAPP_URL } from "@/lib/contact";
import type { FlightTrackingSnapshot } from "@/lib/modules/flight-tracking/aerodatabox";
import { evaluateExpressSla, type ExpressSlaEvaluation } from "@/lib/express-dispatch";
import type { TripChatMessage } from "@/lib/modules/trip-chat";
import { pickupTimestamp } from "@/lib/operations-calendar";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

export const DEMO_TRIP_REFERENCE = "DEMO26";

export type DriverProfileSummary = {
  name: string;
  phone: string;
  vehicle: string;
  vehicleType: string | null;
  vehicleColor: string | null;
  carPlate: string | null;
  completedTrips: number;
  rating: number;
  spokenLanguages: string[];
  safetyVetted: boolean;
  assignedAt: string | null;
};

export type AirportMeetingGuide = {
  airportCode: string | null;
  airportName: string | null;
  exitGateHeadline: string;
  instructions: string;
  signageNote: string;
  steps: readonly string[];
};

export type TripPassData = {
  reference: string;
  leg: "outbound" | "return";
  status: string;
  passengerName: string;
  pickupSign: string | null;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  pickupTime: string;
  passengers: number;
  luggage: number;
  vehicle: string;
  serviceType: string;
  bookedHours: number | null;
  routeDurationSeconds: number | null;
  meetingPoint: string | null;
  tripPinDisplay: string | null;
  flight: FlightTrackingSnapshot | null;
  driver: DriverProfileSummary | null;
  meetingGuide: AirportMeetingGuide;
  expressSla: ExpressSlaEvaluation;
  emergencyWhatsApp: string;
  emergencyWhatsAppUrl: string;
  supportEmail: string;
  isDemo?: boolean;
};

const AIRPORT_GUIDES: Record<
  string,
  {
    name: string;
    exitGateHeadline: string;
    instructions: string;
    steps: readonly string[];
  }
> = {
  BKK: {
    name: "Suvarnabhumi International Airport (BKK)",
    exitGateHeadline: "Level 2 Arrivals · Exit Gates 3 & 4",
    instructions:
      "After clearing Customs with your luggage, stay inside Level 2 Arrivals Hall and walk toward Exit Gate 3 (between Doors 3 & 4). Your chauffeur waits behind the glass railing holding your Waydidi name sign.",
    steps: [
      "Clear Immigration & collect luggage on Level 2.",
      "Exit Customs into the Arrivals Hall — turn toward Door 3 / Door 4.",
      "Spot your Waydidi name sign & confirm your 4-digit Trip PIN with the chauffeur.",
    ],
  },
  DMK: {
    name: "Don Mueang International Airport (DMK)",
    exitGateHeadline: "Terminal 1 Exit Gate 3–5 · Terminal 2 Gate 11–12",
    instructions:
      "International flights (Terminal 1): exit via Door 3–5 to the meeting zone. Domestic flights (Terminal 2): proceed to Exit Gate 11–12 on Level 1 Arrivals.",
    steps: [
      "Collect luggage and exit Customs to the Level 1 Arrivals Hall.",
      "Walk to Gate 3–5 (International T1) or Gate 11–12 (Domestic T2).",
      "Meet your Waydidi chauffeur holding your name sign & share your Trip PIN.",
    ],
  },
  HKT: {
    name: "Phuket International Airport (HKT)",
    exitGateHeadline: "International Exit Gate 3–4 · Domestic Exit Gate 1",
    instructions:
      "Step outside the Arrivals Hall to the covered meeting plaza beside Exit Gate 3–4 (International) or Exit Gate 1 (Domestic). Your chauffeur will hold your Waydidi sign at the driver barrier.",
    steps: [
      "Clear Immigration & collect bags at Arrivals.",
      "Exit through Gate 3–4 (International) or Gate 1 (Domestic) into the shaded pickup plaza.",
      "Look for your Waydidi name sign & confirm your 4-digit Trip PIN.",
    ],
  },
  CNX: {
    name: "Chiang Mai International Airport (CNX)",
    exitGateHeadline: "International Gate 8 · Domestic Gate 1–2",
    instructions:
      "Exit the terminal through Gate 8 (International Arrivals) or Gate 1–2 (Domestic Arrivals). Your Waydidi chauffeur awaits right outside the sliding doors with your name sign.",
    steps: [
      "Collect your bags and head to Gate 8 (International) or Gate 1–2 (Domestic).",
      "Meet your Waydidi chauffeur outside the glass arrivals doors.",
      "Confirm your 4-digit Trip PIN before boarding.",
    ],
  },
  KBV: {
    name: "Krabi International Airport (KBV)",
    exitGateHeadline: "Terminal 1/2 Arrivals · Main Exit Plaza",
    instructions:
      "After baggage claim, walk out through the main Arrivals Exit into the covered greeting lane. Look for your Waydidi name sign.",
    steps: [
      "Collect bags and walk out the main Arrivals sliding doors.",
      "Look for your Waydidi name sign in the greeting area.",
      "Confirm your Trip PIN with your chauffeur.",
    ],
  },
  USM: {
    name: "Samui International Airport (USM)",
    exitGateHeadline: "Arrivals Meeting Point · Gate 1",
    instructions:
      "Ride the airport tram from the aircraft to the open-air Arrivals Hall, collect luggage, and proceed to the designated Meeting Point beside Gate 1.",
    steps: [
      "Collect luggage in the open-air Arrivals Hall.",
      "Walk directly to the Arrivals Meeting Point near Gate 1.",
      "Look for your Waydidi name sign & verify your Trip PIN.",
    ],
  },
  UTP: {
    name: "U-Tapao Rayong–Pattaya Airport (UTP)",
    exitGateHeadline: "Terminal 2 Arrivals · Exit Gate 2",
    instructions:
      "Exit baggage claim to the main Arrivals Concourse and walk to Exit Gate 2 where your chauffeur holds your Waydidi sign.",
    steps: [
      "Collect luggage and exit into Arrivals.",
      "Walk toward Exit Gate 2 to spot your Waydidi sign.",
      "Confirm your 4-digit Trip PIN with your chauffeur.",
    ],
  },
};

export function resolveAirportMeetingGuide(input: {
  pickup: string;
  arrivalAirport?: string | null;
  meetingPoint?: string | null;
  pickupSign?: string | null;
}): AirportMeetingGuide {
  const combined = `${input.arrivalAirport ?? ""} ${input.pickup}`.toUpperCase();
  let code: string | null = null;
  if (/\bBKK\b|SUVARNABHUMI|สุวรรณภูมิ/.test(combined)) code = "BKK";
  else if (/\bDMK\b|DON\s*MUEANG|ดอนเมือง/.test(combined)) code = "DMK";
  else if (/\bHKT\b|PHUKET.*AIRPORT|ภูเก็ต/.test(combined)) code = "HKT";
  else if (/\bCNX\b|CHIANG\s*MAI.*AIRPORT/.test(combined)) code = "CNX";
  else if (/\bKBV\b|KRABI.*AIRPORT/.test(combined)) code = "KBV";
  else if (/\bUSM\b|SAMUI.*AIRPORT/.test(combined)) code = "USM";
  else if (/\bUTP\b|U-?TAPAO/.test(combined)) code = "UTP";

  const signageNote = input.pickupSign
    ? `Name sign: "${input.pickupSign}"`
    : "Look for the orange Waydidi welcome sign";

  if (code && AIRPORT_GUIDES[code]) {
    const preset = AIRPORT_GUIDES[code];
    return {
      airportCode: code,
      airportName: preset.name,
      exitGateHeadline: preset.exitGateHeadline,
      instructions: input.meetingPoint?.trim() || preset.instructions,
      signageNote,
      steps: preset.steps,
    };
  }

  return {
    airportCode: null,
    airportName: null,
    exitGateHeadline: "Main Hotel Lobby / Pickup Entrance",
    instructions:
      input.meetingPoint?.trim() ||
      "Please wait at the main lobby or designated vehicle drop-off entrance 5–10 minutes prior to pickup. Your chauffeur will greet you by name.",
    signageNote,
    steps: [
      "Arrive at the main lobby or entrance 5–10 minutes before pickup.",
      "Watch live chauffeur arrival status on your Waydidi Trip page.",
      "Confirm your 4-digit Trip PIN with your chauffeur before departure.",
    ],
  };
}

/** Derives a safe 4-digit check-in code from a signed HMAC hex (never exposes trip_pin_hash). */
export function deriveFourDigitPin(hmacHex: string): string {
  const slice = hmacHex.replace(/[^0-9a-f]/gi, "").slice(0, 8);
  const numeric = Number.parseInt(slice || "4829", 16);
  const fourDigit = (Math.abs(numeric) % 9000) + 1000;
  return String(fourDigit);
}

/** Formats an ISO timestamp into Bangkok local HH:mm (24h). */
export function formatBangkokTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

/** Formats YYYY-MM-DD into e.g. "Thu, 15 Oct 2026". */
export function formatPassDate(dateStr: string): string {
  const ms = Date.parse(`${dateStr}T12:00:00+07:00`);
  if (!Number.isFinite(ms)) return dateStr;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(ms));
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function formatIcsUtc(timestampMs: number): string {
  const d = new Date(timestampMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

/** RFC 5545 §3.1 line folding at 75 octets with CRLF + single space continuation. */
function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;
  const limitFor = (isFirst: boolean) => (isFirst ? 75 : 74);

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    const maxBytes = limitFor(chunks.length === 0);
    if (currentBytes + chBytes > maxBytes && current.length > 0) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks.join("\r\n ");
}

/** Generates a valid RFC 5545 text/calendar (.ics) file for a Waydidi transfer. */
export function buildTripIcs(data: TripPassData, nowMs: number = Date.now()): string {
  const scheduledPickupMs = pickupTimestamp(data.pickupDate, data.pickupTime);
  const estimatedMs = data.flight?.estimatedArrival ? Date.parse(data.flight.estimatedArrival) : NaN;
  const startMs =
    Number.isFinite(estimatedMs) && Number.isFinite(scheduledPickupMs) && estimatedMs > scheduledPickupMs
      ? estimatedMs
      : Number.isFinite(scheduledPickupMs)
        ? scheduledPickupMs
        : nowMs;

  const durationSeconds =
    data.serviceType === "hourly" && data.bookedHours
      ? data.bookedHours * 3600
      : data.routeDurationSeconds && data.routeDurationSeconds > 0
        ? data.routeDurationSeconds
        : 90 * 60;
  const endMs = startMs + Math.max(30 * 60, durationSeconds) * 1000;

  const shortPlace = (text: string) => text.split(",")[0].trim().slice(0, 42);
  const summary = `Waydidi Transfer (${data.reference}): ${shortPlace(data.pickup)} -> ${shortPlace(data.dropoff)}`;
  const location = data.meetingGuide.exitGateHeadline
    ? `${data.pickup} — ${data.meetingGuide.exitGateHeadline}`
    : data.pickup;

  const descLines: string[] = [
    `Waydidi Private Transfer · Booking ${data.reference}`,
    `Pickup: ${data.pickup}`,
    `Drop-off: ${data.dropoff}`,
    `Scheduled Pickup: ${data.pickupDate} ${data.pickupTime} (Asia/Bangkok)`,
    `Vehicle: ${data.vehicle}`,
  ];
  if (data.flight) {
    descLines.push(`Flight: ${data.flight.flightNumber}${data.flight.airline ? ` (${data.flight.airline})` : ""} · ${data.flight.statusLabel}`);
    const estLocal = formatBangkokTime(data.flight.estimatedArrival);
    const waitLocal = formatBangkokTime(data.flight.freeWaitingUntil);
    if (estLocal) descLines.push(`Estimated Touchdown: ${estLocal} BKK`);
    if (waitLocal) {
      descLines.push(`Free Airport Waiting (${data.flight.freeWaitingMinutes} min): until ${waitLocal} BKK`);
    }
  }
  descLines.push(`Meeting Point: ${data.meetingGuide.exitGateHeadline}`);
  descLines.push(`Instructions: ${data.meetingGuide.instructions}`);
  if (data.pickupSign) {
    descLines.push(`Welcome Sign: ${data.pickupSign}`);
  }
  if (data.tripPinDisplay) {
    descLines.push(`Trip PIN (show to chauffeur): ${data.tripPinDisplay}`);
  }
  if (data.driver) {
    descLines.push(
      `Chauffeur: ${data.driver.name}${data.driver.carPlate ? ` · Plate ${data.driver.carPlate}` : ""} · ${data.driver.phone}`,
    );
  }
  descLines.push(`24/7 Emergency WhatsApp: ${data.emergencyWhatsApp} (${data.emergencyWhatsAppUrl})`);
  descLines.push(`Support Email: ${data.supportEmail}`);

  const rawLines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Waydidi//Thailand Private Transfers//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:waydidi-${data.reference.toLowerCase()}-${data.leg}@waydidi.com`,
    `DTSTAMP:${formatIcsUtc(nowMs)}`,
    `DTSTART:${formatIcsUtc(startMs)}`,
    `DTEND:${formatIcsUtc(endMs)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `DESCRIPTION:${escapeIcsText(descLines.join("\n"))}`,
    "STATUS:CONFIRMED",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(`Waydidi pickup in 2 hours (${data.reference}) — ${data.meetingGuide.exitGateHeadline}`)}`,
    "TRIGGER:-PT2H",
    "END:VALARM",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(`Waydidi chauffeur arriving shortly (${data.reference})`)}`,
    "TRIGGER:-PT30M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${rawLines.map(foldIcsLine).join("\r\n")}\r\n`;
}

/** Realistic static demo data strictly scoped to synthetic reference DEMO26 (?demo=1). */
export function getDemoTripPassData(): TripPassData {
  const pickupDate = "2026-12-15";
  const pickupTime = "14:20";
  const pickup = "Suvarnabhumi International Airport (BKK), Samut Prakan";
  const dropoff = "Mandarin Oriental, Bangkok (48 Oriental Ave, Bang Rak)";
  const scheduledArrival = "2026-12-15T07:20:00.000Z"; // 14:20 BKK
  const estimatedArrival = "2026-12-15T07:42:00.000Z"; // 14:42 BKK (+22 min delay)
  const flight: FlightTrackingSnapshot = {
    flightNumber: "TG911",
    status: "delayed",
    statusLabel: "Delayed +22 min",
    airline: "Thai Airways International",
    departureAirport: "LHR",
    arrivalAirport: "BKK",
    scheduledArrival,
    estimatedArrival,
    lastCheckedAt: "2026-12-15T06:55:00.000Z",
    delayMinutes: 22,
    freeWaitingMinutes: AIRPORT_FREE_WAIT_MINUTES,
    freeWaitingUntil: "2026-12-15T09:42:00.000Z",
    windowAdjusted: true,
    isAirportPickup: true,
  };

  const meetingGuide = resolveAirportMeetingGuide({
    pickup,
    arrivalAirport: "BKK",
    pickupSign: "MS. CLAIRE BENNETT",
  });

  const expressSla = evaluateExpressSla({
    pickup,
    pickupDate,
    pickupTime,
    now: Date.parse("2026-12-15T06:15:00.000Z"), // 65 min before pickup -> Express 2h active
  });

  return {
    reference: DEMO_TRIP_REFERENCE,
    leg: "outbound",
    status: "confirmed",
    passengerName: "Claire Bennett",
    pickupSign: "MS. CLAIRE BENNETT",
    pickup,
    dropoff,
    pickupDate,
    pickupTime,
    passengers: 2,
    luggage: 3,
    vehicle: "Executive MPV · Toyota Alphard",
    serviceType: "transfer",
    bookedHours: null,
    routeDurationSeconds: 3300,
    meetingPoint: meetingGuide.instructions,
    tripPinDisplay: "4829",
    flight,
    driver: {
      name: "Somchai Rattanakul",
      phone: "+66 81 902 4418",
      vehicle: "Toyota Alphard Executive Lounge",
      vehicleType: "VIP Van / Executive MPV",
      vehicleColor: "Pearl White",
      carPlate: "กข 8842 กรุงเทพมหานคร",
      completedTrips: 412,
      rating: 4.9,
      spokenLanguages: ["Thai (Native)", "English (Conversational)"],
      safetyVetted: true,
      assignedAt: "2026-12-15T05:10:00.000Z",
    },
    meetingGuide,
    expressSla,
    emergencyWhatsApp: WHATSAPP,
    emergencyWhatsAppUrl: WHATSAPP_URL,
    supportEmail: SUPPORT_EMAIL,
    isDemo: true,
  };
}

export function getDemoChatMessages(): TripChatMessage[] {
  return [
    {
      id: "demo-msg-1",
      bookingReference: DEMO_TRIP_REFERENCE,
      senderRole: "driver",
      originalLang: "th",
      originalText: "สวัสดีครับ ผมสมชาย ติดตามเที่ยวบิน TG911 อยู่ครับ รออยู่ที่ประตู 3 ชั้น 2 ครับ",
      translatedLang: "en",
      translatedText: "Hello! I'm Somchai, tracking flight TG911 live. I'm waiting for you at Level 2, Exit Gate 3.",
      createdAt: "2026-12-15T07:10:00.000Z",
    },
    {
      id: "demo-msg-2",
      bookingReference: DEMO_TRIP_REFERENCE,
      senderRole: "customer",
      originalLang: "en",
      originalText: "Just landed",
      translatedLang: "th",
      translatedText: "เครื่องเพิ่งลงจอดครับ/ค่ะ กำลังเดินออกจากเครื่อง",
      createdAt: "2026-12-15T07:43:00.000Z",
    },
  ];
}

const PRIVATE_OR_LOCAL_HOST =
  /^(localhost|0\.0\.0\.0|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|\[?::1\]?$|\[?fe80:|\[?f[cd][0-9a-f]{2}:)/i;

/** Ensures a Web Push endpoint is a public HTTPS URL (blocks HTTP and SSRF to private hosts). */
export function isSafePushEndpoint(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    if (!parsed.hostname || parsed.username || parsed.password) return false;
    if (PRIVATE_OR_LOCAL_HOST.test(parsed.hostname)) return false;
    if (!parsed.hostname.includes(".")) return false;
    return true;
  } catch {
    return false;
  }
}

const BASE64URL_KEY_PATTERN = /^[A-Za-z0-9+/=_-]+$/u;

export const PushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url("Push endpoint must be a valid URL.")
    .max(2048, "Push endpoint is too long.")
    .refine(isSafePushEndpoint, "Push endpoint must be a public HTTPS URL."),
  keys: z.object({
    p256dh: z
      .string()
      .trim()
      .min(20, "Invalid p256dh key.")
      .max(256, "Invalid p256dh key.")
      .regex(BASE64URL_KEY_PATTERN, "Invalid p256dh encoding."),
    auth: z
      .string()
      .trim()
      .min(10, "Invalid auth key.")
      .max(128, "Invalid auth key.")
      .regex(BASE64URL_KEY_PATTERN, "Invalid auth encoding."),
  }),
});

export const PushUnsubscribeSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .url("Push endpoint must be a valid URL.")
    .max(2048)
    .refine(isSafePushEndpoint, "Push endpoint must be a public HTTPS URL."),
});

