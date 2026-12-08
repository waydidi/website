import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { overRateLimit } from "@/lib/customer-auth";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { sendCard, telegramConfigured } from "@/lib/telegram/client";
import { TURNSTILE_FAILED, verifyTurnstile } from "@/lib/turnstile";
import type { SecurityDatabase } from "@/lib/worker-db";

const input = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(40).optional().default(""),
  website: z.string().trim().max(300).optional().default(""),
  audience: z.string().trim().max(120).optional().default(""),
  pitch: z.string().trim().max(1000).optional().default(""),
  agree: z.literal(true),
  company: z.string().max(0).optional(), // honeypot
  turnstileToken: z.string().max(4096).optional(),
});

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function ensureDeveloperInquiriesTable(database: SecurityDatabase) {
  await database
    .prepare(
      `CREATE TABLE IF NOT EXISTS developer_inquiries (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        phone TEXT,
        website TEXT,
        audience TEXT,
        pitch TEXT,
        status TEXT NOT NULL DEFAULT 'new',
        created_at TEXT NOT NULL
      )`,
    )
    .run();
  await database
    .prepare("CREATE INDEX IF NOT EXISTS idx_developer_inquiries_created ON developer_inquiries(created_at DESC)")
    .run();
}

/** B2B API & Developer inquiry endpoint (kept separate from creator/partner affiliate rows). */
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) {
    return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  }
  const salt = (env as unknown as Record<string, string | undefined>).RATE_LIMIT_SALT ?? "waydidi";
  if (await overRateLimit(request, "developer-apply", 5, 60, salt)) {
    return NextResponse.json({ error: "Too many tries. Please wait a while and try again." }, { status: 429 });
  }
  const rawBody = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!(await verifyTurnstile(request, rawBody?.turnstileToken))) {
    return NextResponse.json(TURNSTILE_FAILED, { status: 403 });
  }
  const parsed = input.safeParse(rawBody);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return NextResponse.json(
      {
        error:
          field === "agree"
            ? "Please accept the API terms."
            : field === "email"
              ? "Enter a valid email."
              : field === "name"
                ? "Enter your company or product name."
                : "Please check the form.",
      },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const database = env.DB as unknown as SecurityDatabase;
  await ensureDeveloperInquiriesTable(database);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await database
    .prepare(
      "INSERT INTO developer_inquiries(id, name, email, phone, website, audience, pitch, status, created_at) VALUES(?, ?, ?, ?, ?, ?, ?, 'new', ?)",
    )
    .bind(
      id,
      d.name,
      d.email.toLowerCase(),
      d.phone || null,
      d.website || null,
      d.audience || null,
      d.pitch || null,
      now,
    )
    .run();

  if (telegramConfigured()) {
    await sendCard(
      [
        "New B2B / Developer API inquiry",
        "",
        `Company: ${esc(d.name)}`,
        `Email: ${esc(d.email)}`,
        ...(d.phone ? [`Phone: ${esc(d.phone)}`] : []),
        ...(d.website ? [`Website: ${esc(d.website)}`] : []),
        ...(d.audience ? [`Use case: ${esc(d.audience)}`] : []),
        ...(d.pitch ? ["", esc(d.pitch.slice(0, 400))] : []),
      ].join("\n"),
    ).catch(() => undefined);
  }

  return NextResponse.json({ ok: true, id }, { headers: { "Cache-Control": "no-store" } });
}
