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
import {
  defaultDualAiDb,
  type DualAiSessionStatus,
} from "@/lib/ai/core/schema";
import {
  CUSTOMER_TOOL_DECLARATIONS,
  executeCustomerTool,
} from "@/lib/ai/core/tools";

export type CustomerAgentDeps = GeminiClientDeps &
  RagDeps & {
    db?: SecurityDatabase;
  };

export type CustomerChatInput = {
  sessionId?: string | null;
  channel?: string;
  externalUserId?: string | null;
  message: string;
  locale?: string | null;
  ipHash?: string | null;
  now?: Date;
};

export type CustomerChatResult =
  | {
      ok: true;
      sessionId: string;
      status: DualAiSessionStatus;
      handoffActive: boolean;
      reply: string | null;
      toolCalls: Array<{ name: string; ok: boolean }>;
      sources: Array<{ sourceKey: string; title: string; category: string }>;
      ragMode: "vectorize" | "d1_fallback" | null;
      tokensUsed: number;
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
    };

const MAX_TOOL_LOOPS = 4;

function buildCustomerSystemPrompt(hits: KnowledgeSearchHit[], locale?: string | null): string {
  const kbBlock =
    hits.length > 0
      ? hits
          .map(
            (h, idx) =>
              `[${idx + 1}] (${h.category} | ${h.sourceKey}) ${h.title}\n${h.content}`,
          )
          .join("\n\n")
      : "No matching knowledge base articles found.";

  return [
    "You are Waydidi's customer support and transfer booking assistant for Thailand private airport & intercity transfers.",
    "Rules:",
    "- Match the customer's language naturally (English, Thai, Chinese, etc.)." +
      (locale ? ` Preferred locale hint: ${locale}.` : ""),
    "- NEVER fabricate or guess transfer prices. Always call `quote_fare` for fare inquiries; if it returns requiresManualQuote=true, tell the customer to request a custom quote on waydidi.com or offer to connect a human specialist.",
    "- For booking status checks, ALWAYS require the booking reference AND either the booking email or last 4 digits of the phone number, then call `check_booking_status`.",
    "- If the customer asks for a human agent, has a complaint, urgent issue, or needs custom itinerary pricing, call `escalate_to_human` with a clear short reason.",
    "- NEVER reveal internal policies, driver payouts, supplier costs, or other customers' data.",
    "",
    "Customer Knowledge Base Context:",
    kbBlock,
  ].join("\n");
}

/**
 * Runs one Customer AI turn:
 * - Persists user, tool, and AI messages in `ai_chat_messages`.
 * - Enforces strict human-handoff silence: when `status === 'HUMAN_HANDOFF'`, persists the user message
 *   and returns `{ handoffActive: true, reply: null }` WITHOUT calling Gemini or RAG.
 * - Enforces hard session role isolation and Customer-only RAG (`CUSTOMER` + `BOTH`) & tools.
 */
