import { PLACE_AREAS, type PlaceArea } from "@/lib/place-taxonomy";
import { areaOf } from "@/lib/place-words";
import type { VehicleId } from "@/lib/vehicles";
import { VEHICLES } from "@/lib/vehicles";
import { esc } from "./cards";
import type { InlineKeyboard } from "./client";
import { exampleTripDate } from "./trip-builder-rules";

export type TripTemplateStop = {
  name: string;
  attractionId?: string | null;
  durationMin: number;
};

export type StaticTripTemplate = {
  slug: string;
  title: string;
  area: PlaceArea;
  durationHours: number;
  startTime: string;
  vehicle: VehicleId;
  language: "en" | "th" | "zh";
  stops: TripTemplateStop[];
};

export const TEMPLATE_SLUG_RE = /^[a-z0-9-]{2,40}$/;
export const TPT_TARGET_RE = /^[A-Za-z0-9_-]{1,43}$/;
export const MAX_CITY_TRIPS = 15;
export const MAX_TPT_CALLBACK_BYTES = 49;

const utf8Bytes = (s: string) => new TextEncoder().encode(s).byteLength;

/** Hardcoded internal Waydidi day-trip presets (strict allowlist; never contains PII). */
export const STATIC_TRIP_TEMPLATES: readonly StaticTripTemplate[] = [
  {
    slug: "bangkok-temples",
    title: "Bangkok Grand Palace & Classic Temples",
    area: "Bangkok",
    durationHours: 8,
    startTime: "08:30",
    vehicle: "comfort_suv",
    language: "en",
    stops: [
      { name: "Grand Palace", durationMin: 120 },
      { name: "Wat Pho", durationMin: 75 },
      { name: "Wat Arun", durationMin: 75 },
      { name: "Wat Saket (Golden Mount)", durationMin: 60 },
    ],
  },
  {
    slug: "bangkok-highlights",
    title: "Bangkok City & Riverside Highlights",
    area: "Bangkok",
    durationHours: 10,
    startTime: "09:00",
    vehicle: "comfort_suv",
    language: "en",
    stops: [
      { name: "Grand Palace", durationMin: 120 },
      { name: "Jim Thompson House", durationMin: 75 },
      { name: "Chinatown (Yaowarat)", durationMin: 90 },
      { name: "ICONSIAM", durationMin: 90 },
    ],
  },
  {
    slug: "ayutthaya",
    title: "Ayutthaya Ancient Temples Day Trip",
    area: "Ayutthaya",
    durationHours: 10,
    startTime: "08:00",
    vehicle: "comfort_suv",
    language: "en",
    stops: [
      { name: "Bang Pa-In Royal Palace", durationMin: 90 },
      { name: "Wat Mahathat", durationMin: 60 },
      { name: "Wat Phra Si Sanphet", durationMin: 60 },
      { name: "Wat Chaiwatthanaram", durationMin: 60 },
    ],
  },
  {
    slug: "floating-market",
    title: "Damnoen Saduak Floating Market & Maeklong Railway",
    area: "Bangkok",
    durationHours: 8,
    startTime: "07:30",
    vehicle: "comfort_suv",
    language: "en",
    stops: [
      { name: "Maeklong Railway Market", durationMin: 60 },
      { name: "Damnoen Saduak Floating Market", durationMin: 120 },
      { name: "Wat Bang Kung", durationMin: 45 },
    ],
  },
  {
    slug: "pattaya-day",
    title: "Pattaya Highlights Day Trip",
    area: "Pattaya",
    durationHours: 10,
    startTime: "08:30",
    vehicle: "comfort_suv",
    language: "en",
    stops: [
      { name: "Sanctuary of Truth", durationMin: 90 },
      { name: "Nong Nooch Tropical Garden", durationMin: 120 },
      { name: "Pattaya Viewpoint", durationMin: 45 },
    ],
  },
  {
    slug: "phuket-highlights",
    title: "Phuket Island Highlights Tour",
    area: "Phuket",
    durationHours: 8,
    startTime: "09:00",
    vehicle: "comfort_suv",
    language: "en",
    stops: [
      { name: "Big Buddha Phuket", durationMin: 60 },
      { name: "Wat Chalong", durationMin: 60 },
      { name: "Old Phuket Town", durationMin: 90 },
      { name: "Promthep Cape", durationMin: 45 },
    ],
  },
] as const;

