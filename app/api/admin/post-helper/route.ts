import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import { BLOCKED_DOMAINS, COMMENT_ARCHETYPES, DEFAULT_PSYCHOLOGY_CONFIG, DEFAULT_USER_LIMIT, DEFAULT_WHATSAPP, MAX_USER_LIMIT, MOODS, PSYCHOLOGY_THEORIES, computeTheoryWeights, isPsychologyTheory, sanitizePsychologyConfig, type CommentArchetype, type Mood, type PsychologyConfig, type PsychologyTheory, type TheoryStatsMap } from "@/lib/post-helper-rules";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { ensureLeadTables } from "@/lib/telegram/fb-leads";
import { ensurePostHelperTables } from "@/lib/telegram/post-helper";

// Admin → Writing assistant (owner only): the playbook the /post command follows, the WhatsApp number it uses,
// the sites it never uses, the saved knowledge the team approved, and zero-PII comment conversion telemetry.
type Stmt = { bind: (...v: unknown[]) => Stmt; first: <T>() => Promise<T | null>; all: <T>() => Promise<{ results: T[] }>; run: () => Promise<{ meta: { changes: number } }> };
const db = () => env.DB as unknown as { prepare: (sql: string) => Stmt };
const headers = { "Cache-Control": "no-store" };
const reply = (error: string, status: number) => NextResponse.json({ error }, { status, headers });
export const MAX_NOTES = 40_000;
const put = (key: string, value: string) => db().prepare("INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(key, value, new Date().toISOString()).run();
const get = async (key: string) => (await db().prepare("SELECT value FROM app_settings WHERE key=?").bind(key).first<{ value: string }>().catch(() => null))?.value ?? null;

export type TelemetryBucket = {
  drafted: number;
  posted: number;
  followups: number;
  followupRatePct: number;
  avgWords: number;
  priceGuardHits: number;
};

type RawTelemetryRow = {
  bucket: string | number | null;
  drafted: number;
  posted: number;
  followups: number;
  word_sum: number;
  price_guard_hits: number;
};

const emptyBucket = (): TelemetryBucket => ({
  drafted: 0,
  posted: 0,
  followups: 0,
  followupRatePct: 0,
  avgWords: 0,
  priceGuardHits: 0,
});

function toBucket(row: Omit<RawTelemetryRow, "bucket"> | null | undefined): TelemetryBucket {
  if (!row) return emptyBucket();
  const drafted = Number(row.drafted) || 0;
  const posted = Number(row.posted) || 0;
  const followups = Number(row.followups) || 0;
  const wordSum = Number(row.word_sum) || 0;
  const priceGuardHits = Number(row.price_guard_hits) || 0;
  return {
    drafted,
    posted,
    followups,
    followupRatePct: posted > 0 ? Math.round((followups / posted) * 1000) / 10 : 0,
    avgWords: drafted > 0 ? Math.round((wordSum / drafted) * 10) / 10 : 0,
    priceGuardHits,
  };
}

export type WeightingStatus = {
  enabled: boolean;
  activeScope: "group" | "global" | "cold_start";
  globalPosted: number;
  minPostedGlobal: number;
  minPostedPerGroup: number;
  activeGroupCount: number;
  explorationRatePct: number;
  effectiveWeights: Record<PsychologyTheory, number>;
  topWinnerTheory: PsychologyTheory | null;
};

async function readPsychologyConfig(): Promise<PsychologyConfig> {
  const raw = await get("post_helper_psychology_config");
  if (!raw) return sanitizePsychologyConfig(DEFAULT_PSYCHOLOGY_CONFIG);
  try {
    return sanitizePsychologyConfig(JSON.parse(raw));
  } catch {
    return sanitizePsychologyConfig(DEFAULT_PSYCHOLOGY_CONFIG);
  }
}

function validatePsychologyConfigInput(raw: unknown): { ok: true; config: PsychologyConfig } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Invalid psychologyConfig payload." };
  }
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.enabledTheories) || o.enabledTheories.length === 0) {
    return { ok: false, error: "Enable at least one psychology theory." };
  }
  if (o.enabledTheories.some((t) => !isPsychologyTheory(t))) {
    return { ok: false, error: "enabledTheories contains an unknown psychology theory." };
  }
  const enabledTheories = [...new Set(o.enabledTheories as PsychologyTheory[])];
  const enabledSet = new Set<PsychologyTheory>(enabledTheories);

  const moodPins: Partial<Record<Mood, PsychologyTheory | null>> = {};
  if (o.moodPins !== undefined) {
    if (!o.moodPins || typeof o.moodPins !== "object" || Array.isArray(o.moodPins)) {
      return { ok: false, error: "moodPins must be an object." };
    }
    for (const [k, v] of Object.entries(o.moodPins as Record<string, unknown>)) {
      if (!(MOODS as readonly string[]).includes(k)) {
        return { ok: false, error: `Unknown mood pin key: ${k}.` };
      }
      if (v === null || v === undefined || v === "") continue;
      if (!isPsychologyTheory(v)) {
        return { ok: false, error: `Invalid psychology theory pinned for mood ${k}.` };
      }
      if (!enabledSet.has(v)) {
        return { ok: false, error: `Mood pin for ${k} points to a disabled theory (${v}).` };
      }
      moodPins[k as Mood] = v;
    }
  }

  const ww = o.winnerWeighting;
  if (!ww || typeof ww !== "object" || Array.isArray(ww)) {
    return { ok: false, error: "winnerWeighting settings are required." };
  }
  const w = ww as Record<string, unknown>;
  if (typeof w.enabled !== "boolean") {
    return { ok: false, error: "winnerWeighting.enabled must be a boolean." };
  }
  if (typeof w.minPostedPerGroup !== "number" || !Number.isInteger(w.minPostedPerGroup) || w.minPostedPerGroup < 5 || w.minPostedPerGroup > 500) {
    return { ok: false, error: "minPostedPerGroup must be an integer from 5 to 500." };
  }
  if (typeof w.minPostedGlobal !== "number" || !Number.isInteger(w.minPostedGlobal) || w.minPostedGlobal < 10 || w.minPostedGlobal > 2000) {
    return { ok: false, error: "minPostedGlobal must be an integer from 10 to 2000." };
  }
  if (typeof w.explorationRatePct !== "number" || !Number.isInteger(w.explorationRatePct) || w.explorationRatePct < 10 || w.explorationRatePct > 50) {
    return { ok: false, error: "explorationRatePct must be an integer from 10 to 50." };
  }

  return {
    ok: true,
    config: {
      enabledTheories,
      moodPins,
      winnerWeighting: {
        enabled: w.enabled,
        minPostedPerGroup: w.minPostedPerGroup,
        minPostedGlobal: w.minPostedGlobal,
        explorationRatePct: w.explorationRatePct,
      },
    },
  };
}