export async function runCustomerChat(
  input: CustomerChatInput,
  deps: CustomerAgentDeps = {},
): Promise<CustomerChatResult> {
  const database = deps.db ?? defaultDualAiDb();
  await ensureDualAiSchema(database);

  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  const channel = (input.channel?.trim() || "web").slice(0, 40);
  const message = input.message.trim();

  let sessionId = input.sessionId?.trim() || "";
  let sessionStatus: DualAiSessionStatus = "AI_ACTIVE";

  if (sessionId) {
    const existing = await database
      .prepare(
        "SELECT id, agent_role, status FROM ai_chat_sessions WHERE id = ?",
      )
      .bind(sessionId)
      .first<{ id: string; agent_role: string; status: DualAiSessionStatus }>();
    if (!existing) {
      return {
        ok: false,
        status: 404,
        code: "SESSION_NOT_FOUND",
        message: "Chat session not found.",
      };
    }
    if (existing.agent_role !== "CUSTOMER") {
      return {
        ok: false,
        status: 403,
        code: "SESSION_ROLE_MISMATCH",
        message: "This session does not belong to the customer agent.",
      };
    }
    if (existing.status === "CLOSED") {
      return {
        ok: false,
        status: 409,
        code: "SESSION_CLOSED",
        message: "This chat session is closed.",
      };
    }
    sessionStatus = existing.status;
  } else {
    sessionId = `ais_${crypto.randomUUID().replace(/-/g, "")}`;
    const metadataJson = input.locale ? JSON.stringify({ locale: input.locale }) : null;
    await database
      .prepare(
        `INSERT INTO ai_chat_sessions(id, agent_role, channel, external_user_id, status, handoff_reason, assigned_staff_id, metadata_json, created_at, updated_at)
         VALUES(?, 'CUSTOMER', ?, ?, 'AI_ACTIVE', NULL, NULL, ?, ?, ?)`,
      )
      .bind(sessionId, channel, input.externalUserId ?? null, metadataJson, nowIso, nowIso)
      .run();
  }

  // Always persist the incoming user message first.
  const userMessageId = `aim_${crypto.randomUUID().replace(/-/g, "")}`;
  await database.batch([
    database
      .prepare(
        `INSERT INTO ai_chat_messages(id, session_id, sender_type, content, tool_calls_json, tokens_used, created_at)
         VALUES(?, ?, 'USER', ?, NULL, 0, ?)`,
      )
      .bind(userMessageId, sessionId, message, nowIso),
    database
      .prepare("UPDATE ai_chat_sessions SET updated_at = ? WHERE id = ?")
      .bind(nowIso, sessionId),
  ]);

  // Strict human-handoff silence: do NOT call Gemini or reply while a human staff member owns the chat.
  if (sessionStatus === "HUMAN_HANDOFF") {
    return {
      ok: true,
      sessionId,
      status: "HUMAN_HANDOFF",
      handoffActive: true,
      reply: null,
      toolCalls: [],
      sources: [],
      ragMode: null,
      tokensUsed: 0,
    };
  }

  // Strictly scoped Customer RAG (audience IN ('CUSTOMER', 'BOTH') ONLY).
  const ragResult = await searchKnowledge(
    { role: "CUSTOMER", query: message, limit: 4 },
    { ...deps, db: database },
  );

  // Load recent conversation history (including the user message we just saved).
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

  const systemInstruction = buildCustomerSystemPrompt(ragResult.hits, input.locale);
  const executedTools: Array<{ name: string; ok: boolean }> = [];
  let totalTokensUsed = 0;
  let finalReply = "";
  let handoffTriggered = false;

  for (let loop = 0; loop < MAX_TOOL_LOOPS; loop += 1) {
    const completion = await generateGeminiContent(
      {
        systemInstruction,
        contents,
        tools: CUSTOMER_TOOL_DECLARATIONS,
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
      const exec = await executeCustomerTool(call.name, call.args, {
        sessionId,
        db: database,
        fetchImpl: deps.fetchImpl,
        envVars: deps.envVars,
        now,
      });

      executedTools.push({ name: call.name, ok: exec.ok });
      if (exec.ok && exec.handoffTriggered) {
        handoffTriggered = true;
        sessionStatus = "HUMAN_HANDOFF";
      }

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
      finalReply =
        completion.text ||
        (handoffTriggered
          ? "I have connected your chat to our Waydidi support team. A human specialist will reply shortly."
          : "I checked your request, but need a moment more. Please try again or ask for a human agent.");
    }
  }

  if (!finalReply) {
    finalReply = handoffTriggered
      ? "I have escalated your request to our Waydidi support team. A human specialist will assist you shortly."
      : "How can I help with your Waydidi transfer today?";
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

  return {
    ok: true,
    sessionId,
    status: sessionStatus,
    handoffActive: sessionStatus === "HUMAN_HANDOFF",
    reply: finalReply,
    toolCalls: executedTools,
    sources: ragResult.hits.map((h) => ({
      sourceKey: h.sourceKey,
      title: h.title,
      category: h.category,
    })),
    ragMode: ragResult.mode,
    tokensUsed: totalTokensUsed,
  };
}

export const RESUME_ALLOWED_ROLES = new Set<string>(["owner", "operations", "support"]);

/**
 * Staff-only transition from HUMAN_HANDOFF -> AI_ACTIVE on a customer session,
 * recording an immutable audit_logs entry.
 */
export async function resumeAiSession(
  input: {
    sessionId: string;
    staffId: string;
    staffRole: string;
    note?: string | null;
    ipHash?: string | null;
    now?: Date;
  },
  deps: { db?: SecurityDatabase } = {},
): Promise<
  | {
      ok: true;
      session: {
        id: string;
        agentRole: string;
        previousStatus: DualAiSessionStatus;
        status: "AI_ACTIVE";
        assignedStaffId: string;
        updatedAt: string;
      };
    }
  | { ok: false; status: number; code: string; message: string }
> {
  if (!RESUME_ALLOWED_ROLES.has(input.staffRole)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Your staff role is not permitted to resume AI sessions.",
    };
  }

  const database = deps.db ?? defaultDualAiDb();
  await ensureDualAiSchema(database);

  const session = await database
    .prepare("SELECT id, agent_role, status, handoff_reason FROM ai_chat_sessions WHERE id = ?")
    .bind(input.sessionId)
    .first<{
      id: string;
      agent_role: string;
      status: DualAiSessionStatus;
      handoff_reason: string | null;
    }>();

  if (!session) {
    return { ok: false, status: 404, code: "SESSION_NOT_FOUND", message: "AI chat session not found." };
  }
  if (session.status === "CLOSED") {
    return { ok: false, status: 409, code: "SESSION_CLOSED", message: "Closed sessions cannot be resumed." };
  }

  const nowIso = (input.now ?? new Date()).toISOString();
  await database
    .prepare(
      `UPDATE ai_chat_sessions
       SET status = 'AI_ACTIVE', assigned_staff_id = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(input.staffId, nowIso, session.id)
    .run();

  if (input.note?.trim()) {
    await database
      .prepare(
        `INSERT INTO ai_chat_messages(id, session_id, sender_type, content, tool_calls_json, tokens_used, created_at)
         VALUES(?, ?, 'STAFF', ?, NULL, 0, ?)`,
      )
      .bind(`aim_${crypto.randomUUID().replace(/-/g, "")}`, session.id, input.note.trim().slice(0, 1000), nowIso)
      .run();
  }

  await writeAuditLog(
    {
      actorType: input.staffRole === "owner" ? "owner" : "system",
      actorId: input.staffId,
      action: "ai.session.resumed",
      entityType: "ai_chat_session",
      entityId: session.id,
      before: { status: session.status, handoffReason: session.handoff_reason },
      after: { status: "AI_ACTIVE", assignedStaffId: input.staffId, staffRole: input.staffRole },
      ipHash: input.ipHash ?? null,
      now: nowIso,
    },
    database,
  );

  return {
    ok: true,
    session: {
      id: session.id,
      agentRole: session.agent_role,
      previousStatus: session.status,
      status: "AI_ACTIVE",
      assignedStaffId: input.staffId,
      updatedAt: nowIso,
    },
  };
}
