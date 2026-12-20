"use client";

import { RouteStopsDetails } from "@/components/route-stops-details";
import { PostBookingUpsellsCard } from "@/components/booking/post-booking-upsells-card";
import {
  BankTransferPanel,
  detectPreferredBankRail,
  type BankTransferRail,
  type CustomerSlipItem,
} from "@/components/booking/bank-transfer-panel";
import { saveBookingSignInPrefill, splitFullName } from "@/lib/sign-in-handoff";
import { PurchasedCancellationPolicy } from "@/components/home/purchased-cancellation-policy";
import type { CancellationOption } from "@/lib/cancellation-options";
import { confirmationPaymentLabel } from "@/lib/confirmation-payment";
import { finishBookingFunnel } from "@/lib/booking-funnel-client";
import { isCommittedStatus } from "@/lib/booking-status";
import {
  buildWhatsAppCheckoutUrl,
  extractRouteStopNames,
} from "@/lib/whatsapp-checkout";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock3,
  Download,
  ExternalLink,
  Mail,
  MessageCircle,
  Navigation,
  RotateCw,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { WaydidiLogo } from "@/components/waydidi-logo";
import { PARTIAL_REFUND_HOURS } from "@/lib/refund-policy";

type Booking = {
  routeStopsJson?: string | null;
  cancellationPolicy?: {option:CancellationOption;purchased:boolean;tiers:{minHours:number}[]} | null;
  reference: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  pickupTime: string;
  returnPickup: string | null;
  returnDropoff: string | null;
  returnDate: string | null;
  returnTime: string | null;
  outboundTotal: number | null;
  returnTotal: number | null;
  passengers: number;
  luggage: number;
  vehicle: string;
  total: number;
  status: string;
  emailStatus: string;
  paymentMethod: string;
  checkoutSessionId: string | null;
  paymentStatus: string;
  paymentFailureMessage: string | null;
  flightNumber: string | null;
  pickupSign: string | null;
  pickupInstructions: string | null;
  childSeats: number;
  oversizedLuggage: boolean;
  specialRequests: string | null;
  serviceType: string;
  bookedHours: number | null;
  hourlyPolicy?: { unlimitedKilometres: boolean; tollsIncluded: boolean; overtimeGraceMinutes: number } | null;
  includedDistanceMeters: number | null;
  extraHourRate: number | null;
  extraDistanceRate: number | null;
};