function mergeIntoUntagged(cur: TelemetryBucket, row: Omit<RawTelemetryRow, "bucket">): TelemetryBucket {
  const add = toBucket(row);
  const drafted = cur.drafted + add.drafted;
  const posted = cur.posted + add.posted;
  const followups = cur.followups + add.followups;
  const wordSum = cur.avgWords * cur.drafted + (Number(row.word_sum) || 0);
  return {
    drafted,
    posted,
    followups,
    followupRatePct: posted > 0 ? Math.round((followups / posted) * 1000) / 10 : 0,
    avgWords: drafted > 0 ? Math.round((wordSum / drafted) * 10) / 10 : 0,
    priceGuardHits: cur.priceGuardHits + add.priceGuardHits,
  };
}

async function readTelemetry(psychologyConfig: PsychologyConfig) {
  const baseFrom = `
    FROM fb_leads l
    LEFT JOIN (SELECT lead_id, COUNT(*) AS hits FROM fb_lead_followups GROUP BY lead_id) f ON f.lead_id = l.id
    WHERE l.status IN ('drafted','sent','posted','skipped')
  `;
  const selectCols = `
    COUNT(*) AS drafted,
    SUM(CASE WHEN l.status='posted' THEN 1 ELSE 0 END) AS posted,
    SUM(CASE WHEN COALESCE(f.hits, 0) > 0 THEN 1 ELSE 0 END) AS followups,
    SUM(COALESCE(l.comment_word_count, 0)) AS word_sum,
    SUM(CASE WHEN COALESCE(l.price_guard_hit, 0) > 0 THEN 1 ELSE 0 END) AS price_guard_hits
  `;

  const [totalsRow, archRows, priceRows, theoryRows, activeGroupsRow] = await Promise.all([
    db().prepare(`SELECT ${selectCols} ${baseFrom}`).bind().first<Omit<RawTelemetryRow, "bucket">>(),
    db().prepare(`SELECT COALESCE(NULLIF(l.comment_archetype, ''), 'untagged') AS bucket, ${selectCols} ${baseFrom} GROUP BY bucket`).bind().all<RawTelemetryRow>(),
    db().prepare(`SELECT CASE WHEN COALESCE(l.comment_has_price, 0) > 0 THEN 'withPrice' ELSE 'withoutPrice' END AS bucket, ${selectCols} ${baseFrom} GROUP BY bucket`).bind().all<RawTelemetryRow>(),
    db().prepare(`SELECT COALESCE(NULLIF(l.psychology_theory, ''), 'untagged') AS bucket, ${selectCols} ${baseFrom} GROUP BY bucket`).bind().all<RawTelemetryRow>(),
    db().prepare(`SELECT COUNT(*) AS n FROM (SELECT group_key FROM fb_leads WHERE status='posted' AND psychology_theory IS NOT NULL AND psychology_theory<>'' GROUP BY group_key HAVING COUNT(*) >= ?)`).bind(psychologyConfig.winnerWeighting.minPostedPerGroup).first<{ n: number }>(),
  ]);

  const byArchetype: Record<CommentArchetype | "untagged", TelemetryBucket> = {
    quick_punch: emptyBucket(),
    insider_tip: emptyBucket(),
    itinerary: emptyBucket(),
    empathetic_relief: emptyBucket(),
    untagged: emptyBucket(),
  };
  for (const row of archRows.results) {
    const key = String(row.bucket ?? "untagged");
    if ((COMMENT_ARCHETYPES as readonly string[]).includes(key)) {
      byArchetype[key as CommentArchetype] = toBucket(row);
    } else {
      byArchetype.untagged = mergeIntoUntagged(byArchetype.untagged, row);
    }
  }

  const byTheory: Record<PsychologyTheory | "untagged", TelemetryBucket> = {
    autonomy_contrast: emptyBucket(),
    loss_aversion: emptyBucket(),
    cognitive_ease: emptyBucket(),
    sensory_future_pacing: emptyBucket(),
    local_authority: emptyBucket(),
    value_anchoring: emptyBucket(),
    untagged: emptyBucket(),
  };
  for (const row of theoryRows.results) {
    const key = String(row.bucket ?? "untagged");
    if (isPsychologyTheory(key)) {
      byTheory[key] = toBucket(row);
    } else {
      byTheory.untagged = mergeIntoUntagged(byTheory.untagged, row);
    }
  }

  const byHasPrice = {
    withPrice: emptyBucket(),
    withoutPrice: emptyBucket(),
  };
  for (const row of priceRows.results) {
    if (row.bucket === "withPrice") byHasPrice.withPrice = toBucket(row);
    else if (row.bucket === "withoutPrice") byHasPrice.withoutPrice = toBucket(row);
  }

  const globalStats: TheoryStatsMap = {};
  let globalPosted = 0;
  for (const t of PSYCHOLOGY_THEORIES) {
    globalStats[t] = { posted: byTheory[t].posted, followups: byTheory[t].followups };
    globalPosted += byTheory[t].posted;
  }
  const activeGroupCount = Number(activeGroupsRow?.n ?? 0);
  const ww = psychologyConfig.winnerWeighting;
  const activeScope: WeightingStatus["activeScope"] = !ww.enabled
    ? "cold_start"
    : activeGroupCount > 0
      ? "group"
      : globalPosted >= ww.minPostedGlobal
        ? "global"
        : "cold_start";

  const { topWinner: topWinnerTheory } = computeTheoryWeights(psychologyConfig.enabledTheories, globalStats, psychologyConfig);
  const { weights: effectiveWeights } = computeTheoryWeights(
    psychologyConfig.enabledTheories,
    activeScope === "cold_start" ? {} : globalStats,
    psychologyConfig,
  );

  const weightingStatus: WeightingStatus = {
    enabled: ww.enabled,
    activeScope,
    globalPosted,
    minPostedGlobal: ww.minPostedGlobal,
    minPostedPerGroup: ww.minPostedPerGroup,
    activeGroupCount,
    explorationRatePct: ww.explorationRatePct,
    effectiveWeights,
    topWinnerTheory,
  };

  return {
    totals: toBucket(totalsRow),
    byArchetype,
    byHasPrice,
    byTheory,
    weightingStatus,
  };
}

