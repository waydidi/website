// /add_trip check-first summary (owner's design, 2026-11-16): the AI reads staff's free text, the bot looks the pickup and
// drop-off up on Google Maps, picks the car by the number of people, orders the places nearest-first (moving a place
// whose opening hours do not fit) and posts this summary. Nothing is built until a team member taps สร้างทริป; anything
// missing or unsure is asked first and the button only appears when nothing is. Pure, so it is unit tested directly.

import type { BestTime, HoursMove } from "@/lib/trip-plan";
import type { VehicleId } from "@/lib/vehicles";
import { VEHICLES } from "@/lib/vehicles";

/** `noMaps`: Google Maps is not set up (no GOOGLE_MAPS_SERVER_KEY), so the place is kept as typed, without a map location. */
export type Located = { text: string; found: true; name: string; address: string; lat: number; lng: number } | { text: string; found: false; noMaps?: true };
export type PlaceAutofill = {
  openTime: string | null;
  closeTime: string | null;
  closedDays: number[];
  category?: string | null;
  area?: string | null;
  address?: string | null;
  googlePlaceId?: string | null;
  bestTime?: string | null;
  vibes?: string[];
  shortLine?: string | null;
  filledFields?: ("location" | "hours" | "area" | "address" | "category" | "details")[];
};
export type DraftPlace = {
  stopId: string; name: string; attractionId: string | null; lat: number | null; lng: number | null; durationMin: number;
  priority: "must" | "nice"; note?: string; day?: number;
  /** AI-inferred timing/category hints kept on the draft for ordering even when the Attraction needs no Google enrichment. */
  aiBestTime?: BestTime | null;
  aiCategory?: string | null;
  /** Not in Admin → Attractions: found on Google Maps and added only when the trip is built. */
  fromGoogle?: PlaceAutofill;
  /** Existing Attraction whose missing location/hours/details were auto-filled from Google Maps (+ AI hints) and will be updated when the trip is built. */
  enriched?: PlaceAutofill;
  /** Not in Attractions and Google Maps could not find it. */
  notFound?: boolean;
  /** With notFound: Google Maps is not set up, so only places in Admin → Attractions can be used. */
  notInList?: boolean;
};
export type StopTime = { stopId: string; arrival: string; end: string };
export type TripDraftState = {
  title: string; area: string; language: "en" | "th" | "zh"; notes: string | null;
  tripDate: string | null; startTime: string | null; hours: number; hoursGiven: boolean;
  adults: number; children: number; peopleGiven: boolean; bags: number;
  pickup: Located | null; dropoff: Located | null;
  car: { ok: true; vehicle: VehicleId; named: boolean } | { ok: false; vehicle: VehicleId | null };
  price: number | null; priceAmbiguous: number[]; rate: number | null;
  places: DraftPlace[]; times: StopTime[]; endAt: string | null; moved: HoursMove[]; warnings: string[];
  unsure: string[]; farApart: string | null;
  /** TRIP_MULTIDAY=1 and the trip needs several days: the days are split when it is built. */
  multiday: { days: number | null } | null;
  /** Places the customer named none of ("suggest some temples"): the bot never picks places itself. */
  suggested: boolean;
};

export const MISSING_LABEL_TH: Record<string, string> = {
  date: "วันที่ (เช่น 20/12/2026)", people: "จำนวนคน (เช่น 4 people)", startTime: "เวลารับ (เช่น pickup 9:00)",
  pickup: "จุดรับ (ชื่อโรงแรมหรือสถานที่)", places: "สถานที่ที่จะไป", price: "ราคา (ไม่มีเรทรายชั่วโมงของพื้นที่นี้ ใส่ เช่น THB 3,500)",
};

/** What must be answered before the trip can be built, in the order staff are asked. */
export function tripDraftMissing(s: TripDraftState): string[] {
  return [
    ...(s.tripDate ? [] : ["date"]), ...(s.peopleGiven ? [] : ["people"]), ...(s.startTime ? [] : ["startTime"]),
    ...(s.pickup ? [] : ["pickup"]), ...(s.places.length ? [] : ["places"]),
    ...(s.price == null && s.rate == null && !s.multiday && s.car.ok && s.places.length ? ["price"] : []),
  ];
}