export default function ConfirmationClient({
  reference,
  token,
  sessionId,
}: {
  reference: string;
  token: string;
  sessionId: string;
}) {
  const [booking, setBooking] = useState<Booking | null>(null);
  useEffect(() => {
    if (booking && isCommittedStatus(booking.status)) void finishBookingFunnel(reference).catch(() => undefined);
  }, [booking, reference]);
  const [failed, setFailed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [busy, setBusy] = useState<"email" | null>(null);
  const [message, setMessage] = useState("");
  const [upsellEngaged, setUpsellEngaged] = useState(false);
  const [selectedRail, setSelectedRail] = useState<BankTransferRail>("wise");
  const [railInitialized, setRailInitialized] = useState(false);
  const [slipRetry, setSlipRetry] = useState(false);
  const [slipUploaded, setSlipUploaded] = useState(false);
  const [whatsappHandoffParam, setWhatsappHandoffParam] = useState(false);
  const [showFallbackBankPanel, setShowFallbackBankPanel] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("slip_retry") === "1") {
      setSlipRetry(true);
      setShowFallbackBankPanel(true);
    }
    if (params.get("slip_uploaded") === "1") setSlipUploaded(true);
    if (params.get("whatsapp") === "1") setWhatsappHandoffParam(true);
  }, []);

  useEffect(() => {
    if (!booking || railInitialized) return;
    setSelectedRail(detectPreferredBankRail(booking.specialRequests));
    setRailInitialized(true);
  }, [booking, railInitialized]);

  const load = useCallback(
    async function loadBooking(attempt = 1) {
      setFailed(false);
      setTimedOut(false);
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15_000);
      try {
        let response = await fetch(
          `/api/bookings/${encodeURIComponent(reference)}?token=${encodeURIComponent(token)}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!response.ok) throw new Error("Booking unavailable");
        let result = (await response.json()) as Booking;
        setBooking(result);
        if (result.status === "pending_payment" && result.paymentMethod !== "cash") {
          await fetch(`/api/bookings/${encodeURIComponent(reference)}/verify`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({ token, sessionId }),
          });
          response = await fetch(
            `/api/bookings/${encodeURIComponent(reference)}?token=${encodeURIComponent(token)}`,
            { cache: "no-store", signal: controller.signal },
          );
          if (response.ok) {
            result = (await response.json()) as Booking;
            setBooking(result);
          }
        }
        if (result.status === "pending_payment") {
          if (attempt < 30) window.setTimeout(() => loadBooking(attempt + 1), 2000);
          else setTimedOut(true);
        } else {
          sessionStorage.removeItem("waydidi-booking-recovery-v1");
        }
      } catch {
        setFailed(true);
      } finally {
        window.clearTimeout(timeout);
      }
    },
    [reference, token, sessionId],
  );

  useEffect(() => {
    load();
  }, [load]);

  const handleSlipChange = useCallback(
    (slips: CustomerSlipItem[]) => {
      if (slips.some((s) => s.status !== "rejected")) {
        setSlipUploaded(true);
        setSlipRetry(false);
      }
      if (slips.some((s) => s.status === "approved")) void load();
    },
    [load],
  );

  const retryEmail = async () => {
    setBusy("email");
    setMessage("");
    try {
      const response = await fetch(
        `/api/bookings/${encodeURIComponent(reference)}/email`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        },
      );
      const result = (await response.json()) as {
        emailStatus?: string;
        error?: string;
      };
      setMessage(
        response.ok
          ? "Confirmation email sent."
          : (result.error ?? "Email could not be sent. Please try again."),
      );
      if (response.ok) load();
    } catch {
      setMessage("Your connection was interrupted. Please try sending the email again.");
    } finally {
      setBusy(null);
    }
  };

  if (failed)
    return (
      <main className="grid min-h-screen place-items-center bg-white p-6">
        <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center">
          <h1 className="text-2xl font-black">Confirmation link unavailable</h1>
          <p className="mt-3 text-slate-600">
            Check the link in your booking confirmation email or contact Waydidi support.
          </p>
          <button
            onClick={() => load()}
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-brand px-6 font-bold text-white"
          >
            <RotateCw size={18} /> Try again
          </button>
        </div>
      </main>
    );
  if (!booking || !["confirmed", "completed", "cancelled", "no_show"].includes(booking.status))
    return (
      <main className="grid min-h-screen place-items-center bg-white p-6 text-plum">
        <div className="max-w-md text-center">
          {booking?.paymentStatus === "failed" || booking?.paymentStatus === "expired" ? <XCircle className="mx-auto text-red-600" size={42} /> : <Clock3 className="mx-auto animate-pulse text-brand-text" size={42} />}
          <h1 className="mt-5 text-3xl font-black">{booking?.paymentStatus === "refunded" ? "Payment refunded · booking unconfirmed" : booking?.paymentStatus === "disputed" ? "Payment under review" : booking?.paymentStatus === "failed" ? "Your payment was not completed" : booking?.paymentStatus === "expired" || booking?.status === "expired" ? "Your payment session expired" : "Confirming your payment…"}</h1>
          <p className="mt-3 text-slate-500">
            {["refunded","disputed"].includes(booking?.paymentStatus ?? "") ? "Please contact Waydidi operations to review this booking. A ride confirmation has not been issued." : booking?.paymentStatus === "failed" ? (booking.paymentFailureMessage ?? "No confirmed charge was found. Your journey details remain saved.") : booking?.paymentStatus === "expired" ? "Your journey details are still saved. Return to your booking to restart secure payment." : "Payment confirmation can take a few moments. You can safely close this page—we’ll continue checking."}
          </p>
          {(booking?.paymentStatus === "failed" || booking?.paymentStatus === "expired") && <Link href={booking?.paymentStatus === "failed" && booking.checkoutSessionId ? `/pay/${reference}?token=${encodeURIComponent(token)}&session_id=${encodeURIComponent(booking.checkoutSessionId)}` : "/?recover=payment"} className="mt-6 inline-flex h-12 items-center rounded-full bg-brand px-6 font-bold text-white">Return to booking</Link>}
          {timedOut && (
            <>
              <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
                Confirmation is taking longer than expected. Your payment is not
                lost.
              </p>
              <button
                onClick={() => load()}
                className="mt-5 inline-flex h-12 items-center gap-2 rounded-full bg-brand px-6 font-bold text-white"
              >
                <RotateCw size={18} /> Check payment again
              </button>
            </>
          )}
        </div>
      </main>
    );

  const fields = [
    [
      "Service",
      booking.serviceType === "hourly"
        ? `${booking.bookedHours}-hour private driver`
        : "Private transfer",
    ],
    ["Passenger", booking.customerName],
    ["Email", booking.customerEmail],
    ["Phone / WhatsApp", booking.customerPhone],
    ["Pickup", booking.pickup],
    ["Drop-off", booking.dropoff],
    ["Date & time", `${booking.pickupDate} at ${booking.pickupTime}`],
    ["Return pickup", booking.returnPickup],
    ["Return drop-off", booking.returnDropoff],
    ["Return date & time", booking.returnDate && booking.returnTime ? `${booking.returnDate} at ${booking.returnTime}` : null],
    ["Travelers", `${booking.passengers} passengers · ${booking.luggage} bags`],
    ["Vehicle", booking.vehicle],
    [
      "Included distance",
      booking.hourlyPolicy?.unlimitedKilometres ? "Unlimited within the approved itinerary" : booking.serviceType === "hourly" && booking.includedDistanceMeters
        ? `${booking.includedDistanceMeters / 1000} km`
        : null,
    ],
    [
      "Extra time",
      booking.serviceType === "hourly" && booking.extraHourRate
        ? `฿${booking.extraHourRate.toLocaleString()}/hour${booking.hourlyPolicy ? "; first 15 minutes free, then each started hour" : ""}`
        : null,
    ],
    ["Tolls", booking.hourlyPolicy?.tollsIncluded ? "Included" : null],
    [
      "Extra distance",
      booking.serviceType === "hourly" && booking.extraDistanceRate
        ? `฿${booking.extraDistanceRate}/km`
        : null,
    ],
    [
      "Payment",
      confirmationPaymentLabel(booking.paymentMethod,booking.paymentStatus,booking.total),
    ],
    ["Flight", booking.flightNumber],
    ["Pickup sign", booking.pickupSign],
    ["Child seats", booking.childSeats ? String(booking.childSeats) : null],
    ["Oversized luggage", booking.oversizedLuggage ? "Yes" : null],
    ["Pickup instructions", booking.pickupInstructions],
    ["Special requests", booking.specialRequests],
    ["Outbound fare", booking.returnDate && booking.outboundTotal ? `฿${booking.outboundTotal.toLocaleString()}` : null],
    ["Return fare", booking.returnTotal ? `฿${booking.returnTotal.toLocaleString()}` : null],
    ["Total", `฿${booking.total.toLocaleString()}`],
  ].filter((field): field is [string, string] => Boolean(field[1]));
  const cancelled = booking.status === "cancelled";
  const pickupTime = new Date(
    `${booking.pickupDate}T${booking.pickupTime}:00+07:00`,
  ).getTime();
  const canCancel =
    booking.status === "confirmed" &&
    pickupTime - Date.now() >= PARTIAL_REFUND_HOURS * 3_600_000;
  const isPendingTransfer =
    booking.status === "confirmed" &&
    booking.paymentMethod === "transfer" &&
    booking.paymentStatus !== "paid" &&
    booking.total > 0;
  const isWhatsAppRail = selectedRail === "wise" || selectedRail === "revolut";
  const isPendingWhatsAppRail = isPendingTransfer && isWhatsAppRail;
  const whatsappRailLabel = selectedRail === "revolut" ? "Revolut" : "Wise";
  const whatsappHref = isPendingWhatsAppRail
    ? buildWhatsAppCheckoutUrl({
        reference: booking.reference,
        paymentRail: selectedRail === "revolut" ? "revolut" : "wise",
        serviceType: booking.serviceType,
        bookedHours: booking.bookedHours,
        pickup: booking.pickup,
        dropoff: booking.dropoff,
        pickupDate: booking.pickupDate,
        pickupTime: booking.pickupTime,
        returnPickup: booking.returnPickup,
        returnDropoff: booking.returnDropoff,
        returnDate: booking.returnDate,
        returnTime: booking.returnTime,
        vehicle: booking.vehicle,
        passengers: booking.passengers,
        luggage: booking.luggage,
        flightNumber: booking.flightNumber,
        customerName: booking.customerName,
        customerPhone: booking.customerPhone,
        customerEmail: booking.customerEmail,
        childSeats: booking.childSeats,
        oversizedLuggage: booking.oversizedLuggage,
        pickupSign: booking.pickupSign,
        pickupInstructions: booking.pickupInstructions,
        routeStopNames: extractRouteStopNames(booking.routeStopsJson),
        specialRequests: booking.specialRequests,
        totalThb: booking.total,
      })
    : "";
  const showBankTransferCard =
    booking.status === "confirmed" &&
    booking.paymentMethod === "transfer" &&
    booking.paymentStatus !== "paid";
  const railTabs: { id: BankTransferRail; label: string }[] = [
    { id: "wise", label: "Wise" },
    { id: "revolut", label: "Revolut" },
    { id: "thai_bank", label: "Thai bank" },
  ];

  return (
    <main className="min-h-screen bg-[#f6f7f9] px-4 py-6 sm:px-5 sm:py-10">
      <div className="booking-confirmation mx-auto max-w-[850px] overflow-hidden rounded-[32px] bg-white shadow-xl shadow-orange-950/10">
        <div className="bg-brand p-8 text-white sm:p-11">
          <Link
            href="/"
            className="mb-8 inline-flex text-white"
            aria-label="Waydidi home"
          >
            <WaydidiLogo className="h-[88px] w-auto" />
          </Link>
          <span className="grid size-14 place-items-center rounded-full bg-white/20 text-white">
            {cancelled ? (
              <XCircle size={30} />
            ) : isPendingTransfer ? (
              <Clock3 size={30} />
            ) : (
              <Check size={30} strokeWidth={3} />
            )}
          </span>
          <p className="mt-6 text-sm font-bold uppercase tracking-[.16em] text-white/80">
            {cancelled
              ? "Booking cancelled"
              : booking.paymentStatus === "refunded"
                ? "Payment refunded"
                : booking.paymentStatus === "partially_refunded"
                  ? "Payment partly refunded"
                  : booking.paymentStatus === "disputed"
                    ? "Payment under review"
                    : booking.paymentMethod === "cash" && booking.paymentStatus === "paid"
                      ? "Cash collected"
                      : booking.paymentMethod === "cash" && booking.total > 0
                        ? "Booking confirmed · cash due"
                        : isPendingTransfer
                          ? slipUploaded
                            ? "Booking pending · payment slip received"
                            : isPendingWhatsAppRail
                              ? `Booking pending · ${whatsappRailLabel} via WhatsApp`
                              : "Booking pending · waiting for payment slip"
                          : booking.paymentStatus === "paid"
                            ? "Payment received"
                            : "Booking confirmed"}
          </p>
          <h1 className="mt-2 text-4xl font-black tracking-[-.04em]">
            {cancelled
              ? "Your ride was cancelled."
              : booking.status === "completed"
                ? "Your journey is complete."
                : booking.status === "no_show"
                  ? "This journey was recorded as a no-show."
                  : isPendingTransfer
                    ? "Your booking is pending."
                    : "Your ride is booked."}
          </h1>
          {isPendingTransfer && (
            <p className="mt-3 max-w-[60ch] text-[16px] font-semibold leading-6 text-white sm:text-[17px]">
              {slipUploaded
                ? "Please wait for the Waydidi team to confirm your booking."
                : isPendingWhatsAppRail
                  ? `Send your pre-filled booking details on WhatsApp below so our team can share your ${whatsappRailLabel} payment instructions and confirm your ride.`
                  : "Please upload your payment slip picture below so the Waydidi team can confirm your booking."}
            </p>
          )}
          <p className="mt-3 text-white/80">
            Booking reference{" "}
            <strong className="text-white">{booking.reference}</strong>
          </p>
        </div>
        <div className="p-6 sm:p-11">
          {isPendingWhatsAppRail && (
            <section
              aria-labelledby="whatsapp-payment-heading"
              data-whatsapp-handoff-card="true"
              className="no-print mb-8 rounded-3xl border border-emerald-200/90 bg-emerald-50/75 p-5 sm:p-6"
            >
              <div className="flex items-start gap-3.5">
                <span
                  aria-hidden="true"
                  className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#15803D] text-white shadow-xs"
                >
                  <MessageCircle size={22} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2
                    id="whatsapp-payment-heading"
                    className="text-[19px] font-black tracking-[-.02em] text-ink sm:text-[21px]"
                  >
                    {slipUploaded && !slipRetry
                      ? "Payment slip submitted · awaiting confirmation"
                      : `Complete your ${whatsappRailLabel} payment on WhatsApp`}
                  </h2>
                  <p className="mt-1.5 text-[14px] leading-6 text-slate-700">
                    Your booking is pending — send your pre-filled booking details on WhatsApp so our team can share your{" "}
                    <strong className="text-ink">{whatsappRailLabel}</strong> payment instructions and confirm your ride.
                  </p>
                  {whatsappHandoffParam && (
                    <p className="mt-1.5 text-[13px] font-medium text-emerald-900">
                      Didn&apos;t see WhatsApp open automatically? Tap the button below anytime to open your pre-filled message.
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setUpsellEngaged(true)}
                      data-whatsapp-handoff-cta="true"
                      className="inline-flex min-h-[50px] w-full items-center justify-center gap-2.5 rounded-full bg-[#15803D] px-6 text-[15px] font-black text-white shadow-md shadow-emerald-950/15 transition hover:bg-[#166534] sm:w-auto"
                    >
                      <MessageCircle size={19} aria-hidden="true" />
                      Open WhatsApp with booking details
                      <ExternalLink size={16} aria-hidden="true" />
                    </a>
                  </div>
                  <p className="mt-3 text-[12.5px] leading-5 text-slate-600">
                    Pre-filled with booking reference <strong className="text-ink">{booking.reference}</strong>, route, date &amp; time, vehicle, and total fare (<strong className="text-ink">฿{booking.total.toLocaleString()} THB</strong>).
                  </p>
                </div>
              </div>

              <div className="mt-5 border-t border-emerald-200/80 pt-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowFallbackBankPanel((open) => !open);
                    setUpsellEngaged(true);
                  }}
                  aria-expanded={showFallbackBankPanel}
                  className="inline-flex min-h-[40px] items-center gap-1.5 text-[13.5px] font-bold text-slate-700 transition hover:text-ink"
                >
                  {showFallbackBankPanel
                    ? "Hide bank details & payment slip upload"
                    : "View bank details or upload a payment slip instead"}
                  {showFallbackBankPanel ? (
                    <ChevronUp size={16} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={16} aria-hidden="true" />
                  )}
                </button>

                {showFallbackBankPanel && (
                  <div className="mt-3">
                    {slipRetry && (
                      <div
                        role="status"
                        className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] font-semibold text-amber-950"
                      >
                        <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
                        <span>
                          Your booking is pending, and your payment picture could not be uploaded just now. Please upload it below so the Waydidi team can verify your transfer and confirm your booking.
                        </span>
                      </div>
                    )}
                    <BankTransferPanel
                      rail={selectedRail}
                      mode="confirmation"
                      reference={booking.reference}
                      token={token}
                      amountThb={booking.total}
                      onEngage={() => setUpsellEngaged(true)}
                      onSlipChange={handleSlipChange}
                    />
                  </div>
                )}
              </div>
            </section>
          )}
          {showBankTransferCard && !isPendingWhatsAppRail && (
            <section
              aria-labelledby="bank-transfer-heading"
              className="no-print mb-8 rounded-3xl border border-orange-200/90 bg-brand-wash/45 p-4 sm:p-6"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 id="bank-transfer-heading" className="text-[19px] font-black tracking-[-.02em] text-ink sm:text-[21px]">
                    {slipUploaded && !slipRetry
                      ? "Payment slip submitted · awaiting confirmation"
                      : "Complete your bank transfer"}
                  </h2>
                  <p className="mt-1 text-[13.5px] leading-5 text-slate-600">
                    {slipUploaded && !slipRetry ? (
                      <>
                        Please wait for the Waydidi team to verify your payment for booking reference{" "}
                        <strong className="text-ink">{booking.reference}</strong>. You can review bank details or upload another picture below if needed.
                      </>
                    ) : (
                      <>
                        Include booking reference <strong className="text-ink">{booking.reference}</strong> and upload your transfer picture below.
                      </>
                    )}
                  </p>
                </div>
                <div
                  role="tablist"
                  aria-label="Bank transfer method"
                  className="inline-flex shrink-0 items-center gap-1 rounded-2xl border border-[#E6E4DF] bg-white p-1"
                >
                  {railTabs.map((tab) => {
                    const active = selectedRail === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setSelectedRail(tab.id);
                          setUpsellEngaged(true);
                        }}
                        className={`min-h-[44px] rounded-xl px-3.5 text-[13.5px] font-bold transition ${
                          active
                            ? "bg-brand text-white shadow-xs"
                            : "text-slate-600 hover:bg-slate-50 hover:text-ink"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {slipRetry && (
                <div
                  role="status"
                  className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] font-semibold text-amber-950"
                >
                  <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
                  <span>
                    Your booking is pending, and your payment picture could not be uploaded just now. Please upload it below so the Waydidi team can verify your transfer and confirm your booking.
                  </span>
                </div>
              )}

              <BankTransferPanel
                rail={selectedRail}
                mode="confirmation"
                reference={booking.reference}
                token={token}
                amountThb={booking.total}
                onEngage={() => setUpsellEngaged(true)}
                onSlipChange={handleSlipChange}
              />
            </section>
          )}
          <div className="grid gap-8 sm:grid-cols-2">
            {fields.map(([label, value]) => (
              <div key={label}>
                <p className="text-xs font-bold uppercase tracking-[.14em] text-slate-400">
                  {label}
                </p>
                <p className="mt-2 font-bold">{value}</p>
              </div>
            ))}
          </div>
          {message && (
            <p className="mt-8 rounded-xl bg-slate-100 p-4 text-sm font-semibold">
              {message}
            </p>
          )}
          <div className="no-print mt-8 flex flex-wrap gap-3">
            {!cancelled && (
              <a
                href={`/trip/${encodeURIComponent(reference)}?token=${encodeURIComponent(token)}`}
                className="flex h-13 items-center gap-2 rounded-full bg-plum px-7 font-bold text-white"
              >
                <Navigation size={19} /> Track your trip
              </a>
            )}
            {!cancelled && (
              <a
                href={`/api/bookings/${encodeURIComponent(reference)}/pdf?token=${encodeURIComponent(token)}`}
                className="flex h-13 items-center gap-2 rounded-full bg-brand px-7 font-bold text-white"
              >
                <Download size={19} /> Download PDF
              </a>
            )}
            {!cancelled && booking.emailStatus !== "sent" && (
              <button
                onClick={retryEmail}
                disabled={busy !== null}
                className="flex h-13 items-center gap-2 rounded-full border border-slate-200 px-6 font-bold disabled:opacity-50"
              >
                <Mail size={18} />{" "}
                {busy === "email" ? "Sending…" : "Retry email"}
              </button>
            )}
            {canCancel && (
              <Link
                href="/booking/manage"
                className="flex h-13 items-center rounded-full border border-red-200 px-6 font-bold text-red-700"
              >
                Manage booking
              </Link>
            )}
          </div>
          <RouteStopsDetails routeStopsJson={booking.routeStopsJson} />
          {booking.cancellationPolicy?.purchased && <PurchasedCancellationPolicy option={booking.cancellationPolicy.option} hours={booking.cancellationPolicy.tiers[0].minHours}/>}
          {booking.status === "confirmed" && (
            <PostBookingUpsellsCard
              reference={booking.reference}
              token={token}
              pickup={booking.pickup}
              dropoff={booking.dropoff}
              passengers={booking.passengers}
              luggage={booking.luggage}
              vehicle={booking.vehicle}
              outboundFareThb={booking.outboundTotal ?? booking.total}
              hasReturnTrip={Boolean(booking.returnDate)}
              onEngage={() => setUpsellEngaged(true)}
            />
          )}
          {!cancelled && (
            <AccountPrompt
              email={booking.customerEmail}
              customerName={booking.customerName}
              customerPhone={booking.customerPhone}
              reference={booking.reference}
              autoRedirect={booking.status === "confirmed" && !upsellEngaged && !showBankTransferCard}
            />
          )}
        </div>
      </div>
    </main>
  );
}

