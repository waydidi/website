// Pure rules for Admin → Attractions bulk import & missing-field backfill.
// No runtime/Cloudflare/DB imports so every rule is unit-tested directly.
import type { PlaceHours } from "@/lib/google-hours";
import { PLACE_AREAS, type PlaceArea, type PlaceType } from "@/lib/place-taxonomy";
import { areaOf, categoryFromGoogle } from "@/lib/place-words";
import { placeKey } from "@/lib/trip-chat-rules";

export const MAX_BULK_CHUNK = 8;
export const MAX_CUSTOM_PARSE = 200;

export type MissingField = "location" | "hours" | "address" | "googlePlaceId" | "area";

export type BulkAttractionRow = {
  id: string;
  name: string;
  area: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  googlePlaceId: string | null;
  category: string;
  openTime: string | null;
  closeTime: string | null;
  closedDaysJson: string;
  internalNotes: string | null;
  seedKey: string | null;
  status: string;
};

export type GooglePlaceFactsLike = {
  placeId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  hours: PlaceHours | null;
  primaryType?: string | null;
  types?: string[];
};

export type MissingOnlyPatch = {
  latitude?: number;
  longitude?: number;
  googlePlaceId?: string;
  address?: string;
  area?: PlaceArea;
  openTime?: string;
  closeTime?: string;
  closedDaysJson?: string;
  category?: PlaceType;
};

export type BulkItemOutcome = "added" | "updated" | "skipped" | "not_found" | "failed";

export type BulkItemResult = {
  input: string;
  id?: string;
  name: string;
  area?: string;
  outcome: BulkItemOutcome;
  filled?: string[];
  reason?: string;
};

export type BulkChunkSummary = {
  added: number;
  updated: number;
  skipped: number;
  notFound: number;
  failed: number;
};

const LIST_PREFIX = /^(?:\(\d+\)\s*|#?\d+\s*[.)\-:]\s*|[-–—*•·▪▸→✓✔]+\s*)/;

/** Cleans one pasted place name by trimming and stripping list numbers or bullets. */
export function cleanPlaceName(raw: string): string {
  let s = raw.trim();
  for (let i = 0; i < 4; i++) {
    const next = s.replace(LIST_PREFIX, "").trim();
    if (next === s) break;
    s = next;
  }
  return s.replace(/\s+/g, " ").trim().slice(0, 120);
}

/**
 * Splits a pasted list of place names (newlines, commas, or semicolons), strips numbering/bullets,
 * drops entries shorter than 2 characters, deduplicates case-insensitively, and caps cleanly.
 */
export function parseCustomPlaceNames(raw: string, max = MAX_CUSTOM_PARSE): string[] {
  if (!raw || max <= 0) return [];
  const cap = Math.min(Math.max(1, Math.floor(max)), MAX_CUSTOM_PARSE);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\r\n,，、;]+/)) {
    const name = cleanPlaceName(part);
    if (name.length < 2) continue;
    const dedupeKey = name.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push(name);
    if (out.length >= cap) break;
  }
  return out;
}

function normArea(area: string | null | undefined): string {
  const t = (area ?? "").trim();
  if (!t) return "";
  return (areaOf(t) ?? t).toLowerCase();
}

/**
 * Finds an existing attraction matching by seedKey first, then googlePlaceId, then area-aware
 * exact or normalized placeKey match (preferring same area and never cross-matching another city).
 */
export function findExistingAttraction<
  T extends Pick<BulkAttractionRow, "id" | "name" | "area" | "seedKey"> & { googlePlaceId?: string | null },
>(
  target: { seedKey?: string | null; googlePlaceId?: string | null; name: string; area?: string | null },
  rows: readonly T[],
): T | null {
  if (target.seedKey) {
    const bySeed = rows.find((r) => r.seedKey === target.seedKey);
    if (bySeed) return bySeed;
  }
  if (target.googlePlaceId) {
    const byGoogle = rows.find((r) => r.googlePlaceId === target.googlePlaceId);
    if (byGoogle) return byGoogle;
  }
  const exact = target.name.trim().toLowerCase();
  const key = placeKey(target.name);
  if (!exact && !key) return null;

  const targetArea = normArea(target.area);
  const matchesExact = (r: T) => r.name.trim().toLowerCase() === exact;
  const matchesKey = (r: T) => Boolean(key) && placeKey(r.name) === key;

  if (targetArea) {
    const inArea = rows.filter((r) => normArea(r.area) === targetArea);
    const exactInArea = inArea.find(matchesExact);
    if (exactInArea) return exactInArea;
    const keyInArea = inArea.find(matchesKey);
    if (keyInArea) return keyInArea;

    const noArea = rows.filter((r) => !normArea(r.area));
    const exactNoArea = noArea.find(matchesExact);
    if (exactNoArea) return exactNoArea;
    const keyNoArea = noArea.find(matchesKey);
    if (keyNoArea) return keyNoArea;
    return null;
  }

  const allExact = rows.filter(matchesExact);
  if (allExact.length === 1) return allExact[0];
  const allKey = rows.filter(matchesKey);
  return allKey.length === 1 ? allKey[0] : null;
}