/** Problems that also hold the button back (each says what to reply). */
export function tripDraftProblems(s: TripDraftState): string[] {
  const out: string[] = [];
  if (s.suggested) out.push("ใส่ชื่อสถานที่ที่จะไป (บอทไม่เลือกสถานที่ให้เอง)");
  if (s.pickup && !s.pickup.found && !s.pickup.noMaps) out.push(`ไม่พบจุดรับ “${s.pickup.text}” ใน Google Maps: ตอบกลับด้วยชื่อที่ชัดขึ้น เช่น ชื่อโรงแรมเต็มและหาด/อำเภอ`);
  if (s.dropoff && !s.dropoff.found && !s.dropoff.noMaps) out.push(`ไม่พบจุดส่ง “${s.dropoff.text}” ใน Google Maps: ตอบกลับด้วยชื่อที่ชัดขึ้น`);
  for (const p of s.places.filter((x) => x.notFound)) out.push(p.notInList
    ? `“${p.name}” ไม่มีในรายการสถานที่ (ยังไม่ได้ตั้งค่า Google Maps จึงใช้ได้เฉพาะสถานที่ในรายการ): ตอบกลับด้วยชื่อตามรายการ หรือ “ไม่เอา ${p.name}” เพิ่มสถานที่ได้ด้วย /add_attraction`
    : `ไม่พบ “${p.name}” ใน Google Maps: ตอบกลับด้วยชื่อที่ถูกต้อง หรือ “ไม่เอา ${p.name}”`);
  if (!s.car.ok) {
    const people = s.adults + s.children;
    out.push(s.car.vehicle ? `${VEHICLES[s.car.vehicle].name} นั่งได้ ${VEHICLES[s.car.vehicle].passengers} คน ไม่พอสำหรับ ${people} คน: เปลี่ยนรถหรือแก้จำนวนคน`
      : `${people} คนเกินรถตู้ (นั่งได้ ${VEHICLES.premium_minivan.passengers} คน): แยกเป็นหลายคันใน Admin หรือแก้จำนวนคน`);
  }
  if (s.priceAmbiguous.length) out.push(`พบหลายราคา (${s.priceAmbiguous.map((n) => `THB ${n.toLocaleString("en-US")}`).join(", ")}): ตอบกลับด้วยราคาเดียว เช่น ราคา THB 3,500`);
  if (s.farApart) out.push(s.farApart);
  return [...out, ...s.unsure];
}

export const tripDraftReady = (s: TripDraftState) => !tripDraftMissing(s).length && !tripDraftProblems(s).length;

const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const thb = (n: number) => `THB ${n.toLocaleString("en-US")}`;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const formatTripDate = (d: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return esc(d);
  const dt = new Date(`${d}T12:00:00Z`);
  return Number.isNaN(dt.getTime()) ? esc(d) : `${WEEKDAYS[dt.getUTCDay()]}, ${m[3]}/${m[2]}/${m[1]}`;
};
const placeName = (l: Located) => (
  l.found ? esc(l.name)
    : l.noMaps ? `${esc(l.text)} (no map coordinates yet)`
      : `${esc(l.text)} ⚠️ not found on Google Maps`
);
const passengerCount = (adults: number, children: number) => {
  const adultText = `${adults} ${adults === 1 ? "adult" : "adults"}`;
  return children > 0 ? `${adultText}, ${children} ${children === 1 ? "child" : "children"}` : adultText;
};

