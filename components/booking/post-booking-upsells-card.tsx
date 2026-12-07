"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Compass,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Wifi,
} from "lucide-react";
import {
  buildReturnTransferHref,
  calculateReturnBundlePricing,
  calculateThaiEsimPricing,
  calculateVipFastTrackPricing,
  RETURN_BUNDLE_DISCOUNT_PCT,
  THAI_ESIM_THB,
  VIP_BUGGY_ADDON_THB,
  VIP_FAST_TRACK_THB,
  type VipAirportCode,
} from "@/lib/addons";

type SavedUpsellOrder = {
  id: string;
  upsellType: "vip_fast_track" | "thai_esim" | "return_bundle";
  quantity: number;
  amountThb: number;
  currency: string;
  status: string;
  createdAt: string;
};

export type PostBookingUpsellsCardProps = {
  reference: string;
  token: string;
  pickup: string;
  dropoff: string;
  passengers: number;
  luggage: number;
  vehicle: string;
  outboundFareThb: number;
  hasReturnTrip: boolean;
  onEngage?: () => void;
};

function inferAirportCode(pickup: string, dropoff: string): VipAirportCode {
  const combined = `${pickup} ${dropoff}`.toLowerCase();
  if (combined.includes("phuket") || combined.includes("hkt")) return "HKT";
  return "BKK";
}

function upsellLabel(type: SavedUpsellOrder["upsellType"]): string {
  switch (type) {
    case "thai_esim":
      return "8-Day 5G Thai eSIM";
    case "vip_fast_track":
      return "VIP Airport Fast-Track";
    case "return_bundle":
      return `${RETURN_BUNDLE_DISCOUNT_PCT}% Off Return Transfer`;
  }
}

