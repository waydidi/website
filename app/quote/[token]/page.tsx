import {
  CalendarClock,
  CarFront,
  CheckCircle2,
  Clock,
  MapPin,
  PlaneLanding,
  ShieldCheck,
  Users,
} from "lucide-react";
import { QuoteAccept } from "@/components/crm/quote-accept";
import { publicQuote } from "@/lib/crm";
import { stripePaymentProvider } from "@/lib/payments/stripe-provider";
import { VEHICLES, type VehicleId } from "@/lib/vehicles";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Your Waydidi quote",
  robots: { index: false, follow: false },
};

type QuoteLeg = {
  pickup: string;
  dropoff: string;
  date?: string;
  time?: string;
  label?: string;
};

type ExtendedPublicQuote = NonNullable<Awaited<ReturnType<typeof publicQuote>>> & {
  service_type?: string | null;
  hours?: number | null;
  legs_json?: string | null;
  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
};

function parseQuoteLegs(raw: string | null | undefined): QuoteLeg[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((entry): QuoteLeg | null => {
        if (!entry || typeof entry !== "object") return null;
        const obj = entry as Record<string, unknown>;
        const pickup =
          typeof obj.pickup === "string"
            ? obj.pickup.trim()
            : typeof obj.from === "string"
              ? obj.from.trim()
              : "";
        const dropoff =
          typeof obj.dropoff === "string"
            ? obj.dropoff.trim()
            : typeof obj.to === "string"
              ? obj.to.trim()
              : "";
        if (!pickup && !dropoff) return null;
        return {
          pickup: pickup || "Pickup TBD",
          dropoff: dropoff || "Destination TBD",
          date: typeof obj.date === "string" ? obj.date.trim() : undefined,
          time: typeof obj.time === "string" ? obj.time.trim() : undefined,
          label: typeof obj.label === "string" ? obj.label.trim() : undefined,
        };
      })
      .filter((leg): leg is QuoteLeg => leg !== null);
  } catch {
    return [];
  }
}

function isAirportText(value: string | null | undefined): boolean {
  if (!value) return false;
  return /\b(BKK|DMK|HKT|CNX|UTP|USM|KBV)\b|airport|suvarnabhumi|don\s*mueang|สนามบิน/i.test(value);
}

function formatValidUntilBkk(expiresAt: string): string {
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return expiresAt;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bangkok",
  }).format(date);
}

