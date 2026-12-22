import type { Car } from "@/lib/cee/quotes";
import type { Point } from "@/lib/geo";
import type { Route } from "@/lib/post-helper-rules";
import { loadPublishedPricingSnapshot, matchPublishedArea, pricesForArea } from "@/lib/pricing";
import { SITE_URL } from "@/lib/site";
import {
  TRANSFER_ROUTES,
  quoteTransferRoute,
  transferBookingUrl,
  type TransferRoute,
} from "@/lib/transfer-routes";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";

// Facebook Leads Price Board: matches travel-group posts onto Waydidi's canonical TRANSFER_ROUTES in both directions
// and prices them strictly against live published D1 rules (zero Google API calls, zero hardcoded fallback fares).

type PlaceAlias = {
  slug: string;
  pattern: RegExp;
};

// Ordered most-specific first so compound airport / pier names consume their full span and never trigger an
// ambiguous city match (e.g. "Suvarnabhumi Airport Bangkok" resolves once to bkk-airport, not bkk-airport + bangkok).
const PLACE_ALIASES: PlaceAlias[] = [
  {
    slug: "bkk-airport",
    pattern:
      /\b(?:suvarnabhumi(?:\s+international)?(?:\s+airport)?(?:\s*\(bkk\))?(?:\s*,?\s*bangkok)?|bangkok\s+suvarnabhumi(?:\s+airport)?|bangkok\s+airport(?:\s*\(bkk\))?|bkk\s+airport|bkk)\b|สุวรรณภูมิ/gi,
  },
  {
    slug: "dmk-airport",
    pattern:
      /\b(?:don\s*mue?ang(?:\s+international)?(?:\s+airport)?(?:\s*\(dmk\))?(?:\s*,?\s*bangkok)?|bangkok\s+don\s*mue?ang(?:\s+airport)?|dmk\s+airport|dmk)\b|ดอนเมือง/gi,
  },
  {
    slug: "phuket-airport",
    pattern:
      /\b(?:phuket(?:\s+international)?\s+airport(?:\s*\(hkt\))?|hkt\s+airport|hkt)\b|สนามบินภูเก็ต/gi,
  },
  {
    slug: "krabi-airport",
    pattern:
      /\b(?:krabi(?:\s+international)?\s+airport(?:\s*\(kbv\))?|kbv\s+airport|kbv)\b|สนามบินกระบี่/gi,
  },
  {
    slug: "chiang-mai-airport",
    pattern:
      /\b(?:chiang\s*mai(?:\s+international)?\s+airport(?:\s*\(cnx\))?|cnx\s+airport|cnx)\b|สนามบินเชียงใหม่/gi,
  },
  {
    slug: "u-tapao-airport",
    pattern:
      /\b(?:u[- ]?tapao(?:\s+(?:rayong|pattaya|international))?(?:\s+airport)?(?:\s*\(utp\))?|utp\s+airport|utp)\b|อู่ตะเภา/gi,
  },
  {
    slug: "koh-chang-ferry-pier",
    pattern:
      /\b(?:ao\s*thammachat(?:\s+(?:ferry\s+)?pier)?|koh\s*chang(?:\s+(?:ferry\s+)?pier)?|ko\s*chang)\b|เกาะช้าง|อ่าวธรรมชาติ/gi,
  },
  {
    slug: "laem-sok-pier",
    pattern:
      /\b(?:laem\s*sok(?:\s+(?:ferry\s+)?pier)?|koh\s*kood(?:\s+(?:ferry\s+)?pier)?|ko\s*kood|koh\s*kut)\b|แหลมศอก|เกาะกูด/gi,
  },
  {
    slug: "ban-phe-pier",
    pattern:
      /\b(?:ban\s*phe(?:\s+(?:ferry\s+)?pier)?|koh\s*samet(?:\s+pier)?|ko\s*samet)\b|บ้านเพ|เกาะเสม็ด/gi,
  },
  {
    slug: "laem-chabang",
    pattern: /\b(?:laem\s*chabang(?:\s+(?:cruise\s+)?(?:port|terminal))?)\b|แหลมฉบัง/gi,
  },
  {
    slug: "ao-nang",
    pattern: /\b(?:ao\s*nang(?:\s+beach)?(?:\s*,?\s*krabi)?)\b|อ่าวนาง/gi,
  },
  {
    slug: "khao-lak",
    pattern: /\b(?:khao\s*lak|khaolak)\b|เขาหลัก/gi,
  },
  {
    slug: "khao-yai",
    pattern: /\b(?:khao\s*yai(?:\s+national\s+park)?|pak\s*chong)\b|เขาใหญ่|ปากช่อง/gi,
  },
  {
    slug: "hua-hin",
    pattern: /\b(?:hua\s*hin|huahin)\b|หัวหิน/gi,
  },
  {
    slug: "sai-yok",
    pattern: /\b(?:sai\s*yok)\b|ไทรโยค/gi,
  },
  {
    slug: "chiang-rai",
    pattern: /\b(?:chiang\s*rai)\b|เชียงราย/gi,
  },
  {
    slug: "chiang-mai",
    pattern: /\b(?:chiang\s*mai)\b|เชียงใหม่/gi,
  },
  {
    slug: "kanchanaburi",
    pattern: /\b(?:kanchanaburi)\b|กาญจนบุรี/gi,
  },
  {
    slug: "ayutthaya",
    pattern: /\b(?:ayutthaya)\b|อยุธยา/gi,
  },
  {
    slug: "sukhothai",
    pattern: /\b(?:sukhothai)\b|สุโขทัย/gi,
  },
  {
    slug: "chonburi",
    pattern: /\b(?:chon\s*buri|bang\s*saen|bangsaen)\b|ชลบุรี|บางแสน/gi,
  },
  {
    slug: "pattaya",
    pattern: /\b(?:pattaya|jomtien)\b|พัทยา|จอมเทียน/gi,
  },
  {
    slug: "patong",
    pattern: /\b(?:patong(?:\s+beach)?)\b|ป่าตอง/gi,
  },
  {
    slug: "kata",
    pattern: /\b(?:kata(?:\s+noi|\s+yai)?(?:\s+beach)?)\b|กะตะ/gi,
  },
  {
    slug: "rayong",
    pattern: /\b(?:rayong)\b|ระยอง/gi,
  },
  {
    slug: "krabi",
    pattern: /\b(?:krabi(?:\s+town)?)\b|กระบี่/gi,
  },
  {
    slug: "pai",
    pattern: /\b(?:pai)\b|ปาย/gi,
  },
  {
    slug: "bangkok",
    pattern: /\b(?:bangkok(?:\s+city(?:\s+centre|\s+center)?)?|sukhumvit|silom|sathorn|siam|asok|pratunam|khaosan|khao\s*san)\b|กรุงเทพ(?:มหานคร)?/gi,
  },
];

