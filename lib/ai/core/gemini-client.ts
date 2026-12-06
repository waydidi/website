import { env } from "cloudflare:workers";

export type GeminiFunctionDeclaration = {
  name: string;
  description: string;
  parameters: {
    type: "OBJECT";
    properties: Record<string, { type: string; description: string; enum?: string[] }>;
    required?: string[];
  };
};

export type GeminiPart =
  | { text: string }
  | { functionCall: { name: string; args?: Record<string, unknown> } }
  | { functionResponse: { name: string; response: Record<string, unknown> } };

export type GeminiContent = {
  role: "user" | "model";
  parts: GeminiPart[];
};

export type GeminiClientDeps = {
  fetchImpl?: typeof fetch;
  apiKey?: string;
  envVars?: Record<string, string | undefined>;
  model?: string;
  embeddingModel?: string;
};

export type GeminiChatResult =
  | {
      ok: true;
      text: string;
      functionCalls: Array<{ name: string; args: Record<string, unknown> }>;
      rawParts: GeminiPart[];
      tokensUsed: number;
      model: string;
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
    };

export type GeminiEmbeddingResult =
  | { ok: true; values: number[]; model: string }
  | { ok: false; status: number; code: string; message: string };

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_CHAT_MODEL = "gemini-2.5-flash";
const DEFAULT_EMBEDDING_MODEL = "text-embedding-004";

function resolveEnvVars(deps: GeminiClientDeps): Record<string, string | undefined> {
  if (deps.envVars) return deps.envVars;
  return env as unknown as Record<string, string | undefined>;
}

export function resolveGeminiApiKey(deps: GeminiClientDeps = {}): string {
  const direct = deps.apiKey?.trim();
  if (direct) return direct;
  return (resolveEnvVars(deps).GEMINI_API_KEY ?? "").trim();
}

/**
 * Invokes Gemini `generateContent` using the `x-goog-api-key` header (never URL query strings).
 * Fails closed cleanly when GEMINI_API_KEY is absent or upstream errors occur.
 */
export async function generateGeminiContent(
  input: {
    systemInstruction: string;
    contents: GeminiContent[];
    tools?: GeminiFunctionDeclaration[];
    temperature?: number;
    maxOutputTokens?: number;
  },
  deps: GeminiClientDeps = {},
): Promise<GeminiChatResult> {
  const apiKey = resolveGeminiApiKey(deps);
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      code: "AI_NOT_CONFIGURED",
      message: "AI service is not configured.",
    };
  }

  const vars = resolveEnvVars(deps);
  const model = (deps.model ?? vars.GEMINI_MODEL ?? DEFAULT_CHAT_MODEL).trim() || DEFAULT_CHAT_MODEL;
  const fetchImpl = deps.fetchImpl ?? fetch;

  const payload: Record<string, unknown> = {
    systemInstruction: {
      parts: [{ text: input.systemInstruction }],
    },
    contents: input.contents,
    generationConfig: {
      temperature: input.temperature ?? 0.2,
      maxOutputTokens: input.maxOutputTokens ?? 1024,
    },
  };
  if (input.tools && input.tools.length > 0) {
    payload.tools = [{ functionDeclarations: input.tools }];
  }

  let response: Response;
  try {
    response = await fetchImpl(`${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return {
      ok: false,
      status: 502,
      code: "AI_UPSTREAM_UNAVAILABLE",
      message: "AI provider is temporarily unavailable.",
    };
  }

  const body = (await response.json().catch(() => null)) as {
    candidates?: Array<{
      content?: { parts?: Array<Record<string, unknown>> };
    }>;
    usageMetadata?: {
      totalTokenCount?: number;
      promptTokenCount?: number;
      candidatesTokenCount?: number;
    };
  } | null;

  if (!response.ok || !body) {
    return {
      ok: false,
      status: response.status === 429 ? 429 : 502,
      code: response.status === 429 ? "AI_RATE_LIMITED" : "AI_UPSTREAM_ERROR",
      message: response.status === 429 ? "AI provider rate limit exceeded." : "AI provider returned an error.",
    };
  }

  const candidateParts = body.candidates?.[0]?.content?.parts ?? [];
  const textChunks: string[] = [];
  const functionCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const rawParts: GeminiPart[] = [];

  for (const part of candidateParts) {
    if (typeof part.text === "string" && part.text.length > 0) {
      textChunks.push(part.text);
      rawParts.push({ text: part.text });
    }
    const fc = part.functionCall;
    if (fc && typeof fc === "object") {
      const name = typeof (fc as Record<string, unknown>).name === "string" ? String((fc as Record<string, unknown>).name).trim() : "";
      const rawArgs = (fc as Record<string, unknown>).args;
      const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? (rawArgs as Record<string, unknown>) : {};
      if (name) {
        functionCalls.push({ name, args });
        rawParts.push({ functionCall: { name, args } });
      }
    }
  }

  const usage = body.usageMetadata;
  const tokensUsed =
    typeof usage?.totalTokenCount === "number" && Number.isFinite(usage.totalTokenCount)
      ? Math.max(0, Math.round(usage.totalTokenCount))
      : Math.max(
          0,
          Math.round((usage?.promptTokenCount ?? 0) + (usage?.candidatesTokenCount ?? 0)),
        );

  return {
    ok: true,
    text: textChunks.join("").trim(),
    functionCalls,
    rawParts,
    tokensUsed,
    model,
  };
}

/**
 * Generates a 768-dimension embedding vector via Gemini `embedContent` using `x-goog-api-key`.
 */
export async function embedGeminiText(
  text: string,
  deps: GeminiClientDeps = {},
): Promise<GeminiEmbeddingResult> {
  const apiKey = resolveGeminiApiKey(deps);
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      code: "AI_NOT_CONFIGURED",
      message: "Gemini API key is not configured for embeddings.",
    };
  }

  const vars = resolveEnvVars(deps);
  const model = (deps.embeddingModel ?? vars.GEMINI_EMBEDDING_MODEL ?? DEFAULT_EMBEDDING_MODEL).trim() || DEFAULT_EMBEDDING_MODEL;
  const fetchImpl = deps.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetchImpl(`${GEMINI_API_BASE}/${encodeURIComponent(model)}:embedContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        content: { parts: [{ text: text.slice(0, 8000) }] },
        outputDimensionality: 768,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return {
      ok: false,
      status: 502,
      code: "AI_EMBEDDING_UNAVAILABLE",
      message: "Embedding service is temporarily unavailable.",
    };
  }

  const body = (await response.json().catch(() => null)) as {
    embedding?: { values?: unknown };
  } | null;

  const rawValues = body?.embedding?.values;
  if (!response.ok || !Array.isArray(rawValues) || rawValues.length === 0) {
    return {
      ok: false,
      status: 502,
      code: "AI_EMBEDDING_ERROR",
      message: "Embedding provider returned an invalid vector.",
    };
  }

  const values = rawValues.map((v) => Number(v));
  if (values.some((v) => !Number.isFinite(v))) {
    return {
      ok: false,
      status: 502,
      code: "AI_EMBEDDING_ERROR",
      message: "Embedding provider returned non-finite values.",
    };
  }

  return { ok: true, values, model };
}
