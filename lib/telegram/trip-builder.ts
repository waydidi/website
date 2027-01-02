import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { attractions } from "@/db/schema";
import { attractionSchema, attractionsById, attractionView, listAttractions, saveAttraction } from "@/lib/attractions";
import { findPlace } from "@/lib/cee/quotes";
import { sendTripEmail } from "@/lib/email";
import { MAX_GALLERY_PHOTOS, type PlaceArea } from "@/lib/place-taxonomy";
import { putFile } from "@/lib/file-store";
import { publicSiteUrl } from "@/lib/site";
import { HOURLY_MIN_HOURS } from "@/lib/hourly-area-pricing";
import { getTrip, groupDays, inputFromRow, planFor, saveTrip, sendTripDays, splitTrip, suggestedTransport, tripSchema, tripSnapshot, type TripInput, type TripRow } from "@/lib/smart-trips";
import type { PlaceOption } from "@/lib/trip-chat-rules";
import { chatPlanConfigured, draftFromChat, type ModelCall } from "@/lib/trip-from-chat";
import { dateLocale, fill, tripWords } from "@/lib/trip-i18n";
import { itineraryPdf } from "@/lib/trip-itinerary-file";
import { MAX_DAY_HOURS, MAX_TRIP_DAYS, shareByWeight, splitIntoDays, type SplitBase } from "@/lib/trip-split";
import { VEHICLES } from "@/lib/vehicles";
import { esc } from "./cards";
import { downloadFile, editIn, sendDocument, sendTo, tg, telegramChatId, type InlineKeyboard, type TelegramMessage } from "./client";
import {
  FAR_APART_KM, PLACE_HELP, placeFiledTh, placeUnknownTh,
  VEHICLE_CANONICAL_LINE, VEHICLE_ORDER,
  attractionNeedsGoogleEnrichment, buildAttractionEnrichment, detectImageMagic, extractCustomerContact,
  extractLatestDateFromLines, farApartTh, farthestPair, hoursFromGoogle, matchPlace, namedVehicle, nextTripLanguage,
  packageOptions, parseNumericPriceReply, parsePlaceCommand, parsePlaceDetails, parseStaffPrice,
  parseTripCommand, parseTypedTrip, pickVehicle, placeHoursLineTh, tripBuilderOn, tripChargeHours,
  tripHelpMessage, tripMultidayOn, tripText, validateGooglePhotoName, validateGooglePhotoUri, wantsTripGuide,
  type GooglePeriod, type PlaceHours,
} from "./trip-builder-rules";
import {
  MAX_TRIP_LINE, TRIP_DRAFT_HOURS, crossCheck, customerForwardMessage, isCancelTrip,
  latestPrice, tripDraftReady, tripDraftSummary,
  type DraftPlace, type Located, type MultidayPreviewDay, type TripDraftState,
} from "./trip-draft-rules";
import {
  buildCityTripList, formatCityTripListTh, formatTemplateListTh, matchStaticTemplate,
  parseCityBrowseCommand, parseTemplateCommand, parseTripTemplatePickCallback,
  resolveDbTemplate, resolvePackageTemplate, STATIC_TRIP_TEMPLATES,
  type DbPackageRow, type DbTemplateRow, type ResolvedTemplate,
} from "./trip-templates";
import { alertAiOutOfCredit } from "./ai-credit-alert";
import { areaOf, categoryFromGoogle } from "@/lib/place-words";
import { fmt, nearestFirst, schedule, type AttractionData, type BestTime, type TripStop } from "@/lib/trip-plan";

// /add_trip and /add_attraction in the Admin group (team list only; the webhook checks that). /add_trip builds a smart trip from the
// staff's text, sends it (freezes the version and makes the link) and posts the link, customer forward message and PDF back to the Admin
// group. The bot never auto-emails the customer: emailing requires an explicit 2-step admin tap (tpe_ask -> tpe_go).
// Off until TELEGRAM_TRIP_BUILDER=1.

type Stmt = {
  first: <T>() => Promise<T | null>;
  all: <T>() => Promise<{ results: T[] }>;
  run: () => Promise<{ meta: { changes: number } }>;
};
type Db = { prepare: (sql: string) => { bind: (...v: unknown[]) => Stmt }; batch: (statements: Stmt[]) => Promise<unknown> };
const db = () => env.DB as unknown as Db;
const vars = () => env as unknown as Record<string, string | undefined>;

/** A place on Google Maps: where it is, its opening hours, types, address, and optional first photo metadata (never fetched during draft). */
export type PlaceInfo = {
  lat: number; lng: number; hours: PlaceHours | null;
  primaryType?: string | null; types?: string[]; address?: string | null; placeId?: string | null;
  photoName?: string | null; photoAuthor?: string | null;
};
export type BuilderDeps = {
  call?: ModelCall;
  locate?: (text: string) => Promise<{ lat: number; lng: number; name?: string; address?: string } | null>;
  place?: (text: string) => Promise<PlaceInfo | null>;
  /** The hourly-rate price of a day (city text, hours, car); null when the area has no rate. */
  rate?: (city: string, hours: number, vehicle: string) => Promise<number | null>;
  /** Optional email sender override for tests (defaults to sendTripEmail). */
  sendEmail?: typeof sendTripEmail;
  today?: string;
};

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_GOOGLE_PHOTO_BYTES = 3 * 1024 * 1024;
const MAX_GOOGLE_LOOKUPS = 12;
const MAX_QUICK_HOURS = 16;
const DRAFT_RATE_LIMIT_MAX = 20;
const DRAFT_RATE_LIMIT_WINDOW_MS = 10 * 60_000;
const PROMPT_TTL_MS = 30 * 60_000;
const EMAIL_RETRY_COOLDOWN_MS = 60_000;
const EMAIL_PER_TRIP_24H_CAP = 3;
const EMAIL_GROUP_1H_CAP = 20;

/** Google Maps is set up. Without it /add_trip still works: the pickup and drop-off are kept as typed and only places in Admin → Attractions are used. */
const mapsOn = () => Boolean(vars().GOOGLE_MAPS_SERVER_KEY);

const customerEmailSchema = tripSchema.innerType().shape.customerEmail;
function validCustomerEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || /[\r\n\s]/.test(trimmed)) return null;
  const parsed = customerEmailSchema.safeParse(trimmed);
  return parsed.success && typeof parsed.data === "string" ? parsed.data : null;
}


async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

let ready: Promise<unknown> | null = null;
function ensureTable() {
  return (ready ??= db().prepare("CREATE TABLE IF NOT EXISTS telegram_trip_builder (chat_id TEXT NOT NULL, message_id INTEGER NOT NULL, kind TEXT NOT NULL, ref_id TEXT, created_at TEXT NOT NULL, PRIMARY KEY (chat_id, message_id))").bind().run()
    .catch((e) => { ready = null; throw e; }));
}
/** Claims a Telegram message once, so a webhook retry or two deliveries cannot build two trips or add a place twice. */
async function claim(chatId: string, messageId: number, kind: string) {
  await ensureTable();
  const r = await db().prepare("INSERT OR IGNORE INTO telegram_trip_builder(chat_id,message_id,kind,ref_id,created_at) VALUES(?,?,?,NULL,?)").bind(chatId, messageId, kind, new Date().toISOString()).run();
  return r.meta.changes > 0;
}
const remember = (chatId: string, messageId: number, kind: string, refId: string) =>
  db().prepare("INSERT OR REPLACE INTO telegram_trip_builder(chat_id,message_id,kind,ref_id,created_at) VALUES(?,?,?,?,?)").bind(chatId, messageId, kind, refId, new Date().toISOString()).run();

/** A place lookup on Google Maps Places API v1 (requests places.photos metadata only; never downloads photo bytes during draft). */
async function defaultPlaceInfo(text: string): Promise<PlaceInfo | null> {
  const key = vars().GOOGLE_MAPS_SERVER_KEY;
  if (!key) return null;
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST", signal: AbortSignal.timeout(8000),
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "places.id,places.location,places.regularOpeningHours.periods,places.primaryType,places.types,places.formattedAddress,places.photos",
    },
    body: JSON.stringify({
      textQuery: text.slice(0, 200), regionCode: "TH", languageCode: "en", pageSize: 1,
      locationRestriction: { rectangle: { low: { latitude: 5.5, longitude: 97.3 }, high: { latitude: 20.5, longitude: 105.7 } } },
    }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const data = await res.json().catch(() => ({})) as {
    places?: {
      id?: string;
      location?: { latitude?: number; longitude?: number };
      regularOpeningHours?: { periods?: GooglePeriod[] };
      primaryType?: string;
      types?: string[];
      formattedAddress?: string;
      photos?: { name?: string; authorAttributions?: { displayName?: string }[] }[];
    }[];
  };
  const p = data.places?.[0], lat = p?.location?.latitude, lng = p?.location?.longitude;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  const firstPhoto = p?.photos?.[0];
  const photoName = validateGooglePhotoName(firstPhoto?.name);
  const photoAuthor = firstPhoto?.authorAttributions?.[0]?.displayName?.replace(/[\r\n]+/g, " ").trim().slice(0, 120) || null;
  return {
    lat, lng,
    hours: hoursFromGoogle(p?.regularOpeningHours?.periods),
    primaryType: p?.primaryType ?? null,
    types: p?.types ?? [],
    address: p?.formattedAddress ?? null,
    placeId: p?.id ?? null,
    photoName,
    photoAuthor,
  };
}

