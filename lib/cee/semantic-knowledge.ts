import { env } from "cloudflare:workers";
import { embedGeminiText, resolveGeminiApiKey, type GeminiClientDeps } from "@/lib/ai/core/gemini-client";
import { resolveVectorizeBinding, type VectorizeIndex } from "@/lib/ai/core/rag";
import { sha256 } from "@/lib/security";

// Hybrid multilingual semantic search for Waydidi Assistant's staff knowledge notes (cee_knowledge).
// Supports dual-backend vector storage: Cloudflare Vectorize when bound + D1 cee_knowledge_vectors fallback.
// Fails open cleanly to keyword-only search when GEMINI_API_KEY is unset or upstream calls fail.

export const DEFAULT_CEE_EMBEDDING_MODEL = "gemini-embedding-001";
export const MIN_SEMANTIC_SCORE = 0.45;
const VECTOR_ID_PREFIX = "cee_note:";

export type SemanticMode = "vectorize" | "d1_vectors" | "keyword_only";

export type SemanticNoteInput = {
  id: string;
  title: string;
  kind: string;
  city: string | null;
  body: string;
  active: number | boolean;
};

export type SemanticSearchHit = {
  id: string;
  title: string;
  kind: string;
  city: string | null;
  body: string;
  score: number;
};

type Stmt = {
  bind: (...v: unknown[]) => Stmt;
  first: <T>() => Promise<T | null>;
  all: <T>() => Promise<{ results: T[] }>;
  run: () => Promise<{ meta?: { changes?: number } }>;
};
type Db = { prepare: (sql: string) => Stmt };

export type SemanticDeps = GeminiClientDeps & {
  db?: Db;
  vectorize?: VectorizeIndex | null;
  embedImpl?: (text: string) => Promise<number[]>;
  minScore?: number;
  force?: boolean;
};

