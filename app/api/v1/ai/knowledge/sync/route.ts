import { z } from "zod";
import { syncKnowledgeDocuments } from "@/lib/ai/core/rag";
import { writeAuditLog } from "@/lib/modules/audit";
import {
  apiOk,
  checkMutationGuards,
  parseJsonBody,
  requireOwnerV1,
} from "@/lib/modules/shared/api";

const knowledgeDocumentSchema = z
  .object({
    sourceKey: z.string().trim().min(2).max(160),
    title: z.string().trim().min(1).max(240),
    category: z.string().trim().min(1).max(80),
    audience: z.enum(["CUSTOMER", "OPS", "BOTH"]),
    content: z.string().trim().min(1).max(20_000),
  })
  .strict();

const knowledgeSyncSchema = z
  .object({
    documents: z.array(knowledgeDocumentSchema).max(50).optional().default([]),
    deleteSourceKeys: z.array(z.string().trim().min(2).max(160)).max(50).optional().default([]),
  })
  .strict()
  .refine((data) => data.documents.length > 0 || data.deleteSourceKeys.length > 0, {
    message: "Provide at least one document to sync or one sourceKey to delete.",
  });

/**
 * POST /api/v1/ai/knowledge/sync
 * Owner-only knowledge ingestion & Vectorize sync endpoint.
 * Returns `vectorSyncMode: "vectorize" | "d1_fallback"` cleanly depending on binding availability.
 */
export async function POST(request: Request) {
  const auth = await requireOwnerV1(request);
  if (!auth.ok) return auth.response;

  const guard = checkMutationGuards(request);
  if (guard) return guard;

  const parsed = await parseJsonBody(request, knowledgeSyncSchema);
  if (!parsed.ok) return parsed.response;

  const synced = await syncKnowledgeDocuments({
    documents: parsed.data.documents,
    deleteSourceKeys: parsed.data.deleteSourceKeys,
  });

  await writeAuditLog({
    actorType: "owner",
    actorId: auth.owner.id,
    action: "ai.knowledge.synced",
    entityType: "ai_knowledge_documents",
    entityId: synced.documents[0]?.sourceKey ?? parsed.data.deleteSourceKeys[0] ?? "batch",
    after: {
      syncedCount: synced.syncedCount,
      deletedCount: synced.deletedCount,
      vectorSyncMode: synced.vectorSyncMode,
      sourceKeys: synced.documents.map((d) => d.sourceKey),
      deletedSourceKeys: parsed.data.deleteSourceKeys,
    },
    ipHash: auth.ipHash,
  });

  return apiOk(synced, { request });
}