/** Reads a fetch response stream with a hard byte ceiling (prevents OOM on chunked responses). */
async function readBytesCapped(res: Response, maxBytes: number): Promise<Uint8Array | null> {
  const lenHeader = res.headers.get("content-length");
  if (lenHeader != null) {
    const declared = Number(lenHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
  }
  if (!res.body) {
    const ab = await res.arrayBuffer();
    return ab.byteLength <= maxBytes ? new Uint8Array(ab) : null;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || !value.byteLength) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return null;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/**
 * Post-confirm Google Places v1 cover photo ingestion (SSRF-safe 2-step skipHttpRedirect flow).
 * Called ONLY inside saveGooglePlace() after staff tap สร้างทริป. Fails open (returns null) on any error.
 * Never persists GOOGLE_MAPS_SERVER_KEY, photoUri, or places.googleapis.com URLs.
 */
export async function ingestGooglePlacePhoto(
  placeSeed: string,
  photoName: string | null | undefined,
  authorName?: string | null,
): Promise<{ coverImage: string; imageCredit: string | null } | null> {
  try {
    const validName = validateGooglePhotoName(photoName);
    const key = vars().GOOGLE_MAPS_SERVER_KEY;
    if (!validName || !key) return null;

    // Step A: fetch photoUri metadata using header key only (never in query string), refusing redirects.
    const metaRes = await fetch(`https://places.googleapis.com/v1/${validName}/media?maxWidthPx=1200&skipHttpRedirect=true`, {
      method: "GET",
      headers: { "X-Goog-Api-Key": key },
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    if (!metaRes.ok) return null;
    const meta = await metaRes.json().catch(() => null) as { photoUri?: unknown } | null;
    const validUri = validateGooglePhotoUri(meta?.photoUri);
    if (!validUri) return null;

    // Step B: download bytes from strict lh3-6.googleusercontent.com allowlist WITHOUT X-Goog-Api-Key, refusing 3xx.
    const imgRes = await fetch(validUri, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    if (!imgRes.ok) return null;

    const bytes = await readBytesCapped(imgRes, MAX_GOOGLE_PHOTO_BYTES);
    if (!bytes || bytes.byteLength < 12) return null;

    const magic = detectImageMagic(bytes);
    if (!magic) return null;

    const hex = await sha256Hex(`gplace-photo:${placeSeed || validName}`);
    const fileName = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}.${magic.ext}`;
    await putFile(`blog/${fileName}`, bytes, magic.mime);
    const cleanAuthor = (authorName ?? "").replace(/[\r\n]+/g, " ").trim();
    const imageCredit = cleanAuthor ? `Google Maps / ${cleanAuthor}`.slice(0, 120) : null;
    return { coverImage: `/api/blog-images/${fileName}`, imageCredit };
  } catch {
    return null;
  }
}

const bangkokToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
const thaiDate = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "-");
const thb = (n: number) => `THB ${n.toLocaleString("en-US")}`;

/** True when the message was /add_trip, /add_attraction, or a reply to a trip draft / price prompt (handled here). */
export async function handleTripBuilder(m: TelegramMessage, member: { display_name: string } | null, deps: BuilderDeps = {}) {
  const raw = (m.text ?? m.caption ?? "").trim(), chatId = String(m.chat.id);
  const trip = parseTripCommand(raw), place = trip === null ? parsePlaceCommand(raw) : null;
  if (trip === null && place === null) return handleTripDraftReply(m, member, deps).catch(async (error) => {
    console.error("trip draft reply failed", error instanceof Error ? error.message : "unknown");
    await sendTo(chatId, "⚠️ แก้ร่างทริปไม่สำเร็จ ลองตอบกลับอีกครั้ง", undefined, m.message_id).catch(() => undefined);
    return true;
  });
  const reply = (text: string) => sendTo(chatId, text, undefined, m.message_id).catch(() => undefined);
  if (chatId !== telegramChatId()) return true; // only the Admin group
  if (!member) { await reply(`เฉพาะทีม Waydidi ใน Telegram เท่านั้นที่ใช้ /add_trip และ /add_attraction ได้ Telegram ID ของคุณคือ <code>${m.from?.id ?? "unknown"}</code>`); return true; }
  if (!tripBuilderOn(vars())) { await reply("คำสั่ง /add_trip และ /add_attraction ยังไม่ได้เปิดใช้ (เจ้าของตั้ง TELEGRAM_TRIP_BUILDER=1 ใน Cloudflare)"); return true; }
  try {
    if (trip !== null) await buildTrip(trip, m, member, reply, deps);
    else await addPlace(place!, m, reply, deps);
  } catch (error) {
    console.error("trip builder failed", error instanceof Error ? error.message : "unknown");
    await reply(trip !== null ? "⚠️ สร้างทริปไม่สำเร็จ ส่ง /add_trip ใหม่อีกครั้ง (ข้อความใหม่)" : "⚠️ บันทึกสถานที่ไม่สำเร็จ ส่ง /add_attraction ใหม่อีกครั้ง");
  }
  return true;
}

// ── /add_trip: read freely, check first, build after the tap ─────────────────────────────────────────────────────────

type DraftRow = {
  id: string; chat_id: string; request_message_id: number; created_by_name: string; lines_json: string; replied_chat: string | null;
  version: number; status: string; state_json: string | null; updated_at: string;
};
type PromptRow = {
  telegram_message_id: number; kind: "draft_price" | "missing_rate"; target_id: string;
  expected_version: string; telegram_user_id: string; used_at: string | null; created_at: string;
};

let draftReady: Promise<unknown> | null = null;
/** Also in drizzle/0126_telegram_trip_drafts.sql and 0153_telegram_trip_v2.sql; created lazily for Workers Builds. */
const ensureDrafts = () => (draftReady ??= (async () => {
  await db().prepare(`CREATE TABLE IF NOT EXISTS telegram_trip_drafts (id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, request_message_id INTEGER NOT NULL,
    created_by TEXT NOT NULL, created_by_name TEXT NOT NULL, lines_json TEXT NOT NULL DEFAULT '[]', replied_chat TEXT, version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'draft', state_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`).bind().run();
  await db().prepare("CREATE UNIQUE INDEX IF NOT EXISTS telegram_trip_drafts_request ON telegram_trip_drafts(chat_id, request_message_id)").bind().run();
  await db().prepare("CREATE TABLE IF NOT EXISTS telegram_trip_draft_messages (chat_id TEXT NOT NULL, message_id INTEGER NOT NULL, draft_id TEXT NOT NULL, PRIMARY KEY (chat_id, message_id))").bind().run();
  await db().prepare(`CREATE TABLE IF NOT EXISTS telegram_trip_prompts (
    telegram_message_id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK(kind IN ('draft_price','missing_rate')),
    target_id TEXT NOT NULL,
    expected_version TEXT NOT NULL,
    telegram_user_id TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL)`).bind().run();
  await db().prepare("CREATE INDEX IF NOT EXISTS idx_telegram_trip_prompts_created ON telegram_trip_prompts(created_at)").bind().run();
  await db().prepare(`CREATE TABLE IF NOT EXISTS telegram_trip_emails (
    trip_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    recipient_hash TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('sending','sent','failed')),
    sent_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (trip_id, version))`).bind().run();
  await db().prepare("CREATE INDEX IF NOT EXISTS idx_telegram_trip_emails_created ON telegram_trip_emails(created_at)").bind().run();
  await db().prepare(`CREATE TABLE IF NOT EXISTS telegram_trip_intake_prompts (
    chat_id TEXT NOT NULL,
    message_id INTEGER NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (chat_id, message_id))`).bind().run();
  await db().prepare("CREATE INDEX IF NOT EXISTS idx_telegram_trip_intake_created ON telegram_trip_intake_prompts(created_at)").bind().run();
})().catch((e) => { draftReady = null; throw e; }));

const MAX_LINES = 12;
const parse = <T>(json: string | null, fallback: T): T => { try { return json ? JSON.parse(json) as T : fallback; } catch { return fallback; } };
const fresh = (row: { updated_at: string }) => Date.now() - Date.parse(row.updated_at) < TRIP_DRAFT_HOURS * 3_600_000;

/** Scrub ALL draft PII on every terminal transition (built, cancelled, failed). */
async function scrubDraftTerminal(id: string, status: "built" | "cancelled" | "failed", expectedVersion?: number) {
  const now = new Date().toISOString();
  if (expectedVersion !== undefined) {
    return db()
      .prepare("UPDATE telegram_trip_drafts SET status=?, replied_chat=NULL, lines_json='[]', state_json=NULL, updated_at=? WHERE id=? AND status='draft' AND version=?")
      .bind(status, now, id, expectedVersion)
      .run();
  }
  return db()
    .prepare("UPDATE telegram_trip_drafts SET status=?, replied_chat=NULL, lines_json='[]', state_json=NULL, updated_at=? WHERE id=?")
    .bind(status, now, id)
    .run();
}

/** Prune expired drafts (>48h), orphan draft messages, expired pending rows (>48h), and old prompts (>24h). */
async function pruneExpiredDraftData(now: Date) {
  const draftCutoff = new Date(now.getTime() - TRIP_DRAFT_HOURS * 3_600_000).toISOString();
  const promptCutoff = new Date(now.getTime() - 24 * 3_600_000).toISOString();
  await ensurePending();
  await db().batch([
    db().prepare("DELETE FROM telegram_trip_drafts WHERE updated_at < ? AND status <> 'building'").bind(draftCutoff),
    db().prepare("DELETE FROM telegram_trip_draft_messages WHERE draft_id NOT IN (SELECT id FROM telegram_trip_drafts)").bind(),
    db().prepare("DELETE FROM telegram_trip_pending WHERE created_at < ?").bind(draftCutoff),
    db().prepare("DELETE FROM telegram_trip_prompts WHERE created_at < ?").bind(promptCutoff),
    db().prepare("DELETE FROM telegram_trip_intake_prompts WHERE created_at < ?").bind(promptCutoff),
  ]);
}

async function checkDraftRateLimit(chatId: string, now: Date): Promise<boolean> {
  const windowStart = new Date(now.getTime() - DRAFT_RATE_LIMIT_WINDOW_MS).toISOString();
  const row = await db()
    .prepare("SELECT COUNT(*) AS n FROM telegram_trip_drafts WHERE chat_id = ? AND created_at > ?")
    .bind(chatId, windowStart)
    .first<{ n: number }>();
  return Number(row?.n ?? 0) < DRAFT_RATE_LIMIT_MAX;
}

type ActiveAttractionMap = ReadonlyMap<string, { id: string; name: string; durationMin: number; row: ReturnType<typeof attractionView> }>;

async function listInternalDbTemplates(): Promise<DbTemplateRow[]> {
  const res = await db()
    .prepare("SELECT id, title, template_name AS templateName, area, duration_hours AS durationHours, start_time AS startTime, vehicle, language, stops_json AS stopsJson FROM smart_trips WHERE is_template = 1 AND agency_id IS NULL ORDER BY updated_at DESC LIMIT 60")
    .bind()
    .all<DbTemplateRow>()
    .catch(() => ({ results: [] }));
  return res.results;
}

async function listInternalTripPackages(): Promise<DbPackageRow[]> {
  const res = await db()
    .prepare(`SELECT p.id, p.name, p.city, p.kind, p.prices_json AS pricesJson, p.start_times_json AS startTimesJson,
        p.template_id AS templateId, t.title AS templateTitle, t.area AS templateArea,
        t.duration_hours AS durationHours, t.start_time AS startTime, t.vehicle, t.language, t.stops_json AS stopsJson
      FROM trip_packages p
      INNER JOIN smart_trips t ON t.id = p.template_id
      WHERE t.is_template = 1 AND t.agency_id IS NULL
      ORDER BY p.sort_order ASC, p.name ASC
      LIMIT 60`)
    .bind()
    .all<DbPackageRow>()
    .catch(() => ({ results: [] }));
  return res.results;
}

async function loadActiveAttractionMap(): Promise<ActiveAttractionMap> {
  const list = await listAttractions();
  return new Map(list.map((a) => [a.id, { id: a.id, name: a.customerName || a.name, durationMin: a.durationMin, row: a }]));
}

/** Deterministic negative integer key for callback-created drafts so multiple taps on one city list never collide while duplicate callback deliveries stay idempotent. */
async function callbackRequestKey(callbackId: string): Promise<number> {
  const hex = await sha256Hex(`tpt-cb:${callbackId}`);
  const n = Number.parseInt(hex.slice(0, 12), 16);
  return -(n || 1);
}

/**
 * Shared non-PII draft creator for /add_trip template <query> and 1-tap city-list buttons (tpt_*).
 * Enforces draft rate limit and enters the standard check-first draft summary flow.
 */
async function createDraftFromResolvedTemplate(
  resolved: ResolvedTemplate,
  opts: {
    chatId: string;
    requestMessageId: number;
    replyToMessageId?: number;
    userId: string;
    userName: string;
    activeById?: ActiveAttractionMap;
  },
  deps: BuilderDeps,
): Promise<{ ok: true; draftId: string } | { ok: false; reason: "rate_limit" | "duplicate" }> {
  await ensureDrafts();
  const now = new Date();
  await pruneExpiredDraftData(now);
  if (!(await checkDraftRateLimit(opts.chatId, now))) {
    return { ok: false, reason: "rate_limit" };
  }

  const id = crypto.randomUUID();
  const seedLine = [
    `Trip: ${resolved.title}`,
    resolved.area ? `Area: ${resolved.area}` : "",
    `Stops: ${resolved.stops.map((s) => s.name).join(", ")}`,
    `pickup ${resolved.startTime}`,
    `trip ${resolved.durationHours} hours`,
    VEHICLE_CANONICAL_LINE[resolved.vehicle],
    `Language: ${resolved.language}`,
  ].filter(Boolean).join(", ");

  const claimed = await db()
    .prepare(`INSERT OR IGNORE INTO telegram_trip_drafts(id,chat_id,request_message_id,created_by,created_by_name,lines_json,replied_chat,version,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,NULL,1,'draft',?,?)`)
    .bind(id, opts.chatId, opts.requestMessageId, opts.userId, opts.userName, JSON.stringify([seedLine]), now.toISOString(), now.toISOString())
    .run();
  if (!claimed.meta.changes) return { ok: false, reason: "duplicate" };

  const activeById = opts.activeById ?? (await loadActiveAttractionMap());

  // Map template stops against active attractions (or Google lookup if static preset stop isn't in DB yet).
  let googleLookups = 0;
  const places: DraftPlace[] = await Promise.all(
    resolved.stops.slice(0, MAX_GOOGLE_LOOKUPS).map(async (s, idx): Promise<DraftPlace> => {
      const stopId = `tpl-${idx + 1}`;
      const matched = (s.attractionId ? activeById.get(s.attractionId)?.row : undefined)
        ?? (await findByName(s.name, resolved.area).then((r) => (r ? attractionView(r) : null)));
      if (matched) {
        return {
          stopId,
          name: matched.customerName || matched.name,
          attractionId: matched.id,
          lat: matched.latitude,
          lng: matched.longitude,
          durationMin: matched.durationMin > 0 ? matched.durationMin : s.durationMin,
          priority: "must",
        };
      }
      if (!mapsOn() || googleLookups >= MAX_GOOGLE_LOOKUPS) {
        return { stopId, name: s.name, attractionId: null, lat: null, lng: null, durationMin: s.durationMin, priority: "must", notFound: true, ...(mapsOn() ? {} : { notInList: true }) };
      }
      googleLookups += 1;
      const info = await (deps.place ?? defaultPlaceInfo)([s.name, resolved.area].filter(Boolean).join(", ")).catch(() => null);
      if (!info) {
        return { stopId, name: s.name, attractionId: null, lat: null, lng: null, durationMin: s.durationMin, priority: "must", notFound: true };
      }
      return {
        stopId,
        name: s.name,
        attractionId: null,
        lat: info.lat,
        lng: info.lng,
        durationMin: s.durationMin,
        priority: "must",
        fromGoogle: {
          openTime: info.hours?.openTime ?? null,
          closeTime: info.hours?.closeTime ?? null,
          closedDays: info.hours?.closedDays ?? [],
          category: categoryFromGoogle(info.primaryType, info.types) ?? null,
          area: areaOf(info.address) ?? areaOf(resolved.area) ?? null,
          address: info.address ? info.address.slice(0, 300) : null,
          googlePlaceId: info.placeId ? info.placeId.slice(0, 200) : null,
          photoName: info.photoName ?? null,
          photoAuthor: info.photoAuthor ?? null,
        },
      };
    }),
  );

  // Enter normal check-first draft flow: no date, people, pickup, or PII copied from template.
  const baseState: TripDraftState = {
    title: resolved.title,
    area: resolved.area,
    language: resolved.language,
    notes: null,
    tripDate: null,
    startTime: resolved.startTime,
    hours: resolved.durationHours,
    hoursGiven: true,
    adults: 2,
    children: 0,
    peopleGiven: false,
    bags: 0,
    pickup: null,
    dropoff: null,
    car: { ok: true, vehicle: resolved.vehicle, named: true },
    price: null,
    priceAmbiguous: [],
    rate: null,
    places,
    times: [],
    endAt: null,
    moved: [],
    warnings: [],
    unsure: [],
    farApart: null,
    multiday: null,
    suggested: false,
    today: deps.today ?? bangkokToday(),
  };
  const state = places.some((p) => !p.notFound) ? await planTripDraft(baseState, deps) : baseState;
  await db().prepare("UPDATE telegram_trip_drafts SET state_json=?,updated_at=? WHERE id=?").bind(JSON.stringify(state), new Date().toISOString(), id).run();
  await postTripSummary({ id, chat_id: opts.chatId, version: 1 }, state, opts.replyToMessageId);
  return { ok: true, draftId: id };
}

async function sendCityTripList(area: PlaceArea, m: TelegramMessage, deps: BuilderDeps = {}) {
  const chatId = String(m.chat.id);
  const [packages, templates, activeById] = await Promise.all([
    listInternalTripPackages(),
    listInternalDbTemplates(),
    loadActiveAttractionMap(),
  ]);
  const { items, availableAreas } = buildCityTripList(area, {
    packages,
    templates,
    activeAttractionsById: activeById,
  });
  const formatted = formatCityTripListTh(area, items, availableAreas, deps.today ?? bangkokToday());
  await sendTo(chatId, formatted.text, formatted.keyboard, m.message_id).catch(() => undefined);
}

async function startDraftFromTemplate(
  tplQuery: string,
  m: TelegramMessage,
  member: { display_name: string },
  reply: (t: string) => Promise<unknown>,
  deps: BuilderDeps,
) {
  const chatId = String(m.chat.id);
  const dbRows = await listInternalDbTemplates();
  if (!tplQuery) {
    await reply(formatTemplateListTh(dbRows));
    return;
  }

  const activeById = await loadActiveAttractionMap();
  let resolved: ResolvedTemplate | null = null;

  const staticHit = matchStaticTemplate(tplQuery);
  if (staticHit) {
    resolved = {
      source: "static",
      label: staticHit.slug,
      title: staticHit.title,
      area: staticHit.area,
      durationHours: staticHit.durationHours,
      startTime: staticHit.startTime,
      vehicle: staticHit.vehicle,
      language: staticHit.language,
      stops: staticHit.stops,
    };
  } else {
    const qLower = tplQuery.toLowerCase();
    const dbHit = dbRows.find((r) => (r.templateName ?? "").toLowerCase() === qLower || r.title.toLowerCase() === qLower)
      ?? dbRows.find((r) => (r.templateName ?? "").toLowerCase().includes(qLower) || r.title.toLowerCase().includes(qLower));
    if (dbHit) resolved = resolveDbTemplate(dbHit, activeById);
  }

  if (!resolved) {
    await reply(`ไม่พบเทมเพลต “${esc(tplQuery)}”\n\n${formatTemplateListTh(dbRows)}`);
    return;
  }

  const created = await createDraftFromResolvedTemplate(
    resolved,
    {
      chatId,
      requestMessageId: m.message_id,
      replyToMessageId: m.message_id,
      userId: String(m.from?.id ?? ""),
      userName: member.display_name,
      activeById,
    },
    deps,
  );
  if (!created.ok && created.reason === "rate_limit") {
    await reply("⚠️ สร้างร่างทริปครบ 20 ครั้งใน 10 นาทีแล้ว กรุณารอสักครู่แล้วลองใหม่");
  }
}

async function buildTrip(details: string, m: TelegramMessage, member: { display_name: string }, reply: (t: string) => Promise<unknown>, deps: BuilderDeps) {
  const chatId = String(m.chat.id);
  const tpl = parseTemplateCommand(details);
  if (tpl.isTemplate) {
    await startDraftFromTemplate(tpl.query, m, member, reply, deps);
    return;
  }

  // "Paste a chat": /add_trip sent as a reply to the customer's chat (pasted or forwarded into the group). Not to a bot message.
  const replied = m.reply_to_message && !m.reply_to_message.from?.is_bot ? (m.reply_to_message.text ?? m.reply_to_message.caption ?? "").trim() : "";
  if (!replied) {
    const cityArea = parseCityBrowseCommand(details);
    if (cityArea) {
      await sendCityTripList(cityArea, m, deps);
      return;
    }
  }
  if (!replied && wantsTripGuide(details)) {
    const today = deps.today ?? bangkokToday();
    const sent = await sendTo(chatId, tripHelpMessage(today), undefined, m.message_id).catch(() => null);
    if (sent?.message_id) {
      await ensureDrafts();
      await db()
        .prepare("INSERT OR REPLACE INTO telegram_trip_intake_prompts(chat_id,message_id,created_by,created_at) VALUES(?,?,?,?)")
        .bind(chatId, sent.message_id, String(m.from?.id ?? ""), new Date().toISOString())
        .run();
    }
    return;
  } // "/add_trip", "/add_trip help", "/add_trip create a new trip"
  if (!deps.call && !chatPlanConfigured()) { await reply("ยังไม่ได้เปิดผู้ช่วย AI (ANTHROPIC_API_KEY) จึงอ่าน /add_trip ไม่ได้"); return; }
  if (details.length > MAX_TRIP_LINE) { await reply(`ยาวเกินไป (ไม่เกิน ${MAX_TRIP_LINE.toLocaleString("en-US")} ตัวอักษร)`); return; }
  await ensureDrafts();
  const now = new Date(), id = crypto.randomUUID();
  await pruneExpiredDraftData(now);
  if (!(await checkDraftRateLimit(chatId, now))) {
    await reply("⚠️ สร้างร่างทริปครบ 20 ครั้งใน 10 นาทีแล้ว กรุณารอสักครู่แล้วลองใหม่");
    return;
  }
  // One draft per /add_trip message: a webhook retry or a second delivery finds the same row and does nothing more.
  const claimed = await db().prepare(`INSERT OR IGNORE INTO telegram_trip_drafts(id,chat_id,request_message_id,created_by,created_by_name,lines_json,replied_chat,version,status,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,1,'draft',?,?)`).bind(id, chatId, m.message_id, String(m.from?.id ?? ""), member.display_name, JSON.stringify([details]), replied || null, now.toISOString(), now.toISOString()).run();
  if (!claimed.meta.changes) return;
  await tg("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => undefined);
  const state = await readTripDraft([details], replied, null, deps);
  if ("error" in state) {
    await scrubDraftTerminal(id, "failed");
    await reply(state.error);
    return;
  }
  await db().prepare("UPDATE telegram_trip_drafts SET state_json=?,updated_at=? WHERE id=?").bind(JSON.stringify(state), new Date().toISOString(), id).run();
  await postTripSummary({ id, chat_id: chatId, version: 1 }, state, m.message_id);
}

const tripKeyboard = (d: { id: string; version: number }, s: TripDraftState): InlineKeyboard => [
  tripDraftReady(s)
    ? [{ text: "✅ สร้างทริป", callback_data: `tpd_ok:${d.id}:${d.version}` }, { text: "ยกเลิก", callback_data: `tpd_no:${d.id}:${d.version}` }]
    : [{ text: "ยกเลิก", callback_data: `tpd_no:${d.id}:${d.version}` }],
  [{ text: "🚗 เปลี่ยนรถ", callback_data: `tpd_c:${d.id}:${d.version}` }, { text: "💰 แก้ราคา", callback_data: `tpd_p:${d.id}:${d.version}` }],
  [{ text: "⏱️ +2 ชม.", callback_data: `tpd_h:${d.id}:${d.version}` }, { text: `🌐 ${s.language.toUpperCase()}`, callback_data: `tpd_l:${d.id}:${d.version}` }],
];

const vehiclePickerKeyboard = (d: { id: string; version: number }, s: TripDraftState): InlineKeyboard => {
  const buttons = VEHICLE_ORDER.map((v, i) => ({
    text: `${s.car.ok && s.car.vehicle === v ? "✓ " : ""}${VEHICLES[v].name} (${VEHICLES[v].passengers})`,
    callback_data: `tpd_cs:${d.id}:${d.version}.${i}`,
  }));
  const rows: InlineKeyboard = [];
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  rows.push([{ text: "← กลับ", callback_data: `tpd_cb:${d.id}:${d.version}` }]);
  return rows;
};

/** Posts the summary as a reply and remembers it, so a reply to it reaches this draft. */
async function postTripSummary(d: { id: string; chat_id: string; version: number }, s: TripDraftState, replyTo?: number) {
  const sent = await sendTo(d.chat_id, tripDraftSummary(s), tripKeyboard(d, s), replyTo);
  if (sent?.message_id) await db().prepare("INSERT OR IGNORE INTO telegram_trip_draft_messages(chat_id,message_id,draft_id) VALUES(?,?,?)").bind(d.chat_id, sent.message_id, d.id).run();
}

const defaultLocatePlace = async (text: string): Promise<{ lat: number; lng: number; name?: string; address?: string } | null> => {
  const p = await findPlace(text).catch(() => null);
  return p?.location ? { lat: p.location.latitude, lng: p.location.longitude, name: p.displayName?.text, address: p.formattedAddress } : null;
};

/** A pickup or drop-off on Google Maps (the same lookup as before for the same text, so a correction does not pay twice). */
async function locate(text: string, previous: Located | null, deps: BuilderDeps): Promise<Located> {
  if (!mapsOn()) return { text, found: false, noMaps: true };
  if (previous && previous.text.toLowerCase() === text.toLowerCase() && !(!previous.found && previous.noMaps)) return previous;
  const p = await (deps.locate ?? defaultLocatePlace)(text).catch(() => null) as { lat: number; lng: number; name?: string; address?: string } | null;
  return p ? { text, found: true, name: p.name || text, address: p.address || "", lat: p.lat, lng: p.lng } : { text, found: false };
}

/** The car named in staff's latest line that names one; otherwise the owner's rule by the number of people. */
function carFrom(lines: string[], people: number): TripDraftState["car"] {
  const line = [...lines].reverse().find((l) => namedVehicle(l));
  return pickVehicle(line ?? "", people);
}

/** Latest explicit "Language: en|th|zh" override line from quick-edit so later text replies don't clobber language. */
function languageOverrideFrom(lines: string[]): "en" | "th" | "zh" | null {
  for (const line of [...lines].reverse()) {
    const m = /^Language:\s*(en|th|zh)$/i.exec(line.trim());
    if (m) return m[1].toLowerCase() as "en" | "th" | "zh";
  }
  return null;
}
/** Staff's lines (and a pasted chat) → the checked summary. Reads with AI; looks places up on Google Maps in parallel (nothing saved). */
async function readTripDraft(lines: string[], replied: string, previous: TripDraftState | null, deps: BuilderDeps): Promise<TripDraftState | { error: string }> {
  const today = deps.today ?? bangkokToday();
  const list = await listAttractions();
  const options: PlaceOption[] = list.map((a) => ({ id: a.id, name: a.customerName || a.name, area: a.area, durationMin: a.durationMin, lat: a.latitude, lng: a.longitude, usedIn: 0 }));
  const staff = lines.map((l, i) => (i ? `Correction: ${l}` : l)).join("\n");
  const drafted = await draftFromChat(tripText(staff, replied), options, today, ...(deps.call ? [deps.call] : []));
  if (!drafted.ok) {
    if (drafted.failure?.code === "credit") { await alertAiOutOfCredit(); return { error: "⚠️ เครดิต AI หมด จึงอ่าน /add_trip ไม่ได้ แจ้งแอดมินในกลุ่มให้เติมแล้ว เติมเสร็จส่ง /add_trip ใหม่" }; }
    return { error: `⚠️ ยังไม่ได้สร้างทริป: ${esc(drafted.error)}` };
  }
  const d = drafted.draft;
  const people = d.adults + d.children;
  const typed = !replied && lines.length === 1 ? parseTypedTrip(lines[0], today) : null;
  const extractedDates = extractLatestDateFromLines(replied ? [replied, ...lines] : lines, today);
  let tripDate = d.tripDate;
  let pastDate: string | null = null;
  if (!tripDate) {
    if (extractedDates.date) {
      tripDate = extractedDates.date;
    } else {
      pastDate = d.pastDate ?? extractedDates.pastDate ?? null;
    }
  }
  const unsure = crossCheck({ tripDate, people, peopleGiven: d.given.people }, typed?.ok ? { tripDate: typed.trip.tripDate, people: typed.trip.adults + typed.trip.children } : null);

  // Resolve pickup + dropoff first in parallel so resolvedArea disambiguates stop names before stop lookups.
  const [pickup, dropoff] = await Promise.all([
    d.pickupText ? locate(d.pickupText, previous?.pickup ?? null, deps) : Promise.resolve(null),
    d.dropoffText ? locate(d.dropoffText, previous?.dropoff ?? null, deps) : Promise.resolve(null),
  ]);
  const resolvedArea =
    areaOf(d.area) ??
    (pickup?.found ? areaOf(pickup.address) ?? areaOf(pickup.name) : null) ??
    areaOf(d.pickupText) ??
    (dropoff?.found ? areaOf(dropoff.address) ?? areaOf(dropoff.name) : null) ??
    areaOf(d.dropoffText) ??
    "";

  const byId = new Map(list.map((a) => [a.id, a]));
  let googleLookups = 0;
  const reserveLookup = () => {
    if (googleLookups >= MAX_GOOGLE_LOOKUPS) return false;
    googleLookups += 1;
    return true;
  };

  // Run stop lookups in parallel (hard cap 12 lookups per draft, fail-open per stop).
  const places: DraftPlace[] = await Promise.all(d.stops.map(async (s): Promise<DraftPlace> => {
    const aiHintsMeta = {
      ...(s.aiHints?.bestTime ? { aiBestTime: s.aiHints.bestTime } : {}),
      ...(s.aiHints?.category ? { aiCategory: s.aiHints.category } : {}),
    };
    const base = { stopId: s.id, name: s.name, durationMin: s.durationMin, priority: s.priority, ...(s.note ? { note: s.note } : {}), ...(s.day ? { day: s.day } : {}), ...aiHintsMeta };
    const matched =
      (s.kind === "attraction" && s.attractionId ? byId.get(s.attractionId) : undefined) ??
      (await findByName(s.name, resolvedArea).then((r) => (r ? attractionView(r) : null)));
    if (matched) {
      const prevEnriched = previous?.places.find((p) => p.attractionId === matched.id && p.enriched !== undefined);
      if (prevEnriched) {
        return {
          ...base,
          ...(s.aiHints?.bestTime ? {} : prevEnriched.aiBestTime ? { aiBestTime: prevEnriched.aiBestTime } : {}),
          ...(s.aiHints?.category ? {} : prevEnriched.aiCategory ? { aiCategory: prevEnriched.aiCategory } : {}),
          name: matched.customerName || matched.name,
          attractionId: matched.id,
          lat: prevEnriched.lat,
          lng: prevEnriched.lng,
          durationMin: matched.durationMin > 0 ? matched.durationMin : prevEnriched.durationMin,
          enriched: prevEnriched.enriched,
        };
      }
      const needsGoogle = attractionNeedsGoogleEnrichment(matched);
      const info = needsGoogle && mapsOn() && reserveLookup()
        ? await (deps.place ?? defaultPlaceInfo)([matched.name, areaOf(matched.area) ?? resolvedArea].filter(Boolean).join(", ")).catch(() => null)
        : null;
      const enriched = needsGoogle ? buildAttractionEnrichment(matched, info, resolvedArea, s.aiHints) : null;
      const lat = matched.latitude ?? info?.lat ?? null;
      const lng = matched.longitude ?? info?.lng ?? null;
      const durationMin = matched.durationMin > 0 ? matched.durationMin : (s.aiHints?.durationMin ?? 60);
      return {
        ...base,
        name: matched.customerName || matched.name,
        attractionId: matched.id,
        lat,
        lng,
        durationMin,
        ...(enriched ? { enriched } : {}),
      };
    }
    const before = previous?.places.find((p) => p.fromGoogle !== undefined && p.name.toLowerCase() === s.name.toLowerCase());
    if (before) return { ...before, stopId: s.id, ...(s.note ? { note: s.note } : {}), ...(s.day ? { day: s.day } : {}), ...aiHintsMeta };
    if (!mapsOn()) return { ...base, attractionId: null, lat: null, lng: null, notFound: true, notInList: true };
    if (!reserveLookup()) return { ...base, attractionId: null, lat: null, lng: null, notFound: true };
    const info = await (deps.place ?? defaultPlaceInfo)([s.name, resolvedArea].filter(Boolean).join(", ")).catch(() => null);
    return info
      ? {
          ...base,
          attractionId: null,
          lat: info.lat,
          lng: info.lng,
          durationMin: s.aiHints?.durationMin ?? 60,
          fromGoogle: {
            openTime: info.hours?.openTime ?? null,
            closeTime: info.hours?.closeTime ?? null,
            closedDays: info.hours?.closedDays ?? [],
            category: categoryFromGoogle(info.primaryType, info.types) ?? s.aiHints?.category ?? null,
            area: areaOf(info.address) ?? (areaOf(resolvedArea) ?? null),
            address: info.address ? info.address.slice(0, 300) : null,
            googlePlaceId: info.placeId ? info.placeId.slice(0, 200) : null,
            bestTime: s.aiHints?.bestTime ?? null,
            vibes: s.aiHints?.vibes ?? [],
            shortLine: s.aiHints?.shortLine ?? null,
            photoName: validateGooglePhotoName(info.photoName),
            photoAuthor: info.photoAuthor ? info.photoAuthor.slice(0, 120) : null,
          },
        }
      : { ...base, attractionId: null, lat: null, lng: null, notFound: true };
  }));

  const car = carFrom(lines, people);
  const { price, ambiguous } = latestPrice(lines, parseStaffPrice);
  const multiday = tripMultidayOn(vars()) && (d.days ?? 1) > 1 ? { days: d.days } : null;
  const usable = places.filter((p) => !p.notFound);
  const far = multiday ? null : farthestPair(usable.map((p) => ({ name: p.name, lat: p.lat, lng: p.lng })));
  const extracted = extractCustomerContact(lines, replied);
  const validatedEmail = validCustomerEmail(extracted.customerEmail);
  const langOverride = languageOverrideFrom(lines);

  const state: TripDraftState = {
    title: d.title, area: d.area || resolvedArea, language: langOverride ?? d.language, notes: d.notes, tripDate, pastDate, today, startTime: d.given.startTime ? d.startTime : null,
    hours: d.durationHours, hoursGiven: d.hoursGiven, adults: d.adults, children: d.children, peopleGiven: d.given.people, bags: d.bags,
    pickup, dropoff, car, price, priceAmbiguous: ambiguous, rate: null, places, times: [], endAt: null, moved: [], warnings: [], unsure,
    farApart: far && far.km > FAR_APART_KM ? farApartTh(far).replace(/^⚠️ ยังไม่ได้สร้างทริป: /, "") : null, multiday, suggested: d.suggested,
    customerName: extracted.customerName ?? previous?.customerName ?? null,
    customerEmail: validatedEmail ?? previous?.customerEmail ?? null,
    customerPhone: extracted.customerPhone ?? previous?.customerPhone ?? null,
  };
  if (!usable.length || !car.ok) return state;
  return planTripDraft(state, deps);
}

/** Nearest-first order, stop times, multi-day dry-run split preview (zero DB writes), and hourly-rate estimate. */
async function planTripDraft(state: TripDraftState, deps: BuilderDeps): Promise<TripDraftState> {
  if (!state.car.ok) return state;
  const usable = state.places.filter((p) => !p.notFound);
  if (!usable.length) return state;
  const start = state.startTime ?? "08:00";
  const pickup = state.pickup?.found ? state.pickup : null, dropoff = state.dropoff?.found ? state.dropoff : null;
  const stops = usable.map((p) => ({ id: p.stopId, kind: "attraction" as const, name: p.name, attractionId: p.attractionId ?? `google:${p.stopId}`, lat: p.lat, lng: p.lng, durationMin: p.durationMin, priority: p.priority }));
  const input = {
    tripDate: state.tripDate, startTime: start, pickupLat: pickup?.lat ?? null, pickupLng: pickup?.lng ?? null, endLat: dropoff?.lat ?? null, endLng: dropoff?.lng ?? null,
    durationHours: state.hoursGiven ? state.hours : MAX_DAY_HOURS, stops, adults: state.adults, children: state.children, vehicle: state.car.vehicle,
    pickupText: pickup?.text ?? "", transportPrice: 0, discount: 0,
  } as Parameters<typeof planFor>[0];
  const { planInput } = await planFor(input);
  for (const p of usable.filter((x) => x.fromGoogle !== undefined)) planInput.attractions[`google:${p.stopId}`] = {
    id: `google:${p.stopId}`, name: p.name, latitude: p.lat, longitude: p.lng, openTime: p.fromGoogle?.openTime ?? null, closeTime: p.fromGoogle?.closeTime ?? null,
    lastEntry: null, closedDays: p.fromGoogle?.closedDays ?? [], durationMin: p.durationMin, arrivalBufferMin: 0, programs: [], exceptions: [], tags: [],
    bestTime: (p.fromGoogle?.bestTime ?? p.aiBestTime ?? null) as AttractionData["bestTime"],
    category: p.fromGoogle?.category ?? p.aiCategory ?? null,
  };
  for (const p of usable.filter((x) => x.attractionId)) {
    const existing = planInput.attractions[p.attractionId!];
    if (!existing) continue;
    const hinted = applyTimingHint(existing, {
      bestTime: (p.enriched?.bestTime ?? p.aiBestTime ?? null) as BestTime | null,
      category: p.enriched?.category ?? p.aiCategory ?? null,
    });
    if (p.enriched !== undefined || hinted !== existing) {
      planInput.attractions[p.attractionId!] = {
        ...hinted,
        latitude: existing.latitude ?? p.lat,
        longitude: existing.longitude ?? p.lng,
        openTime: existing.openTime ?? p.enriched?.openTime ?? null,
        closeTime: existing.closeTime ?? p.enriched?.closeTime ?? null,
        closedDays: existing.openTime ? existing.closedDays : (p.enriched?.closedDays ?? existing.closedDays),
        durationMin: existing.durationMin || p.durationMin,
      };
    }
  }

  const ordered = nearestFirst(stops as TripStop[], planInput);
  let plan = schedule(ordered.stops, planInput);
  let hours = state.hours;

  // Multi-day dry-run split purely in memory (zero DB writes before confirm).
  const needsMultiday = Boolean(state.multiday) || (tripMultidayOn(vars()) && !state.hoursGiven && (plan.returnAt - plan.startAt) / 60 > MAX_DAY_HOURS);
  if (needsMultiday && tripMultidayOn(vars())) {
    const splitBase: SplitBase = {
      startDate: state.tripDate,
      hours: Math.min(MAX_DAY_HOURS, state.hoursGiven ? state.hours : MAX_DAY_HOURS),
      startMin: planInput.startMin,
      from: planInput.from,
      end: planInput.end,
      attractions: planInput.attractions,
      travel: planInput.travel,
    };
    const pinned = Object.fromEntries(usable.flatMap((p) => (p.day ? [[p.stopId, p.day - 1]] : [])));
    const split = splitIntoDays(stops as TripStop[], splitBase, { days: state.multiday?.days ?? null, pinned });
    const splitDays = split.days.slice(0, MAX_TRIP_DAYS);
    const city = pickup?.text ?? state.pickup?.text ?? state.area;
    const dayHours = splitDays.map((day) => Math.min(MAX_DAY_HOURS, tripChargeHours(day.stops.length, (day.plan.returnAt - day.plan.startAt) / 60)));
    const dayRates = state.price == null
      ? await Promise.all(splitDays.map((_, idx) => (deps.rate ?? defaultRate)(city, dayHours[idx]!, state.car.ok ? state.car.vehicle : "comfort_suv")))
      : shareByWeight(state.price, dayHours);
    const preview: MultidayPreviewDay[] = splitDays.map((day, idx) => ({
      day: idx + 1,
      date: day.date,
      hours: dayHours[idx]!,
      stops: day.stops.map((s) => s.name),
      rate: dayRates[idx] ?? null,
    }));
    const unratedDays = state.price == null ? preview.filter((d) => d.rate == null).map((d) => d.day) : [];
    const estimatedTotal = state.price != null
      ? state.price
      : unratedDays.length === 0
        ? preview.reduce((sum, d) => sum + (d.rate ?? 0), 0)
        : null;
    return {
      ...state,
      multiday: { days: splitDays.length, preview, estimatedTotal, unratedDays },
      rate: null,
      times: [],
      endAt: null,
      moved: [],
      warnings: [],
    };
  }

  if (!state.hoursGiven) {
    hours = tripChargeHours(usable.length, (plan.returnAt - plan.startAt) / 60);
    planInput.endLimit = planInput.startMin + hours * 60;
    plan = schedule(ordered.stops, planInput);
  }
  const byId = new Map(state.places.map((p) => [p.stopId, p]));
  const places = [...ordered.stops.map((s) => byId.get(s.id)!), ...state.places.filter((p) => p.notFound)];
  const warnings = [...new Set(plan.problems.filter((x) => !(x.message.startsWith("Pickup has no map location") && (!state.pickup || (!state.pickup.found && state.pickup.noMaps)))).map((x) => x.message))];
  const rate = state.price == null ? await (deps.rate ?? defaultRate)(pickup?.text ?? state.pickup?.text ?? state.area, hours, state.car.vehicle) : null;
  return {
    ...state, hours, places, moved: ordered.moved, warnings, rate, multiday: null,
    times: plan.stops.map((s) => ({ stopId: s.id, arrival: fmt(s.start), end: fmt(s.end) })), endAt: fmt(plan.returnAt),
  };
}
/** Handles replies to single-use force_reply price prompts (draft_price and missing_rate). Returns true when handled. */
async function handleTripPromptReply(m: TelegramMessage, member: { display_name: string } | null, deps: BuilderDeps): Promise<boolean> {
  const chatId = String(m.chat.id), repliedTo = m.reply_to_message?.message_id;
  if (!repliedTo || chatId !== telegramChatId() || !tripBuilderOn(vars())) return false;
  await ensureDrafts();
  const prompt = await db().prepare("SELECT * FROM telegram_trip_prompts WHERE telegram_message_id=?").bind(repliedTo).first<PromptRow>();
  if (!prompt) return false;
  const reply = (text: string) => sendTo(chatId, text, undefined, m.message_id).catch(() => undefined);
  if (!member) { await reply(`เฉพาะทีม Waydidi ใน Telegram เท่านั้นที่ตั้งราคาทริปได้ Telegram ID ของคุณคือ <code>${m.from?.id ?? "unknown"}</code>`); return true; }
  if (prompt.used_at) { await reply("ข้อความถามราคานี้ถูกใช้ไปแล้ว กดปุ่มใหม่หากต้องการแก้ราคา"); return true; }
  if (Date.now() - Date.parse(prompt.created_at) > PROMPT_TTL_MS) { await reply("ข้อความถามราคานี้หมดอายุแล้ว (30 นาที) กดปุ่มใหม่หากต้องการแก้ราคา"); return true; }

  const price = parseNumericPriceReply(m.text ?? m.caption ?? "");
  if (price === null) {
    await reply("กรุณาตอบกลับด้วยตัวเลขจำนวนเต็ม 100 – 1,000,000 บาท เช่น <code>3500</code> หรือ <code>THB 3,500</code>");
    return true;
  }

  const nowIso = new Date().toISOString();
  const claimed = await db()
    .prepare("UPDATE telegram_trip_prompts SET used_at=? WHERE telegram_message_id=? AND used_at IS NULL")
    .bind(nowIso, repliedTo)
    .run();
  if (!claimed.meta.changes) {
    await reply("ข้อความถามราคานี้ถูกใช้ไปแล้ว กดปุ่มใหม่หากต้องการแก้ราคา");
    return true;
  }

  if (prompt.kind === "draft_price") {
    const draft = await db().prepare("SELECT * FROM telegram_trip_drafts WHERE id=?").bind(prompt.target_id).first<DraftRow>();
    const expectedVer = Number(prompt.expected_version);
    if (!draft || draft.status !== "draft" || !fresh(draft) || draft.version !== expectedVer) {
      await reply("ข้อมูลร่างทริปเปลี่ยนไปแล้ว กดปุ่ม 💰 แก้ราคา ใต้ข้อความล่าสุด");
      return true;
    }
    const prevState = parse<TripDraftState | null>(draft.state_json, null);
    if (!prevState) { await reply("ไม่พบข้อมูลร่างทริป ส่ง /add_trip ใหม่"); return true; }
    const nextBase: TripDraftState = {
      ...prevState,
      price,
      priceAmbiguous: [],
      rate: null,
      multiday: prevState.multiday ? { ...prevState.multiday, unratedDays: [], estimatedTotal: price } : null,
    };
    const nextState = await planTripDraft(nextBase, deps);
    const lines = [...parse<string[]>(draft.lines_json, []), `Price: THB ${price}`].slice(-MAX_LINES);
    const saved = await db()
      .prepare("UPDATE telegram_trip_drafts SET lines_json=?, state_json=?, version=version+1, updated_at=? WHERE id=? AND status='draft' AND version=?")
      .bind(JSON.stringify(lines), JSON.stringify(nextState), nowIso, draft.id, draft.version)
      .run();
    if (!saved.meta.changes) {
      await reply("มีคนแก้ร่างนี้พร้อมกัน กดปุ่ม 💰 แก้ราคา ใต้ข้อความล่าสุด");
      return true;
    }
    await postTripSummary({ id: draft.id, chat_id: chatId, version: draft.version + 1 }, nextState, m.message_id);
    return true;
  }

  // kind === "missing_rate": re-read smart_trips, check draft & non-template, save with expectedUpdatedAt, and send.
  const lead = await getTrip(prompt.target_id);
  if (!lead || lead.status !== "draft" || lead.isTemplate) {
    await reply("ทริปนี้ถูกส่งหรือปิดไปแล้ว ตรวจที่ Admin → Smart trips");
    return true;
  }
  const by = `Telegram · ${member.display_name}`.slice(0, 80);
  const days = await groupDays(lead);
  const shares = days.length > 1 ? shareByWeight(price, days.map((d) => d.durationHours)) : [price];
  try {
    await saveTrip(
      { ...inputFromRow(lead), id: lead.id, expectedUpdatedAt: prompt.expected_version, transportPrice: shares[0]! },
      { name: by, agencyId: lead.agencyId },
    );
    for (let i = 1; i < days.length; i++) {
      const day = days[i]!;
      await saveTrip({ ...inputFromRow(day), id: day.id, transportPrice: shares[i]! }, { name: by, agencyId: day.agencyId });
    }
  } catch (error) {
    if ((error as Error).message === "CONFLICT") {
      await reply("⚠️ ทริปนี้ถูกแก้ไขใน Admin ไปแล้ว กรุณาตรวจและส่งที่ Admin → Smart trips");
      return true;
    }
    throw error;
  }

  const freshLead = await getTrip(lead.id);
  if (!freshLead) return true;
  const freshDays = await groupDays(freshLead);
  let sent: Awaited<ReturnType<typeof sendTripDays>>;
  try {
    sent = await sendTripDays(freshDays, by, "Priced in Telegram");
  } catch (error) {
    if ((error as Error).message === "CONFLICT") {
      await reply("⚠️ มีคนแก้ไขหรือส่งทริปนี้พร้อมกัน กรุณาตรวจที่ Admin → Smart trips");
      return true;
    }
    throw error;
  }
  await postBuiltTripOutputs({
    chatId,
    replyTo: m.message_id,
    leadId: freshLead.id,
    member: member.display_name,
    priceWasTyped: true,
    charged: [],
    added: [],
    enriched: [],
    notFound: [],
    total: sent.total,
    warnings: sent.warnings,
  });
  return true;
}

/** A reply to one of a /add_trip draft's summaries (or a single-use price prompt). True when handled. */
async function handleTripDraftReply(m: TelegramMessage, member: { display_name: string } | null, deps: BuilderDeps) {
  if (await handleTripPromptReply(m, member, deps)) return true;
  const chatId = String(m.chat.id), repliedTo = m.reply_to_message?.message_id;
  if (!repliedTo || chatId !== telegramChatId() || !tripBuilderOn(vars())) return false;
  await ensureDrafts();
  const link = await db().prepare("SELECT draft_id FROM telegram_trip_draft_messages WHERE chat_id=? AND message_id=?").bind(chatId, repliedTo).first<{ draft_id: string }>();
  if (!link) {
    const intake = await db()
      .prepare("SELECT created_at FROM telegram_trip_intake_prompts WHERE chat_id=? AND message_id=?")
      .bind(chatId, repliedTo)
      .first<{ created_at: string }>();
    if (!intake) return false;
    const reply = (text: string) => sendTo(chatId, text, undefined, m.message_id).catch(() => undefined);
    if (!member) {
      await reply(`เฉพาะทีม Waydidi ใน Telegram เท่านั้นที่ใช้ /add_trip ได้ Telegram ID ของคุณคือ <code>${m.from?.id ?? "unknown"}</code>`);
      return true;
    }
    const text = (m.text ?? m.caption ?? "").trim();
    if (!text) return true;
    await buildTrip(text, { ...m, reply_to_message: undefined }, member, reply, deps);
    return true;
  }
  const reply = (text: string) => sendTo(chatId, text, undefined, m.message_id).catch(() => undefined);
  if (!member) { await reply(`เฉพาะทีม Waydidi ใน Telegram เท่านั้นที่แก้ทริปได้ Telegram ID ของคุณคือ <code>${m.from?.id ?? "unknown"}</code>`); return true; }
  const text = (m.text ?? m.caption ?? "").trim();
  const draft = await db().prepare("SELECT * FROM telegram_trip_drafts WHERE id=?").bind(link.draft_id).first<DraftRow>();
  if (!draft || draft.status !== "draft") { await reply(draft?.status === "built" ? "ทริปนี้สร้างแล้ว แก้ไขที่ Admin → Smart trips" : "ร่างนี้ปิดแล้ว ส่ง /add_trip ใหม่"); return true; }
  if (!fresh(draft)) { await reply(`ร่างนี้หมดอายุแล้ว (${TRIP_DRAFT_HOURS} ชั่วโมง) ส่ง /add_trip ใหม่`); return true; }
  if (!text) return true;
  if (isCancelTrip(text)) {
    const done = await scrubDraftTerminal(draft.id, "cancelled", draft.version);
    await reply(done.meta.changes ? "ยกเลิกร่างทริปแล้ว" : "ร่างนี้ปิดแล้ว");
    return true;
  }
  if (text.length > MAX_TRIP_LINE) { await reply(`ยาวเกินไป (ไม่เกิน ${MAX_TRIP_LINE.toLocaleString("en-US")} ตัวอักษร)`); return true; }
  const lines = [...parse<string[]>(draft.lines_json, []), text].slice(-MAX_LINES);
  await tg("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => undefined);
  const state = await readTripDraft(lines, draft.replied_chat ?? "", parse<TripDraftState | null>(draft.state_json, null), deps);
  if ("error" in state) { await reply(state.error); return true; }
  const saved = await db().prepare("UPDATE telegram_trip_drafts SET lines_json=?,state_json=?,version=version+1,updated_at=? WHERE id=? AND version=? AND status='draft'")
    .bind(JSON.stringify(lines), JSON.stringify(state), new Date().toISOString(), draft.id, draft.version).run();
  if (!saved.meta.changes) { await reply("มีคนแก้ร่างนี้พร้อมกัน ตอบกลับข้อความล่าสุดอีกครั้ง"); return true; }
  await postTripSummary({ id: draft.id, chat_id: chatId, version: draft.version + 1 }, state, m.message_id);
  return true;
}

/** Routes raw `tpd_*` callback_data before webhook's 3-segment split. */
export async function handleTripDraftCallbackRaw(
  rawData: string,
  member: { display_name: string },
  q: { id: string; from?: { id: number }; message?: TelegramMessage },
  deps: BuilderDeps = {},
) {
  const parts = rawData.split(":");
  const action = parts[0] ?? "";
  const id = parts[1] ?? "";
  const extra = parts.slice(2).join(":");
  if (action === "tpd_done") {
    await tg("answerCallbackQuery", { callback_query_id: q.id }).catch(() => undefined);
    return;
  }
  return handleTripDraftCallback(action, id, extra, member, q, deps);
}

/**
 * 1-tap city-list picker callbacks:
 * - tpt_p:<packageId> -> day-trip package (re-verified linked smart_trips.is_template=1 AND agency_id IS NULL)
 * - tpt_d:<templateId> -> internal admin template (re-verified is_template=1 AND agency_id IS NULL)
 * - tpt_s:<slug> -> allowlisted static preset
 */
export async function handleTripTemplatePickCallback(
  rawData: string,
  member: { display_name: string },
  q: { id: string; from?: { id: number }; message?: TelegramMessage },
  deps: BuilderDeps = {},
) {
  const answer = (text: string, alert = false) => tg("answerCallbackQuery", { callback_query_id: q.id, text, show_alert: alert }).catch(() => undefined);
  if (!tripBuilderOn(vars())) return answer("คำสั่ง /add_trip ยังไม่ได้เปิดใช้", true);
  if (String(q.message?.chat.id ?? "") !== telegramChatId()) return answer("ปุ่มนี้ใช้ได้เฉพาะในกลุ่ม Admin", true);

  const parsed = parseTripTemplatePickCallback(rawData);
  if (!parsed) return answer("ไม่พบข้อมูลทริปนี้", true);

  const activeById = await loadActiveAttractionMap();
  let resolved: ResolvedTemplate | null = null;

  if (parsed.kind === "static") {
    const preset = STATIC_TRIP_TEMPLATES.find((t) => t.slug === parsed.target);
    if (preset) {
      resolved = {
        source: "static",
        label: preset.slug,
        title: preset.title,
        area: preset.area,
        durationHours: preset.durationHours,
        startTime: preset.startTime,
        vehicle: preset.vehicle,
        language: preset.language,
        stops: preset.stops,
      };
    }
  } else if (parsed.kind === "db") {
    const row = await db()
      .prepare("SELECT id, title, template_name AS templateName, area, duration_hours AS durationHours, start_time AS startTime, vehicle, language, stops_json AS stopsJson FROM smart_trips WHERE id = ? AND is_template = 1 AND agency_id IS NULL LIMIT 1")
      .bind(parsed.target)
      .first<DbTemplateRow>()
      .catch(() => null);
    if (row) resolved = resolveDbTemplate(row, activeById);
  } else if (parsed.kind === "package") {
    const row = await db()
      .prepare(`SELECT p.id, p.name, p.city, p.kind, p.prices_json AS pricesJson, p.start_times_json AS startTimesJson,
          p.template_id AS templateId, t.title AS templateTitle, t.area AS templateArea,
          t.duration_hours AS durationHours, t.start_time AS startTime, t.vehicle, t.language, t.stops_json AS stopsJson
        FROM trip_packages p
        INNER JOIN smart_trips t ON t.id = p.template_id
        WHERE p.id = ? AND t.is_template = 1 AND t.agency_id IS NULL
        LIMIT 1`)
      .bind(parsed.target)
      .first<DbPackageRow>()
      .catch(() => null);
    if (row) resolved = resolvePackageTemplate(row, activeById);
  }

  if (!resolved) {
    return answer("ไม่พบทริปนี้หรือไม่มีสิทธิ์ใช้งาน", true);
  }

  const chatId = String(q.message!.chat.id);
  const created = await createDraftFromResolvedTemplate(
    resolved,
    {
      chatId,
      requestMessageId: await callbackRequestKey(q.id),
      replyToMessageId: q.message?.message_id,
      userId: String(q.from?.id ?? ""),
      userName: member.display_name,
      activeById,
    },
    deps,
  );
  if (!created.ok && created.reason === "rate_limit") {
    return answer("⚠️ สร้างร่างทริปครบ 20 ครั้งใน 10 นาทีแล้ว กรุณารอสักครู่แล้วลองใหม่", true);
  }
  return answer(`เปิดร่างทริป ${resolved.title.slice(0, 60)} แล้ว`);
}

/**
 * Draft summary inline callbacks: สร้างทริป, ยกเลิก, and 1-tap quick-edits (car, price, +2h, language).
 * Enforces Admin group, tripBuilderOn, optimistic version CAS, capacity checks, and canonical lines_json updates.
 */
export async function handleTripDraftCallback(
  action: string,
  id: string,
  versionText: string,
  member: { display_name: string },
  q: { id: string; from?: { id: number }; message?: TelegramMessage },
  deps: BuilderDeps = {},
) {
  const answer = (text: string, alert = false) => tg("answerCallbackQuery", { callback_query_id: q.id, text, show_alert: alert }).catch(() => undefined);
  if (action === "tpd_done") return answer("");
  if (!tripBuilderOn(vars())) return answer("คำสั่ง /add_trip ยังไม่ได้เปิดใช้", true);
  await ensureDrafts();

  const [verRaw, subArg] = action === "tpd_cs" ? versionText.split(".") : [versionText, ""];
  const version = Number(verRaw);
  const draft = await db().prepare("SELECT * FROM telegram_trip_drafts WHERE id=?").bind(id).first<DraftRow>();
  if (!draft || draft.chat_id !== telegramChatId()) return answer("ไม่พบร่างนี้ ส่ง /add_trip ใหม่", true);
  if (draft.status === "built" || draft.status === "building") return answer("ทริปนี้กำลังสร้างหรือสร้างแล้ว", true);
  if (draft.status !== "draft") return answer("ร่างนี้ปิดแล้ว ส่ง /add_trip ใหม่", true);
  if (!Number.isInteger(version) || version !== draft.version) return answer("ข้อมูลเปลี่ยนแล้ว ใช้ปุ่มใต้ข้อความล่าสุด", true);
  if (!fresh(draft)) return answer(`ร่างนี้หมดอายุแล้ว (${TRIP_DRAFT_HOURS} ชั่วโมง) ส่ง /add_trip ใหม่`, true);

  const markup = (text: string) => q.message
    ? tg("editMessageReplyMarkup", { chat_id: draft.chat_id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text, callback_data: `tpd_done:${id}:0` }]] } }).catch(() => undefined)
    : undefined;

  if (action === "tpd_no") {
    const done = await scrubDraftTerminal(id, "cancelled", version);
    if (done.meta.changes) await markup(`ยกเลิกแล้ว · ${member.display_name}`);
    return answer(done.meta.changes ? "ยกเลิกแล้ว" : "ข้อมูลเปลี่ยนแล้ว ใช้ปุ่มใต้ข้อความล่าสุด", !done.meta.changes);
  }

  const state = parse<TripDraftState | null>(draft.state_json, null);
  if (!state) return answer("ไม่พบข้อมูลร่างทริป ส่ง /add_trip ใหม่", true);

  if (action === "tpd_c") {
    if (q.message) {
      await tg("editMessageReplyMarkup", {
        chat_id: draft.chat_id,
        message_id: q.message.message_id,
        reply_markup: { inline_keyboard: vehiclePickerKeyboard({ id, version }, state) },
      }).catch(() => undefined);
    }
    return answer("เลือกรถที่ต้องการ");
  }

  if (action === "tpd_cb") {
    if (q.message) {
      await tg("editMessageReplyMarkup", {
        chat_id: draft.chat_id,
        message_id: q.message.message_id,
        reply_markup: { inline_keyboard: tripKeyboard({ id, version }, state) },
      }).catch(() => undefined);
    }
    return answer("");
  }

  if (action === "tpd_p") {
    const sent = await tg<TelegramMessage>("sendMessage", {
      chat_id: draft.chat_id,
      text: "💰 พิมพ์ราคาใหม่ (บาท) ตอบกลับข้อความนี้ เช่น <code>3500</code>",
      parse_mode: "HTML",
      ...(q.message ? { reply_parameters: { message_id: q.message.message_id, allow_sending_without_reply: true } } : {}),
      reply_markup: { force_reply: true, selective: true },
    }).catch(() => null);
    if (sent?.message_id) {
      await db()
        .prepare("INSERT OR REPLACE INTO telegram_trip_prompts(telegram_message_id,kind,target_id,expected_version,telegram_user_id,used_at,created_at) VALUES(?,'draft_price',?,?,?,NULL,?)")
        .bind(sent.message_id, id, String(version), String(q.from?.id ?? ""), new Date().toISOString())
        .run();
    }
    return answer("ตอบกลับข้อความด้วยราคา (บาท)");
  }

  if (action === "tpd_cs" || action === "tpd_h" || action === "tpd_l") {
    let nextBase: TripDraftState = state;
    let canonicalLine = "";
    let toast = "อัปเดตแล้ว";

    if (action === "tpd_cs") {
      const idx = Number(subArg);
      const vehicle = Number.isInteger(idx) && idx >= 0 && idx < VEHICLE_ORDER.length ? VEHICLE_ORDER[idx] : undefined;
      if (!vehicle) return answer("ตัวเลือกรถไม่ถูกต้อง", true);
      const people = state.adults + state.children;
      if (people > VEHICLES[vehicle].passengers) {
        return answer(`${VEHICLES[vehicle].name} นั่งได้ ${VEHICLES[vehicle].passengers} คน ไม่พอสำหรับ ${people} คน`, true);
      }
      nextBase = { ...state, car: { ok: true, vehicle, named: true } };
      canonicalLine = VEHICLE_CANONICAL_LINE[vehicle];
      toast = `เปลี่ยนรถเป็น ${VEHICLES[vehicle].name}`;
    } else if (action === "tpd_h") {
      const cur = Number.isFinite(state.hours) && state.hours > 0 ? state.hours : HOURLY_MIN_HOURS;
      const nextHours = Math.min(MAX_QUICK_HOURS, cur + 2);
      if (nextHours === cur) return answer(`สูงสุด ${MAX_QUICK_HOURS} ชั่วโมงแล้ว`, true);
      nextBase = { ...state, hours: nextHours, hoursGiven: true };
      canonicalLine = `trip ${nextHours} hours`;
      toast = `ปรับเป็น ${nextHours} ชม.`;
    } else {
      const nextLang = nextTripLanguage(state.language);
      nextBase = { ...state, language: nextLang };
      canonicalLine = `Language: ${nextLang}`;
      toast = `เปลี่ยนภาษาเป็น ${nextLang.toUpperCase()}`;
    }

    const updated = action === "tpd_l" ? nextBase : await planTripDraft(nextBase, deps);
    const nextLines = [...parse<string[]>(draft.lines_json, []), canonicalLine].slice(-MAX_LINES);
    const cas = await db()
      .prepare("UPDATE telegram_trip_drafts SET lines_json=?, state_json=?, version=version+1, updated_at=? WHERE id=? AND status='draft' AND version=?")
      .bind(JSON.stringify(nextLines), JSON.stringify(updated), new Date().toISOString(), id, version)
      .run();
    if (!cas.meta.changes) return answer("ข้อมูลเปลี่ยนแล้ว ใช้ปุ่มใต้ข้อความล่าสุด", true);
    if (q.message) {
      await editIn(draft.chat_id, q.message.message_id, tripDraftSummary(updated), tripKeyboard({ id, version: version + 1 }, updated)).catch(() => undefined);
    }
    return answer(toast);
  }

  if (action !== "tpd_ok") return answer("");
  if (!tripDraftReady(state) || !state.car.ok) return answer("ยังสร้างไม่ได้: ข้อมูลยังไม่ครบ ตอบกลับข้อความเพื่อแก้", true);
  if (state.tripDate && state.tripDate < (deps.today ?? bangkokToday())) return answer("วันที่ผ่านไปแล้ว ตอบกลับเพื่อแก้วันที่", true);
  const claimed = await db().prepare("UPDATE telegram_trip_drafts SET status='building',updated_at=? WHERE id=? AND status='draft' AND version=?").bind(new Date().toISOString(), id, version).run();
  if (!claimed.meta.changes) return answer("ทริปนี้กำลังสร้างหรือสร้างแล้ว", true);
  await answer("กำลังสร้างทริป…");
  await markup(`✅ สร้างแล้ว · ${member.display_name}`);
  const replyMessageId = draft.request_message_id > 0 ? draft.request_message_id : (q.message?.message_id ?? 0);
  try {
    await buildFromDraft(draft, state, member, deps, replyMessageId);
    await scrubDraftTerminal(id, "built");
  } catch (error) {
    console.error("trip builder failed", error instanceof Error ? error.message : "unknown");
    await scrubDraftTerminal(id, "failed");
    await sendTo(draft.chat_id, "⚠️ สร้างทริปไม่สำเร็จ ตรวจที่ Admin → Smart trips ก่อนว่ามีทริปนี้หรือยัง แล้วค่อยส่ง /add_trip ใหม่", undefined, replyMessageId || undefined).catch(() => undefined);
  }
}

/**
 * 2-step explicit human-confirmed email itinerary flow:
 * - tpe_ask:<tripUuid> -> shows recipient email & ref + confirm/cancel buttons
 * - tpe_no:<tripUuid> -> restores built-trip markup without sending
 * - tpe_go:<tripUuid>:<tripVer> -> claims telegram_trip_emails row, enforces abuse caps, sends via sendTripEmail
 */
export async function handleTripEmailCallback(
  rawData: string,
  member: { display_name: string },
  q: { id: string; from?: { id: number }; message?: TelegramMessage },
  deps: BuilderDeps = {},
) {
  const answer = (text: string, alert = false) => tg("answerCallbackQuery", { callback_query_id: q.id, text, show_alert: alert }).catch(() => undefined);
  if (!tripBuilderOn(vars())) return answer("คำสั่ง /add_trip ยังไม่ได้เปิดใช้", true);
  if (String(q.message?.chat.id ?? "") !== telegramChatId()) return answer("ปุ่มนี้ใช้ได้เฉพาะในกลุ่ม Admin", true);

  const [action = "", tripId = "", verText = ""] = rawData.split(":");
  if (!tripId || tripId.length > 60) return answer("ไม่พบข้อมูลทริป", true);
  const lead = await getTrip(tripId);
  if (!lead || lead.status !== "sent" || lead.isTemplate) {
    return answer("ส่งอีเมลได้เฉพาะทริปที่สร้างและส่งแล้วเท่านั้น", true);
  }
  const email = validCustomerEmail(lead.customerEmail);
  if (!email) return answer("ทริปนี้ไม่มีอีเมลลูกค้าที่ถูกต้อง", true);

  const chatId = String(q.message!.chat.id);
  const messageId = q.message!.message_id;

  if (action === "tpe_ask") {
    const confirmKeyboard: InlineKeyboard = [
      [{ text: `✅ ยืนยันส่งอีเมล (${email.slice(0, 30)})`, callback_data: `tpe_go:${lead.id}:${lead.version}` }],
      [{ text: "ยกเลิก", callback_data: `tpe_no:${lead.id}` }],
    ];
    await tg("editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: confirmKeyboard } }).catch(() => undefined);
    return answer(`ยืนยันส่งทริป ${lead.ref} ไปที่ ${email}?`, true);
  }

  if (action === "tpe_no") {
    const baseKeyboard: InlineKeyboard = [[{ text: "📧 ส่งอีเมลให้ลูกค้า", callback_data: `tpe_ask:${lead.id}` }]];
    await tg("editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: baseKeyboard } }).catch(() => undefined);
    return answer("ยกเลิกการส่งอีเมลแล้ว");
  }

  if (action !== "tpe_go") return answer("");

  const version = Number(verText);
  if (!Number.isInteger(version) || version !== lead.version) {
    return answer("ทริปนี้มีการแก้ไขแล้ว กดปุ่มส่งอีเมลใหม่อีกครั้ง", true);
  }

  await ensureDrafts();
  const now = new Date();
  const nowIso = now.toISOString();
  const hourAgo = new Date(now.getTime() - 3_600_000).toISOString();
  const dayAgo = new Date(now.getTime() - 24 * 3_600_000).toISOString();
  const retryCutoff = new Date(now.getTime() - EMAIL_RETRY_COOLDOWN_MS).toISOString();

  const [trip24h, group1h] = await Promise.all([
    db().prepare("SELECT COUNT(*) AS n FROM telegram_trip_emails WHERE trip_id=? AND status IN ('sending','sent') AND created_at>?").bind(lead.id, dayAgo).first<{ n: number }>(),
    db().prepare("SELECT COUNT(*) AS n FROM telegram_trip_emails WHERE status IN ('sending','sent') AND created_at>?").bind(hourAgo).first<{ n: number }>(),
  ]);
  if (Number(trip24h?.n ?? 0) >= EMAIL_PER_TRIP_24H_CAP) {
    return answer("ทริปนี้ส่งอีเมลครบ 3 ครั้งใน 24 ชั่วโมงแล้ว", true);
  }
  if (Number(group1h?.n ?? 0) >= EMAIL_GROUP_1H_CAP) {
    return answer("ส่งอีเมลจาก Telegram ครบโควต้า 20 ฉบับ/ชั่วโมงแล้ว กรุณารอสักครู่", true);
  }

  const recipientHash = await sha256Hex(email.toLowerCase());
  const claimed = await db()
    .prepare(`INSERT INTO telegram_trip_emails(trip_id,version,recipient_hash,status,sent_by,created_at)
      VALUES(?,?,?,'sending',?,?)
      ON CONFLICT(trip_id,version) DO UPDATE SET status='sending', sent_by=excluded.sent_by, created_at=excluded.created_at
      WHERE status='failed' AND created_at < ?`)
    .bind(lead.id, lead.version, recipientHash, member.display_name, nowIso, retryCutoff)
    .run();
  if (!claimed.meta.changes) {
    return answer("ส่งอีเมลเวอร์ชันนี้ไปแล้ว", true);
  }

  const origin = publicSiteUrl(vars().WAYDIDI_PUBLIC_URL);
  const link = `${origin}/itinerary/${lead.token}`;
  const days = await groupDays(lead);
  const total = days.reduce((sum, d) => sum + d.total, 0);
  const w = tripWords(lead.language);
  const dateStr = lead.tripDate
    ? new Date(`${lead.tripDate}T12:00:00Z`).toLocaleDateString(dateLocale(lead.language), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    : "—";
  const sender = deps.sendEmail ?? sendTripEmail;
  let status: "sent" | "failed" = "failed";
  try {
    const res = await sender({
      to: email,
      kicker: days.length > 1 ? fill(w.multiDay, { n: days.length }) : w.emailSentKicker,
      title: fill(w.emailSentTitle, { title: lead.title }),
      intro: fill(w.emailSentIntro, { name: lead.customerName || "" }),
      rows: [
        [w.emailDate, days.length > 1 ? `${dateStr} (${fill(w.multiDay, { n: days.length })})` : dateStr],
        [w.emailPickup, `${lead.startTime} · ${lead.pickupText}`],
        [w.emailTotal, thb(total)],
      ],
      cta: w.emailView,
      link,
      footer: fill(w.emailHold, { n: lead.holdDays }),
      tag: `tg-trip-email-${lead.id}-v${lead.version}`,
    });
    if (res.status === "sent") status = "sent";
  } catch {
    status = "failed";
  }

  await db()
    .prepare("UPDATE telegram_trip_emails SET status=? WHERE trip_id=? AND version=?")
    .bind(status, lead.id, lead.version)
    .run();

  if (status === "sent") {
    await tg("editMessageReplyMarkup", {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: [[{ text: `✅ ส่งอีเมลแล้ว · ${member.display_name}`, callback_data: `tpd_done:${lead.id}:0` }]] },
    }).catch(() => undefined);
    return answer("ส่งอีเมลให้ลูกค้าเรียบร้อยแล้ว");
  }

  await tg("editMessageReplyMarkup", {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: { inline_keyboard: [[{ text: "📧 ส่งอีเมลให้ลูกค้า", callback_data: `tpe_ask:${lead.id}` }]] },
  }).catch(() => undefined);
  return answer("ส่งอีเมลไม่สำเร็จ ลองใหม่ได้ใน 1 นาที", true);
}
/** The confirmed summary → the trip: new places from Google are saved now (with cover photo ingestion) and missing fields on existing Attractions are persisted, then packages are asked or the trip is built. */
async function buildFromDraft(draft: DraftRow, s: TripDraftState, member: { display_name: string }, deps: BuilderDeps, replyMessageId = draft.request_message_id > 0 ? draft.request_message_id : 0) {
  if (!s.car.ok) return;
  const list = await listAttractions();
  const added: string[] = [];
  const enriched: string[] = [];
  const stops: TripInput["stops"] = [];
  const stopHints: Record<string, StopTimingHint> = {};
  for (const p of s.places.filter((x) => !x.notFound)) {
    let attractionId = p.attractionId, name = p.name, lat = p.lat, lng = p.lng, durationMin = p.durationMin;
    if (!attractionId) {
      const row = await findByName(p.name, s.area) ?? await saveGooglePlace(p, s.area);
      if (!row) continue;
      if (!list.some((a) => a.id === row.id)) added.push(row.name);
      attractionId = row.id; name = row.customerName || row.name; lat = row.latitude; lng = row.longitude; durationMin = row.durationMin;
    } else if (p.enriched) {
      const updated = await persistAttractionEnrichment(attractionId, p);
      if (updated) {
        if (updated.changed) enriched.push(updated.row.customerName || updated.row.name);
        lat = updated.row.latitude ?? lat;
        lng = updated.row.longitude ?? lng;
        durationMin = updated.row.durationMin || durationMin;
      }
    }
    const hintBestTime = (p.fromGoogle?.bestTime ?? p.enriched?.bestTime ?? p.aiBestTime ?? null) as BestTime | null;
    const hintCategory = p.fromGoogle?.category ?? p.enriched?.category ?? p.aiCategory ?? null;
    if (attractionId && (hintBestTime != null || hintCategory != null)) {
      stopHints[attractionId] = { bestTime: hintBestTime, category: hintCategory };
    }
    stops.push({ id: p.stopId, kind: "attraction", name, attractionId, lat, lng, durationMin, priority: p.priority, ...(p.note ? { note: p.note } : {}) });
  }
  const pickup = s.pickup?.found ? s.pickup : null, dropoff = s.dropoff?.found ? s.dropoff : null;
  const emailValid = validCustomerEmail(s.customerEmail);
  const pending: Pending = {
    chatId: draft.chat_id, messageId: replyMessageId, by: `Telegram · ${member.display_name}`.slice(0, 80), member: member.display_name, price: s.price,
    days: s.multiday ? s.multiday.days : null, pinned: s.multiday ? Object.fromEntries(s.places.flatMap((p) => (p.day && stops.some((x) => x.id === p.stopId) ? [[p.stopId, p.day - 1]] : []))) : {},
    hoursGiven: s.multiday ? s.hoursGiven : true, multiday: Boolean(s.multiday), added, enriched, notFound: [], cityHint: s.area || "",
    input: {
      title: s.title, area: s.area, tripDate: s.tripDate, startTime: s.startTime ?? "08:00", pickupText: pickup ? pickup.name : s.pickup?.text ?? "",
      pickupLat: pickup?.lat ?? null, pickupLng: pickup?.lng ?? null, endText: dropoff ? dropoff.name : "", endLat: dropoff?.lat ?? null, endLng: dropoff?.lng ?? null,
      durationHours: s.multiday && !s.hoursGiven ? MAX_DAY_HOURS : s.hours, adults: s.adults, children: s.children, bags: s.bags, vehicle: s.car.vehicle,
      language: s.language,
      customerName: s.customerName ?? null,
      customerEmail: emailValid,
      customerPhone: s.customerPhone ?? null,
      notes: s.notes,
      stops,
    },
    ...(Object.keys(stopHints).length ? { stopHints } : {}),
    queue: stops.filter((x) => (list.find((a) => a.id === x.attractionId)?.programs.length ?? 0) > 0).map((x) => x.id),
  };
  if (!pending.queue.length) { await finishTrip(pending, deps); return; }
  const pid = crypto.randomUUID();
  await ensurePending();
  const now = new Date();
  await db().batch([
    db().prepare("DELETE FROM telegram_trip_pending WHERE created_at < ?").bind(new Date(now.getTime() - PENDING_HOURS * 3600_000).toISOString()),
    db().prepare("INSERT INTO telegram_trip_pending(id,chat_id,message_id,step,payload_json,created_at) VALUES(?,?,?,0,?,?)").bind(pid, draft.chat_id, replyMessageId, JSON.stringify(pending), now.toISOString()),
  ]);
  await askPackage(pid, pending, 0);
}

async function saveGooglePlace(p: DraftPlace, tripArea: string) {
  if (p.lat == null || p.lng == null) return null;
  const g = p.fromGoogle;
  const hours = Boolean(g?.openTime);
  const photo = g?.photoName ? await ingestGooglePlacePhoto(g.googlePlaceId ?? p.name, g.photoName, g.photoAuthor).catch(() => null) : null;
  const id = await saveAttraction(attractionSchema.parse({
    name: p.name,
    area: g?.area ?? areaOf(tripArea) ?? "",
    address: g?.address ?? null,
    googlePlaceId: g?.googlePlaceId ?? null,
    category: g?.category ?? "sight",
    bestTime: g?.bestTime ?? null,
    vibes: g?.vibes ?? [],
    shortLine: g?.shortLine ?? null,
    openTime: g?.openTime ?? null,
    closeTime: g?.closeTime ?? null,
    closedDays: g?.closedDays ?? [],
    durationMin: p.durationMin >= 5 ? p.durationMin : 60,
    latitude: p.lat,
    longitude: p.lng,
    coverImage: photo?.coverImage ?? null,
    imageCredit: photo?.imageCredit ?? null,
    internalNotes: `Added from Telegram (/add_trip)${hours ? "; opening hours from Google Maps" : ""}${g?.category ? "; category from Google Maps" : ""}`,
  }));
  const [row] = await getDb().select().from(attractions).where(eq(attractions.id, id)).limit(1);
  return row ?? null;
}

async function persistAttractionEnrichment(attractionId: string, p: DraftPlace): Promise<{ row: AttractionRow; changed: boolean } | null> {
  const [row] = await getDb().select().from(attractions).where(eq(attractions.id, attractionId)).limit(1);
  if (!row || !p.enriched) return row ? { row, changed: false } : null;
  const e = p.enriched;
  const existingVibes = (() => { try { return JSON.parse(row.vibesJson) as string[]; } catch { return []; } })();
  const existingClosed = (() => { try { return JSON.parse(row.closedDaysJson) as number[]; } catch { return []; } })();
  const changes: Partial<typeof attractions.$inferInsert> = {};

  if ((row.latitude == null || row.longitude == null) && p.lat != null && p.lng != null) {
    changes.latitude = p.lat;
    changes.longitude = p.lng;
  }
  if ((!row.openTime || !row.closeTime) && e.openTime && e.closeTime) {
    changes.openTime = e.openTime;
    changes.closeTime = e.closeTime;
    if (!existingClosed.length && e.closedDays.length) changes.closedDaysJson = JSON.stringify(e.closedDays);
  }
  const canonicalArea = e.area ? areaOf(e.area) : null;
  if (!areaOf(row.area) && canonicalArea) changes.area = canonicalArea;
  if (!row.address && e.address) changes.address = e.address.slice(0, 300);
  if (!row.googlePlaceId && e.googlePlaceId) changes.googlePlaceId = e.googlePlaceId.slice(0, 200);
  if ((!row.category || row.category === "sight") && e.category && e.category !== "sight") changes.category = e.category;
  if (!row.bestTime && e.bestTime) changes.bestTime = e.bestTime;
  if (!existingVibes.length && e.vibes?.length) changes.vibesJson = JSON.stringify(e.vibes);
  if (!row.shortLine && e.shortLine) changes.shortLine = e.shortLine.slice(0, 160);
  if ((!row.durationMin || row.durationMin <= 0) && p.durationMin >= 5) changes.durationMin = p.durationMin;

  if (!Object.keys(changes).length) return { row, changed: false };
  const noteTag = "Auto-filled missing details from Google Maps (/add_trip)";
  const prevNote = (row.internalNotes ?? "").trim();
  if (!prevNote.includes(noteTag)) {
    changes.internalNotes = (prevNote ? `${prevNote}; ${noteTag}` : noteTag).slice(0, 1500);
  }
  changes.updatedAt = new Date().toISOString();
  await getDb().update(attractions).set(changes).where(eq(attractions.id, row.id));
  const [freshRow] = await getDb().select().from(attractions).where(eq(attractions.id, row.id)).limit(1);
  return { row: freshRow ?? row, changed: true };
}

type StopTimingHint = { bestTime?: BestTime | null; category?: string | null };

function applyTimingHint(existing: AttractionData, hint: StopTimingHint): AttractionData {
  const resolvedBestTime = (existing.bestTime ?? hint.bestTime ?? null) as AttractionData["bestTime"];
  const resolvedCategory = existing.category && existing.category !== "sight"
    ? existing.category
    : (hint.category ?? existing.category ?? null);
  if (resolvedBestTime === existing.bestTime && resolvedCategory === existing.category) return existing;
  return { ...existing, bestTime: resolvedBestTime, category: resolvedCategory };
}

type Pending = {
  chatId: string; messageId: number; by: string; member: string; price: number | null; days: number | null; pinned: Record<string, number>;
  hoursGiven: boolean; multiday: boolean; added: string[]; enriched?: string[]; notFound: string[]; cityHint: string; queue: string[];
  stopHints?: Record<string, StopTimingHint>;
  input: Omit<TripInput, "pickupLat" | "pickupLng" | "endText" | "endLat" | "endLng" | "transportPrice" | "discount" | "holdDays" | "isTemplate" | "templateName" | "customerEmail" | "customerPhone">
    & {
      pickupLat?: number | null; pickupLng?: number | null; endText?: string; endLat?: number | null; endLng?: number | null;
      customerEmail?: string | null; customerPhone?: string | null;
    };
};

let pendingReady: Promise<unknown> | null = null;
const ensurePending = () => (pendingReady ??= db().prepare("CREATE TABLE IF NOT EXISTS telegram_trip_pending (id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, message_id INTEGER NOT NULL, step INTEGER NOT NULL DEFAULT 0, payload_json TEXT NOT NULL, created_at TEXT NOT NULL)").bind().run()
  .catch((e) => { pendingReady = null; throw e; }));
const PENDING_HOURS = 48;

async function askPackage(id: string, p: Pending, step: number) {
  const stop = p.input.stops.find((x) => x.id === p.queue[step]);
  const place = stop?.attractionId ? (await attractionsById([stop.attractionId]))[stop.attractionId] : undefined;
  const options = packageOptions(place?.programs ?? []);
  const keyboard: InlineKeyboard = [...options.map((o, k) => [{ text: o.label, callback_data: `tp_pkg:${id}:${step}.${k}` }]), [{ text: "เข้าชมทั่วไป (ไม่ใช้แพ็กเกจ)", callback_data: `tp_pkg:${id}:${step}.g` }]];
  await sendTo(p.chatId, `🎟 <b>${esc(stop?.name ?? "")}</b> มีแพ็กเกจ เลือกแพ็กเกจสำหรับทริปนี้ (${step + 1}/${p.queue.length})`, keyboard, p.messageId);
}

export async function handleTripPackageChoice(q: { id: string; data?: string; message?: TelegramMessage }, member: { display_name: string }, deps: BuilderDeps = {}) {
  const answer = (text: string, alert = false) => tg("answerCallbackQuery", { callback_query_id: q.id, text, show_alert: alert }).catch(() => undefined);
  const [, id = "", choice = ""] = (q.data ?? "").split(":");
  const [stepText, pick] = choice.split(".");
  const step = Number(stepText);
  if (!tripBuilderOn(vars())) return answer("คำสั่ง /add_trip ยังไม่ได้เปิดใช้", true);
  await ensurePending();
  const row = await db().prepare("SELECT step, payload_json, created_at FROM telegram_trip_pending WHERE id = ?").bind(id).first<{ step: number; payload_json: string; created_at: string }>();
  if (!row || !Number.isInteger(step)) return answer("ไม่พบทริปนี้ ส่ง /add_trip ใหม่", true);
  if (Date.now() - Date.parse(row.created_at) > PENDING_HOURS * 3600_000) return answer("หมดเวลาเลือกแล้ว ส่ง /add_trip ใหม่", true);
  if (row.step !== step) return answer("ข้อนี้เลือกไปแล้ว");
  const p = JSON.parse(row.payload_json) as Pending;
  const stop = p.input.stops.find((x) => x.id === p.queue[step]);
  const place = stop?.attractionId ? (await attractionsById([stop.attractionId]))[stop.attractionId] : undefined;
  if (!stop) return answer("ไม่พบทริปนี้ ส่ง /add_trip ใหม่", true);
  const option = pick === "g" ? null : packageOptions(place?.programs ?? [])[Number(pick)];
  if (pick !== "g" && !option) return answer("ตัวเลือกนี้ใช้ไม่ได้แล้ว ส่ง /add_trip ใหม่", true);
  const program = option ? place?.programs.find((x) => x.id === option.programId) : undefined;
  if (option && program) Object.assign(stop, { programId: program.id, feeIncluded: true, durationMin: program.durationMin, ...(option.session ? { sessionTime: option.session, priority: "fixed" as const } : {}) });
  const moved = await db().prepare("UPDATE telegram_trip_pending SET step = step + 1, payload_json = ? WHERE id = ? AND step = ?").bind(JSON.stringify(p), id, step).run();
  if (!moved.meta.changes) return answer("ข้อนี้เลือกไปแล้ว");
  await answer("บันทึกแล้ว");
  if (q.message) await tg("editMessageText", { chat_id: p.chatId, message_id: q.message.message_id, parse_mode: "HTML",
    text: `✅ <b>${esc(stop.name)}</b>: ${esc(option?.label ?? "เข้าชมทั่วไป (ไม่ใช้แพ็กเกจ)")} · ${esc(member.display_name)}` }).catch(() => undefined);
  if (step + 1 < p.queue.length) { await askPackage(id, p, step + 1); return; }
  await db().prepare("DELETE FROM telegram_trip_pending WHERE id = ?").bind(id).run();
  try { await finishTrip(p, deps); }
  catch (error) {
    console.error("trip builder failed", error instanceof Error ? error.message : "unknown");
    await sendTo(p.chatId, "⚠️ สร้างทริปไม่สำเร็จ ส่ง /add_trip ใหม่อีกครั้ง (ข้อความใหม่)", undefined, p.messageId).catch(() => undefined);
  }
}
/** Posts the internal Thai admin card (+ optional Email button), ready-to-forward customer message, and PDF. */
async function postBuiltTripOutputs(opts: {
  chatId: string;
  replyTo: number;
  leadId: string;
  member: string;
  priceWasTyped: boolean;
  charged: number[];
  added: string[];
  enriched: string[];
  notFound: string[];
  total: number;
  warnings: string[];
}) {
  const sentLead: TripRow | null = await getTrip(opts.leadId);
  if (!sentLead) return;
  const days = await groupDays(sentLead);
  const snaps = days.map((d) => tripSnapshot(d)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const first = snaps[0];
  if (!first) return;
  const origin = publicSiteUrl(vars().WAYDIDI_PUBLIC_URL);
  const link = `${origin}/itinerary/${sentLead.token}`;
  const transport = snaps.reduce((n, x) => n + x.transportPrice, 0), tickets = snaps.reduce((n, x) => n + x.feesIncluded, 0), onSite = snaps.reduce((n, x) => n + x.feesOnSite, 0);
  const people = `${first.adults} ผู้ใหญ่${first.children ? ` ${first.children} เด็ก` : ""}`;
  const route = (x: (typeof snaps)[number]) => x.stops.map((s) => esc(s.name)).join(" → ");
  const hasValidEmail = Boolean(validCustomerEmail(sentLead.customerEmail));
  const emailKeyboard: InlineKeyboard | undefined = hasValidEmail
    ? [[{ text: "📧 ส่งอีเมลให้ลูกค้า", callback_data: `tpe_ask:${sentLead.id}` }]]
    : undefined;

  const lines = [
    `✅ สร้างและส่งทริป <b>${esc(first.ref)}</b> แล้ว${snaps.length > 1 ? ` (${snaps.length} วัน)` : ""} (โดย ${esc(opts.member)})`,
    `<b>${esc(first.title)}</b>`,
    `📅 ${thaiDate(first.tripDate)}${snaps.length > 1 ? ` – ${thaiDate(snaps.at(-1)!.tripDate)}` : ""} · รับ ${first.startTime} ${first.pickupText ? esc(first.pickupText) : "(จุดรับ: รอยืนยัน ใส่โรงแรมได้ที่ Admin)"}`,
    ...(snaps.length > 1 ? snaps.map((x, i) => `📍 วันที่ ${i + 1} (${thaiDate(x.tripDate)}): ${route(x)}`) : [`📍 ${route(first)}`]),
    `🚗 ${esc(first.vehicleName)} · ${people}`,
    `💰 ${thb(opts.total)}${tickets ? ` (รถ ${thb(transport)} + แพ็กเกจ/ตั๋ว ${thb(tickets)})` : ""}${!opts.priceWasTyped ? ` · ราคารถตามเรทรายชั่วโมง (${opts.charged.join(" + ")} ชม.) แก้ได้ที่ Admin` : ""}${onSite ? ` · ค่าเข้าชมจ่ายหน้างานประมาณ ${thb(onSite)}` : ""}`,
    ...(opts.added.length ? [`➕ เพิ่มสถานที่ใหม่จาก Google Maps: ${opts.added.map(esc).join(", ")}`] : []),
    ...(opts.enriched.length ? [`📍 อัปเดตพิกัด/ข้อมูลที่ขาดในรายการสถานที่แล้ว: ${opts.enriched.map(esc).join(", ")}`] : []),
    ...(opts.notFound.length ? [`⚠️ ไม่พบใน Google Maps (ไม่ได้ใส่ในทริป): ${opts.notFound.map(esc).join(", ")} เพิ่มได้ด้วย /add_attraction`] : []),
    ...(opts.warnings.length ? [`⚠️ ตรวจก่อนส่งลูกค้า:\n${opts.warnings.map((w) => `• ${esc(w)}`).join("\n")}`] : []),
    `🔗 ${esc(link)}`,
    hasValidEmail
      ? "บอทไม่ได้ส่งอีเมลให้ลูกค้าอัตโนมัติ กดปุ่ม 📧 เพื่อส่งอีเมล หรือส่งข้อความด้านล่างให้ลูกค้าเอง"
      : "บอทไม่ได้ส่งให้ลูกค้า ส่งลิงก์นี้หรือข้อความด้านล่างให้ลูกค้าเอง แก้ไขได้ที่ Admin → Smart trips",
  ];
  await sendTo(opts.chatId, lines.join("\n"), emailKeyboard, opts.replyTo).catch(() => undefined);

  const forwardLang: "en" | "th" | "zh" = first.language === "th" || first.language === "zh" ? first.language : "en";
  const forwardMsg = customerForwardMessage({
    language: forwardLang,
    customerName: sentLead.customerName,
    title: first.title,
    tripDate: first.tripDate,
    endDate: snaps.at(-1)?.tripDate ?? first.tripDate,
    startTime: first.startTime,
    pickupText: first.pickupText,
    days: snaps.map((x) => ({ date: x.tripDate, stops: x.stops.map((s) => s.name) })),
    vehicleName: first.vehicleName,
    adults: first.adults,
    children: first.children,
    total: opts.total,
    link,
  });
  await sendTo(opts.chatId, forwardMsg, undefined, opts.replyTo).catch(() => undefined);

  const pdf = await itineraryPdf(sentLead, origin).catch(() => null);
  if (pdf) {
    await sendDocument(pdf.bytes, `Waydidi-${pdf.ref}-itinerary.pdf`, "application/pdf", `📄 แผนการเดินทาง ${esc(pdf.ref)}`, opts.chatId, opts.replyTo)
      .catch((e) => console.error("trip builder pdf failed", e instanceof Error ? e.message : "unknown"));
  }
}

async function finishTrip(p: Pending, deps: BuilderDeps) {
  const reply = (text: string) => sendTo(p.chatId, text, undefined, p.messageId).catch(() => undefined);
  const known = p.input.pickupLat != null && p.input.pickupLng != null ? { lat: p.input.pickupLat, lng: p.input.pickupLng } : null;
  const pickup = known ?? (p.input.pickupText && mapsOn() ? await (deps.locate ?? defaultLocatePlace)(p.input.pickupText).catch(() => null) : null);
  let draftInput = { ...p.input, pickupLat: pickup?.lat ?? null, pickupLng: pickup?.lng ?? null, transportPrice: p.price ?? 0, holdDays: 7 };
  if (!p.multiday && p.input.stops.some((s) => s.sessionTime)) {
    const { planInput } = await planFor(tripSchema.parse(draftInput));
    if (p.stopHints) {
      for (const [attractionId, hint] of Object.entries(p.stopHints)) {
        const existing = planInput.attractions[attractionId];
        if (existing) planInput.attractions[attractionId] = applyTimingHint(existing, hint);
      }
    }
    draftInput = { ...draftInput, stops: nearestFirst(p.input.stops as TripStop[], planInput).stops as TripInput["stops"] };
  }
  const input = tripSchema.parse(draftInput);
  const saved = await saveTrip(input, { name: p.by });
  await remember(p.chatId, p.messageId, "trip", saved.id);
  let lead = await getTrip(saved.id);
  if (!lead) return;
  if (p.multiday) {
    const split = await splitTrip(lead, { name: p.by }, { days: p.days, pinned: p.pinned });
    if (!split && !p.hoursGiven) {
      const { plan } = await planFor(input);
      const hours = Math.min(MAX_DAY_HOURS, Math.max(HOURLY_MIN_HOURS, Math.ceil((plan.returnAt - plan.startAt) / 60)));
      await saveTrip({ ...inputFromRow(lead), id: lead.id, durationHours: hours }, { name: p.by });
    }
    lead = await getTrip(saved.id);
    if (!lead) return;
  }
  const current = async () => { const row = await getTrip(saved.id); return row ? groupDays(row) : []; };
  let days = await current();
  const origin = publicSiteUrl(vars().WAYDIDI_PUBLIC_URL);
  let charged: number[] = [];
  if (p.price == null) {
    const city = p.input.pickupText || p.cityHint;
    charged = await Promise.all(days.map(async (d) => {
      const stops = inputFromRow(d).stops.filter((s) => !s.skipped && s.kind !== "meal");
      if (p.hoursGiven && !p.multiday) return d.durationHours;
      const { plan } = await planFor(inputFromRow(d));
      return tripChargeHours(stops.length, (plan.returnAt - plan.startAt) / 60);
    }));
    const rates = await Promise.all(days.map((d, i) => (deps.rate ?? defaultRate)(city, charged[i]!, d.vehicle)));
    if (rates.some((r) => r == null)) {
      await ensureDrafts();
      const promptMsg = await tg<TelegramMessage>("sendMessage", {
        chat_id: p.chatId,
        text: [
          `⚠️ สร้างทริป <b>${esc(lead.ref)}</b> ไว้แล้วแต่ยังไม่ได้ส่ง: ไม่มีเรทรายชั่วโมงสำหรับพื้นที่นี้`,
          "ตอบกลับข้อความนี้ด้วยราคารวม (บาท) เช่น <code>3500</code> เพื่อตั้งราคาและส่งทันที",
          `หรือใส่ราคาที่ Admin → Smart trips: ${esc(`${origin}/admin/trips/${lead.id}`)}`,
        ].join("\n"),
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_parameters: { message_id: p.messageId, allow_sending_without_reply: true },
        reply_markup: { force_reply: true, selective: true },
      }).catch(() => null);
      if (promptMsg?.message_id) {
        await db()
          .prepare("INSERT OR REPLACE INTO telegram_trip_prompts(telegram_message_id,kind,target_id,expected_version,telegram_user_id,used_at,created_at) VALUES(?,'missing_rate',?,?,?,NULL,?)")
          .bind(promptMsg.message_id, lead.id, lead.updatedAt, "", new Date().toISOString())
          .run();
      }
      return;
    }
    for (const [i, d] of days.entries()) await saveTrip({ ...inputFromRow(d), id: d.id, durationHours: charged[i]!, transportPrice: rates[i]! }, { name: p.by, agencyId: d.agencyId });
    days = await current();
  }
  let sent: Awaited<ReturnType<typeof sendTripDays>>;
  try { sent = await sendTripDays(days, p.by, "First itinerary (Telegram)"); }
  catch (error) {
    if ((error as Error).message !== "CONFLICT") throw error;
    await reply([`⚠️ ทริป <b>${esc(lead.ref)}</b> ยังไม่ได้ส่ง: มีคนแก้ไขหรือส่งทริปนี้พร้อมกัน`, `ตรวจแล้วกดส่งที่ Admin → Smart trips: ${esc(`${origin}/admin/trips/${lead.id}`)}`].join("\n"));
    return;
  }
  await postBuiltTripOutputs({
    chatId: p.chatId,
    replyTo: p.messageId,
    leadId: saved.id,
    member: p.member,
    priceWasTyped: p.price != null,
    charged,
    added: p.added,
    enriched: p.enriched ?? [],
    notFound: p.notFound,
    total: sent.total,
    warnings: sent.warnings,
  });
}

const defaultRate = async (city: string, hours: number, vehicle: string) => (await suggestedTransport(city, hours, vehicle).catch(() => null))?.total ?? null;

type AttractionRow = typeof attractions.$inferSelect;
const findByName = async (name: string, preferredArea?: string | null) => {
  const rows = await getDb().select({ id: attractions.id, name: attractions.name, customerName: attractions.customerName, area: attractions.area, createdAt: attractions.createdAt, status: attractions.status }).from(attractions);
  const match = matchPlace(name, rows.filter((r) => r.status === "active"), preferredArea) ?? matchPlace(name, rows, preferredArea);
  if (!match) return null;
  const [row] = await getDb().select().from(attractions).where(eq(attractions.id, match.id)).limit(1);
  return row ?? null;
};

async function storePhoto(m: TelegramMessage) {
  const best = [...(m.photo ?? [])].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!best) return null;
  const bytes = await downloadFile(best.file_id, MAX_PHOTO_BYTES).catch(() => null);
  if (!bytes || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const hex = await sha256Hex(`tg-photo:${best.file_unique_id ?? best.file_id}`);
  const name = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}.jpg`;
  await putFile(`blog/${name}`, bytes, "image/jpeg");
  return `/api/blog-images/${name}`;
}

async function addPhoto(row: AttractionRow, url: string) {
  const gallery = (() => { try { return JSON.parse(row.galleryJson) as string[]; } catch { return []; } })();
  if (row.coverImage === url || gallery.includes(url)) return gallery.length + (row.coverImage ? 1 : 0);
  if (!row.coverImage) await getDb().update(attractions).set({ coverImage: url, updatedAt: new Date().toISOString() }).where(eq(attractions.id, row.id));
  else if (gallery.length < MAX_GALLERY_PHOTOS) await getDb().update(attractions).set({ galleryJson: JSON.stringify([...gallery, url]), updatedAt: new Date().toISOString() }).where(eq(attractions.id, row.id));
  return gallery.length + 1 + (row.coverImage ? 1 : 0);
}

async function addPlace(details: string, m: TelegramMessage, reply: (t: string) => Promise<unknown>, deps: BuilderDeps) {
  const chatId = String(m.chat.id);
  const place = parsePlaceDetails(details);
  if (!place) { await reply(PLACE_HELP); return; }
  if (!(await claim(chatId, m.message_id, "place"))) return;
  let row = await findByName(place.name, place.area);
  const created = !row;
  const typed = place.openTime ? { openTime: place.openTime, closeTime: place.closeTime } : null;
  const lookup = () => (deps.place ?? defaultPlaceInfo)([place.name, place.area || areaOf(row?.area)].filter(Boolean).join(", ")).catch(() => null);
  let fromGoogle: PlaceHours | null = null;
  // Where the category and the area came from, for the reply.
  let categoryFrom: "typed" | "google" | "kept" | "default" = place.category ? "typed" : "kept";
  let areaFrom: "typed" | "google" | "kept" = place.area ? "typed" : "kept";
  if (row) {
    // Google only fills what nobody has entered: staff hours, typed now or before, always win. It is asked only when
    // something is still missing (hours, location or area).
    const savedArea = areaOf(row.area);
    const missingCoords = row.latitude == null || row.longitude == null;
    const missingHours = !typed && (!row.openTime || !row.closeTime);
    const missingArea = !place.area && !savedArea;
    const info = missingHours || missingCoords || missingArea ? await lookup() : null;
    fromGoogle = missingHours ? info?.hours ?? null : null;
    const googleArea = missingArea ? areaOf(info?.address) : null;
    if (googleArea) areaFrom = "google";
    const googleCategory = !place.category && (!row.category || row.category === "sight") ? categoryFromGoogle(info?.primaryType, info?.types) : null;
    if (googleCategory && googleCategory !== row.category) categoryFrom = "google";
    const saved = (() => { try { return JSON.parse(row.vibesJson) as string[]; } catch { return []; } })();
    const vibes = place.vibes.length ? [...new Set([...saved, ...place.vibes])] : null;
    // A typed area always wins; an old free-text area ("patong") is saved as its fixed area ("Phuket").
    const area = place.area || googleArea || (savedArea && savedArea !== row.area ? savedArea : null);
    const changes = { ...(typed ?? {}), ...(fromGoogle ? { openTime: fromGoogle.openTime, closeTime: fromGoogle.closeTime, closedDaysJson: JSON.stringify(fromGoogle.closedDays) } : {}),
      ...(info && missingCoords ? { latitude: info.lat, longitude: info.lng } : {}),
      ...(info?.address && !row.address ? { address: info.address.slice(0, 300) } : {}),
      ...(info?.placeId && !row.googlePlaceId ? { googlePlaceId: info.placeId.slice(0, 200) } : {}),
      ...(place.durationMin ? { durationMin: place.durationMin } : {}), ...(area ? { area } : {}), ...(place.neighbourhood ? { neighbourhood: place.neighbourhood } : {}),
      ...(place.category ? { category: place.category } : googleCategory && googleCategory !== row.category ? { category: googleCategory } : {}),
      ...(place.bestTime ? { bestTime: place.bestTime } : {}), ...(vibes ? { vibesJson: JSON.stringify(vibes) } : {}) };
    if (Object.keys(changes).length) await getDb().update(attractions).set({ ...changes, updatedAt: new Date().toISOString() }).where(eq(attractions.id, row.id));
  } else {
    const info = await lookup();
    fromGoogle = typed ? null : info?.hours ?? null;
    const googleCategory = place.category ? null : categoryFromGoogle(info?.primaryType, info?.types);
    categoryFrom = place.category ? "typed" : googleCategory ? "google" : "default";
    const googleArea = place.area ? null : areaOf(info?.address);
    areaFrom = place.area ? "typed" : googleArea ? "google" : "kept";
    const id = await saveAttraction(attractionSchema.parse({ name: place.name, area: place.area || googleArea || "", neighbourhood: place.neighbourhood,
      address: info?.address ? info.address.slice(0, 300) : null, googlePlaceId: info?.placeId ? info.placeId.slice(0, 200) : null,
      category: place.category ?? googleCategory ?? "sight", bestTime: place.bestTime, vibes: place.vibes,
      openTime: typed?.openTime ?? fromGoogle?.openTime ?? null, closeTime: typed?.closeTime ?? fromGoogle?.closeTime ?? null,
      closedDays: fromGoogle?.closedDays ?? [], durationMin: place.durationMin ?? 60, latitude: info?.lat ?? null, longitude: info?.lng ?? null,
      internalNotes: `Added from Telegram (/add_attraction)${fromGoogle ? "; opening hours from Google Maps" : ""}${googleCategory ? "; category from Google Maps" : ""}` }));
    [row] = await getDb().select().from(attractions).where(eq(attractions.id, id)).limit(1);
  }
  if (!row) return;
  const photo = m.photo?.length ? await storePhoto(m) : null;
  if (photo) await addPhoto(row, photo);
  [row] = await getDb().select().from(attractions).where(eq(attractions.id, row.id)).limit(1);
  const photos = (row.coverImage ? 1 : 0) + ((() => { try { return (JSON.parse(row.galleryJson) as string[]).length; } catch { return 0; } })());
  const vibesNow = (() => { try { return JSON.parse(row.vibesJson) as string[]; } catch { return []; } })();
  const sent = await sendTo(chatId, [
    `✅ ${created ? "เพิ่ม" : "อัปเดต"}สถานที่ <b>${esc(row.name)}</b> ${created ? "ในรายการสถานที่แล้ว" : "แล้ว"}`,
    `🕘 ${placeHoursLineTh({ openTime: row.openTime, closeTime: row.closeTime, closedDays: (() => { try { return JSON.parse(row.closedDaysJson) as number[]; } catch { return []; } })() }, fromGoogle)} · ใช้เวลาประมาณ ${row.durationMin} นาที`,
    placeFiledTh({ name: row.name, category: row.category, area: row.area, neighbourhood: row.neighbourhood, bestTime: row.bestTime, vibes: vibesNow }, { categoryFrom, areaFrom }),
    ...(place.unknown.length ? [placeUnknownTh(place.unknown)] : []),
    `📷 รูป ${photos} รูป${m.photo?.length && !photo ? " (บันทึกรูปไม่สำเร็จ ลองส่งใหม่)" : ""}`,
    created && row.latitude == null ? "📍 ยังไม่มีพิกัด: ระยะเวลาขับรถจะเป็นค่าประมาณ แก้ได้ที่ Admin → Attractions" : "",
    "ตอบกลับข้อความนี้ด้วยรูปเพื่อเพิ่มรูป",
  ].filter(Boolean).join("\n"), undefined, m.message_id).catch(() => null);
  if (sent) await remember(chatId, sent.message_id, "place_reply", row.id);
}

export async function handlePlacePhotoReply(m: TelegramMessage, member: { display_name: string } | null) {
  if (!member || !m.photo?.length || !m.reply_to_message || String(m.chat.id) !== telegramChatId() || !tripBuilderOn(vars())) return false;
  await ensureTable();
  const target = await db().prepare("SELECT ref_id FROM telegram_trip_builder WHERE chat_id=? AND message_id=? AND kind='place_reply'").bind(String(m.chat.id), m.reply_to_message.message_id).first<{ ref_id: string }>();
  if (!target) return false;
  if (!(await claim(String(m.chat.id), m.message_id, "place_photo"))) return true;
  const [row] = await getDb().select().from(attractions).where(eq(attractions.id, target.ref_id)).limit(1);
  const url = row ? await storePhoto(m) : null;
  if (!row || !url) { await sendTo(String(m.chat.id), "⚠️ บันทึกรูปไม่สำเร็จ ลองส่งใหม่", undefined, m.message_id).catch(() => undefined); return true; }
  await addPhoto(row, url);
  await tg("setMessageReaction", { chat_id: m.chat.id, message_id: m.message_id, reaction: [{ type: "emoji", emoji: "👍" }] }).catch(() => undefined);
  return true;
}