/** Exact city/area aliases for /add_trip <city> browse mode (all 14 PLACE_AREAS + clean EN/TH aliases). */
const CITY_BROWSE_ALIASES: readonly [PlaceArea, readonly string[]][] = [
  ["Bangkok", ["bangkok", "bkk", "krung thep", "กรุงเทพ", "กรุงเทพฯ", "กรุงเทพมหานคร", "กทม", "กทม."]],
  ["Pattaya", ["pattaya", "พัทยา"]],
  ["Phuket", ["phuket", "hkt", "ภูเก็ต"]],
  ["Krabi", ["krabi", "กระบี่"]],
  ["Phang Nga", ["phang nga", "phang-nga", "phangnga", "พังงา"]],
  ["Koh Samui", ["koh samui", "ko samui", "samui", "เกาะสมุย", "สมุย"]],
  ["Hua Hin", ["hua hin", "hua-hin", "huahin", "หัวหิน"]],
  ["Chiang Mai", ["chiang mai", "chiang-mai", "chiangmai", "cnx", "เชียงใหม่"]],
  ["Kanchanaburi", ["kanchanaburi", "กาญจนบุรี"]],
  ["Ayutthaya", ["ayutthaya", "ayuthaya", "อยุธยา", "พระนครศรีอยุธยา"]],
  ["Khao Yai", ["khao yai", "khao-yai", "khaoyai", "เขาใหญ่"]],
  ["Koh Chang", ["koh chang", "ko chang", "เกาะช้าง"]],
  ["Rayong", ["rayong", "ระยอง"]],
  ["Ratchaburi", ["ratchaburi", "ราชบุรี"]],
];

const CITY_BROWSE_MAP: ReadonlyMap<string, PlaceArea> = new Map(
  CITY_BROWSE_ALIASES.flatMap(([area, aliases]) => [
    [area.toLowerCase(), area] as const,
    ...aliases.map((alias) => [alias.toLowerCase(), area] as const),
  ]),
);

const CITY_BROWSE_DISALLOWED_RE = /[0-9\u0E50-\u0E59,|:/\\;!?@#%&=+()[\]{}<>*]/;

/**
 * Strict /add_trip <city> detector: matches ONLY a pure Waydidi city/area name (EN/TH alias)
 * with no digits, newlines, punctuation separators, extra words, or length > 40.
 */
export function parseCityBrowseCommand(details: string): PlaceArea | null {
  if (typeof details !== "string" || /[\r\n]/.test(details)) return null;
  const trimmed = details.trim();
  if (!trimmed || trimmed.length > 40) return null;
  if (CITY_BROWSE_DISALLOWED_RE.test(trimmed)) return null;
  const normalized = trimmed.toLowerCase().replace(/\s+/g, " ");
  return CITY_BROWSE_MAP.get(normalized) ?? null;
}

export type DbTemplateRow = {
  id: string;
  title: string;
  templateName: string | null;
  area: string;
  durationHours: number;
  startTime: string;
  vehicle: string;
  language: string;
  stopsJson: string;
};

export type DbPackageRow = {
  id: string;
  name: string;
  city: string;
  kind: string;
  pricesJson: string;
  startTimesJson: string;
  templateId: string;
  templateTitle: string;
  templateArea: string;
  durationHours: number;
  startTime: string;
  vehicle: string;
  language: string;
  stopsJson: string;
};

export type ResolvedTemplate = {
  source: "static" | "db" | "package";
  label: string;
  title: string;
  area: string;
  durationHours: number;
  startTime: string;
  vehicle: VehicleId;
  language: "en" | "th" | "zh";
  stops: TripTemplateStop[];
};

export type CityTripItem = {
  source: "package" | "db" | "static";
  callbackData: string;
  title: string;
  area: PlaceArea;
  kind: string | null;
  durationHours: number;
  fromPrice: number | null;
  stopCount: number;
  stopPreview: string[];
};

export function parseTemplateCommand(details: string): { isTemplate: false } | { isTemplate: true; query: string } {
  const m = /^template(?:\s+([\s\S]*))?$/i.exec(details.trim());
  if (!m) return { isTemplate: false };
  return { isTemplate: true, query: (m[1] ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 80) };
}

export function matchStaticTemplate(query: string): StaticTripTemplate | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  if (TEMPLATE_SLUG_RE.test(q)) {
    const exact = STATIC_TRIP_TEMPLATES.find((t) => t.slug === q);
    if (exact) return exact;
  }
  return STATIC_TRIP_TEMPLATES.find((t) => t.slug.includes(q) || t.title.toLowerCase().includes(q)) ?? null;
}

