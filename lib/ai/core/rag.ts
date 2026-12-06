import { env } from "cloudflare:workers";
import { sha256 } from "@/lib/security";
import type { SecurityDatabase } from "@/lib/worker-db";
import { embedGeminiText, type GeminiClientDeps } from "./gemini-client";
import {
  defaultDualAiDb,
  ensureDualAiSchema,
  type DualAiRole,
  type KnowledgeAudience,
} from "./schema";

export { ensureDualAiSchema } from "./schema";

export interface VectorizeIndex {
  upsert(
    vectors: Array<{
      id: string;
      values: number[];
      metadata?: Record<string, string | number | boolean>;
    }>,
  ): Promise<unknown>;
  query(
    vector: number[],
    options?: {
      topK?: number;
      filter?: Record<string, unknown>;
      returnMetadata?: boolean | "all" | "indexed" | "none";
    },
  ): Promise<{
    matches: Array<{
      id: string;
      score: number;
      metadata?: Record<string, unknown>;
    }>;
  }>;
  deleteByIds?(ids: string[]): Promise<unknown>;
}

export type KnowledgeDocumentInput = {
  sourceKey: string;
  title: string;
  category: string;
  audience: KnowledgeAudience;
  content: string;
};

export type KnowledgeDocumentRow = {
  id: string;
  source_key: string;
  title: string;
  category: string;
  audience: KnowledgeAudience;
  content: string;
  content_hash: string;
  vector_synced_at: string | null;
  updated_at: string;
};

export type KnowledgeSearchHit = {
  id: string;
  sourceKey: string;
  title: string;
  category: string;
  audience: KnowledgeAudience;
  content: string;
  score: number;
};

export type RagDeps = GeminiClientDeps & {
  db?: SecurityDatabase;
  vectorize?: VectorizeIndex | null;
  embedImpl?: (text: string) => Promise<number[]>;
};

export function resolveVectorizeBinding(deps: RagDeps = {}): VectorizeIndex | null {
  if (deps.vectorize !== undefined) return deps.vectorize;
  const candidate = (env as unknown as { VECTORIZE?: VectorizeIndex }).VECTORIZE;
  if (candidate && typeof candidate.query === "function" && typeof candidate.upsert === "function") {
    return candidate;
  }
  return null;
}

/**
 * Hard server-side audience boundary:
 * - CUSTOMER queries ONLY ever see ('CUSTOMER', 'BOTH') — NEVER 'OPS'.
 * - OPS queries see ('OPS', 'BOTH').
 */
export function allowedAudiencesForRole(role: DualAiRole): [KnowledgeAudience, KnowledgeAudience] {
  return role === "CUSTOMER" ? ["CUSTOMER", "BOTH"] : ["OPS", "BOTH"];
}

async function computeEmbedding(text: string, deps: RagDeps): Promise<number[] | null> {
  if (deps.embedImpl) {
    try {
      const vec = await deps.embedImpl(text);
      return Array.isArray(vec) && vec.length > 0 ? vec : null;
    } catch {
      return null;
    }
  }
  const embedded = await embedGeminiText(text, deps);
  return embedded.ok ? embedded.values : null;
}

/**
 * Upserts knowledge documents in D1 and syncs embeddings to Cloudflare Vectorize when bound.
 * Gracefully falls back to D1-only storage (`vectorSyncMode: "d1_fallback"`) when VECTORIZE is unbound.
 */