type SpanMatch = { slug: string; start: number; end: number };

function findPlaceOccurrences(text: string): SpanMatch[] {
  const spans: SpanMatch[] = [];
  const overlaps = (start: number, end: number) =>
    spans.some((s) => start < s.end && end > s.start);

  for (const { slug, pattern } of PLACE_ALIASES) {
    pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = pattern.exec(text)) !== null) {
      const start = m.index;
      const end = m.index + m[0].length;
      if (!overlaps(start, end)) {
        spans.push({ slug, start, end });
      }
    }
  }
  return spans.sort((a, b) => a.start - b.start);
}

/** Resolves a single pickup/dropoff place label to a canonical TransferPlace slug, or null if unmatched. */
export function resolvePlaceSlug(raw: string): string | null {
  const occurrences = findPlaceOccurrences(raw.trim());
  return occurrences.length > 0 ? occurrences[0].slug : null;
}

function lookupTransferRoute(fromSlug: string, toSlug: string): TransferRoute | null {
  if (!fromSlug || !toSlug || fromSlug === toSlug) return null;
  const exact = TRANSFER_ROUTES.find((r) => r.from.slug === fromSlug && r.to.slug === toSlug);
  if (exact) return exact;
  // CNX alias fallback: chiang-mai-airport <-> bangkok maps to chiang-mai <-> bangkok when only city route exists.
  const fromAlt = fromSlug === "chiang-mai-airport" ? "chiang-mai" : fromSlug;
  const toAlt = toSlug === "chiang-mai-airport" ? "chiang-mai" : toSlug;
  if (fromAlt !== toAlt && (fromAlt !== fromSlug || toAlt !== toSlug)) {
    return TRANSFER_ROUTES.find((r) => r.from.slug === fromAlt && r.to.slug === toAlt) ?? null;
  }
  return null;
}

