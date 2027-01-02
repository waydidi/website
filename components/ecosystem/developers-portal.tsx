"use client";

import { Check, CheckCircle2, Code2, Copy, KeyRound, ShieldCheck, Terminal, Webhook } from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { useState } from "react";
import { useTurnstile } from "@/components/use-turnstile";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

type EndpointDoc = {
  id: string;
  method: "POST";
  path: string;
  title: string;
  auth: string;
  rateLimit: string;
  summary: string;
  requestFields: ReadonlyArray<{
    name: string;
    type: string;
    required: boolean;
    description: string;
  }>;
  curlExample: string;
  requestJson: string;
  responseStatus: string;
  responseJson: string;
};

const ENDPOINTS: readonly EndpointDoc[] = [
  {
    id: "fare-quote",
    method: "POST",
    path: "/api/fare-quote",
    title: "Real-Time Transfer Fare Quote",
    auth: "Same-Origin / Partner Session",
    rateLimit: "80 requests / 10 min per IP",
    summary:
      "Computes traffic-aware route distance, vehicle prices in THB, seasonal adjustments, and route inclusions (expressway tolls, airport waiting) with a 30-minute quote lock.",
    requestFields: [
      { name: "pickupPlaceId", type: "string (1..300)", required: true, description: "Google Places ID for the pickup airport, hotel, or address." },
      { name: "dropoffPlaceId", type: "string (1..300)", required: true, description: "Google Places ID for the destination hotel, pier, or address." },
      { name: "pickupDate", type: "string (YYYY-MM-DD)", required: true, description: "Local Bangkok date at least 3 hours from current time." },
      { name: "pickupTime", type: "string (HH:MM)", required: true, description: "24-hour pickup time in Asia/Bangkok timezone." },
      { name: "timezone", type: '"Asia/Bangkok"', required: true, description: "Strict Thailand IANA timezone literal." },
    ],
    curlExample: `curl -X POST https://waydidi.com/api/fare-quote \\
  -H "Content-Type: application/json" \\
  -H "Origin: https://waydidi.com" \\
  -d '{
    "pickupPlaceId": "ChIJ8_2aL31iHTERm7eQ9f1k7E0",
    "dropoffPlaceId": "ChIJf2b_5f-Z4jAR4q0q9a5S2qQ",
    "pickupDate": "2026-12-20",
    "pickupTime": "14:30",
    "timezone": "Asia/Bangkok"
  }'`,
    requestJson: JSON.stringify(
      {
        pickupPlaceId: "ChIJ8_2aL31iHTERm7eQ9f1k7E0",
        dropoffPlaceId: "ChIJf2b_5f-Z4jAR4q0q9a5S2qQ",
        pickupDate: "2026-12-20",
        pickupTime: "14:30",
        timezone: "Asia/Bangkok",
      },
      null,
      2,
    ),
    responseStatus: "200 OK",
    responseJson: JSON.stringify(
      {
        quoteId: "9a3d1f0e-4c72-4a8e-b8c4-5d2e7a8c9012",
        area: {
          id: "area_pattaya_east",
          name: "Pattaya & Jomtien",
          color: "#153c72",
          pricingType: "distance_band",
        },
        distanceMeters: 121400,
        durationSeconds: 6120,
        averageDurationMinutes: 100,
        departure: {
          localDate: "2026-12-20",
          localTime: "14:30",
          timezone: "Asia/Bangkok",
        },
        prices: {
          economy_sedan: 1850,
          comfort_sedan: 2150,
          comfort_suv: 2450,
          premium_minivan: 3150,
          luxury_minivan: 5200,
        },
        inclusions: ["Expressway tolls included", `${AIRPORT_FREE_WAIT_MINUTES} min free airport waiting`, "Meet & Greet name sign"],
        expiresAt: "2026-12-20T08:00:00.000Z",
      },
      null,
      2,
    ),
  },
  {
    id: "agency-quote",
    method: "POST",
    path: "/api/v1/pricing/agency-quote",
    title: "B2B Contracted Agency Quote",
    auth: "Authorization: Bearer <partner_token>",
    rateLimit: "Contracted B2B tier quota",
    summary:
      "Resolves contracted net rates in integer satang (minor currency units) for approved travel agencies, hotel groups, and OTA integrations.",
    requestFields: [
      { name: "agencyId", type: "string (1..80)", required: true, description: "Approved Waydidi partner agency identifier." },
      { name: "serviceDate", type: "string (YYYY-MM-DD)", required: true, description: "Service date used to match seasonal contract windows." },
      { name: "routeKey", type: "string (2..160)", required: true, description: "Canonical Thailand route slug (e.g. bkk-to-pattaya)." },
      { name: "vehicleClass", type: "string (2..60)", required: true, description: "Vehicle class ID (economy_sedan, comfort_suv, premium_minivan)." },
    ],
    curlExample: `curl -X POST https://waydidi.com/api/v1/pricing/agency-quote \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer <YOUR_PARTNER_API_TOKEN>" \\
  -d '{
    "agencyId": "ag_andaman_luxury_01",
    "serviceDate": "2026-12-22",
    "routeKey": "hkt-to-bang-tao",
    "vehicleClass": "comfort_suv"
  }'`,
    requestJson: JSON.stringify(
      {
        agencyId: "ag_andaman_luxury_01",
        serviceDate: "2026-12-22",
        routeKey: "hkt-to-bang-tao",
        vehicleClass: "comfort_suv",
      },
      null,
      2,
    ),
    responseStatus: "200 OK",
    responseJson: JSON.stringify(
      {
        ok: true,
        data: {
          ok: true,
          contractId: "ctr_2026_phuket_net",
          currency: "THB",
          netPriceMinor: 142000,
          retailPriceMinor: 155000,
          seasonApplied: "high_season",
        },
        meta: {
          requestId: "8f3c11ab-5e1d-4d6f-9c2a-3a9988d10011",
        },
      },
      null,
      2,
    ),
  },
  {
    id: "gift-card-validate",
    method: "POST",
    path: "/api/gift-cards/validate",
    title: "Gift Card Balance & Status Lookup",
    auth: "Same-Origin JSON (Rate Limited)",
    rateLimit: "20 checks / 15 min per IP",
    summary:
      "Validates a Waydidi Ride Gift Card code (WDG-XXXX-XXXX-XXXX) using constant-time verification and returns balance and expiry status without exposing any purchaser or recipient PII.",
    requestFields: [
      { name: "code", type: "string (4..32)", required: true, description: "Gift card voucher code (hyphens optional, case-insensitive)." },
    ],
    curlExample: `curl -X POST https://waydidi.com/api/gift-cards/validate \\
  -H "Content-Type: application/json" \\
  -H "Origin: https://waydidi.com" \\
  -d '{ "code": "WDG-7K9P-4M2X-8R5Q" }'`,
    requestJson: JSON.stringify({ code: "WDG-7K9P-4M2X-8R5Q" }, null, 2),
    responseStatus: "200 OK",
    responseJson: JSON.stringify(
      {
        ok: true,
        valid: true,
        redeemable: true,
        status: "active",
        codeMasked: "WDG-••••-••••-8R5Q",
        currency: "THB",
        amountMinor: 250000,
        remainingMinor: 250000,
        amountThb: 2500,
        remainingThb: 2500,
        expiresAt: "2027-12-07T00:00:00.000Z",
        message: "Gift card is active and ready to redeem on Waydidi Thailand transfers.",
      },
      null,
      2,
    ),
  },
] as const;