const VALID_AREA_SET = new Set<string>(PLACE_AREAS);

/** Returns which key fields are missing or invalid on an attraction row. */
export function missingFieldsOf(row: BulkAttractionRow): MissingField[] {
  const missing: MissingField[] = [];
  if (row.latitude == null || row.longitude == null) missing.push("location");
  if (!row.openTime?.trim() || !row.closeTime?.trim()) missing.push("hours");
  if (!row.address?.trim()) missing.push("address");
  if (!row.googlePlaceId?.trim()) missing.push("googlePlaceId");
  if (!row.area?.trim() || !VALID_AREA_SET.has(row.area.trim())) missing.push("area");
  return missing;
}

/** True when a row is missing coordinates, opening hours, address, Google Place ID, or a valid area. */
export function needsBackfill(row: BulkAttractionRow): boolean {
  return missingFieldsOf(row).length > 0;
}

function parseClosedDays(raw: string | null | undefined): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((d): d is number => typeof d === "number") : [];
  } catch {
    return [];
  }
}

/**
 * Builds a DB update patch filling ONLY null/empty fields from Google Places facts (plus upgrading
 * generic "sight" category when Google provides a specific type). Never overwrites existing staff values.
 */
export function computeMissingOnlyPatch(
  row: BulkAttractionRow,
  facts: GooglePlaceFactsLike,
  fallbackArea?: PlaceArea | null,
): { patch: MissingOnlyPatch; filled: string[] } {
  const patch: MissingOnlyPatch = {};
  const filled: string[] = [];

  if ((row.latitude == null || row.longitude == null) && Number.isFinite(facts.lat) && Number.isFinite(facts.lng)) {
    patch.latitude = facts.lat;
    patch.longitude = facts.lng;
    filled.push("location");
  }

  if (!row.googlePlaceId?.trim() && facts.placeId?.trim()) {
    patch.googlePlaceId = facts.placeId.trim().slice(0, 200);
    filled.push("googlePlaceId");
  }

  if (!row.address?.trim() && facts.address?.trim()) {
    patch.address = facts.address.trim().slice(0, 300);
    filled.push("address");
  }

  if (!row.area?.trim() || !VALID_AREA_SET.has(row.area.trim())) {
    const inferredArea = areaOf(facts.address) ?? areaOf(facts.name) ?? (row.area ? areaOf(row.area) : null) ?? fallbackArea ?? null;
    if (inferredArea && VALID_AREA_SET.has(inferredArea)) {
      patch.area = inferredArea;
      filled.push("area");
    }
  }

  if (facts.hours) {
    let filledHours = false;
    if (!row.openTime?.trim() && facts.hours.openTime) {
      patch.openTime = facts.hours.openTime;
      filledHours = true;
    }
    if (!row.closeTime?.trim() && facts.hours.closeTime) {
      patch.closeTime = facts.hours.closeTime;
      filledHours = true;
    }
    if (
      filledHours &&
      parseClosedDays(row.closedDaysJson).length === 0 &&
      facts.hours.closedDays.length > 0
    ) {
      patch.closedDaysJson = JSON.stringify(facts.hours.closedDays);
    }
    if (filledHours) filled.push("hours");
  }

  if (!row.category?.trim() || row.category === "sight") {
    const specific = categoryFromGoogle(facts.primaryType, facts.types);
    if (specific && specific !== "sight") {
      patch.category = specific;
      filled.push("category");
    }
  }

  return { patch, filled };
}

/** Appends a concise audit note to internalNotes without destroying staff notes (capped at 1500 chars). */
export function appendAuditNote(existing: string | null, filled: readonly string[], isoNow: string): string {
  const date = isoNow.slice(0, 10);
  const note = `Auto-filled from Google Maps (${date}): ${filled.join(", ")}.`;
  const base = (existing ?? "").trim();
  if (!base) return note.slice(0, 1500);
  if (base.includes(note)) return base.slice(0, 1500);
  const combined = `${base}\n${note}`;
  if (combined.length <= 1500) return combined;
  const keep = Math.max(0, 1500 - note.length - 1);
  return `${base.slice(0, keep).trimEnd()}\n${note}`.slice(0, 1500);
}

/** Summarizes per-item outcomes into totals for the Admin bulk API response. */
export function summarizeOutcomes(results: readonly BulkItemResult[]): BulkChunkSummary {
  const summary: BulkChunkSummary = { added: 0, updated: 0, skipped: 0, notFound: 0, failed: 0 };
  for (const r of results) {
    if (r.outcome === "added") summary.added++;
    else if (r.outcome === "updated") summary.updated++;
    else if (r.outcome === "skipped") summary.skipped++;
    else if (r.outcome === "not_found") summary.notFound++;
    else summary.failed++;
  }
  return summary;
}