export function PostBookingUpsellsCard({
  reference,
  token,
  pickup,
  dropoff,
  passengers,
  luggage,
  vehicle,
  outboundFareThb,
  hasReturnTrip,
  onEngage,
}: PostBookingUpsellsCardProps) {
  const safePassengers = Math.max(1, Math.min(20, Math.floor(passengers || 1)));
  const [esimQty, setEsimQty] = useState<number>(Math.min(safePassengers, 4));
  const [vipPax, setVipPax] = useState<number>(safePassengers);
  const [vipAirport, setVipAirport] = useState<VipAirportCode>(() => inferAirportCode(pickup, dropoff));
  const [includeBuggy, setIncludeBuggy] = useState<boolean>(false);
  const [busyType, setBusyType] = useState<"thai_esim" | "vip_fast_track" | null>(null);
  const [orders, setOrders] = useState<SavedUpsellOrder[]>([]);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    fetch(`/api/bookings/${encodeURIComponent(reference)}/upsells?token=${encodeURIComponent(token)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { orders?: SavedUpsellOrder[] } | null) => {
        if (active && Array.isArray(data?.orders)) {
          setOrders(data.orders);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [reference, token]);

  const esimPricing = calculateThaiEsimPricing(esimQty);
  const vipPricing = calculateVipFastTrackPricing({
    passengers: vipPax,
    airport: vipAirport,
    includeBuggy: vipAirport === "BKK" && includeBuggy,
  });
  const returnPricing = calculateReturnBundlePricing(outboundFareThb);
  const returnHref = buildReturnTransferHref({
    pickup,
    dropoff,
    passengers: safePassengers,
    luggage,
    vehicle,
    reference,
  });

  async function submitUpsell(
    payload:
      | { upsellType: "thai_esim"; quantity: number }
      | { upsellType: "vip_fast_track"; quantity: number; airport: VipAirportCode; includeBuggy: boolean },
  ) {
    onEngage?.();
    setBusyType(payload.upsellType);
    setFeedback(null);
    try {
      const response = await fetch(`/api/bookings/${encodeURIComponent(reference)}/upsells`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, token }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        order?: SavedUpsellOrder;
        error?: string;
      };
      if (!response.ok || !data.order) {
        setFeedback({
          kind: "error",
          text: data.error ?? "Could not add this upgrade right now. Please try again.",
        });
        return;
      }
      setOrders((prev) => [data.order!, ...prev]);
      setFeedback({
        kind: "ok",
        text:
          payload.upsellType === "thai_esim"
            ? `Added ${data.order.quantity}× 5G Thai eSIM (฿${data.order.amountThb.toLocaleString()}). Our team will send your QR activation link to your booking email.`
            : `Added VIP Fast-Track for ${data.order.quantity} passenger${data.order.quantity === 1 ? "" : "s"} at ${vipAirport} (฿${data.order.amountThb.toLocaleString()}). Our concierge will confirm your gate escort details shortly.`,
      });
    } catch {
      setFeedback({
        kind: "error",
        text: "Connection interrupted while saving your add-on. Please try again.",
      });
    } finally {
      setBusyType(null);
    }
  }

  return (
    <section
      aria-label="Upgrade your Thailand arrival"
      className="no-print mt-8 overflow-hidden rounded-[26px] border border-orange-200/80 bg-gradient-to-b from-brand-wash/80 via-white to-white p-6 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-[11px] font-black uppercase tracking-[.15em] text-brand-deep">
            <Sparkles size={13} aria-hidden="true" />
            Complete Your Thailand Trip
          </p>
          <h2 className="mt-2.5 text-[22px] font-black leading-tight tracking-[-.025em] text-plum sm:text-[25px]">
            Popular one-tap arrival upgrades
          </h2>
          <p className="mt-1 text-[14px] leading-6 text-slate-600">
            Attach high-priority airport extras to booking <strong>{reference}</strong> with fixed Thailand pricing.
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`mt-4 flex items-start gap-2.5 rounded-2xl p-4 text-[13.5px] font-semibold ${
            feedback.kind === "ok"
              ? "border border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {feedback.kind === "ok" && <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-700" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="mt-5 grid gap-4 md:grid-cols-3">
        {/* 1. Thai 5G eSIM */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_2px_10px_rgba(33,23,38,.04)]">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-deep">
                <Wifi size={20} aria-hidden="true" />
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-black text-emerald-800">
                Instant QR
              </span>
            </div>
            <h3 className="mt-3.5 text-[17px] font-black text-plum">8-Day Unlimited 5G Thai eSIM</h3>
            <p className="mt-1 text-[13px] leading-5 text-slate-600">
              Land connected on AIS/True 5G before clearing immigration — zero SIM-counter queues.
            </p>
            <p className="mt-3 text-[22px] font-black text-plum">
              ฿{esimPricing.totalThb.toLocaleString()}
              <span className="ml-1.5 text-[12px] font-semibold text-slate-500">
                (฿{THAI_ESIM_THB} × {esimQty})
              </span>
            </p>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
              <span className="text-[12.5px] font-bold text-slate-700">eSIM count</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Decrease eSIM quantity"
                  onClick={() => {
                    onEngage?.();
                    setEsimQty((q) => Math.max(1, q - 1));
                  }}
                  className="grid size-8 place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand"
                >
                  <Minus size={14} />
                </button>
                <span className="w-5 text-center text-[14px] font-black text-plum">{esimQty}</span>
                <button
                  type="button"
                  aria-label="Increase eSIM quantity"
                  onClick={() => {
                    onEngage?.();
                    setEsimQty((q) => Math.min(10, q + 1));
                  }}
                  className="grid size-8 place-items-center rounded-full border border-slate-300 bg-white text-plum transition hover:border-brand"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={busyType !== null}
            onClick={() => void submitUpsell({ upsellType: "thai_esim", quantity: esimQty })}
            className="mt-4 inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-brand px-4 py-2.5 text-[13.5px] font-black text-ink transition hover:bg-brand-hover disabled:opacity-50"
          >
            {busyType === "thai_esim" ? "Adding eSIM…" : `Add Thai eSIM · ฿${esimPricing.totalThb.toLocaleString()}`}
          </button>
        </article>

        {/* 2. VIP Immigration Fast-Track */}
        <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_2px_10px_rgba(33,23,38,.04)]">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="grid size-10 place-items-center rounded-xl bg-navy text-brand-soft">
                <ShieldCheck size={20} aria-hidden="true" />
              </span>
              <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-black text-brand-deep">
                BKK &amp; HKT
              </span>
            </div>
            <h3 className="mt-3.5 text-[17px] font-black text-plum">VIP Immigration Fast-Track</h3>
            <p className="mt-1 text-[13px] leading-5 text-slate-600">
              Skip 60-min airport queues with a private hostess escort from gate straight to your driver.
            </p>
            <p className="mt-3 text-[22px] font-black text-plum">
              ฿{vipPricing.totalThb.toLocaleString()}
              <span className="ml-1.5 text-[12px] font-semibold text-slate-500">
                (฿{VIP_FAST_TRACK_THB.toLocaleString()}/pax)
              </span>
            </p>

            <div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3 text-[12.5px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-700">Airport</span>
                <div className="flex gap-1.5">
                  {(["BKK", "HKT"] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        onEngage?.();
                        setVipAirport(code);
                        if (code === "HKT") setIncludeBuggy(false);
                      }}
                      className={`rounded-lg px-2.5 py-1 font-black transition ${
                        vipAirport === code
                          ? "bg-plum text-white"
                          : "border border-slate-200 bg-white text-slate-600 hover:border-plum"
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700">Passengers</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease VIP passengers"
                    onClick={() => {
                      onEngage?.();
                      setVipPax((p) => Math.max(1, p - 1));
                    }}
                    className="grid size-7 place-items-center rounded-full border border-slate-300 bg-white text-plum"
                  >
                    <Minus size={13} />
                  </button>
                  <span className="w-4 text-center font-black text-plum">{vipPax}</span>
                  <button
                    type="button"
                    aria-label="Increase VIP passengers"
                    onClick={() => {
                      onEngage?.();
                      setVipPax((p) => Math.min(20, p + 1));
                    }}
                    className="grid size-7 place-items-center rounded-full border border-slate-300 bg-white text-plum"
                  >
                    <Plus size={13} />
                  </button>
                </div>
              </div>
              {vipAirport === "BKK" && (
                <label className="flex cursor-pointer items-center gap-2 pt-1 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={includeBuggy}
                    onChange={(e) => {
                      onEngage?.();
                      setIncludeBuggy(e.target.checked);
                    }}
                    className="size-4 accent-[#ff8a05]"
                  />
                  <span>Add BKK electric buggy (+฿{VIP_BUGGY_ADDON_THB.toLocaleString()})</span>
                </label>
              )}
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <button
              type="button"
              disabled={busyType !== null}
              onClick={() =>
                void submitUpsell({
                  upsellType: "vip_fast_track",
                  quantity: vipPax,
                  airport: vipAirport,
                  includeBuggy: vipAirport === "BKK" && includeBuggy,
                })
              }
              className="inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-plum px-4 py-2.5 text-[13.5px] font-black text-white transition hover:bg-navy disabled:opacity-50"
            >
              {busyType === "vip_fast_track"
                ? "Adding Fast-Track…"
                : `Add VIP Fast-Track · ฿${vipPricing.totalThb.toLocaleString()}`}
            </button>
            <Link
              href="/airport-vip-fast-track"
              onClick={() => onEngage?.()}
              className="block text-center text-[12px] font-bold text-brand-deep underline-offset-4 hover:underline"
            >
              See BKK &amp; HKT VIP details
            </Link>
          </div>
        </article>

        {/* 3. Return Transfer 10% Savings (or En-Route Stops if return already booked) */}
        {!hasReturnTrip ? (
          <article className="flex flex-col justify-between rounded-2xl border-2 border-brand/50 bg-brand-wash/60 p-5 shadow-[0_2px_10px_rgba(255,138,5,.10)]">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="grid size-10 place-items-center rounded-xl bg-brand text-ink">
                  <ArrowLeftRight size={20} aria-hidden="true" />
                </span>
                <span className="rounded-full bg-brand px-2.5 py-1 text-[11px] font-black text-ink">
                  Save {RETURN_BUNDLE_DISCOUNT_PCT}%
                </span>
              </div>
              <h3 className="mt-3.5 text-[17px] font-black text-plum">
                Save {RETURN_BUNDLE_DISCOUNT_PCT}% on your Return Transfer
              </h3>
              <p className="mt-1 text-[13px] leading-5 text-slate-700">
                Lock in your airport return leg with your route already pre-filled in reverse:
              </p>
              <div className="mt-3 rounded-xl border border-orange-200/80 bg-white p-3 text-[12.5px]">
                <p className="font-black text-plum line-clamp-1">{dropoff}</p>
                <p className="my-0.5 text-[11px] font-bold uppercase tracking-wider text-brand-deep">→ Return to</p>
                <p className="font-black text-plum line-clamp-1">{pickup}</p>
              </div>
              {returnPricing.baseFareThb > 0 && (
                <p className="mt-3 text-[13px] font-bold text-emerald-800">
                  Estimated return fare: ฿{returnPricing.finalFareThb.toLocaleString()}{" "}
                  <span className="text-slate-500 line-through">฿{returnPricing.baseFareThb.toLocaleString()}</span>{" "}
                  (save ฿{returnPricing.discountThb.toLocaleString()})
                </p>
              )}
            </div>

            <Link
              href={returnHref}
              onClick={() => onEngage?.()}
              className="mt-4 inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full bg-brand px-4 py-2.5 text-center text-[13.5px] font-black text-ink transition hover:bg-brand-hover"
            >
              Book Return Transfer ({RETURN_BUNDLE_DISCOUNT_PCT}% Off)
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </article>
        ) : (
          <article className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_2px_10px_rgba(33,23,38,.04)]">
            <div>
              <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-deep">
                <Compass size={20} aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-[17px] font-black text-plum">Explore En-Route Sightseeing Stops</h3>
              <p className="mt-1 text-[13px] leading-5 text-slate-600">
                Turn your Thailand transfer into a private day trip with Maeklong Railway Market, Sanctuary of Truth,
                or Ayutthaya ruins — your driver waits with your bags.
              </p>
            </div>
            <Link
              href="/stops"
              onClick={() => onEngage?.()}
              className="mt-4 inline-flex min-h-tap w-full items-center justify-center gap-2 rounded-full border border-slate-300 bg-slate-50 px-4 py-2.5 text-[13.5px] font-black text-plum transition hover:border-brand hover:bg-brand-wash"
            >
              Browse sightseeing stops
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </article>
        )}
      </div>

      {orders.length > 0 && (
        <div className="mt-5 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4">
          <p className="text-[12px] font-black uppercase tracking-[.14em] text-emerald-900">
            Upgrades attached to {reference}
          </p>
          <ul className="mt-2 space-y-1.5 text-[13.5px] font-semibold text-emerald-950">
            {orders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {upsellLabel(order.upsellType)} × {order.quantity}
                </span>
                <span className="font-black">
                  ฿{order.amountThb.toLocaleString()} · <span className="capitalize">{order.status}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