export async function GET() {
  const staff = await getWaydidiAdmin();
  if (!staff || staff.role !== "owner") return reply("Owner access required.", 403);
  await Promise.all([ensurePostHelperTables(), ensureLeadTables()]);
  let blocked: string[] = BLOCKED_DOMAINS;
  try { const v = JSON.parse((await get("post_helper_blocked_domains")) ?? "null"); if (Array.isArray(v)) blocked = v.filter((d): d is string => typeof d === "string"); } catch { /* default */ }
  const psychologyConfig = await readPsychologyConfig();
  const [knowledge, telemetry] = await Promise.all([
    db().prepare("SELECT id,topic_key,question,status,time_sensitive,collected_at,refreshed_at,hits,approved_by,json_array_length(facts_json) facts FROM post_helper_knowledge ORDER BY status,topic_key LIMIT 300").bind().all().then((r) => r.results),
    readTelemetry(psychologyConfig),
  ]);
  return NextResponse.json({ notes: (await get("post_helper_notes")) ?? "", whatsapp: (await get("post_helper_whatsapp")) || DEFAULT_WHATSAPP, userLimit: Number(await get("post_helper_user_limit")) || DEFAULT_USER_LIMIT, blocked, keySet: Boolean((env as unknown as Record<string, unknown>).ANTHROPIC_API_KEY), maxNotes: MAX_NOTES, knowledge, telemetry, psychologyConfig }, { headers });
}