const REVERSE_TO_FROM_RE = /\bto\s+[^.!?\n]{1,60}\s+from\b/i;

/**
 * Pure matcher over Waydidi's canonical TRANSFER_ROUTES in both directions.
 * Requires BOTH distinct origin and destination endpoints (never guesses on ambiguous single-city posts).
 */
export function matchTransferRouteFromText(
  route: Route | null,
  postText: string,
): TransferRoute | null {
  if (route) {
    const fromSlug = resolvePlaceSlug(route.pickup);
    const toSlug = resolvePlaceSlug(route.dropoff);
    if (fromSlug && toSlug && fromSlug !== toSlug) {
      const matched = lookupTransferRoute(fromSlug, toSlug);
      if (matched) return matched;
    }
  }

  const occurrences = findPlaceOccurrences(postText);
  const distinct: SpanMatch[] = [];
  for (const occ of occurrences) {
    if (!distinct.some((d) => d.slug === occ.slug)) {
      distinct.push(occ);
    }
  }
  if (distinct.length < 2) return null;

  const first = distinct[0];
  const second = distinct[1];
  const between = postText.slice(first.end, second.start);
  const prefix = postText.slice(Math.max(0, first.start - 10), first.start);

  // Handle "to Pattaya from BKK" phrasing where destination is written before origin.
  const reversed =
    /\bto\s*$/i.test(prefix) && /^\s*from\b/i.test(between) ||
    REVERSE_TO_FROM_RE.test(postText.slice(Math.max(0, first.start - 4), second.end + 4));

  const fromSlug = reversed ? second.slug : first.slug;
  const toSlug = reversed ? first.slug : second.slug;
  return lookupTransferRoute(fromSlug, toSlug);
}

const PAX_RE = /\b(\d{1,2})\s*(?:people|pax|persons?|adults?|passengers?|guests?|travell?ers?|travelers?|of\s+us)\b|\bfamily\s+of\s+(\d{1,2})\b/i;
const BAGS_RE = /\b(\d{1,2})\s*(?:(?:large|big|checked|full[- ]?size|medium)\s+)?(?:bags?|suitcases?|luggages?|pieces?\s+of\s+luggage)\b/i;
const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const WORD_PAX_RE = /\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:people|adults?|passengers?|guests?|travell?ers?|travelers?)\b/i;
const WORD_BAGS_RE = /\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:(?:large|big|checked|full[- ]?size)\s+)?(?:bags?|suitcases?)\b/i;

export function extractPassengersAndBags(route: Route | null, postText: string): { passengers: number; bags: number } {
  if (route) {
    return {
      passengers: Math.min(30, Math.max(1, Math.round(route.passengers || 2))),
      bags: Math.min(40, Math.max(0, Math.round(route.bags ?? 2))),
    };
  }
  const paxMatch = PAX_RE.exec(postText);
  const wordPax = WORD_PAX_RE.exec(postText);
  const bagMatch = BAGS_RE.exec(postText);
  const wordBag = WORD_BAGS_RE.exec(postText);
  const passengers = paxMatch
    ? Number(paxMatch[1] ?? paxMatch[2])
    : wordPax
      ? WORD_NUM[wordPax[1].toLowerCase()]
      : 2;
  const bags = bagMatch
    ? Number(bagMatch[1])
    : wordBag
      ? WORD_NUM[wordBag[1].toLowerCase()]
      : Math.min(passengers, 2);
  return {
    passengers: Number.isFinite(passengers) ? Math.min(30, Math.max(1, Math.round(passengers))) : 2,
    bags: Number.isFinite(bags) ? Math.min(40, Math.max(0, Math.round(bags))) : 2,
  };
}

