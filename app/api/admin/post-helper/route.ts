import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { getWaydidiAdmin } from "@/lib/admin";
import { BLOCKED_DOMAINS, COMMENT_ARCHETYPES, DEFAULT_USER_LIMIT, DEFAULT_WHATSAPP, MAX_USER_LIMIT, type CommentArchetype } from "@/lib/post-helper-rules";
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

async function readTelemetry() {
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

  const [totalsRow, archRows, priceRows] = await Promise.all([
    db().prepare(`SELECT ${selectCols} ${baseFrom}`).bind().first<Omit<RawTelemetryRow, "bucket">>(),
    db().prepare(`SELECT COALESCE(NULLIF(l.comment_archetype, ''), 'untagged') AS bucket, ${selectCols} ${baseFrom} GROUP BY bucket`).bind().all<RawTelemetryRow>(),
    db().prepare(`SELECT CASE WHEN COALESCE(l.comment_has_price, 0) > 0 THEN 'withPrice' ELSE 'withoutPrice' END AS bucket, ${selectCols} ${baseFrom} GROUP BY bucket`).bind().all<RawTelemetryRow>(),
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
      const cur = byArchetype.untagged;
      const add = toBucket(row);
      const drafted = cur.drafted + add.drafted;
      const posted = cur.posted + add.posted;
      const followups = cur.followups + add.followups;
      const wordSum = cur.avgWords * cur.drafted + (Number(row.word_sum) || 0);
      byArchetype.untagged = {
        drafted,
        posted,
        followups,
        followupRatePct: posted > 0 ? Math.round((followups / posted) * 1000) / 10 : 0,
        avgWords: drafted > 0 ? Math.round((wordSum / drafted) * 10) / 10 : 0,
        priceGuardHits: cur.priceGuardHits + add.priceGuardHits,
      };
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

  return {
    totals: toBucket(totalsRow),
    byArchetype,
    byHasPrice,
  };
}

export async function GET() {
  const staff = await getWaydidiAdmin();
  if (!staff || staff.role !== "owner") return reply("Owner access required.", 403);
  await Promise.all([ensurePostHelperTables(), ensureLeadTables()]);
  let blocked: string[] = BLOCKED_DOMAINS;
  try { const v = JSON.parse((await get("post_helper_blocked_domains")) ?? "null"); if (Array.isArray(v)) blocked = v.filter((d): d is string => typeof d === "string"); } catch { /* default */ }
  const [knowledge, telemetry] = await Promise.all([
    db().prepare("SELECT id,topic_key,question,status,time_sensitive,collected_at,refreshed_at,hits,approved_by,json_array_length(facts_json) facts FROM post_helper_knowledge ORDER BY status,topic_key LIMIT 300").bind().all().then((r) => r.results),
    readTelemetry(),
  ]);
  return NextResponse.json({ notes: (await get("post_helper_notes")) ?? "", whatsapp: (await get("post_helper_whatsapp")) || DEFAULT_WHATSAPP, userLimit: Number(await get("post_helper_user_limit")) || DEFAULT_USER_LIMIT, blocked, keySet: Boolean((env as unknown as Record<string, unknown>).ANTHROPIC_API_KEY), maxNotes: MAX_NOTES, knowledge, telemetry }, { headers });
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
