// Authoritative Waydidi business facts synced directly from Single Source of Truth modules.
// Zero hardcoded duplicate prices or policy numbers: every figure updates automatically with code.

import {
  CHILD_SEAT_THB,
  EXCHANGE_STOP_THB,
  FERRY_HOTEL_THB,
  RETURN_BUNDLE_DISCOUNT_PCT,
  THAI_ESIM_THB,
  VIP_BUGGY_ADDON_THB,
  VIP_BUGGY_MAX_PAX_PER_CART,
  VIP_FAST_TRACK_THB,
} from "@/lib/addons";
import { SUPPORT_EMAIL, WHATSAPP } from "@/lib/contact";
import {
  APPROVED_HOURLY_PAIRS,
  CITY_TO_CITY_MAX_KM,
  CITY_TO_CITY_MIN_HOURS,
  HOURLY_MAX_HOURS,
  HOURLY_MIN_HOURS,
  HOURLY_RATES,
  HOURLY_VEHICLES,
} from "@/lib/hourly-policy";
import { LOYALTY_CAP, LOYALTY_EVERY, LOYALTY_PERCENT } from "@/lib/loyalty-rules";
import { TIERS } from "@/lib/member-tier-rules";
import { FRIEND_DISCOUNT, MAX_REWARDS_PER_YEAR, MIN_FARE, REFERRER_REWARD } from "@/lib/referrals";
import { FULL_REFUND_HOURS, PARTIAL_REFUND_HOURS, PARTIAL_REFUND_PERCENT } from "@/lib/refund-policy";
import { CLIENT_VEHICLE_CAPACITY } from "@/lib/vehicle-catalog";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";
import { AIRPORT_FREE_WAIT_MINUTES, STANDARD_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

export type LiveFactKind = "rule" | "place" | "tip" | "faq";

export type LiveFactNote = {
  id: string;
  title: string;
  kind: LiveFactKind;
  city: string | null;
  body: string;
  keywords: readonly string[];
};

export type PublicLiveFact = Pick<LiveFactNote, "id" | "title" | "kind" | "city" | "body">;

const thb = (n: number) => `THB ${n.toLocaleString("en-US")}`;

const VEHICLE_EXAMPLES: Record<VehicleId, string> = {
  economy_sedan: "Toyota Altis / Corolla or similar 4-door sedan",
  comfort_sedan: "Toyota Camry or similar executive sedan",
  comfort_bmw: "BMW sedan or similar",
  comfort_suv: "Toyota Fortuner / Innova or similar spacious SUV",
  premium_minivan: "Toyota Commuter or similar 10-seater van",
  luxury_minivan: "Toyota Alphard VIP luxury van",
};

function buildFleetLines(): string {
  return (Object.keys(VEHICLES) as VehicleId[])
    .map((id) => {
      const v = VEHICLES[id];
      const cap = CLIENT_VEHICLE_CAPACITY[id];
      const pax = cap?.passengers ?? v.passengers;
      const bags = cap?.bags ?? v.bags;
      return `- ${v.name} (${VEHICLE_EXAMPLES[id]}): up to ${pax} passengers, ${bags} checked suitcases + ${bags} carry-ons.`;
    })
    .join("\n");
}

function buildHourlyRatesLine(): string {
  return HOURLY_VEHICLES.map((id) => `${VEHICLES[id].name}: ${thb(HOURLY_RATES[id])}/hr`).join("; ");
}

function buildTierLines(): string {
  return TIERS.map((t) => {
    const req = t.rides === 0 ? "starts on signup" : `${t.rides} rides or ${thb(t.spend)}/12mo`;
    return `${t.name} (${req}): ${t.perks.join(", ")}`;
  }).join("; ");
}

export function getLiveWaydidiFacts(): LiveFactNote[] {
  return [
    {
      id: "live-addons",
      title: "Waydidi Add-ons & Travel Extras",
      kind: "rule",
      city: null,
      body: [
        `Child / baby seat: ${thb(CHILD_SEAT_THB)} per seat per booking (please share child's age/weight so we fit the right seat; Diamond and Platinum members get 1 free child seat per booking).`,
        `Currency exchange stop: ${thb(EXCHANGE_STOP_THB)} per booking for a quick stop at a city exchange booth on the way (free for Platinum members).`,
        `Ferry & hotel transfer (Koh Kood, Koh Mak): ${thb(FERRY_HOTEL_THB)} per passenger.`,
        `VIP Immigration Fast-Track (BKK Suvarnabhumi & HKT Phuket, arrival or departure): ${thb(VIP_FAST_TRACK_THB)} per passenger. Optional electric terminal buggy at BKK only: ${thb(VIP_BUGGY_ADDON_THB)} per cart (up to ${VIP_BUGGY_MAX_PAX_PER_CART} passengers per cart).`,
        `Thai 5G eSIM (8-day unlimited data, instant QR delivery): ${thb(THAI_ESIM_THB)} per eSIM.`,
        `Return-transfer bundle discount: ${RETURN_BUNDLE_DISCOUNT_PCT}% off when booking a return transfer bundle.`,
      ].join("\n"),
      keywords: [
        "addon", "addons", "add-on", "add-ons", "extra", "extras",
        "child seat", "baby seat", "car seat", "booster", "infant",
        "คาร์ซีท", "ที่นั่งเด็ก", "เบาะเด็ก", "儿童安全座椅", "儿童座椅", "婴儿座椅",
        "exchange", "currency exchange", "superrich", "money exchange",
        "แลกเงิน", "แวะแลกเงิน", "换汇", "换钱",
        "fast track", "fast-track", "immigration", "buggy", "ฟาสต์แทร็ก", "快速通道",
        "esim", "sim", "sim card", "ซิม",
        "ferry", "koh kood", "koh mak", "เรือ", "เกาะกูด", "เกาะหมาก",
        "return discount", "return bundle",
      ],
    },
    {
      id: "live-refund-waiting",
      title: "Cancellation, Refund & Free Waiting Policy",
      kind: "rule",
      city: null,
      body: [
        `General cancellation policy (Thailand time, notice before scheduled pickup): more than ${FULL_REFUND_HOURS} hours = 100% full refund; ${PARTIAL_REFUND_HOURS} to ${FULL_REFUND_HOURS} hours = ${PARTIAL_REFUND_PERCENT}% refund; less than ${PARTIAL_REFUND_HOURS} hours or no-show = non-refundable (0%). If Waydidi cannot provide the service, customers always receive a 100% refund.`,
        `Free waiting time: ${AIRPORT_FREE_WAIT_MINUTES} minutes free waiting for airport pickups counted from the flight's actual landing time (we track flights automatically, so flight delays do not cost extra); ${STANDARD_FREE_WAIT_MINUTES} minutes free waiting for hotel, condo, or city pickups.`,
        `Self-service reschedule: customers can update pickup time or details up to 3 days before pickup from their booking manage link (or contact our team for urgent changes).`,
      ].join("\n"),
      keywords: [
        "cancel", "cancellation", "refund", "no-show", "reschedule", "change booking",
        "ยกเลิก", "คืนเงิน", "เลื่อน",
        "wait", "waiting", "delay", "delayed", "flight delay", "late flight",
        "รอฟรี", "เวลารอ", "เครื่องดีเลย์", "ไฟลท์ดีเลย์",
        "退款", "取消", "改期", "延误", "航班延误", "等候", "免费等待",
      ],
    },
    {
      id: "live-fleet-luggage",
      title: "Fleet Classes, Vehicle Models & Luggage Capacity",
      kind: "rule",
      city: null,
      body: [
        "Waydidi private fleet capacities (1 bag = 1 checked suitcase plus 1 carry-on):",
        buildFleetLines(),
        "Oversized or special items (golf bags, strollers, surfboards, wheelchairs, bike boxes): please mention them in advance so we confirm trunk fit and assign a safe vehicle class. All vehicles are private, air-conditioned, and never shared with other passengers.",
      ].join("\n"),
      keywords: [
        "car", "cars", "vehicle", "vehicles", "fleet", "van", "minivan", "suv", "sedan",
        "alphard", "commuter", "camry", "fortuner", "altis", "bmw",
        "luggage", "suitcase", "suitcases", "bag", "bags", "baggage", "carry-on",
        "golf", "stroller", "surfboard", "wheelchair", "oversized",
        "รถตู้", "รถเก๋ง", "อัลพาร์ด", "กระเป๋า", "กระเป๋าเดินทาง", "ถุงกอล์ฟ", "รถเข็น",
        "行李", "车型", "保姆车", "商务车", "婴儿车", "高尔夫",
      ],
    },
    {
      id: "live-hourly-daytrip",
      title: "Hourly Driver & Day-Trip Rules",
      kind: "rule",
      city: null,
      body: [
        `In-city hourly car with driver: ${HOURLY_MIN_HOURS} to ${HOURLY_MAX_HOURS} hours per booking.`,
        `City-to-city hourly charter: minimum ${CITY_TO_CITY_MIN_HOURS} hours, up to ${CITY_TO_CITY_MAX_KM} km one-way on approved pairs (${APPROVED_HOURLY_PAIRS.map((p) => p.name).join(", ")}). Longer intercity routes are priced as private transfers.`,
        `Standard hourly rates: ${buildHourlyRatesLine()}.`,
        "Overtime policy: 15-minute grace period included; after 15 minutes, each started hour is charged at the vehicle's hourly rate. Quotes include private car, driver, and local service; fuel/toll notes are shown clearly in each quote.",
      ].join("\n"),
      keywords: [
        "hourly", "by the hour", "charter", "overtime", "grace period", "day trip", "day-trip", "multi-stop",
        "เหมาชั่วโมง", "รายชั่วโมง", "เช่าพร้อมคนขับ", "ล่วงเวลา", "หลายจุด",
        "包车", "按小时", "超时", "一日游",
      ],
    },
    {
      id: "live-airport-meet-greet",
      title: "Airport Meet & Greet Playbook",
      kind: "tip",
      city: null,
      body: [
        `Supported major Thailand airports: Suvarnabhumi (BKK), Don Mueang (DMK), Phuket (HKT), Chiang Mai (CNX), Krabi (KBV), and Koh Samui (USM).`,
        `Arrival procedure: your driver tracks your flight and meets you at the confirmed arrival meeting area holding a Waydidi name sign. ${AIRPORT_FREE_WAIT_MINUTES} minutes of free waiting starts from actual landing time.`,
        `If you cannot spot your driver: please stay at the confirmed meeting point and message Waydidi on WhatsApp (${WHATSAPP}) or email ${SUPPORT_EMAIL} with your booking reference so our team connects you immediately.`,
        `Popular airport arrival upgrades: Currency exchange stop (${thb(EXCHANGE_STOP_THB)}), BKK/HKT VIP Immigration Fast-Track (${thb(VIP_FAST_TRACK_THB)}/pax), and 8-day 5G Thai eSIM (${thb(THAI_ESIM_THB)}).`,
      ].join("\n"),
      keywords: [
        "airport", "meet and greet", "meet & greet", "meeting point", "arrival", "name sign", "placard",
        "bkk", "dmk", "hkt", "cnx", "kbv", "usm", "suvarnabhumi", "don mueang", "don muang",
        "สุวรรณภูมิ", "ดอนเมือง", "สนามบิน", "จุดนัดพบ", "ป้ายชื่อ", "รับสนามบิน",
        "接机", "举牌", "机场", "汇合点",
      ],
    },
    {
      id: "live-why-waydidi-perks-b2b",
      title: "Why Waydidi, Payment, Member Perks & Partner/B2B Guide",
      kind: "faq",
      city: null,
      body: [
        "Why Waydidi vs Grab or meter taxi: fixed all-in per-car price (fuel, expressway tolls, vetted licensed driver, live flight tracking, guaranteed luggage fit, no surge pricing, and 24/7 human support).",
        "Payment & receipts: pay online by card/PromptPay or cash to driver (where available). Download PDF receipts and request Thai corporate/VAT tax invoices anytime from /account/receipts.",
        `Member tiers (auto-applied to signed-in bookings): ${buildTierLines()}.`,
        `Loyalty reward: every ${LOYALTY_EVERY}th completed ride earns ${LOYALTY_PERCENT}% off (up to ${thb(LOYALTY_CAP)}).`,
        `Friend referrals: share your invite code so friends get ${thb(FRIEND_DISCOUNT)} off their first ride (min fare ${thb(MIN_FARE)}), and you receive a ${thb(REFERRER_REWARD)} thank-you coupon after they complete it (up to ${MAX_REWARDS_PER_YEAR}/year).`,
        `Corporate, travel agencies & B2B partners: sign up at /partners for partner rates, multi-van event coordination, and corporate VAT billing, or contact ${SUPPORT_EMAIL} / WhatsApp ${WHATSAPP}.`,
      ].join("\n"),
      keywords: [
        "grab", "bolt", "taxi", "meter", "expensive", "worth", "why waydidi", "toll", "tolls", "fuel", "tip", "tips",
        "payment", "cash", "card", "promptpay", "receipt", "invoice", "tax", "vat",
        "member", "membership", "tier", "bronze", "gold", "diamond", "platinum",
        "loyalty", "discount", "promo", "referral", "invite", "friend",
        "partner", "partners", "agency", "agencies", "b2b", "corporate",
        "แกร็บ", "แท็กซี่", "จ่ายเงิน", "เงินสด", "บัตรเครดิต", "ใบเสร็จ", "ใบกำกับภาษี",
        "สมาชิก", "ส่วนลด", "แนะนำเพื่อน", "พาร์ทเนอร์", "เอเจนซี่", "องค์กร",
        "发票", "收据", "现金", "刷卡", "会员", "折扣", "优惠", "合作", "企业",
      ],
    },
  ];
}

export const LIVE_WAYDIDI_FACTS: readonly LiveFactNote[] = getLiveWaydidiFacts();

export function listPublicLiveFacts(): PublicLiveFact[] {
  return LIVE_WAYDIDI_FACTS.map(({ id, title, kind, city, body }) => ({ id, title, kind, city, body }));
}

const STOP = new Set([
  "the", "and", "for", "to", "in", "of", "a", "an", "is", "are", "do", "does", "you",
  "have", "what", "how", "much", "near", "with", "at", "on", "can", "i", "we", "my",
  "our", "any", "there", "me", "your", "from", "about", "this", "that", "it", "be",
]);

const HAS_NON_ASCII = /[^ -]/;

function extractAsciiTokens(query: string): string[] {
  return [...new Set(
    query
      .toLowerCase()
      .split(/[s,.;:!?/()"']+/)
      .map((w) => w.replace(/^-+|-+$/g, ""))
      .filter((w) => w.length >= 2 && !STOP.has(w) && !HAS_NON_ASCII.test(w)),
  )];
}

/**
 * Pure multilingual matcher across LIVE_WAYDIDI_FACTS.
 * Handles English word/prefix matches as well as unspaced Thai and Chinese substring matches.
 */
export function searchLiveFacts(query: string, city?: string | null, limit = 4): LiveFactNote[] {
  const q = query.trim().toLowerCase();
  if (!q || limit <= 0) return [];
  const cityNorm = city?.trim().toLowerCase() || null;
  const asciiTokens = extractAsciiTokens(q);

  const scored: { fact: LiveFactNote; score: number }[] = [];
  for (const fact of LIVE_WAYDIDI_FACTS) {
    if (cityNorm && fact.city && fact.city.toLowerCase() !== cityNorm) continue;

    let score = 0;
    for (const rawKw of fact.keywords) {
      const kw = rawKw.toLowerCase();
      if (HAS_NON_ASCII.test(kw)) {
        if (q.includes(kw)) score += 5;
      } else if (kw.includes(" ") || kw.includes("-") || kw.includes("&")) {
        if (q.includes(kw)) score += 5;
      } else if (asciiTokens.includes(kw)) {
        score += 4;
      } else if (
        kw.length >= 4 &&
        asciiTokens.some((t) => t.length >= 4 && (t.startsWith(kw) || kw.startsWith(t)))
      ) {
        score += 2;
      }
    }

    const titleLower = fact.title.toLowerCase();
    const bodyLower = fact.body.toLowerCase();
    for (const token of asciiTokens) {
      if (token.length < 3) continue;
      if (titleLower.includes(token)) score += 3;
      else if (bodyLower.includes(token)) score += 1;
    }

    if (score > 0) scored.push({ fact, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.fact);
}