export default async function Page({
  params,
}: {
  params: Promise<{
    token: string;
  }>;
}) {
  const { token } = await params;
  const quote = (await publicQuote(token)) as ExtendedPublicQuote | null;

  if (!quote) {
    return (
      <main className="min-h-dvh bg-[#F7F8FA] px-4 py-10 text-ink">
        <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-ink">Quote unavailable</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-600">
            This quote has expired or been replaced by a newer revision. Reply to Waydidi on
            WhatsApp or website chat and we&apos;ll send an updated link right away.
          </p>
        </div>
      </main>
    );
  }

  const legs = parseQuoteLegs(quote.legs_json);
  const serviceType = quote.service_type?.toLowerCase() ?? "";
  const hours = typeof quote.hours === "number" && quote.hours > 0 ? quote.hours : null;
  const serviceLabel =
    serviceType === "hourly" || hours
      ? hours
        ? `Hourly Chauffeur · ${hours}h`
        : "Hourly Chauffeur"
      : serviceType === "multi_leg" || legs.length > 1
        ? `Multi-Leg Trip${legs.length > 1 ? ` · ${legs.length} legs` : ""}`
        : "Private Transfer";

  const vehicleInfo = VEHICLES[quote.vehicle as VehicleId];
  const vehicleName = vehicleInfo?.name ?? quote.vehicle.replaceAll("_", " ");
  const amountThb = Math.round(quote.amount_minor / 100);
  const validUntil = formatValidUntilBkk(quote.expires_at);
  const airportPickup =
    isAirportText(quote.pickup) || legs.some((leg) => isAirportText(leg.pickup));
  const stripeEnabled = stripePaymentProvider.enabled;

  return (
    <main className="min-h-dvh bg-[#F7F8FA] px-3.5 pb-12 pt-5 text-ink sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[560px]">
        {/* Locked Trip Summary Card */}
        <section
          aria-label="Trip quote summary"
          className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs"
        >
          {/* Header strip */}
          <div className="border-b border-slate-100 bg-gradient-to-b from-orange-50/70 to-white px-5 pb-4 pt-5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-3 py-1 text-[12px] font-bold text-brand-darker">
                  <CarFront size={14} aria-hidden="true" />
                  <span>{serviceLabel}</span>
                </span>
                <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-slate-600">
                  Quote · Revision {quote.version}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-600">
                <Clock size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
                <span>Valid until {validUntil} (BKK)</span>
              </span>
            </div>

            <h1 className="mt-3 text-[21px] font-bold leading-snug tracking-tight text-ink sm:text-[24px]">
              {quote.title}
            </h1>
          </div>

          <div className="px-5 py-5 sm:px-6">
            {/* Route or Multi-leg Breakdown */}
            {legs.length > 0 ? (
              <ol className="space-y-2.5" aria-label="Trip itinerary legs">
                {legs.map((leg, idx) => (
                  <li
                    key={`${leg.pickup}-${leg.dropoff}-${idx}`}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11.5px] font-bold uppercase tracking-wide text-slate-500">
                      <span>{leg.label || `Leg ${idx + 1}`}</span>
                      {(leg.date || leg.time) && (
                        <span className="font-semibold normal-case text-slate-600">
                          {[leg.date, leg.time].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 space-y-1 text-[14px]">
                      <p className="flex items-start gap-2 font-semibold text-slate-900">
                        <span
                          className="mt-1.5 size-2 shrink-0 rounded-full bg-emerald-600"
                          aria-hidden="true"
                        />
                        <span>{leg.pickup}</span>
                      </p>
                      <p className="flex items-start gap-2 font-semibold text-slate-900">
                        <MapPin
                          size={14}
                          className="mt-0.5 -ml-0.5 shrink-0 text-brand-deep"
                          aria-hidden="true"
                        />
                        <span>{leg.dropoff}</span>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="relative pl-5">
                  <span
                    className="absolute bottom-3 left-[5px] top-3 w-px bg-slate-300"
                    aria-hidden="true"
                  />
                  <div className="relative pb-3">
                    <span
                      className="absolute -left-5 top-1.5 size-2.5 rounded-full border-2 border-white bg-emerald-600 ring-1 ring-emerald-600/30"
                      aria-hidden="true"
                    />
                    <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Pickup
                    </p>
                    <p className="mt-0.5 text-[14.5px] font-semibold leading-snug text-ink">
                      {quote.pickup}
                    </p>
                  </div>
                  <div className="relative">
                    <span
                      className="absolute -left-5 top-1.5 size-2.5 rounded-full border-2 border-white bg-brand ring-1 ring-brand/40"
                      aria-hidden="true"
                    />
                    <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-500">
                      {hours ? "Service area / drop-off" : "Destination"}
                    </p>
                    <p className="mt-0.5 text-[14.5px] font-semibold leading-snug text-ink">
                      {quote.dropoff}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Schedule & Vehicle strip */}
            <dl className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3">
                <CalendarClock
                  size={17}
                  className="mt-0.5 shrink-0 text-brand-deep"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <dt className="text-[11.5px] font-semibold text-slate-500">Date &amp; time</dt>
                  <dd className="mt-0.5 text-[13.5px] font-bold text-ink">
                    {quote.trip_date} · {quote.trip_time}
                  </dd>
                  <dd className="text-[11.5px] text-slate-500">Thailand time (GMT+7)</dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3">
                <Users
                  size={17}
                  className="mt-0.5 shrink-0 text-brand-deep"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <dt className="text-[11.5px] font-semibold text-slate-500">Private vehicle</dt>
                  <dd className="mt-0.5 text-[13.5px] font-bold text-ink">{vehicleName}</dd>
                  {vehicleInfo && (
                    <dd className="text-[11.5px] text-slate-500">
                      Up to {vehicleInfo.passengers} passengers · {vehicleInfo.bags} bags
                    </dd>
                  )}
                </div>
              </div>
            </dl>

            {/* Locked Price Callout */}
            <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2 rounded-2xl border border-orange-200/80 bg-orange-50/70 px-4 py-3.5">
              <div>
                <p className="text-[12px] font-bold uppercase tracking-wide text-brand-darker">
                  Locked quote total
                </p>
                <p className="text-[12.5px] text-slate-600">All-inclusive fixed price per car</p>
              </div>
              <p className="text-[26px] font-extrabold tracking-tight text-ink sm:text-[28px]">
                THB {amountThb.toLocaleString("en-US")}
              </p>
            </div>

            {/* Trust Strip */}
            <ul
              aria-label="Included with every Waydidi ride"
              className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-100 pb-5 text-[12.5px] font-semibold text-slate-700"
            >
              <li className="inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} className="shrink-0 text-emerald-600" aria-hidden="true" />
                <span>Free airport Meet &amp; Greet</span>
              </li>
              <li className="inline-flex items-center gap-1.5">
                <PlaneLanding size={14} className="shrink-0 text-emerald-600" aria-hidden="true" />
                <span>Flight tracking included</span>
              </li>
              <li className="inline-flex items-center gap-1.5">
                <ShieldCheck size={14} className="shrink-0 text-emerald-600" aria-hidden="true" />
                <span>No hidden fees</span>
              </li>
            </ul>

            {/* 1-Tap Direct Checkout Form */}
            <div className="mt-5">
              <QuoteAccept
                token={token}
                accepted={quote.status === "accepted"}
                amountThb={amountThb}
                stripeEnabled={stripeEnabled}
                isAirportPickup={airportPickup}
                maxPassengers={vehicleInfo?.passengers ?? 10}
                maxLuggage={vehicleInfo?.bags ?? 10}
                initialName={quote.customer_name ?? ""}
                initialEmail={quote.customer_email ?? ""}
                initialPhone={quote.customer_phone ?? ""}
              />
            </div>
          </div>
        </section>

        <p className="mt-4 text-center text-[12px] text-slate-500">
          Secure encrypted checkout. Your driver details and voucher are sent immediately upon
          confirmation.
        </p>
      </div>
    </main>
  );
}
