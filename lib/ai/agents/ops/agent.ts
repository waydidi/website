import { writeAuditLog } from "@/lib/modules/audit";
import type { SecurityDatabase } from "@/lib/worker-db";
import {
  generateGeminiContent,
  type GeminiClientDeps,
  type GeminiContent,
} from "@/lib/ai/core/gemini-client";
import {
  ensureDualAiSchema,
  searchKnowledge,
  type KnowledgeSearchHit,
  type RagDeps,
} from "@/lib/ai/core/rag";
import { defaultDualAiDb } from "@/lib/ai/core/schema";
import {
  executeOpsTool,
  OPS_TOOL_DECLARATIONS,
} from "@/lib/ai/core/tools";

export const OPS_AI_ALLOWED_ROLES = new Set<string>(["owner", "operations", "finance"]);

export type OpsAgentDeps = GeminiClientDeps &
  RagDeps & {
    db?: SecurityDatabase;
  };

export type OpsChatInput = {
  sessionId?: string | null;
  staffId: string;
  staffRole: string;
  message: string;
  ipHash?: string | null;
  now?: Date;
};

export type OpsChatResult =
  | {
      ok: true;
      sessionId: string;
      status: "AI_ACTIVE";
      reply: string;
      toolCalls: Array<{ name: string; ok: boolean }>;
      sources: Array<{ sourceKey: string; title: string; category: string; audience: string }>;
      ragMode: "vectorize" | "d1_fallback";
      tokensUsed: number;
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
    };

const MAX_TOOL_LOOPS = 4;

function buildOpsSystemPrompt(hits: KnowledgeSearchHit[], staffRole: string): string {
  const kbBlock =
    hits.length > 0
      ? hits
          .map(
            (h, idx) =>
              `[${idx + 1}] (${h.audience} | ${h.category} | ${h.sourceKey}) ${h.title}\n${h.content}`,
          )
          .join("\n\n")
      : "No matching internal operations knowledge base articles found.";

  return [
    "You are Waydidi's internal Operations & Finance AI copilot assisting authorized staff.",
    `Active staff role: ${staffRole}.`,
    "Rules:",
    "- Answer concisely and accurately using live read-only tools (`search_bookings`, `list_unassigned_bookings`, `get_driver_pool_summary`, `get_ops_ledger_overview`) and the internal knowledge base.",
    "- STRICT ADVISORY ONLY: You CANNOT approve supplier costs, alter financial ledger entries, approve refunds, or mark payouts as paid. State clearly when explicit Owner approval in the Admin UI is required.",
    "- Format THB figures clearly (satang values / 100 = THB).",
    "",
    "Internal Operations & Shared Knowledge Context:",
    kbBlock,
  ].join("\n");
}

/**
 * Runs one Staff-Only Ops AI turn:
 * - Enforces staff role in ('owner', 'operations', 'finance').
 * - Scopes RAG strictly to ('OPS', 'BOTH').
 * - Executes ONLY read-only Ops tools; prohibits any financial/record mutations.
 * - Writes an immutable `audit_logs` entry on every Ops AI query.
 */
