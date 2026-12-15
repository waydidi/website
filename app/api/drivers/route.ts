import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { driverApplications } from "@/db/schema";
import { env } from "cloudflare:workers";
import { overRateLimit } from "@/lib/customer-auth";
import {
  buildDriverApplicationTelegramCard,
  formatDriverApplicationRef,
  type DriverApplicationSummary,
} from "@/lib/driver-application-ref";
import {
  sendDriverApplicationConfirmationEmail,
  sendDriverApplicationOpsAlertEmail,
} from "@/lib/email";
import { isJsonRequest, sameOrigin } from "@/lib/security";
import { publicSiteUrl } from "@/lib/site";
import { sendCard, telegramConfigured } from "@/lib/telegram/client";
import { TURNSTILE_FAILED, verifyTurnstile } from "@/lib/turnstile";

const schema = z.object({
  applicantType: z.enum(["individual", "fleet"]),
  fullName: z.string().trim().min(2, "Enter your full name.").max(120),
  email: z.string().trim().email("Enter a valid email address.").max(254),
  phone: z.string().trim().regex(/^[+0-9() .-]{7,30}$/, "Enter a valid phone number."),
  city: z.string().trim().min(2, "Enter the city where you drive.").max(80),
  vehicle: z.enum(["sedan", "suv", "van", "none"]),
  vehicleYear: z.string().trim().max(4).optional().or(z.literal("")),
  fleetSize: z.string().trim().max(20).optional().or(z.literal("")),
  languages: z.string().trim().max(120).optional().or(z.literal("")),
  message: z.string().trim().max(1000).optional().or(z.literal("")),
  company: z.string().max(0).optional(), // honeypot
});

// Driver application from /drivers, stored for the operations team to review.
export async function POST(request: Request) {
  if (!sameOrigin(request) || !isJsonRequest(request)) return NextResponse.json({ error: "Request blocked" }, { status: 403 });
  if (await overRateLimit(request, "driver-apply", 5, 60, env.RATE_LIMIT_SALT ?? "waydidi"))
    return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!(await verifyTurnstile(request, body?.turnstileToken))) return NextResponse.json(TURNSTILE_FAILED, { status: 403 });
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ error: issue?.message ?? "Check the form.", field: issue?.path.join(".") }, { status: 400 });
  }
  const { company: _honeypot, ...input } = parsed.data;
  void _honeypot;
  const id = crypto.randomUUID();
  const reference = formatDriverApplicationRef(id);
  const summary: DriverApplicationSummary = {
    id,
    reference,
    applicantType: input.applicantType,
    fullName: input.fullName,
    email: input.email,
    phone: input.phone,
    city: input.city,
    vehicle: input.vehicle,
    vehicleYear: input.vehicleYear || null,
    fleetSize: input.fleetSize || null,
    languages: input.languages || null,
    message: input.message || null,
  };
  await getDb().insert(driverApplications).values({
    id,
    ...input,
    vehicleYear: summary.vehicleYear,
    fleetSize: summary.fleetSize,
    languages: summary.languages,
    message: summary.message,
    createdAt: new Date().toISOString(),
  });

  const baseUrl = publicSiteUrl(env.WAYDIDI_PUBLIC_URL);
  const telegramTask = async (): Promise<boolean> => {
    if (!telegramConfigured()) return false;
    const card = buildDriverApplicationTelegramCard(summary, baseUrl);
    await sendCard(card.text, card.keyboard);
    return true;
  };

  const [tgResult, applicantResult, opsResult] = await Promise.allSettled([
    telegramTask(),
    sendDriverApplicationConfirmationEmail(summary),
    sendDriverApplicationOpsAlertEmail({ ...summary, origin: baseUrl }),
  ]);

  const telegram = tgResult.status === "fulfilled" && tgResult.value === true;
  if (tgResult.status === "rejected") {
    console.error("Driver application Telegram notify failed", { reference, code: "telegram_delivery_failed" });
  }
  const applicantEmail = applicantResult.status === "fulfilled" && applicantResult.value.status === "sent";
  if (applicantResult.status === "rejected") {
    console.error("Driver application confirmation email failed", { reference, code: "email_exception" });
  } else if (applicantResult.value.status !== "sent") {
    console.info("Driver application confirmation email not sent", { reference, status: applicantResult.value.status, code: applicantResult.value.failureCode ?? "unknown" });
  }
  const opsEmail = opsResult.status === "fulfilled" && opsResult.value.status === "sent";
  if (opsResult.status === "rejected") {
    console.error("Driver application ops alert email failed", { reference, code: "email_exception" });
  } else if (opsResult.value.status !== "sent") {
    console.info("Driver application ops alert email not sent", { reference, status: opsResult.value.status, code: opsResult.value.failureCode ?? "unknown" });
  }

  console.info("Driver application received", { reference, type: input.applicantType, city: input.city, telegram, applicantEmail, opsEmail });
  return NextResponse.json(
    { ok: true, id, reference, notifications: { telegram, applicantEmail, opsEmail } },
    { headers: { "Cache-Control": "no-store" } },
  );
}