export async function syncKnowledgeDocuments(
  input: {
    documents: KnowledgeDocumentInput[];
    deleteSourceKeys?: string[];
    now?: Date;
  },
  deps: RagDeps = {},
): Promise<{
  syncedCount: number;
  deletedCount: number;
  vectorSyncMode: "vectorize" | "d1_fallback";
  documents: Array<{
    id: string;
    sourceKey: string;
    audience: KnowledgeAudience;
    category: string;
    contentHash: string;
    vectorSyncedAt: string | null;
  }>;
}> {
  const database = deps.db ?? defaultDualAiDb();
  await ensureDualAiSchema(database);

  const nowIso = (input.now ?? new Date()).toISOString();
  const vectorize = resolveVectorizeBinding(deps);

  const syncedDocs: Array<{
    id: string;
    sourceKey: string;
    title: string;
    category: string;
    audience: KnowledgeAudience;
    content: string;
    contentHash: string;
    vectorSyncedAt: string | null;
  }> = [];

  for (const doc of input.documents) {
    const existing = await database
      .prepare("SELECT id FROM ai_knowledge_documents WHERE source_key = ?")
      .bind(doc.sourceKey)
      .first<{ id: string }>();
    const id = existing?.id ?? `kb_${crypto.randomUUID().replace(/-/g, "")}`;
    const contentHash = await sha256(
      JSON.stringify({
        sourceKey: doc.sourceKey,
        title: doc.title,
        category: doc.category,
        audience: doc.audience,
        content: doc.content,
      }),
    );

    await database
      .prepare(
        `INSERT INTO ai_knowledge_documents(id, source_key, title, category, audience, content, content_hash, vector_synced_at, updated_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, NULL, ?)
         ON CONFLICT(source_key) DO UPDATE SET
           title = excluded.title,
           category = excluded.category,
           audience = excluded.audience,
           content = excluded.content,
           content_hash = excluded.content_hash,
           vector_synced_at = NULL,
           updated_at = excluded.updated_at`,
      )
      .bind(id, doc.sourceKey, doc.title, doc.category, doc.audience, doc.content, contentHash, nowIso)
      .run();

    syncedDocs.push({
      id,
      sourceKey: doc.sourceKey,
      title: doc.title,
      category: doc.category,
      audience: doc.audience,
      content: doc.content,
      contentHash,
      vectorSyncedAt: null,
    });
  }

  let deletedCount = 0;
  const deletedIds: string[] = [];
  for (const key of input.deleteSourceKeys ?? []) {
    const row = await database
      .prepare("SELECT id FROM ai_knowledge_documents WHERE source_key = ?")
      .bind(key)
      .first<{ id: string }>();
    if (!row) continue;
    await database.prepare("DELETE FROM ai_knowledge_documents WHERE id = ?").bind(row.id).run();
    deletedIds.push(row.id);
    deletedCount += 1;
  }

  let vectorSyncMode: "vectorize" | "d1_fallback" = "d1_fallback";
  if (vectorize) {
    if (deletedIds.length > 0 && typeof vectorize.deleteByIds === "function") {
      await vectorize.deleteByIds(deletedIds).catch(() => undefined);
    }

    if (syncedDocs.length === 0) {
      vectorSyncMode = "vectorize";
    } else {
      const vectors: Array<{
        id: string;
        values: number[];
        metadata: Record<string, string | number | boolean>;
      }> = [];
      let allEmbedded = true;

      for (const doc of syncedDocs) {
        const values = await computeEmbedding(`${doc.title}\n${doc.category}\n${doc.content}`, deps);
        if (!values) {
          allEmbedded = false;
          break;
        }
        vectors.push({
          id: doc.id,
          values,
          metadata: {
            sourceKey: doc.sourceKey,
            title: doc.title.slice(0, 200),
            category: doc.category.slice(0, 80),
            audience: doc.audience,
          },
        });
      }

      if (allEmbedded && vectors.length > 0) {
        await vectorize.upsert(vectors);
        const updateStmts = syncedDocs.map((doc) => {
          doc.vectorSyncedAt = nowIso;
          return database
            .prepare("UPDATE ai_knowledge_documents SET vector_synced_at = ? WHERE id = ?")
            .bind(nowIso, doc.id);
        });
        await database.batch(updateStmts);
        vectorSyncMode = "vectorize";
      }
    }
  }

  return {
    syncedCount: syncedDocs.length,
    deletedCount,
    vectorSyncMode,
    documents: syncedDocs.map((d) => ({
      id: d.id,
      sourceKey: d.sourceKey,
      audience: d.audience,
      category: d.category,
      contentHash: d.contentHash,
      vectorSyncedAt: d.vectorSyncedAt,
    })),
  };
}

function tokenizeQuery(query: string): string[] {
  const cleaned = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]+/gu, " ")
    .trim();
  if (!cleaned) return [];
  const rawTokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);
  return Array.from(new Set(rawTokens)).slice(0, 24);
}

function scoreDocumentDeterministic(doc: KnowledgeDocumentRow, rawQuery: string, tokens: string[]): number {
  const title = doc.title.toLowerCase();
  const category = doc.category.toLowerCase();
  const content = doc.content.toLowerCase();
  const sourceKey = doc.source_key.toLowerCase();
  const phrase = rawQuery.trim().toLowerCase();

  let score = 0;
  if (phrase.length >= 3) {
    if (title.includes(phrase)) score += 6;
    if (content.includes(phrase)) score += 4;
  }
  for (const token of tokens) {
    if (title.includes(token)) score += 3;
    if (category.includes(token) || sourceKey.includes(token)) score += 2;
    if (content.includes(token)) score += 1;
  }
  return score;
}