export async function runOpsChat(
  input: OpsChatInput,
  deps: OpsAgentDeps = {},
): Promise<OpsChatResult> {
  if (!OPS_AI_ALLOWED_ROLES.has(input.staffRole)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Ops AI access is restricted to owner, operations, and finance staff.",
    };
  }

  const database = deps.db ?? defaultDualAiDb();
  await ensureDualAiSchema(database);

  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  const message = input.message.trim();

  let sessionId = input.sessionId?.trim() || "";
  if (sessionId) {
    const existing = await database
      .prepare("SELECT id, agent_role, status FROM ai_chat_sessions WHERE id = ?")
      .bind(sessionId)
      .first<{ id: string; agent_role: string; status: string }>();
    if (!existing) {
      return {
        ok: false,
        status: 404,
        code: "SESSION_NOT_FOUND",
        message: "Ops chat session not found.",
      };
    }
    if (existing.agent_role !== "OPS") {
      return {
        ok: false,
        status: 403,
        code: "SESSION_ROLE_MISMATCH",
        message: "This session does not belong to the ops agent.",
      };
    }
    if (existing.status === "CLOSED") {
      return {
        ok: false,
        status: 409,
        code: "SESSION_CLOSED",
        message: "This ops chat session is closed.",
      };
    }
  } else {
    sessionId = `aio_${crypto.randomUUID().replace(/-/g, "")}`;
    await database
      .prepare(
        `INSERT INTO ai_chat_sessions(id, agent_role, channel, external_user_id, status, handoff_reason, assigned_staff_id, metadata_json, created_at, updated_at)
         VALUES(?, 'OPS', 'admin', ?, 'AI_ACTIVE', NULL, ?, ?, ?, ?)`,
      )
      .bind(
        sessionId,
        input.staffId,
        input.staffId,
        JSON.stringify({ staffRole: input.staffRole }),
        nowIso,
        nowIso,
      )
      .run();
  }

  // Persist user message.
  await database.batch([
    database
      .prepare(
        `INSERT INTO ai_chat_messages(id, session_id, sender_type, content, tool_calls_json, tokens_used, created_at)
         VALUES(?, ?, 'USER', ?, NULL, 0, ?)`,
      )
      .bind(`aim_${crypto.randomUUID().replace(/-/g, "")}`, sessionId, message, nowIso),
    database
      .prepare("UPDATE ai_chat_sessions SET updated_at = ? WHERE id = ?")
      .bind(nowIso, sessionId),
  ]);

  // RAG strictly scoped to OPS + BOTH.
  const ragResult = await searchKnowledge(
    { role: "OPS", query: message, limit: 5 },
    { ...deps, db: database },
  );

  const { results: historyRows } = await database
    .prepare(
      `SELECT sender_type, content
       FROM ai_chat_messages
       WHERE session_id = ? AND sender_type IN ('USER', 'AI')
       ORDER BY created_at DESC
       LIMIT 12`,
    )
    .bind(sessionId)
    .all<{ sender_type: string; content: string }>();

  const contents: GeminiContent[] = historyRows.reverse().map((row) => ({
    role: row.sender_type === "AI" ? "model" : "user",
    parts: [{ text: row.content }],
  }));

  const systemInstruction = buildOpsSystemPrompt(ragResult.hits, input.staffRole);
  const executedTools: Array<{ name: string; ok: boolean }> = [];
  let totalTokensUsed = 0;
  let finalReply = "";

  for (let loop = 0; loop < MAX_TOOL_LOOPS; loop += 1) {
    const completion = await generateGeminiContent(
      {
        systemInstruction,
        contents,
        tools: OPS_TOOL_DECLARATIONS,
      },
      deps,
    );
    if (!completion.ok) {
      return completion;
    }

    totalTokensUsed += completion.tokensUsed;

    if (completion.functionCalls.length === 0) {
      finalReply = completion.text;
      break;
    }

    contents.push({
      role: "model",
      parts: completion.rawParts,
    });

    const responseParts: GeminiContent["parts"] = [];
    for (const call of completion.functionCalls) {
      const exec = await executeOpsTool(call.name, call.args, {
        sessionId,
        staffId: input.staffId,
        db: database,
        fetchImpl: deps.fetchImpl,
        envVars: deps.envVars,
        now,
      });

      executedTools.push({ name: call.name, ok: exec.ok });
      const toolPayload = exec.ok
        ? exec.result
        : { error: exec.code, message: exec.message };

      await database
        .prepare(
          `INSERT INTO ai_chat_messages(id, session_id, sender_type, content, tool_calls_json, tokens_used, created_at)
           VALUES(?, ?, 'TOOL', ?, ?, 0, ?)`,
        )
        .bind(
          `aim_${crypto.randomUUID().replace(/-/g, "")}`,
          sessionId,
          JSON.stringify(toolPayload).slice(0, 4000),
          JSON.stringify({ name: call.name, args: call.args, ok: exec.ok }),
          new Date().toISOString(),
        )
        .run();

      responseParts.push({
        functionResponse: {
          name: call.name,
          response: toolPayload,
        },
      });
    }

    contents.push({
      role: "user",
      parts: responseParts,
    });

    if (loop === MAX_TOOL_LOOPS - 1) {
      finalReply = completion.text || "Completed ops data lookup. Please refine your question if more detail is needed.";
    }
  }

  if (!finalReply) {
    finalReply = "No summary could be generated for this query.";
  }

  const aiTimestamp = new Date().toISOString();
  await database.batch([
    database
      .prepare(
        `INSERT INTO ai_chat_messages(id, session_id, sender_type, content, tool_calls_json, tokens_used, created_at)
         VALUES(?, ?, 'AI', ?, ?, ?, ?)`,
      )
      .bind(
        `aim_${crypto.randomUUID().replace(/-/g, "")}`,
        sessionId,
        finalReply,
        executedTools.length > 0 ? JSON.stringify(executedTools) : null,
        totalTokensUsed,
        aiTimestamp,
      ),
    database
      .prepare("UPDATE ai_chat_sessions SET updated_at = ? WHERE id = ?")
      .bind(aiTimestamp, sessionId),
  ]);

  await writeAuditLog(
    {
      actorType: input.staffRole === "owner" ? "owner" : "ai",
      actorId: input.staffId,
      action: "ai.ops.chat",
      entityType: "ai_chat_session",
      entityId: sessionId,
      after: {
        staffRole: input.staffRole,
        ragMode: ragResult.mode,
        sourceKeys: ragResult.hits.map((h) => h.sourceKey),
        tools: executedTools,
        tokensUsed: totalTokensUsed,
      },
      ipHash: input.ipHash ?? null,
      now: aiTimestamp,
    },
    database,
  );

  return {
    ok: true,
    sessionId,
    status: "AI_ACTIVE",
    reply: finalReply,
    toolCalls: executedTools,
    sources: ragResult.hits.map((h) => ({
      sourceKey: h.sourceKey,
      title: h.title,
      category: h.category,
      audience: h.audience,
    })),
    ragMode: ragResult.mode,
    tokensUsed: totalTokensUsed,
  };
}
