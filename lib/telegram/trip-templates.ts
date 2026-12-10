import type { VehicleId } from "@/lib/vehicles";
import { VEHICLES } from "@/lib/vehicles";
import { esc } from "./cards";

export type TripTemplateStop = {
  name: string;
  attractionId?: string | null;
  durationMin: number;
};

export type StaticTripTemplate = {
  slug: string;
  title: string;
  area: string;
  durationHours: number;
  startTime: string;
  vehicle: VehicleId;
  language: "en" | "th" | "zh";
  stops: TripTemplateStop[];
};

export const TEMPLATE_SLUG_RE = /^[a-z0-9-]{2,40}$/;

/** Hardcoded internal Waydidi day-trip presets (strict allowlist; never contains PII). */
export const STATIC_TRIP_TEMPLATES: readonly StaticTripTemplate[] = [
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

export type ResolvedTemplate = {
  source: "static" | "db";
  label: string;
  title: string;
  area: string;
  durationHours: number;
  startTime: string;
  vehicle: VehicleId;
  language: "en" | "th" | "zh";
  stops: TripTemplateStop[];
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

/**
 * Copy ONLY allowed non-PII fields from an internal Waydidi template row (is_template=1 AND agency_id IS NULL)
 * and filter stops against currently active attractions.
 */
export function resolveDbTemplate(
  row: DbTemplateRow,
  activeAttractionsById: ReadonlyMap<string, { id: string; name: string; durationMin: number }>,
): ResolvedTemplate | null {
  const rawStops = (() => {
    try {
      const parsed = JSON.parse(row.stopsJson);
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