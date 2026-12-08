// Admin → Attractions bulk import & missing-field backfill service.
// Every chunk operation is capped at MAX_BULK_CHUNK (8) items to stay well within Cloudflare Workers limits.
import { env } from "cloudflare:workers";
import { asc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { attractions } from "@/db/schema";
import { attractionSchema, saveAttraction } from "@/lib/attractions";
import {
  appendAuditNote,
  cleanPlaceName,
  computeMissingOnlyPatch,
  findExistingAttraction,
  MAX_BULK_CHUNK,
  missingFieldsOf,
  needsBackfill,
  summarizeOutcomes,
  type BulkAttractionRow,
  type BulkChunkSummary,
  type BulkItemResult,
  type GooglePlaceFactsLike,
  type MissingField,
} from "@/lib/attractions-bulk-rules";
import { googlePlaceFacts } from "@/lib/place-autofill";
import { PLACE_AREAS, type PlaceArea, type PlaceType } from "@/lib/place-taxonomy";
import { categoryFromGoogle, categoryOfWord } from "@/lib/place-words";
import { STARTER_PLACE_BY_KEY, starterToInput, THAILAND_STARTER_PLACES } from "@/lib/seeds/thailand-places";

export type BulkServiceDeps = {
  fetchPlace?: (input: { placeId?: string | null; query?: string | null }) => Promise<GooglePlaceFactsLike | null>;
  mapsConfigured?: boolean;
  now?: () => string;
  seedRouteStops?: () => Promise<void>;
};

export type BulkChunkResponse = {
  ok: true;
  results: BulkItemResult[];
  summary: BulkChunkSummary;
};

export type BulkCatalogItem = {
  key: string;
  name: string;
  area: PlaceArea;
  category: PlaceType;
  durationMin: number;
  popular: boolean;
  neighbourhood: string | null;
  shortLine: string;
  hasCoords: boolean;
  imported: boolean;
  existingId: string | null;
  needsBackfill: boolean;
};

export type BulkCatalogCity = {
  area: PlaceArea;
  total: number;
  popularCount: number;
  importedCount: number;
  items: BulkCatalogItem[];
};

export type BulkOverview = {
  areas: readonly PlaceArea[];
  mapsConfigured: boolean;
  catalog: BulkCatalogCity[];
  missingSummary: {
    totalActive: number;
    needsBackfillCount: number;
    missingLocationCount: number;
    missingHoursCount: number;
    missingAddressCount: number;
    missingGooglePlaceIdCount: number;
    missingAreaCount: number;
    ids: string[];
    byArea: Record<string, number>;
    items: { id: string; name: string; area: string; missing: MissingField[] }[];
  };
};

const CUSTOM_DRAFT_NOTE = "Bulk-imported draft — check opening hours, entrance fees, exact pin and photos before publishing.";

function isMapsConfigured(deps?: BulkServiceDeps): boolean {
  if (typeof deps?.mapsConfigured === "boolean") return deps.mapsConfigured;
  return Boolean((env as unknown as Record<string, string | undefined>).GOOGLE_MAPS_SERVER_KEY);
}

async function selectAllBulkRows(): Promise<BulkAttractionRow[]> {
  return getDb()
    .select({
      id: attractions.id,
      name: attractions.name,
      area: attractions.area,
      address: attractions.address,
      latitude: attractions.latitude,
      longitude: attractions.longitude,
      googlePlaceId: attractions.googlePlaceId,
      category: attractions.category,
      openTime: attractions.openTime,
      closeTime: attractions.closeTime,
      closedDaysJson: attractions.closedDaysJson,
      internalNotes: attractions.internalNotes,
      seedKey: attractions.seedKey,
      status: attractions.status,
    })
    .from(attractions)
    .orderBy(asc(attractions.area), asc(attractions.name));
}

async function runSeedRouteStops(deps?: BulkServiceDeps): Promise<void> {
  try {
    if (deps?.seedRouteStops) {
      await deps.seedRouteStops();
      return;
    }
    const { seedRouteStopDrafts } = await import("@/lib/route-stops-db");
    await seedRouteStopDrafts();
  } catch (error) {
    console.error("seedRouteStopDrafts after bulk starter import failed", error);
  }
}

/** Overview for the Admin Attractions bulk panel: 14-city starter catalog status + backfill counts. */
export async function getBulkOverview(deps?: BulkServiceDeps): Promise<BulkOverview> {
  const rows = await selectAllBulkRows();
  const activeRows = rows.filter((r) => r.status === "active");

  const catalog: BulkCatalogCity[] = PLACE_AREAS.map((area) => {
    const cityPlaces = THAILAND_STARTER_PLACES.filter((p) => p.area === area);
    const items: BulkCatalogItem[] = cityPlaces.map((p) => {
      const existing = findExistingAttraction({ seedKey: p.key, name: p.name, area: p.area }, rows);
      return {
        key: p.key,
        name: p.name,
        area: p.area,
        category: p.category,
        durationMin: p.durationMin,
        popular: p.popular,
        neighbourhood: p.neighbourhood ?? null,
        shortLine: p.shortLine,
        hasCoords: p.latitude != null && p.longitude != null,
        imported: Boolean(existing),
        existingId: existing?.id ?? null,
        needsBackfill: existing ? needsBackfill(existing) : false,
      };
    });
    return {
      area,
      total: items.length,
      popularCount: items.filter((i) => i.popular).length,
      importedCount: items.filter((i) => i.imported).length,
      items,
    };
  });

  let missingLocationCount = 0;
  let missingHoursCount = 0;
  let missingAddressCount = 0;
  let missingGooglePlaceIdCount = 0;
  let missingAreaCount = 0;
  const byArea: Record<string, number> = {};
  const missingItems: { id: string; name: string; area: string; missing: MissingField[] }[] = [];

  for (const row of activeRows) {
    const missing = missingFieldsOf(row);
    if (!missing.length) continue;
    if (missing.includes("location")) missingLocationCount++;
    if (missing.includes("hours")) missingHoursCount++;
    if (missing.includes("address")) missingAddressCount++;
    if (missing.includes("googlePlaceId")) missingGooglePlaceIdCount++;
    if (missing.includes("area")) missingAreaCount++;
    const areaBucket = row.area.trim() || "Unassigned";
    byArea[areaBucket] = (byArea[areaBucket] ?? 0) + 1;
    missingItems.push({ id: row.id, name: row.name, area: row.area, missing });
  }

  // Prioritize rows missing map coordinates first so backfill fixes drive-time calculation immediately.
  missingItems.sort((a, b) => {
    const aLoc = a.missing.includes("location") ? 0 : 1;
    const bLoc = b.missing.includes("location") ? 0 : 1;
    return aLoc - bLoc || a.area.localeCompare(b.area) || a.name.localeCompare(b.name);
  });

  return {
    areas: PLACE_AREAS,
    mapsConfigured: isMapsConfigured(deps),
    catalog,
    missingSummary: {
      totalActive: activeRows.length,
      needsBackfillCount: missingItems.length,
      missingLocationCount,
      missingHoursCount,
      missingAddressCount,
      missingGooglePlaceIdCount,
      missingAreaCount,
      ids: missingItems.map((i) => i.id),
      byArea,
      items: missingItems,
    },
  };
}

function assertChunkLimit(count: number, label: string) {
  if (count < 1 || count > MAX_BULK_CHUNK) {
    throw new Error(`${label} must contain between 1 and ${MAX_BULK_CHUNK} items per request.`);
  }
}

async function applyMissingPatchToRow(
  existing: BulkAttractionRow,
  facts: GooglePlaceFactsLike,
  fallbackArea: PlaceArea | null,
  now: string,
  extraSeedKey?: string | null,
  existingSeedKeys?: Set<string>,
): Promise<string[]> {
  const { patch, filled } = computeMissingOnlyPatch(existing, facts, fallbackArea);
  const attachSeedKey = Boolean(extraSeedKey && !existing.seedKey && !existingSeedKeys?.has(extraSeedKey));
  if (!filled.length && !attachSeedKey) return [];

  const updateValues: Partial<typeof attractions.$inferInsert> = {
    ...patch,
    updatedAt: now,
  };
  if (filled.length) {
    updateValues.internalNotes = appendAuditNote(existing.internalNotes, filled, now);
  }
  if (attachSeedKey && extraSeedKey) {
    updateValues.seedKey = extraSeedKey;
    existingSeedKeys?.add(extraSeedKey);
  }

  await getDb().update(attractions).set(updateValues).where(eq(attractions.id, existing.id));

  // Keep in-memory copy fresh for subsequent items in the same chunk.
  if (patch.latitude != null) existing.latitude = patch.latitude;
  if (patch.longitude != null) existing.longitude = patch.longitude;
  if (patch.googlePlaceId) existing.googlePlaceId = patch.googlePlaceId;
  if (patch.address) existing.address = patch.address;
  if (patch.area) existing.area = patch.area;
  if (patch.openTime) existing.openTime = patch.openTime;
  if (patch.closeTime) existing.closeTime = patch.closeTime;
  if (patch.closedDaysJson) existing.closedDaysJson = patch.closedDaysJson;
  if (patch.category) existing.category = patch.category;
  if (updateValues.internalNotes) existing.internalNotes = updateValues.internalNotes;
  if (attachSeedKey && extraSeedKey) existing.seedKey = extraSeedKey;

  return filled;
}

/**
 * Imports up to 8 starter catalog places by seed key.
 * Deduplicates against existing attractions; backfills missing fields on existing matches when enrichWithGoogle is true.
 */
export async function importStarterChunk(
  input: { keys: string[]; enrichWithGoogle?: boolean },
  deps?: BulkServiceDeps,
): Promise<BulkChunkResponse> {
  assertChunkLimit(input.keys.length, "keys");
  const uniqueKeys = [...new Set(input.keys.map((k) => k.trim()).filter(Boolean))];
  assertChunkLimit(uniqueKeys.length, "keys");

  const enrichWithGoogle = input.enrichWithGoogle !== false;
  const fetchPlace = deps?.fetchPlace ?? googlePlaceFacts;
  const now = (deps?.now ?? (() => new Date().toISOString()))();
  const rows = await selectAllBulkRows();
  const existingSeedKeys = new Set(rows.map((r) => r.seedKey).filter((k): k is string => Boolean(k)));

  const results: BulkItemResult[] = [];
  let added = 0;

  for (const key of uniqueKeys) {
    const place = STARTER_PLACE_BY_KEY.get(key);
    if (!place) {
      results.push({ input: key, name: key, outcome: "not_found", reason: "Unknown starter catalog key." });
      continue;
    }

    try {
      const existing = findExistingAttraction({ seedKey: place.key, name: place.name, area: place.area }, rows);
      if (existing) {
        if (!enrichWithGoogle || !needsBackfill(existing)) {
          results.push({ input: key, id: existing.id, name: existing.name, area: existing.area, outcome: "skipped", reason: "Already in library." });
          continue;
        }
        const facts = await fetchPlace({ placeId: existing.googlePlaceId, query: `${existing.name}, ${existing.area || place.area}` });
        if (!facts) {
          results.push({ input: key, id: existing.id, name: existing.name, area: existing.area, outcome: "skipped", reason: "Already in library (not found on Google Maps)." });
          continue;
        }
        const filled = await applyMissingPatchToRow(existing, facts, place.area, now, place.key, existingSeedKeys);
        if (!filled.length) {
          results.push({ input: key, id: existing.id, name: existing.name, area: existing.area, outcome: "skipped", reason: "Already complete." });
        } else {
          results.push({ input: key, id: existing.id, name: existing.name, area: existing.area, outcome: "updated", filled });
        }
        continue;
      }

      const draft = starterToInput(place);
      const filled: string[] = [];
      let googleUnavailable = false;

      if (enrichWithGoogle) {
        const facts = await fetchPlace({ query: `${place.name}, ${place.area}` });
        if (facts) {
          // Check if the resolved Google Place ID already exists in library to prevent duplicate pins.
          const byGoogle = findExistingAttraction({ googlePlaceId: facts.placeId, name: facts.name, area: place.area }, rows);
          if (byGoogle) {
            const patched = await applyMissingPatchToRow(byGoogle, facts, place.area, now, place.key, existingSeedKeys);
            results.push(
              patched.length
                ? { input: key, id: byGoogle.id, name: byGoogle.name, area: byGoogle.area, outcome: "updated", filled: patched }
                : { input: key, id: byGoogle.id, name: byGoogle.name, area: byGoogle.area, outcome: "skipped", reason: "Already in library." },
            );
            continue;
          }

          if (draft.latitude == null || draft.longitude == null) {
            draft.latitude = facts.lat;
            draft.longitude = facts.lng;
            filled.push("location");
          }
          if (!draft.googlePlaceId && facts.placeId) {
            draft.googlePlaceId = facts.placeId.slice(0, 200);
            filled.push("googlePlaceId");
          }
          if (!draft.address && facts.address) {
            draft.address = facts.address.slice(0, 300);
            filled.push("address");
          }
          if (facts.hours) {
            let hoursAdded = false;
            if (!draft.openTime && facts.hours.openTime) {
              draft.openTime = facts.hours.openTime;
              hoursAdded = true;
            }
            if (!draft.closeTime && facts.hours.closeTime) {
              draft.closeTime = facts.hours.closeTime;
              hoursAdded = true;
            }
            if (hoursAdded && draft.closedDays.length === 0 && facts.hours.closedDays.length > 0) {
              draft.closedDays = facts.hours.closedDays;
            }
            if (hoursAdded) filled.push("hours");
          }
          if (draft.category === "sight") {
            const specific = categoryFromGoogle(facts.primaryType, facts.types);
            if (specific && specific !== "sight") {
              draft.category = specific;
              filled.push("category");
            }
          }
          if (filled.length) {
            draft.internalNotes = appendAuditNote(draft.internalNotes, filled, now);
          }
        } else {
          googleUnavailable = true;
        }
      }

      const parsed = attractionSchema.parse(draft);
      const id = await saveAttraction(parsed);
      await getDb().update(attractions).set({ seedKey: place.key }).where(eq(attractions.id, id));
      existingSeedKeys.add(place.key);
      rows.push({
        id,
        name: parsed.name,
        area: parsed.area,
        address: parsed.address,
        latitude: parsed.latitude,
        longitude: parsed.longitude,
        googlePlaceId: parsed.googlePlaceId,
        category: parsed.category,
        openTime: parsed.openTime,
        closeTime: parsed.closeTime,
        closedDaysJson: JSON.stringify(parsed.closedDays),
        internalNotes: parsed.internalNotes,
        seedKey: place.key,
        status: parsed.status,
      });
      added++;
      results.push({
        input: key,
        id,
        name: parsed.name,
        area: parsed.area,
        outcome: "added",
        ...(filled.length ? { filled } : {}),
        ...(googleUnavailable ? { reason: "Added as draft (Google Maps lookup returned no match)." } : {}),
      });
    } catch (error) {
      results.push({
        input: key,
        name: place.name,
        area: place.area,
        outcome: "failed",
        reason: error instanceof Error ? error.message.slice(0, 160) : "Import failed.",
      });
    }
  }

  if (added > 0) await runSeedRouteStops(deps);

  return { ok: true, results, summary: summarizeOutcomes(results) };
}

/**
 * Imports up to 8 custom place names for a chosen area.
 * Deduplicates against existing rows in that area; backfills missing fields on existing matches or inserts unverified drafts.
 */
export async function importCustomChunk(
  input: { area: PlaceArea; names: string[]; enrichWithGoogle?: boolean },
  deps?: BulkServiceDeps,
): Promise<BulkChunkResponse> {
  if (!(PLACE_AREAS as readonly string[]).includes(input.area)) {
    throw new Error(`Invalid area: ${input.area}`);
  }
  assertChunkLimit(input.names.length, "names");

  const enrichWithGoogle = input.enrichWithGoogle !== false;
  const fetchPlace = deps?.fetchPlace ?? googlePlaceFacts;
  const now = (deps?.now ?? (() => new Date().toISOString()))();
  const rows = await selectAllBulkRows();
  const seenInChunk = new Set<string>();
  const results: BulkItemResult[] = [];

  for (const rawName of input.names) {
    const cleaned = cleanPlaceName(rawName);
    if (cleaned.length < 2) {
      results.push({ input: rawName, name: rawName, area: input.area, outcome: "failed", reason: "Place name must be at least 2 characters." });
      continue;
    }
    const chunkKey = cleaned.toLowerCase();
    if (seenInChunk.has(chunkKey)) {
      results.push({ input: rawName, name: cleaned, area: input.area, outcome: "skipped", reason: "Duplicate in this batch." });
      continue;
    }
    seenInChunk.add(chunkKey);

    try {
      const existing = findExistingAttraction({ name: cleaned, area: input.area }, rows);
      if (existing) {
        if (!enrichWithGoogle || !needsBackfill(existing)) {
          results.push({ input: rawName, id: existing.id, name: existing.name, area: existing.area, outcome: "skipped", reason: "Already in library." });
          continue;
        }
        const facts = await fetchPlace({ placeId: existing.googlePlaceId, query: `${existing.name}, ${existing.area || input.area}` });
        if (!facts) {
          results.push({ input: rawName, id: existing.id, name: existing.name, area: existing.area, outcome: "skipped", reason: "Already in library (not found on Google Maps)." });
          continue;
        }
        const filled = await applyMissingPatchToRow(existing, facts, input.area, now);
        results.push(
          filled.length
            ? { input: rawName, id: existing.id, name: existing.name, area: existing.area, outcome: "updated", filled }
            : { input: rawName, id: existing.id, name: existing.name, area: existing.area, outcome: "skipped", reason: "Already complete." },
        );
        continue;
      }

      const facts = enrichWithGoogle ? await fetchPlace({ query: `${cleaned}, ${input.area}` }) : null;
      if (facts) {
        const matchedAfterLookup = findExistingAttraction({ googlePlaceId: facts.placeId, name: facts.name, area: input.area }, rows);
        if (matchedAfterLookup) {
          const filled = await applyMissingPatchToRow(matchedAfterLookup, facts, input.area, now);
          results.push(
            filled.length
              ? { input: rawName, id: matchedAfterLookup.id, name: matchedAfterLookup.name, area: matchedAfterLookup.area, outcome: "updated", filled }
              : { input: rawName, id: matchedAfterLookup.id, name: matchedAfterLookup.name, area: matchedAfterLookup.area, outcome: "skipped", reason: "Already in library." },
          );
          continue;
        }
      }

      const filled: string[] = [];
      let category: PlaceType = categoryOfWord(cleaned) ?? "sight";
      if (facts) {
        const fromGoogle = categoryFromGoogle(facts.primaryType, facts.types);
        if (fromGoogle && (category === "sight" || fromGoogle !== "sight")) {
          category = fromGoogle;
          if (fromGoogle !== "sight") filled.push("category");
        }
        filled.push("location");
        if (facts.placeId) filled.push("googlePlaceId");
        if (facts.address) filled.push("address");
        if (facts.hours?.openTime || facts.hours?.closeTime) filled.push("hours");
      }

      const draft = attractionSchema.parse({
        name: cleaned,
        area: input.area,
        address: facts?.address || null,
        latitude: facts ? facts.lat : null,
        longitude: facts ? facts.lng : null,
        googlePlaceId: facts?.placeId || null,
        category,
        openTime: facts?.hours?.openTime ?? null,
        closeTime: facts?.hours?.closeTime ?? null,
        closedDays: facts?.hours?.closedDays ?? [],
        durationMin: 60,
        internalNotes: filled.length ? appendAuditNote(CUSTOM_DRAFT_NOTE, filled, now) : CUSTOM_DRAFT_NOTE,
        published: false,
        status: "active",
      });

      const id = await saveAttraction(draft);
      rows.push({
        id,
        name: draft.name,
        area: draft.area,
        address: draft.address,
        latitude: draft.latitude,
        longitude: draft.longitude,
        googlePlaceId: draft.googlePlaceId,
        category: draft.category,
        openTime: draft.openTime,
        closeTime: draft.closeTime,
        closedDaysJson: JSON.stringify(draft.closedDays),
        internalNotes: draft.internalNotes,
        seedKey: null,
        status: draft.status,
      });

      results.push({
        input: rawName,
        id,
        name: draft.name,
        area: draft.area,
        outcome: "added",
        ...(filled.length ? { filled } : {}),
        ...(enrichWithGoogle && !facts ? { reason: "Added as draft (Google Maps lookup returned no match)." } : {}),
      });
    } catch (error) {
      results.push({
        input: rawName,
        name: cleaned,
        area: input.area,
        outcome: "failed",
        reason: error instanceof Error ? error.message.slice(0, 160) : "Import failed.",
      });
    }
  }

  return { ok: true, results, summary: summarizeOutcomes(results) };
}

/**
 * Backfills missing coordinates, opening hours, address, Google Place ID, area, and generic category
 * for up to 8 existing attraction IDs. Never overwrites existing non-empty staff-entered fields.
 */
export async function backfillAttractionsChunk(
  input: { ids: string[] },
  deps?: BulkServiceDeps,
): Promise<BulkChunkResponse> {
  assertChunkLimit(input.ids.length, "ids");
  const uniqueIds = [...new Set(input.ids.map((id) => id.trim()).filter(Boolean))];
  assertChunkLimit(uniqueIds.length, "ids");

  const fetchPlace = deps?.fetchPlace ?? googlePlaceFacts;
  const now = (deps?.now ?? (() => new Date().toISOString()))();

  const dbRows = await getDb()
    .select({
      id: attractions.id,
      name: attractions.name,
      area: attractions.area,
      address: attractions.address,
      latitude: attractions.latitude,
      longitude: attractions.longitude,
      googlePlaceId: attractions.googlePlaceId,
      category: attractions.category,
      openTime: attractions.openTime,
      closeTime: attractions.closeTime,
      closedDaysJson: attractions.closedDaysJson,
      internalNotes: attractions.internalNotes,
      seedKey: attractions.seedKey,
      status: attractions.status,
    })
    .from(attractions)
    .where(inArray(attractions.id, uniqueIds));

  const rowById = new Map<string, BulkAttractionRow>(dbRows.map((r) => [r.id, r]));
  const results: BulkItemResult[] = [];

  for (const id of uniqueIds) {
    const row = rowById.get(id);
    if (!row) {
      results.push({ input: id, id, name: id, outcome: "not_found", reason: "Attraction not found." });
      continue;
    }
    if (!needsBackfill(row)) {
      results.push({ input: id, id: row.id, name: row.name, area: row.area, outcome: "skipped", reason: "No missing fields." });
      continue;
    }

    try {
      const query = [row.name, row.area].filter(Boolean).join(", ");
      const facts = await fetchPlace({ placeId: row.googlePlaceId, query });
      if (!facts) {
        results.push({
          input: id,
          id: row.id,
          name: row.name,
          area: row.area,
          outcome: "not_found",
          reason: "Not found on Google Maps (or Google Maps is not connected).",
        });
        continue;
      }

      const filled = await applyMissingPatchToRow(row, facts, null, now);
      if (!filled.length) {
        results.push({
          input: id,
          id: row.id,
          name: row.name,
          area: row.area,
          outcome: "skipped",
          reason: "Google Maps had no additional missing fields.",
        });
      } else {
        results.push({
          input: id,
          id: row.id,
          name: row.name,
          area: row.area,
          outcome: "updated",
          filled,
        });
      }
    } catch (error) {
      results.push({
        input: id,
        id: row.id,
        name: row.name,
        area: row.area,
        outcome: "failed",
        reason: error instanceof Error ? error.message.slice(0, 160) : "Backfill failed.",
      });
    }
  }

  return { ok: true, results, summary: summarizeOutcomes(results) };
}