const WEBHOOK_CODE = {
  typescript: `import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verify Waydidi outbound webhook signature (HMAC-SHA256)
 * Header format: X-Waydidi-Signature: t=1765072800,v1=<hex_digest>
 */
export function verifyWaydidiWebhook(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string,
  toleranceSeconds = 300,
): boolean {
  const parts = Object.fromEntries(
    signatureHeader.split(",").map((kv) => kv.trim().split("=", 2)),
  );
  const timestamp = Number(parts.t);
  const receivedHex = parts.v1 ?? "";

  if (!Number.isFinite(timestamp) || !/^[a-f0-9]{64}$/i.test(receivedHex)) {
    return false;
  }

  // Reject replayed deliveries older than 5 minutes
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (ageSeconds > toleranceSeconds) return false;

  const expectedHex = createHmac("sha256", webhookSecret)
    .update(\`\${timestamp}.\${rawBody}\`, "utf8")
    .digest("hex");

  return timingSafeEqual(
    Buffer.from(expectedHex, "hex"),
    Buffer.from(receivedHex, "hex"),
  );
}`,
  python: `import hashlib
import hmac
import time

def verify_waydidi_webhook(
    raw_body: bytes,
    signature_header: str,
    webhook_secret: str,
    tolerance_seconds: int = 300,
) -> bool:
    """Verify Waydidi webhook signature using constant-time HMAC-SHA256."""
    parts = dict(
        item.strip().split("=", 1)
        for item in signature_header.split(",")
        if "=" in item
    )
    timestamp = int(parts.get("t", "0"))
    received_hex = parts.get("v1", "")

    if not timestamp or len(received_hex) != 64:
        return False

    if abs(int(time.time()) - timestamp) > tolerance_seconds:
        return False

    signed_payload = f"{timestamp}.".encode("utf-8") + raw_body
    expected_hex = hmac.new(
        webhook_secret.encode("utf-8"),
        signed_payload,
        hashlib.sha256,
    ).hexdigest()

    return hmac.compare_digest(expected_hex, received_hex.lower())`,
} as const;