/** The check-first summary staff verify before creating the trip (English template, HTML). */
export function tripDraftSummary(s: TripDraftState): string {
  const missing = tripDraftMissing(s), problems = tripDraftProblems(s);
  const marker = (p: DraftPlace) => (p.fromGoogle ? " ➕" : p.enriched ? " 📍" : "");
  const origin = s.pickup ? placeName(s.pickup) : "❓";
  const destination = s.dropoff ? placeName(s.dropoff) : s.pickup ? placeName(s.pickup) : "❓";
  const price = s.price != null ? thb(s.price)
    : s.rate != null ? thb(s.rate)
      : s.multiday ? "Calculated per day"
        : "❓";

  const lines = [
    "❗️<b>New trip requested</b>",
    "",
    `Date: ${s.tripDate ? formatTripDate(s.tripDate) : "❓"}`,
    `Time: ${s.startTime ? esc(s.startTime) : "❓"}`,
    `No. of passenger: ${s.peopleGiven ? passengerCount(s.adults, s.children) : "❓"}`,
    `Origin: ${origin}`,
    "📍Attraction list",
    ...(s.places.length ? s.places.map((p, i) => `${i + 1}) ${esc(p.name)}${marker(p)}`) : ["❓"]),
    `Destination: ${destination}`,
    `Price: ${price}`,
  ];

  const notes: string[] = [];
  if (s.places.some((p) => p.fromGoogle)) notes.push("➕ New place(s) will be added from Google Maps when the trip is created");
  if (s.places.some((p) => p.enriched)) notes.push("📍 Missing coordinates/details auto-filled from Google Maps (will update Attractions when created)");
  if (s.multiday) notes.push(`🗓 Multi-day trip (${s.multiday.days ?? "multiple"} days — split automatically when created)`);
  for (const m of s.moved) notes.push(`↪️ Moved ${esc(m.name)} (${m.reason === "closed_by_then" ? "would arrive after closing" : "would arrive too early before opening"})`);
  if (s.warnings.length) notes.push("⚠️ <b>Check first:</b>", ...s.warnings.map((w) => `• ${esc(w)}`));
  if (notes.length) lines.push("", ...notes);

  if (missing.length || problems.length) {
    lines.push("");
    if (missing.length) lines.push(`❓ <b>Missing:</b> ${missing.map((k) => esc(MISSING_LABEL_TH[k] ?? k)).join(", ")}`);
    for (const p of problems) lines.push(`❓ ${esc(p)}`);
    lines.push("Reply to this message to add or edit details.");
  }

  return lines.join("\n");
}

/**
 * Where the code reader and the AI disagree, staff are asked rather than one being trusted: the date and the number of
 * people are read by both. `typed` is null when the code could not read the text.
 */
export function crossCheck(ai: { tripDate: string | null; people: number; peopleGiven: boolean }, typed: { tripDate: string | null; people: number } | null): string[] {
  if (!typed) return [];
  const out: string[] = [];
  if (typed.tripDate && ai.tripDate && typed.tripDate !== ai.tripDate) out.push(`ไม่แน่ใจวันที่: ${typed.tripDate} หรือ ${ai.tripDate}? ตอบกลับด้วยวันที่ที่ถูก`);
  if (typed.people && ai.peopleGiven && typed.people !== ai.people) out.push(`ไม่แน่ใจจำนวนคน: ${typed.people} หรือ ${ai.people} คน? ตอบกลับด้วยจำนวนที่ถูก`);
  return out;
}

/** The price staff typed, newest message first: a later "THB 3,500" replaces an earlier price instead of making two. */
export function latestPrice(lines: string[], read: (text: string) => { ok: true; thb: number } | { ok: false; reason: "missing" | "ambiguous"; amounts: number[] }): { price: number | null; ambiguous: number[] } {
  for (const line of [...lines].reverse()) {
    const r = read(line);
    if (r.ok) return { price: r.thb, ambiguous: [] };
    if (r.reason === "ambiguous") return { price: null, ambiguous: r.amounts };
  }
  return { price: null, ambiguous: [] };
}

export const isCancelTrip = (text: string) => /^(?:cancel|stop|ยกเลิก|ไม่เอาแล้ว)$/iu.test(text.trim());
export const MAX_TRIP_LINE = 2000;
export const TRIP_DRAFT_HOURS = 48;