export type PriceBoardDeps = {
  matchArea?: (destination: Point, origin?: Point) => Promise<{ id: string; pricingType: string } | null>;
  prices?: (areaId: string, distanceMeters: number) => Promise<Record<string, { total: number }>>;
  quoteRoute?: typeof quoteTransferRoute;
};

export type PriceBoardQuoteResult =
  | {
      ok: true;
      kind: "transfer";
      summary: string;
      cars: Car[];
      notes: string[];
      matchedRoute: TransferRoute;
      passengers: number;
      perPersonThb: number | null;
    }
  | { ok: false; reason: string; handover: boolean };

/**
 * Live D1 price-board quote for Facebook posts (zero Google API calls, zero hardcoded fallback fares).
 * Fails closed whenever the route is unmatched, area pricing is manual/unpublished, or no single vehicle fits.
 */
export async function quoteFromPriceBoard(
  route: Route | null,
  postText: string,
  deps: PriceBoardDeps = {},
): Promise<PriceBoardQuoteResult> {
  const matched = matchTransferRouteFromText(route, postText);
  if (!matched) {
    return { ok: false, reason: "No matching route on the price board.", handover: true };
  }
  const { passengers, bags } = extractPassengersAndBags(route, postText);
  if (passengers > 10) {
    return { ok: false, reason: "More than 10 passengers needs several cars; hand over to staff.", handover: true };
  }

  const runQuote = deps.quoteRoute ?? quoteTransferRoute;
  const snapshot = !deps.matchArea && !deps.prices ? await loadPublishedPricingSnapshot() : null;
  const priced = await runQuote(matched, {
    matchArea:
      deps.matchArea ??
      (snapshot ? async (destination, origin) => snapshot.matchArea(destination, origin) : matchPublishedArea),
    prices:
      deps.prices ??
      (snapshot ? async (areaId, distanceMeters) => snapshot.pricesForArea(areaId, distanceMeters) : pricesForArea),
  });
  if (!priced) {
    return { ok: false, reason: "No published D1 price for this route.", handover: true };
  }

  const bookUrl = `${SITE_URL}${transferBookingUrl(matched)}`;
  const cars: Car[] = (Object.keys(VEHICLES) as VehicleId[])
    .filter((v) => {
      const minor = priced.pricesMinor[v];
      return (
        typeof minor === "number" &&
        Number.isSafeInteger(minor) &&
        minor > 0 &&
        VEHICLES[v].passengers >= passengers &&
        VEHICLES[v].bags >= bags
      );
    })
    .map((v) => ({
      vehicle: v,
      name: VEHICLES[v].name,
      seats: VEHICLES[v].passengers,
      bags: VEHICLES[v].bags,
      price: Math.round(priced.pricesMinor[v] / 100),
      bookUrl,
    }))
    .sort((a, b) => a.price - b.price);

  if (cars.length === 0) {
    return { ok: false, reason: "No single car fits this group and luggage; hand over to staff.", handover: true };
  }

  const perPersonThb = passengers >= 2 ? Math.round(cars[0].price / passengers) : null;
  const driveLabel =
    matched.durationMinutes >= 90
      ? `${Math.round(matched.durationMinutes / 30) / 2} hours`
      : `${matched.durationMinutes} minutes`;
  const notes = [
    "Private car, fixed price per car (not per person), highway tolls included.",
    `About ${driveLabel} drive.`,
    ...(perPersonThb !== null
      ? [`About THB ${perPersonThb.toLocaleString("en-US")} per person for ${passengers} passengers in ${cars[0].name}.`]
      : []),
  ];

  return {
    ok: true,
    kind: "transfer",
    summary: `${matched.from.name} → ${matched.to.name}, ${passengers} passengers, ${bags} bags`,
    cars,
    notes,
    matchedRoute: matched,
    passengers,
    perPersonThb,
  };
}