export function parseTripTemplatePickCallback(rawData: string): { kind: "package" | "db" | "static"; target: string } | null {
  if (typeof rawData !== "string" || !rawData || utf8Bytes(rawData) > MAX_TPT_CALLBACK_BYTES) return null;
  const sep = rawData.indexOf(":");
  if (sep <= 0) return null;
  const action = rawData.slice(0, sep);
  const target = rawData.slice(sep + 1);
  if (action === "tpt_s") {
    return TEMPLATE_SLUG_RE.test(target) ? { kind: "static", target } : null;
  }
  if (action === "tpt_d") {
    return TPT_TARGET_RE.test(target) ? { kind: "db", target } : null;
  }
  if (action === "tpt_p") {
    return TPT_TARGET_RE.test(target) ? { kind: "package", target } : null;
  }
  return null;
}

export function lowestPositivePrice(pricesJson: string | null | undefined): number | null {
  if (!pricesJson) return null;
  try {
    const parsed = JSON.parse(pricesJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const vals = Object.values(parsed).filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
    return vals.length ? Math.round(Math.min(...vals)) : null;
  } catch {
    return null;
  }
}

function firstValidStartTime(startTimesJson: string | null | undefined): string | null {
  if (!startTimesJson) return null;
  try {
    const parsed = JSON.parse(startTimesJson);
    if (!Array.isArray(parsed)) return null;
    for (const item of parsed) {
      if (typeof item === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(item)) return item;
    }
    return null;
  } catch {
    return null;
  }
}

function extractActiveStops(
  stopsJson: string,
  activeAttractionsById: ReadonlyMap<string, { id: string; name: string; durationMin: number }>,
): TripTemplateStop[] {
  const rawStops = (() => {
    try {
      const parsed = JSON.parse(stopsJson);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();

  const stops: TripTemplateStop[] = [];
  for (const s of rawStops) {
    if (!s || typeof s !== "object") continue;
    const rec = s as { attractionId?: unknown; name?: unknown; durationMin?: unknown; skipped?: unknown };
    if (rec.skipped) continue;
    const aid = typeof rec.attractionId === "string" ? rec.attractionId : null;
    if (!aid) continue;
    const active = activeAttractionsById.get(aid);
    if (!active) continue;
    const dur = typeof rec.durationMin === "number" && Number.isFinite(rec.durationMin) && rec.durationMin >= 5
      ? Math.min(720, Math.round(rec.durationMin))
      : active.durationMin;
    stops.push({ attractionId: active.id, name: active.name, durationMin: dur });
  }
  return stops;
}

/**
 * Copy ONLY allowed non-PII fields from an internal Waydidi template row (is_template=1 AND agency_id IS NULL)
 * and filter stops against currently active attractions.
 */
export function resolveDbTemplate(
  row: DbTemplateRow,
  activeAttractionsById: ReadonlyMap<string, { id: string; name: string; durationMin: number }>,
): ResolvedTemplate | null {
  const stops = extractActiveStops(row.stopsJson, activeAttractionsById);
  if (!stops.length) return null;

  const vehicle = (Object.keys(VEHICLES) as VehicleId[]).includes(row.vehicle as VehicleId)
    ? (row.vehicle as VehicleId)
    : "comfort_suv";
  const language: "en" | "th" | "zh" = row.language === "th" || row.language === "zh" ? row.language : "en";
  const durationHours = Number.isInteger(row.durationHours) && row.durationHours >= 1 && row.durationHours <= 16
    ? row.durationHours
    : 8;
  const startTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(row.startTime) ? row.startTime : "08:00";

  return {
    source: "db",
    label: (row.templateName || row.title).slice(0, 120),
    title: row.title.slice(0, 120),
    area: (row.area || "").slice(0, 60),
    durationHours,
    startTime,
    vehicle,
    language,
    stops,
  };
}

/** Copy ONLY allowed non-PII fields from a day-trip package + its verified internal template. */
export function resolvePackageTemplate(
  row: DbPackageRow,
  activeAttractionsById: ReadonlyMap<string, { id: string; name: string; durationMin: number }>,
): ResolvedTemplate | null {
  const base = resolveDbTemplate(
    {
      id: row.templateId,
      title: row.templateTitle,
      templateName: row.name,
      area: row.templateArea || row.city,
      durationHours: row.durationHours,
      startTime: row.startTime,
      vehicle: row.vehicle,
      language: row.language,
      stopsJson: row.stopsJson,
    },
    activeAttractionsById,
  );
  if (!base) return null;

  const normalizedArea = areaOf(row.city) ?? areaOf(row.templateArea) ?? (row.city || base.area);
  const pkgStart = firstValidStartTime(row.startTimesJson);

  return {
    ...base,
    source: "package",
    label: row.name.slice(0, 120),
    title: row.name.slice(0, 120),
    area: normalizedArea.slice(0, 60),
    startTime: pkgStart ?? base.startTime,
  };
}

const normTitle = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Combine and deduplicate up to 15 non-PII trips for a normalized city across:
 * 1) Day-trip packages (linked to internal non-agency templates)
 * 2) Internal admin templates (is_template=1 AND agency_id IS NULL, excluding package-covered templates)
 * 3) Built-in static presets
 */
export function buildCityTripList(
  targetArea: PlaceArea,
  sources: {
    packages: readonly DbPackageRow[];
    templates: readonly DbTemplateRow[];
    activeAttractionsById: ReadonlyMap<string, { id: string; name: string; durationMin: number }>;
  },
): { items: CityTripItem[]; availableAreas: PlaceArea[] } {
  const items: CityTripItem[] = [];
  const availableSet = new Set<PlaceArea>();
  const coveredTemplateIds = new Set<string>();
  const seenTitles = new Set<string>();

  for (const pkg of sources.packages) {
    const stops = extractActiveStops(pkg.stopsJson, sources.activeAttractionsById);
    if (!stops.length) continue;
    const pkgArea = areaOf(pkg.city) ?? areaOf(pkg.templateArea);
    if (!pkgArea) continue;
    availableSet.add(pkgArea);
    if (pkgArea !== targetArea) continue;
    coveredTemplateIds.add(pkg.templateId);
    const cb = `tpt_p:${pkg.id}`;
    if (!TPT_TARGET_RE.test(pkg.id) || utf8Bytes(cb) > MAX_TPT_CALLBACK_BYTES) continue;
    const title = pkg.name.trim().slice(0, 120);
    if (!title) continue;
    const key = normTitle(title);
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    const durationHours = Number.isInteger(pkg.durationHours) && pkg.durationHours >= 1 && pkg.durationHours <= 16
      ? pkg.durationHours
      : 8;
    items.push({
      source: "package",
      callbackData: cb,
      title,
      area: pkgArea,
      kind: pkg.kind || null,
      durationHours,
      fromPrice: lowestPositivePrice(pkg.pricesJson),
      stopCount: stops.length,
      stopPreview: stops.slice(0, 3).map((s) => s.name),
    });
  }

  for (const tpl of sources.templates) {
    const stops = extractActiveStops(tpl.stopsJson, sources.activeAttractionsById);
    if (!stops.length) continue;
    const tplArea = areaOf(tpl.area);
    if (!tplArea) continue;
    availableSet.add(tplArea);
    if (tplArea !== targetArea) continue;
    if (coveredTemplateIds.has(tpl.id)) continue;
    const cb = `tpt_d:${tpl.id}`;
    if (!TPT_TARGET_RE.test(tpl.id) || utf8Bytes(cb) > MAX_TPT_CALLBACK_BYTES) continue;
    const title = (tpl.templateName || tpl.title).trim().slice(0, 120);
    if (!title) continue;
    const key = normTitle(title);
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    const durationHours = Number.isInteger(tpl.durationHours) && tpl.durationHours >= 1 && tpl.durationHours <= 16
      ? tpl.durationHours
      : 8;
    items.push({
      source: "db",
      callbackData: cb,
      title,
      area: tplArea,
      kind: null,
      durationHours,
      fromPrice: null,
      stopCount: stops.length,
      stopPreview: stops.slice(0, 3).map((s) => s.name),
    });
  }

  for (const preset of STATIC_TRIP_TEMPLATES) {
    const presetArea = areaOf(preset.area);
    if (!presetArea) continue;
    availableSet.add(presetArea);
    if (presetArea !== targetArea) continue;
    const cb = `tpt_s:${preset.slug}`;
    if (!TEMPLATE_SLUG_RE.test(preset.slug) || utf8Bytes(cb) > MAX_TPT_CALLBACK_BYTES) continue;
    const key = normTitle(preset.title);
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    items.push({
      source: "static",
      callbackData: cb,
      title: preset.title,
      area: presetArea,
      kind: null,
      durationHours: preset.durationHours,
      fromPrice: null,
      stopCount: preset.stops.length,
      stopPreview: preset.stops.slice(0, 3).map((s) => s.name),
    });
  }

  return {
    items: items.slice(0, MAX_CITY_TRIPS),
    availableAreas: PLACE_AREAS.filter((a) => availableSet.has(a)),
  };
}

const PACKAGE_KIND_TH: Record<string, string> = {
  half_day: "ครึ่งวัน",
  full_day: "เต็มวัน",
  evening: "ช่วงเย็น",
  multi_day: "หลายวัน",
};

function buttonLabel(index: number, title: string): string {
  const prefix = `${index + 1}. `;
  const maxTitle = 44 - prefix.length;
  const clean = title.trim();
  return clean.length > maxTitle ? `${prefix}${clean.slice(0, Math.max(1, maxTitle - 1))}…` : `${prefix}${clean}`;
}

export function formatCityTripListTh(
  area: PlaceArea,
  items: readonly CityTripItem[],
  availableAreas: readonly PlaceArea[],
  today?: string | null,
): { text: string; keyboard?: InlineKeyboard } {
  if (!items.length) {
    const lines = [`🗺 <b>ยังไม่มีรายการทริปใน ${esc(area)}</b>`];
    if (availableAreas.length) {
      lines.push("", `เมืองที่มีรายการทริปตอนนี้: ${availableAreas.map((a) => `<code>/add_trip ${esc(a)}</code>`).join(", ")}`);
    }
    lines.push(
      "",
      "สร้างทริปใหม่ได้เลย เช่น:",
      `<code>/add_trip 2 people, pickup Hotel ${esc(area)} 9:00 am, ${exampleTripDate(today)}, trip 8 hours</code>`,
    );
    return { text: lines.join("\n") };
  }

  const lines = [`🗺 <b>รายการทริปใน ${esc(area)} (${items.length} ทริป)</b>`, ""];
  items.forEach((item, idx) => {
    const meta: string[] = [];
    if (item.source === "package") {
      const kindLabel = item.kind ? PACKAGE_KIND_TH[item.kind] ?? item.kind : "";
      meta.push(`แพ็กเกจ${kindLabel ? ` ${kindLabel}` : ""} (${item.durationHours} ชม.)`);
    } else if (item.source === "db") {
      meta.push(`เทมเพลต (${item.durationHours} ชม.)`);
    } else {
      meta.push(`มาตรฐาน (${item.durationHours} ชม.)`);
    }
    if (item.fromPrice != null) {
      meta.push(`เริ่ม ฿${item.fromPrice.toLocaleString("en-US")}`);
    }
    lines.push(`${idx + 1}. <b>${esc(item.title)}</b> · ${meta.join(" · ")}`);
    if (item.stopPreview.length) {
      const more = item.stopCount > item.stopPreview.length ? ` (+${item.stopCount - item.stopPreview.length})` : "";
      lines.push(`   📍 ${item.stopCount} จุด: ${item.stopPreview.map((s) => esc(s)).join(", ")}${more}`);
    }
  });
  lines.push("", "กดปุ่มด้านล่างเพื่อเปิดร่างทริป แล้วเติมวันที่ จำนวนคน และจุดรับได้เลย");

  const keyboard: InlineKeyboard = items.map((item, idx) => [
    { text: buttonLabel(idx, item.title), callback_data: item.callbackData },
  ]);

  return { text: lines.join("\n"), keyboard };
}

export function formatTemplateListTh(dbTemplates: readonly { title: string; templateName: string | null }[]): string {
  const lines = [
    "📋 <b>เทมเพลตทริปที่ใช้ได้ (/add_trip template &lt;ชื่อ&gt;)</b>",
    "",
    "<b>เทมเพลตมาตรฐาน:</b>",
    ...STATIC_TRIP_TEMPLATES.map((t) => `• <code>${esc(t.slug)}</code> — ${esc(t.title)} (${t.durationHours} ชม.)`),
  ];
  if (dbTemplates.length) {
    lines.push("", "<b>เทมเพลตใน Admin:</b>");
    for (const d of dbTemplates.slice(0, 15)) {
      const label = (d.templateName || d.title).trim();
      if (label) lines.push(`• <code>${esc(label)}</code>`);
    }
  }
  lines.push("", "ตัวอย่าง: <code>/add_trip template ayutthaya</code>");
  return lines.join("\n");
}