export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) return reply("Request blocked.", 403);
  const staff = await getWaydidiAdmin();
  if (!staff || staff.role !== "owner") return reply("Owner access required.", 403);
  await ensurePostHelperTables();
  const input = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (input?.action === "save") {
    const notes = typeof input.notes === "string" ? input.notes.replace(/\r\n/g, "\n") : null, whatsapp = typeof input.whatsapp === "string" ? input.whatsapp.trim() : null;
    if (notes === null || notes.length > MAX_NOTES) return reply(`Paste the playbook as text, up to ${MAX_NOTES.toLocaleString("en-US")} characters.`, 400);
    if (whatsapp === null || !/^\+?[\d\s()-]{7,20}$/.test(whatsapp)) return reply("Enter the WhatsApp number with the country code.", 400);
    const userLimit = input.userLimit;
    if (typeof userLimit !== "number" || !Number.isInteger(userLimit) || userLimit < 1 || userLimit > MAX_USER_LIMIT) return reply(`Comments per person must be a whole number from 1 to ${MAX_USER_LIMIT.toLocaleString("en-US")}.`, 400);
    const blocked = Array.isArray(input.blocked) ? input.blocked.map((d) => String(d).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "")).filter(Boolean) : null;
    if (!blocked || blocked.length > 100 || blocked.some((d) => !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d))) return reply("The blocked sites must be website names like example.com, up to 100.", 400);
    await put("post_helper_notes", notes); await put("post_helper_whatsapp", whatsapp); await put("post_helper_user_limit", String(userLimit)); await put("post_helper_blocked_domains", JSON.stringify([...new Set(blocked)]));
    console.info("Writing assistant settings saved", { by: staff.email });
    return NextResponse.json({ ok: true }, { headers });
  }
  if (input?.action === "save_psychology") {
    const checked = validatePsychologyConfigInput(input.psychologyConfig);
    if (!checked.ok) return reply(checked.error, 400);
    await ensureLeadTables();
    await put("post_helper_psychology_config", JSON.stringify(checked.config));
    const telemetry = await readTelemetry(checked.config);
    console.info("Writing assistant psychology config saved", { by: staff.email });
    return NextResponse.json({ ok: true, psychologyConfig: checked.config, weightingStatus: telemetry.weightingStatus }, { headers });
  }
  const id = typeof input?.id === "string" ? input.id : "";
  if (!id || id.length > 60) return reply("Choose a saved answer.", 400);
  const at = new Date().toISOString();
  const run = async (sql: string, ...binds: unknown[]) => (await db().prepare(sql).bind(...binds).run()).meta.changes;
  // approve: a paused entry is trusted again; retire: stop using it; delete: remove it.
  const changed = input?.action === "approve" ? await run("UPDATE post_helper_knowledge SET status='approved',approved_by=?,approved_at=? WHERE id=? AND status IN ('review','retired')", staff.displayName || staff.email, at, id)
    : input?.action === "retire" ? await run("UPDATE post_helper_knowledge SET status='retired' WHERE id=? AND status IN ('approved','review')", id)
    : input?.action === "delete" ? await run("DELETE FROM post_helper_knowledge WHERE id=?", id)
    : -1;
  if (changed === -1) return reply("Unknown action.", 400);
  return changed ? NextResponse.json({ ok: true }, { headers }) : reply("That answer changed already. Refresh the page.", 409);
}