/**
 * Searches knowledge documents with strict server-side audience isolation.
 * Uses Cloudflare Vectorize when bound + embedding available, with deterministic D1 keyword fallback.
 * Even on the Vectorize path, results are ALWAYS re-fetched from D1 with `WHERE audience IN (?, ?)`
 * so OPS-only documents can NEVER leak to CUSTOMER queries.
 */
export async function searchKnowledge(
  input: {
    role: DualAiRole;
    query: string;
    category?: string;
    limit?: number;
  },
  deps: RagDeps = {},
): Promise<{ mode: "vectorize" | "d1_fallback"; hits: KnowledgeSearchHit[] }> {
  const database = deps.db ?? defaultDualAiDb();
  await ensureDualAiSchema(database);

  const [audA, audB] = allowedAudiencesForRole(input.role);
  const limit = Math.min(Math.max(input.limit ?? 5, 1), 15);
  const vectorize = resolveVectorizeBinding(deps);

  if (vectorize) {
    const queryVec = await computeEmbedding(input.query, deps);
    if (queryVec) {
      try {
        const res = await vectorize.query(queryVec, {
          topK: Math.max(limit * 3, 12),
          filter: { audience: { $in: [audA, audB] } },
          returnMetadata: "all",
        });
        const matches = Array.isArray(res?.matches) ? res.matches : [];
        const scoreById = new Map<string, number>();
        const ids: string[] = [];
        for (const m of matches) {
          if (typeof m?.id !== "string" || !m.id) continue;
          if (!scoreById.has(m.id)) {
            ids.push(m.id);
            scoreById.set(m.id, typeof m.score === "number" ? m.score : 0);
          }
        }
        if (ids.length > 0) {
          const placeholders = ids.map(() => "?").join(", ");
          const params: unknown[] = [...ids, audA, audB];
          let sql = `SELECT id, source_key, title, category, audience, content, content_hash, vector_synced_at, updated_at
                     FROM ai_knowledge_documents
                     WHERE id IN (${placeholders}) AND audience IN (?, ?)`;
          if (input.category) {
            sql += " AND category = ?";
            params.push(input.category);
          }
          const { results } = await database.prepare(sql).bind(...params).all<KnowledgeDocumentRow>();
          const hits: KnowledgeSearchHit[] = results
            .filter((row) => row.audience === audA || row.audience === audB)
            .map((row) => ({
              id: row.id,
              sourceKey: row.source_key,
              title: row.title,
              category: row.category,
              audience: row.audience,
              content: row.content,
              score: scoreById.get(row.id) ?? 0,
            }))
            .sort((a, b) => b.score - a.score)
            .slice(0, limit);
          return { mode: "vectorize", hits };
        }
        return { mode: "vectorize", hits: [] };
      } catch {
        // Fall through cleanly to deterministic D1 fallback if Vectorize errors.
      }
    }
  }

  // Deterministic D1 keyword fallback strictly filtered by role audience.
  const params: unknown[] = [audA, audB];
  let sql = `SELECT id, source_key, title, category, audience, content, content_hash, vector_synced_at, updated_at
             FROM ai_knowledge_documents
             WHERE audience IN (?, ?)`;
  if (input.category) {
    sql += " AND category = ?";
    params.push(input.category);
  }
  sql += " ORDER BY updated_at DESC LIMIT 200";

  const { results } = await database.prepare(sql).bind(...params).all<KnowledgeDocumentRow>();
  const tokens = tokenizeQuery(input.query);

  const scored = results
    .filter((row) => row.audience === audA || row.audience === audB)
    .map((row) => ({
      row,
      score: scoreDocumentDeterministic(row, input.query, tokens),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.row.updated_at.localeCompare(a.row.updated_at))
    .slice(0, limit);

  return {
    mode: "d1_fallback",
    hits: scored.map(({ row, score }) => ({
      id: row.id,
      sourceKey: row.source_key,
      title: row.title,
      category: row.category,
      audience: row.audience,
      content: row.content,
      score,
    })),
  };
}