const CREATE_VECTORS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS cee_knowledge_vectors (
  note_id TEXT PRIMARY KEY REFERENCES cee_knowledge(id) ON DELETE CASCADE,
  content_hash TEXT NOT NULL,
  model TEXT NOT NULL,
  dims INTEGER NOT NULL,
  vector_json TEXT NOT NULL,
  vectorize_synced_at TEXT,
  updated_at TEXT NOT NULL
)`;

const readyByDb = new WeakMap<object, Promise<void>>();

function resolveDb(deps: SemanticDeps = {}): Db {
  return deps.db ?? (env.DB as unknown as Db);
}

function resolveVars(deps: SemanticDeps = {}): Record<string, string | undefined> {
  return deps.envVars ?? (env as unknown as Record<string, string | undefined>);
}

function resolveEmbeddingModel(deps: SemanticDeps = {}): string {
  const vars = resolveVars(deps);
  return (deps.embeddingModel ?? vars.GEMINI_EMBEDDING_MODEL ?? DEFAULT_CEE_EMBEDDING_MODEL).trim() || DEFAULT_CEE_EMBEDDING_MODEL;
}

export function isSemanticConfigured(deps: SemanticDeps = {}): boolean {
  return Boolean(deps.embedImpl) || Boolean(resolveGeminiApiKey(deps));
}

export function ensureSemanticVectorTable(database?: Db): Promise<void> {
  const d = database ?? (env.DB as unknown as Db);
  const key = d as unknown as object;
  let promise = readyByDb.get(key);
  if (!promise) {
    promise = d
      .prepare(CREATE_VECTORS_TABLE_SQL)
      .run()
      .then(() => undefined)
      .catch((error) => {
        readyByDb.delete(key);
        throw error;
      });
    readyByDb.set(key, promise);
  }
  return promise;
}

/** Deterministic cosine similarity; returns 0 on empty, mismatched length, or zero-norm vectors. */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA <= 0 || normB <= 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function computeEmbedding(text: string, deps: SemanticDeps = {}): Promise<{ values: number[]; model: string } | null> {
  const model = resolveEmbeddingModel(deps);
  if (deps.embedImpl) {
    try {
      const values = await deps.embedImpl(text);
      if (!Array.isArray(values) || values.length === 0 || values.some((v) => typeof v !== "number" || !Number.isFinite(v))) {
        return null;
      }
      return { values, model };
    } catch {
      return null;
    }
  }
  const res = await embedGeminiText(text, { ...deps, embeddingModel: model });
  if (!res.ok) return null;
  return { values: res.values, model: res.model };
}

function buildNoteEmbeddingText(note: SemanticNoteInput): string {
  const header = `${note.kind}${note.city ? ` (${note.city})` : ""}`;
  return `${note.title}\n${header}\n${note.body}`.slice(0, 8000);
}

/**
 * Computes and stores a note's embedding in D1 (`cee_knowledge_vectors`) and Vectorize (when bound).
 * Never throws or blocks note saving when embeddings are unconfigured or upstream fails.
 */
export async function indexNoteVector(
  note: SemanticNoteInput,
  deps: SemanticDeps = {},
): Promise<{ indexed: boolean; skipped: boolean; vectorizeSynced: boolean; reason?: string }> {
  if (!isSemanticConfigured(deps)) {
    return { indexed: false, skipped: false, vectorizeSynced: false, reason: "unconfigured" };
  }
  try {
    const database = resolveDb(deps);
    await ensureSemanticVectorTable(database);
    const contentHash = await sha256(
      JSON.stringify({ title: note.title, kind: note.kind, city: note.city ?? null, body: note.body }),
    );
    const model = resolveEmbeddingModel(deps);
    const vectorize = resolveVectorizeBinding({ vectorize: deps.vectorize });

    const existing = await database
      .prepare("SELECT content_hash, model, vectorize_synced_at FROM cee_knowledge_vectors WHERE note_id=?")
      .bind(note.id)
      .first<{ content_hash: string; model: string; vectorize_synced_at: string | null }>()
      .catch(() => null);

    if (
      !deps.force &&
      existing &&
      existing.content_hash === contentHash &&
      existing.model === model &&
      (!vectorize || Boolean(existing.vectorize_synced_at))
    ) {
      return { indexed: false, skipped: true, vectorizeSynced: Boolean(existing.vectorize_synced_at) };
    }

    const embedded = await computeEmbedding(buildNoteEmbeddingText(note), deps);
    if (!embedded) {
      return { indexed: false, skipped: false, vectorizeSynced: false, reason: "embed_failed" };
    }

    const now = new Date().toISOString();
    let vectorizeSyncedAt: string | null = null;
    if (vectorize) {
      try {
        await vectorize.upsert([
          {
            id: `${VECTOR_ID_PREFIX}${note.id}`,
            values: embedded.values,
            metadata: {
              scope: "cee_note",
              noteId: note.id,
              active: note.active ? 1 : 0,
              kind: note.kind,
              city: note.city ?? "",
            },
          },
        ]);
        vectorizeSyncedAt = now;
      } catch {
        vectorizeSyncedAt = null;
      }
    }

    await database
      .prepare(
        `INSERT INTO cee_knowledge_vectors(note_id,content_hash,model,dims,vector_json,vectorize_synced_at,updated_at)
         VALUES(?,?,?,?,?,?,?)
         ON CONFLICT(note_id) DO UPDATE SET
           content_hash=excluded.content_hash,
           model=excluded.model,
           dims=excluded.dims,
           vector_json=excluded.vector_json,
           vectorize_synced_at=excluded.vectorize_synced_at,
           updated_at=excluded.updated_at`,
      )
      .bind(note.id, contentHash, embedded.model, embedded.values.length, JSON.stringify(embedded.values), vectorizeSyncedAt, now)
      .run();

    return { indexed: true, skipped: false, vectorizeSynced: Boolean(vectorizeSyncedAt) };
  } catch {
    return { indexed: false, skipped: false, vectorizeSynced: false, reason: "storage_error" };
  }
}

/** Best-effort deletion of a note's vector from D1 and Vectorize. */
export async function deleteNoteVector(noteId: string, deps: SemanticDeps = {}): Promise<void> {
  const database = resolveDb(deps);
  await ensureSemanticVectorTable(database).catch(() => undefined);
  await database.prepare("DELETE FROM cee_knowledge_vectors WHERE note_id=?").bind(noteId).run().catch(() => undefined);
  const vectorize = resolveVectorizeBinding({ vectorize: deps.vectorize });
  if (vectorize?.deleteByIds) {
    await vectorize.deleteByIds([`${VECTOR_ID_PREFIX}${noteId}`]).catch(() => undefined);
  }
}

function extractVectorNoteId(match: { id: string; metadata?: Record<string, unknown> }): string {
  const metaId = typeof match.metadata?.noteId === "string" ? match.metadata.noteId.trim() : "";
  if (metaId) return metaId;
  return match.id.startsWith(VECTOR_ID_PREFIX) ? match.id.slice(VECTOR_ID_PREFIX.length) : match.id;
}

/**
 * Semantic search over active staff notes in cee_knowledge.
 * Path A: Cloudflare Vectorize (always re-verified against D1 active=1 and city filter).
 * Path B: D1 cee_knowledge_vectors cosine similarity fallback.
 */
export async function semanticSearchNotes(
  query: string,
  city?: string | null,
  limit = 8,
  deps: SemanticDeps = {},
): Promise<{ mode: SemanticMode; hits: SemanticSearchHit[] }> {
  const q = query.trim();
  if (!q || limit <= 0 || !isSemanticConfigured(deps)) {
    return { mode: "keyword_only", hits: [] };
  }

  const embedded = await computeEmbedding(q, deps);
  if (!embedded) {
    return { mode: "keyword_only", hits: [] };
  }

  const database = resolveDb(deps);
  const cityNorm = city?.trim().toLowerCase() || null;
  const minScore = deps.minScore ?? MIN_SEMANTIC_SCORE;
  const vectorize = resolveVectorizeBinding({ vectorize: deps.vectorize });

  // Path A: Cloudflare Vectorize (always re-fetches from D1 to enforce active=1 and city filter)
  if (vectorize) {
    try {
      const topK = Math.max(limit * 3, 12);
      const res = await vectorize.query(embedded.values, {
        topK,
        filter: { scope: "cee_note" },
        returnMetadata: "all",
      });
      const scoreById = new Map<string, number>();
      for (const m of res.matches ?? []) {
        if (typeof m.score !== "number" || !Number.isFinite(m.score) || m.score < minScore) continue;
        const noteId = extractVectorNoteId(m);
        if (!noteId) continue;
        const prev = scoreById.get(noteId);
        if (prev === undefined || m.score > prev) scoreById.set(noteId, m.score);
      }
      const ids = [...scoreById.keys()];
      if (!ids.length) return { mode: "vectorize", hits: [] };
      const placeholders = ids.map(() => "?").join(",");
      const rows = (
        await database
          .prepare(
            `SELECT id,title,kind,city,body FROM cee_knowledge
             WHERE id IN (${placeholders}) AND active=1 AND (? IS NULL OR city IS NULL OR LOWER(city)=?)`,
          )
          .bind(...ids, cityNorm, cityNorm)
          .all<{ id: string; title: string; kind: string; city: string | null; body: string }>()
      ).results;

      const hits: SemanticSearchHit[] = rows
        .map((r) => ({ ...r, score: scoreById.get(r.id) ?? 0 }))
        .filter((h) => h.score >= minScore)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
      return { mode: "vectorize", hits };
    } catch {
      // Fall through cleanly to Path B (D1 vectors)
    }
  }

  // Path B: D1 cee_knowledge_vectors cosine similarity fallback
  try {
    await ensureSemanticVectorTable(database);
    const rows = (
      await database
        .prepare(
          `SELECT n.id,n.title,n.kind,n.city,n.body,v.vector_json
           FROM cee_knowledge_vectors v
           INNER JOIN cee_knowledge n ON n.id=v.note_id
           WHERE n.active=1 AND (? IS NULL OR n.city IS NULL OR LOWER(n.city)=?)
           LIMIT 300`,
        )
        .bind(cityNorm, cityNorm)
        .all<{ id: string; title: string; kind: string; city: string | null; body: string; vector_json: string }>()
    ).results;

    const hits: SemanticSearchHit[] = [];
    for (const r of rows) {
      let vec: unknown;
      try {
        vec = JSON.parse(r.vector_json);
      } catch {
        continue;
      }
      if (!Array.isArray(vec)) continue;
      const score = cosineSimilarity(embedded.values, vec as number[]);
      if (score >= minScore) {
        hits.push({ id: r.id, title: r.title, kind: r.kind, city: r.city, body: r.body, score });
      }
    }
    hits.sort((a, b) => b.score - a.score);
    return { mode: "d1_vectors", hits: hits.slice(0, limit) };
  } catch {
    return { mode: "keyword_only", hits: [] };
  }
}

/** Backfills/refreshes embeddings for all notes in cee_knowledge (active + drafts, max 300). */
export async function reindexAllNotes(
  deps: SemanticDeps = {},
): Promise<{ total: number; indexed: number; skipped: number; failed: number; mode: SemanticMode }> {
  const database = resolveDb(deps);
  await ensureSemanticVectorTable(database).catch(() => undefined);
  const configured = isSemanticConfigured(deps);
  const vectorizeBound = Boolean(resolveVectorizeBinding({ vectorize: deps.vectorize }));
  const mode: SemanticMode = !configured ? "keyword_only" : vectorizeBound ? "vectorize" : "d1_vectors";

  const rows = (
    await database
      .prepare("SELECT id,title,kind,city,body,active FROM cee_knowledge ORDER BY updated_at DESC LIMIT 300")
      .bind()
      .all<SemanticNoteInput>()
      .catch(() => ({ results: [] }))
  ).results;

  if (!configured) {
    return { total: rows.length, indexed: 0, skipped: rows.length, failed: 0, mode };
  }

  let indexed = 0;
  let skipped = 0;
  let failed = 0;
  for (const row of rows) {
    const res = await indexNoteVector(row, deps);
    if (res.indexed) indexed++;
    else if (res.skipped) skipped++;
    else failed++;
  }
  return { total: rows.length, indexed, skipped, failed, mode };
}

/** Reports semantic search configuration, active backend mode, and indexing coverage. */
export async function semanticStatus(
  deps: SemanticDeps = {},
): Promise<{ configured: boolean; vectorizeBound: boolean; mode: SemanticMode; indexedCount: number; totalNotes: number }> {
  const database = resolveDb(deps);
  const configured = isSemanticConfigured(deps);
  const vectorizeBound = Boolean(resolveVectorizeBinding({ vectorize: deps.vectorize }));
  const mode: SemanticMode = !configured ? "keyword_only" : vectorizeBound ? "vectorize" : "d1_vectors";

  await ensureSemanticVectorTable(database).catch(() => undefined);
  const totalRow = await database
    .prepare("SELECT COUNT(*) n FROM cee_knowledge")
    .bind()
    .first<{ n: number }>()
    .catch(() => ({ n: 0 }));
  const indexedRow = await database
    .prepare("SELECT COUNT(*) n FROM cee_knowledge_vectors")
    .bind()
    .first<{ n: number }>()
    .catch(() => ({ n: 0 }));

  return {
    configured,
    vectorizeBound,
    mode,
    indexedCount: Number(indexedRow?.n ?? 0),
    totalNotes: Number(totalRow?.n ?? 0),
  };
}