// Automatically redirects customers to their account after 10 seconds on a successful booking.
// Guests are handed straight into sign-in / registration with their booking details pre-filled.
function AccountPrompt({
  email,
  customerName,
  customerPhone,
  reference,
  autoRedirect,
}: {
  email: string;
  customerName: string;
  customerPhone: string;
  reference: string;
  autoRedirect: boolean;
}) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(10);
  const [userPaused, setUserPaused] = useState(false);
  const autoPaused = userPaused || !autoRedirect;
  const redirectedRef = useRef(false);

  useEffect(() => {
    let active = true;
    fetch("/api/account/session", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { signedIn: false }))
      .then((data: { signedIn?: boolean }) => {
        if (active) setSignedIn(Boolean(data.signedIn));
      })
      .catch(() => {
        if (active) setSignedIn(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const tripPath = `/account/trips/${encodeURIComponent(reference)}`;
  const targetUrl = signedIn ? tripPath : `/account/sign-in?next=${encodeURIComponent(tripPath)}`;

  const prepareAndGo = useCallback(() => {
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    if (!signedIn) {
      const { name, surname } = splitFullName(customerName);
      saveBookingSignInPrefill({ email, name, surname, phone: customerPhone, reference });
    }
    window.location.assign(targetUrl);
  }, [signedIn, customerName, email, customerPhone, reference, targetUrl]);

  useEffect(() => {
    if (signedIn === null || autoPaused) return;
    if (secondsLeft <= 0) {
      prepareAndGo();
      return;
    }
    const timer = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [signedIn, autoPaused, secondsLeft, prepareAndGo]);

  if (signedIn === null) return null;

  return (
    <div
      className="no-print mt-8 overflow-hidden rounded-3xl border border-orange-200 bg-brand-wash/70 p-6 text-ink"
      aria-live="polite"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[17px] font-black">
            {signedIn ? "This trip is in your account." : "Keep all your trips in one place."}
          </p>
          <p className="mt-1 text-sm text-slate-700">
            {autoPaused
              ? signedIn
                ? "Track your driver, change the date or download receipts any time."
                : "Sign in or register with your pre-filled booking details. No password needed."
              : signedIn
                ? `Redirecting to your account in ${secondsLeft} second${secondsLeft === 1 ? "" : "s"}…`
                : `Redirecting to sign in or create your account in ${secondsLeft} second${secondsLeft === 1 ? "" : "s"}… Your booking details will be pre-filled for you.`}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={prepareAndGo}
            className="min-h-tap rounded-full bg-brand px-6 py-2.5 text-center text-sm font-black text-ink transition hover:bg-brand-hover"
          >
            {signedIn ? "Go to my account now" : "Continue to sign in / register"}
          </button>
          {!autoPaused && (
            <button
              type="button"
              onClick={() => setUserPaused(true)}
              className="min-h-tap rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Stay on this page
            </button>
          )}
        </div>
      </div>
      {!autoPaused && (
        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-orange-200/70" aria-hidden="true">
          <div
            className="h-full rounded-full bg-brand transition-all duration-1000 ease-linear"
            style={{ width: `${((10 - secondsLeft) / 10) * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}