export function DevelopersPortal() {
  const [activeEndpointId, setActiveEndpointId] = useState<string>(ENDPOINTS[0].id);
  const [sandboxTab, setSandboxTab] = useState<"request" | "response" | "curl">("request");
  const [webhookLang, setWebhookLang] = useState<"typescript" | "python">("typescript");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // API Key Request form -> POST /api/developers/apply (stored in developer_inquiries, separate from affiliates)
  const turnstile = useTurnstile("developer_apply");
  const [keyForm, setKeyForm] = useState({
    name: "",
    email: "",
    website: "",
    useCase: "Hotel PMS / Booking Engine",
    pitch: "",
    agree: false,
    company: "",
  });
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState("");
  const [keySuccess, setKeySuccess] = useState(false);

  const activeEndpoint = ENDPOINTS.find((e) => e.id === activeEndpointId) ?? ENDPOINTS[0];

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
    } catch {
      setCopiedId(null);
    }
  }

  async function submitKeyRequest(e: React.FormEvent) {
    e.preventDefault();
    setKeyBusy(true);
    setKeyError("");
    try {
      const turnstileToken = await turnstile.getToken();
      const response = await fetch("/api/developers/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: keyForm.name,
          email: keyForm.email,
          website: keyForm.website,
          audience: `API Integration · ${keyForm.useCase}`,
          pitch: `[B2B API Key Request] ${keyForm.pitch || keyForm.useCase}`,
          agree: keyForm.agree,
          company: keyForm.company,
          turnstileToken,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok) {
        setKeyError(data.error ?? "Could not submit your API access request. Please verify your inputs.");
      } else {
        setKeySuccess(true);
      }
    } catch {
      setKeyError("Network error while sending request. Please try again.");
    } finally {
      setKeyBusy(false);
    }
  }

  const activeSnippet =
    sandboxTab === "request"
      ? activeEndpoint.requestJson
      : sandboxTab === "response"
        ? activeEndpoint.responseJson
        : activeEndpoint.curlExample;

  return (
    <div className="space-y-12">
      {/* Interactive API Reference & Sandbox */}
      <section aria-labelledby="endpoints-heading" className="rounded-[28px] border border-[#E2E6EE] bg-white p-5 shadow-[0_8px_28px_rgba(15,23,42,0.05)] sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
              <Terminal size={14} aria-hidden="true" />
              Endpoint Reference &amp; Sandbox
            </p>
            <h2 id="endpoints-heading" className="mt-3 text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[32px]">
              Core REST endpoints
            </h2>
          </div>

          <div className="flex flex-wrap gap-2" role="tablist" aria-label="API endpoints">
            {ENDPOINTS.map((ep) => {
              const selected = ep.id === activeEndpoint.id;
              return (
                <button
                  key={ep.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveEndpointId(ep.id)}
                  className={`min-h-[40px] rounded-full px-4 text-[13px] font-bold transition ${
                    selected
                      ? "bg-[#15161C] text-white"
                      : "bg-[#F4F6FA] text-[#4B5563] hover:bg-[#E7ECF4] hover:text-[#15161C]"
                  }`}
                >
                  {ep.path}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.05fr_1fr]">
          {/* Left: Endpoint Schema */}
          <div className="min-w-0 space-y-4">
            <div className="rounded-[20px] border border-[#E5E9F0] bg-[#F8FAFC] p-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-md bg-brand px-2.5 py-1 font-mono text-[12px] font-extrabold text-ink">
                  {activeEndpoint.method}
                </span>
                <code className="font-mono text-[14px] font-bold text-[#15161C]">{activeEndpoint.path}</code>
              </div>
              <h3 className="mt-3 text-[18px] font-bold text-[#15161C]">{activeEndpoint.title}</h3>
              <p className="mt-1.5 text-[14px] leading-6 text-[#4B5563]">{activeEndpoint.summary}</p>
              <div className="mt-3 flex flex-wrap gap-2 text-[12px] font-semibold">
                <span className="rounded-full bg-white px-3 py-1 text-[#15161C] ring-1 ring-[#DCE1EA]">
                  Auth: {activeEndpoint.auth}
                </span>
                <span className="rounded-full bg-white px-3 py-1 text-[#4B5563] ring-1 ring-[#DCE1EA]">
                  Limit: {activeEndpoint.rateLimit}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto rounded-[20px] border border-[#E5E9F0]">
              <table className="w-full min-w-[420px] border-collapse text-left text-[13px]">
                <thead className="bg-[#F4F6FA] text-[11.5px] font-bold uppercase tracking-wider text-[#5B616E]">
                  <tr>
                    <th className="px-4 py-3">Field</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1F6] bg-white">
                  {activeEndpoint.requestFields.map((field) => (
                    <tr key={field.name}>
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-bold text-[#15161C]">
                        {field.name}
                        {field.required && <span className="ml-1 text-brand-deep">*</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[12px] text-[#5B616E]">{field.type}</td>
                      <td className="px-4 py-3 text-[#4B5563]">{field.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Sandbox Request / Response / cURL */}
          <div className="flex min-w-0 flex-col overflow-hidden rounded-[22px] border border-[#232735] bg-[#13151C] text-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-1.5" role="tablist" aria-label="Sandbox payload view">
                {(
                  [
                    { id: "request", label: "Request JSON" },
                    { id: "response", label: `Response (${activeEndpoint.responseStatus})` },
                    { id: "curl", label: "cURL" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={sandboxTab === tab.id}
                    onClick={() => setSandboxTab(tab.id)}
                    className={`rounded-lg px-3 py-1.5 text-[12px] font-bold transition ${
                      sandboxTab === tab.id
                        ? "bg-brand text-ink"
                        : "text-white/70 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => copyText(`sandbox-${activeEndpoint.id}-${sandboxTab}`, activeSnippet)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[12px] font-semibold text-white/90 transition hover:bg-white/15"
              >
                {copiedId === `sandbox-${activeEndpoint.id}-${sandboxTab}` ? (
                  <Check size={13} className="text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy size={13} aria-hidden="true" />
                )}
                {copiedId === `sandbox-${activeEndpoint.id}-${sandboxTab}` ? "Copied" : "Copy"}
              </button>
            </div>

            <pre className="flex-1 overflow-x-auto p-4 font-mono text-[12.5px] leading-6 text-[#E5ECF6]">
              <code>{activeSnippet}</code>
            </pre>
          </div>
        </div>
      </section>

      {/* Webhook Signature HMAC-SHA256 Verification */}
      <section aria-labelledby="webhooks-heading" className="rounded-[28px] border border-[#E2E6EE] bg-white p-5 shadow-[0_8px_28px_rgba(15,23,42,0.05)] sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-emerald-800">
              <Webhook size={14} aria-hidden="true" />
              Signed Webhooks · HMAC-SHA256
            </p>
            <h2 id="webhooks-heading" className="mt-3 text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[30px]">
              Verify every booking &amp; dispatch event cryptographically
            </h2>
            <p className="mt-2 text-[14.5px] leading-6 text-[#4B5563]">
              Waydidi signs outbound partner webhooks (<code className="font-mono text-[13px] text-[#15161C]">booking.confirmed</code>,{" "}
              <code className="font-mono text-[13px] text-[#15161C]">driver.assigned</code>,{" "}
              <code className="font-mono text-[13px] text-[#15161C]">trip.completed</code>,{" "}
              <code className="font-mono text-[13px] text-[#15161C]">booking.cancelled</code>) using{" "}
              <code className="font-mono text-[13px] text-[#15161C]">X-Waydidi-Signature</code> with a Unix timestamp
              prefix to block replay attacks. Always verify over the raw request body using a constant-time comparison.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(["typescript", "python"] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setWebhookLang(lang)}
                className={`min-h-[38px] rounded-full px-4 text-[13px] font-bold transition ${
                  webhookLang === lang
                    ? "bg-[#15161C] text-white"
                    : "bg-[#F4F6FA] text-[#4B5563] hover:bg-[#E7ECF4]"
                }`}
              >
                {lang === "typescript" ? "Node.js / TypeScript" : "Python 3"}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 overflow-hidden rounded-[20px] border border-[#232735] bg-[#13151C] text-white">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-[12px] text-white/70">
            <span className="inline-flex items-center gap-2 font-mono">
              <Code2 size={14} className="text-brand" aria-hidden="true" />
              {webhookLang === "typescript" ? "verify-webhook.ts" : "verify_webhook.py"}
            </span>
            <button
              type="button"
              onClick={() => copyText(`webhook-${webhookLang}`, WEBHOOK_CODE[webhookLang])}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[12px] font-semibold text-white/90 transition hover:bg-white/15"
            >
              {copiedId === `webhook-${webhookLang}` ? (
                <Check size={13} className="text-emerald-400" aria-hidden="true" />
              ) : (
                <Copy size={13} aria-hidden="true" />
              )}
              {copiedId === `webhook-${webhookLang}` ? "Copied" : "Copy example"}
            </button>
          </div>
          <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-6 text-[#E5ECF6]">
            <code>{WEBHOOK_CODE[webhookLang]}</code>
          </pre>
        </div>

        <div className="mt-4 flex flex-wrap gap-4 text-[13px] font-semibold text-[#4B5563]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={16} className="text-emerald-600" aria-hidden="true" />
            Constant-time signature check (<code className="font-mono text-[12px] text-[#15161C]">timingSafeEqual</code>)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={16} className="text-emerald-600" aria-hidden="true" />
            Idempotent event delivery with unique <code className="font-mono text-[12px] text-[#15161C]">event.id</code>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck size={16} className="text-emerald-600" aria-hidden="true" />
            Automatic exponential backoff retries over 24h
          </span>
        </div>
      </section>

      {/* API Partner Key Request Form */}
      <section id="request-key" aria-labelledby="api-key-heading" className="scroll-mt-24 rounded-[28px] border border-[#E2E6EE] bg-white p-5 shadow-[0_8px_28px_rgba(15,23,42,0.05)] sm:p-8">
        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[12px] font-bold uppercase tracking-wider text-brand-deep">
              <KeyRound size={14} aria-hidden="true" />
              Sandbox &amp; Production Keys
            </p>
            <h2 id="api-key-heading" className="mt-3 text-[24px] font-bold tracking-[-.02em] text-[#15161C] sm:text-[30px]">
              Request a B2B API Partner Key
            </h2>
            <p className="mt-2.5 text-[14.5px] leading-6 text-[#4B5563]">
              Integrating Waydidi private transfers into your hotel booking engine, PMS, travel agency portal, or
              airline ancillary flow? Our engineering partnerships team provisions sandbox tokens, webhook secrets, and
              contracted THB pricing sheets within 2 business days.
            </p>
            <ul className="mt-5 space-y-2.5 text-[14px] text-[#4B5563]">
              <li>• Dedicated Bearer token per environment (sandbox &amp; live)</li>
              <li>• Signed HMAC-SHA256 webhook secret with test event replay</li>
              <li>• Direct Slack / LINE engineering channel during onboarding</li>
            </ul>
          </div>

          {keySuccess ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-col items-center justify-center rounded-[22px] border border-emerald-200 bg-[#F8FDF9] p-7 text-center"
            >
              <span className="grid size-12 place-items-center rounded-full bg-success-soft text-success">
                <CheckCircle2 size={26} aria-hidden="true" />
              </span>
              <h3 className="mt-3 text-[20px] font-bold text-[#15161C]">API key request received</h3>
              <p className="mt-2 max-w-md text-[14.5px] leading-6 text-[#4B5563]">
                Our partnerships &amp; engineering team has logged your request for{" "}
                <strong className="text-[#15161C]">{keyForm.name}</strong> and will send sandbox onboarding steps to{" "}
                <strong className="text-[#15161C]">{keyForm.email}</strong>.
              </p>
            </div>
          ) : (
            <form onSubmit={submitKeyRequest} className="relative grid min-w-0 gap-4 overflow-hidden rounded-[22px] bg-[#F4F6FA] p-5 sm:grid-cols-2">
              <label className="grid gap-1.5 text-[13px] font-bold text-[#15161C]">
                Company or product name
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  value={keyForm.name}
                  onChange={(e) => setKeyForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g. SiamStay PMS"
                  className="min-h-[44px] rounded-xl border border-[#DCE1EA] bg-white px-3.5 text-[14.5px] font-medium text-[#15161C] outline-none focus:border-brand-deep"
                />
              </label>

              <label className="grid gap-1.5 text-[13px] font-bold text-[#15161C]">
                Engineering / partner email
                <input
                  required
                  type="email"
                  maxLength={254}
                  value={keyForm.email}
                  onChange={(e) => setKeyForm((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="eng@company.com"
                  className="min-h-[44px] rounded-xl border border-[#DCE1EA] bg-white px-3.5 text-[14.5px] font-medium text-[#15161C] outline-none focus:border-brand-deep"
                />
              </label>

              <label className="grid gap-1.5 text-[13px] font-bold text-[#15161C]">
                Integration type
                <select
                  value={keyForm.useCase}
                  onChange={(e) => setKeyForm((prev) => ({ ...prev, useCase: e.target.value }))}
                  className="min-h-[44px] rounded-xl border border-[#DCE1EA] bg-white px-3 text-[14px] font-medium text-[#15161C] outline-none focus:border-brand-deep"
                >
                  <option>Hotel PMS / Booking Engine</option>
                  <option>OTA / Travel Marketplace</option>
                  <option>DMC / Tour Operator Portal</option>
                  <option>Corporate Travel Management</option>
                  <option>Custom Embed Widget + Webhooks</option>
                </select>
              </label>

              <label className="grid gap-1.5 text-[13px] font-bold text-[#15161C]">
                Website or app URL
                <input
                  type="url"
                  maxLength={300}
                  value={keyForm.website}
                  onChange={(e) => setKeyForm((prev) => ({ ...prev, website: e.target.value }))}
                  placeholder="https://company.com"
                  className="min-h-[44px] rounded-xl border border-[#DCE1EA] bg-white px-3.5 text-[14.5px] font-medium text-[#15161C] outline-none focus:border-brand-deep"
                />
              </label>

              <label className="grid gap-1.5 text-[13px] font-bold text-[#15161C] sm:col-span-2">
                Expected monthly volume &amp; routes
                <textarea
                  rows={2}
                  maxLength={800}
                  value={keyForm.pitch}
                  onChange={(e) => setKeyForm((prev) => ({ ...prev, pitch: e.target.value }))}
                  placeholder="e.g. 300+ monthly BKK & Phuket airport pickups synced from guest reservations."
                  className="rounded-xl border border-[#DCE1EA] bg-white px-3.5 py-2.5 text-[14.5px] font-normal text-[#15161C] outline-none focus:border-brand-deep"
                />
              </label>

              <input
                tabIndex={-1}
                autoComplete="off"
                name="company"
                value={keyForm.company}
                onChange={(e) => setKeyForm((prev) => ({ ...prev, company: e.target.value }))}
                aria-hidden="true"
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
              />

              <label className="flex items-start gap-2.5 text-[13px] leading-5 text-[#4B5563] sm:col-span-2">
                <input
                  type="checkbox"
                  required
                  checked={keyForm.agree}
                  onChange={(e) => setKeyForm((prev) => ({ ...prev, agree: e.target.checked }))}
                  className="mt-0.5 size-4 shrink-0 accent-brand"
                />
                <span>
                  I agree to use Waydidi API credentials strictly for authorized partner bookings and protect secret
                  tokens server-side.
                </span>
              </label>

              {turnstile.widget}

              {keyError && (
                <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-[13px] font-semibold text-danger sm:col-span-2">
                  {keyError}
                </p>
              )}

              <button
                type="submit"
                disabled={keyBusy}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15px] font-bold text-ink transition hover:bg-brand-hover disabled:opacity-60 sm:col-span-2"
              >
                {keyBusy && <FadeArc className="size-[17px] text-current" aria-hidden="true" />}
                {keyBusy ? "Submitting request…" : "Request Sandbox API Key"}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
