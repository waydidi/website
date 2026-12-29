"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CarFront,
  CheckCircle2,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Star,
} from "lucide-react";
import { WaydidiLogo } from "@/components/waydidi-logo";
import { CLIENT_VEHICLE_CAPACITY, type ClientVehicleId } from "@/lib/vehicle-catalog";

export const LIFF_SDK_URL = "https://static.line-scdn.net/liff/edge/2/sdk.js";

export type LiffSdk = {
  init: (config: { liffId: string }) => Promise<void>;
  isLoggedIn: () => boolean;
  login: (config?: { redirectUri?: string }) => void;
  getIDToken: () => string | null;
  isInClient?: () => boolean;
  closeWindow?: () => void;
};

export type BoundDriverProfile = {
  id: string;
  fullName: string;
  vehicleType: string;
  baseLocation: string;
  driverScore?: number | null;
};

export type BindLineSuccessData = {
  bound: boolean;
  alreadyBound: boolean;
  driver: BoundDriverProfile;
};

export type BindLineErrorCode =
  | "DRIVER_NOT_FOUND"
  | "INVALID_PHONE"
  | "EXPIRED_ID_TOKEN"
  | "LINE_ALREADY_BOUND"
  | "DRIVER_ALREADY_BOUND"
  | "RATE_LIMITED"
  | "LINE_LIFF_NOT_CONFIGURED";

export const BIND_LINE_ERROR_MESSAGES: Record<
  BindLineErrorCode,
  { th: string; en: string }
> = {
  DRIVER_NOT_FOUND: {
    th: "ไม่พบเบอร์โทรศัพท์นี้ในระบบคนขับ Waydidi ที่ใช้งานอยู่ กรุณาตรวจสอบเบอร์หรือติดต่อทีมปฏิบัติการ",
    en: "No active Waydidi driver was found for this phone number. Check the number or contact Operations.",
  },
  INVALID_PHONE: {
    th: "รูปแบบเบอร์โทรศัพท์ไทยไม่ถูกต้อง กรุณากรอกเบอร์ 06x, 08x, 09x หรือ +66",
    en: "Please enter a valid Thai mobile number (06x, 08x, 09x, or +66).",
  },
  EXPIRED_ID_TOKEN: {
    th: "เซสชันยืนยันตัวตน LINE หมดอายุ กรุณากดเชื่อมต่อ LINE ใหม่อีกครั้ง",
    en: "Your LINE verification session expired. Tap refresh to sign in with LINE again.",
  },
  LINE_ALREADY_BOUND: {
    th: "บัญชี LINE นี้เชื่อมต่อกับบัญชีคนขับอื่นแล้ว กรุณาติดต่อทีมปฏิบัติการ Waydidi",
    en: "This LINE account is already linked to another driver profile. Please contact Waydidi Operations.",
  },
  DRIVER_ALREADY_BOUND: {
    th: "เบอร์คนขับนี้เชื่อมต่อกับบัญชี LINE อื่นอยู่แล้ว กรุณาติดต่อทีมปฏิบัติการเพื่อปลดล็อก",
    en: "This driver profile is already linked to a different LINE account. Contact Operations to unlink it first.",
  },
  RATE_LIMITED: {
    th: "มีการลองทำรายการหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่อีกครั้ง",
    en: "Too many attempts. Please wait 15 minutes and try again.",
  },
  LINE_LIFF_NOT_CONFIGURED: {
    th: "ระบบเชื่อมต่อ LINE สำหรับคนขับยังไม่พร้อมใช้งาน กรุณาติดต่อทีมปฏิบัติการ",
    en: "LINE driver binding is not configured on the server yet. Please contact Operations.",
  },
};

const VEHICLE_LABELS: Record<string, string> = Object.fromEntries(
  (Object.keys(CLIENT_VEHICLE_CAPACITY) as ClientVehicleId[]).map((id) => [
    id,
    CLIENT_VEHICLE_CAPACITY[id].name,
  ]),
);

export function formatDriverVehicleType(vehicleType: string): string {
  const key = vehicleType.trim().toLowerCase();
  return VEHICLE_LABELS[key] ?? (vehicleType.trim() || "Private Vehicle");
}

export function isValidThaiMobilePhone(raw: string): boolean {
  const compact = raw.replace(/[\s\-().]/g, "");
  return /^(?:0[689]\d{8}|\+?66[689]\d{8})$/.test(compact);
}

export function mapBindLineError(
  code?: string | null,
  fallbackMessage?: string | null,
): { code: string; th: string; en: string } {
  const normalized = (code ?? "").trim().toUpperCase() as BindLineErrorCode;
  if (normalized in BIND_LINE_ERROR_MESSAGES) {
    return { code: normalized, ...BIND_LINE_ERROR_MESSAGES[normalized] };
  }
  return {
    code: normalized || "UNKNOWN_ERROR",
    th: "ไม่สามารถเชื่อมต่อบัญชี LINE ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง",
    en: fallbackMessage?.trim() || "We could not connect your LINE account right now. Please try again.",
  };
}

function loadLiffSdk(): Promise<LiffSdk> {
  const win = window as unknown as { liff?: LiffSdk };
  if (win.liff) return Promise.resolve(win.liff);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${LIFF_SDK_URL}"]`);
    if (existing) {
      existing.addEventListener("load", () =>
        win.liff ? resolve(win.liff) : reject(new Error("LINE SDK did not initialize.")),
      );
      existing.addEventListener("error", () =>
        reject(new Error("LINE SDK could not be loaded.")),
      );
      return;
    }
    const script = document.createElement("script");
    script.src = LIFF_SDK_URL;
    script.async = true;
    script.onload = () =>
      win.liff ? resolve(win.liff) : reject(new Error("LINE SDK did not initialize."));
    script.onerror = () =>
      reject(new Error("LINE SDK could not be reached. Please check your connection."));
    document.head.appendChild(script);
  });
}

type InitPhase =
  | { kind: "initializing" }
  | { kind: "not_configured" }
  | { kind: "outside_line_login" }
  | { kind: "sdk_error"; message: string }
  | { kind: "ready"; idToken: string; inClient: boolean };

export function BindLineClient({ liffId }: { liffId: string }) {
  const resolvedLiffId =
    liffId.trim() ||
    process.env.NEXT_PUBLIC_LINE_DRIVER_LIFF_ID?.trim() ||
    process.env.NEXT_PUBLIC_LIFF_ID?.trim() ||
    "";

  const [phase, setPhase] = useState<InitPhase>(() =>
    resolvedLiffId ? { kind: "initializing" } : { kind: "not_configured" },
  );
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<{ code: string; th: string; en: string } | null>(null);
  const [success, setSuccess] = useState<BindLineSuccessData | null>(null);
  const [closeNotice, setCloseNotice] = useState(false);
  const liffRef = useRef<LiffSdk | null>(null);

  const initializeLiff = useCallback(async () => {
    if (!resolvedLiffId) {
      setPhase({ kind: "not_configured" });
      return;
    }
    setPhase({ kind: "initializing" });
    setFormError(null);
    try {
      const liff = await loadLiffSdk();
      liffRef.current = liff;
      await liff.init({ liffId: resolvedLiffId });
      const inClient = Boolean(liff.isInClient?.());
      if (!liff.isLoggedIn()) {
        if (inClient) {
          liff.login({ redirectUri: window.location.href });
          return;
        }
        setPhase({ kind: "outside_line_login" });
        return;
      }
      const idToken = liff.getIDToken();
      if (!idToken) {
        setPhase({
          kind: "sdk_error",
          message:
            "LINE did not provide an ID token. Please reopen this page from the Waydidi LINE Official Account.",
        });
        return;
      }
      setPhase({ kind: "ready", idToken, inClient });
    } catch (error) {
      setPhase({
        kind: "sdk_error",
        message:
          error instanceof Error
            ? error.message
            : "Could not initialize LINE LIFF. Please reopen inside LINE.",
      });
    }
  }, [resolvedLiffId]);

  useEffect(() => {
    if (!resolvedLiffId) return;
    const timer = window.setTimeout(() => {
      void initializeLiff();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initializeLiff, resolvedLiffId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || phase.kind !== "ready") return;

    const trimmedPhone = phone.trim();
    if (!isValidThaiMobilePhone(trimmedPhone)) {
      setFormError(mapBindLineError("INVALID_PHONE"));
      return;
    }

    setSubmitting(true);
    setFormError(null);

    try {
      const response = await fetch("/api/v1/drivers/bind-line", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idToken: phase.idToken,
          phone: trimmedPhone,
        }),
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            ok?: boolean;
            data?: BindLineSuccessData;
            error?: { code?: string; message?: string } | string;
            code?: string;
          }
        | null;

      if (!response.ok || !payload?.ok || !payload.data?.driver) {
        const errCode =
          typeof payload?.error === "object" && payload.error
            ? payload.error.code
            : payload?.code ?? (typeof payload?.error === "string" ? payload.error : undefined);
        const errMessage =
          typeof payload?.error === "object" && payload.error
            ? payload.error.message
            : typeof payload?.error === "string"
              ? payload.error
              : undefined;
        setFormError(mapBindLineError(errCode, errMessage));
        return;
      }

      setSuccess(payload.data);
    } catch {
      setFormError(
        mapBindLineError(
          undefined,
          "Network error while connecting your LINE account. Check your connection and try again.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleLineLogin() {
    if (liffRef.current) {
      liffRef.current.login({ redirectUri: window.location.href });
    } else {
      void initializeLiff();
    }
  }

  function handleCloseWindow() {
    const liff = liffRef.current;
    if (liff?.isInClient?.() && typeof liff.closeWindow === "function") {
      liff.closeWindow();
      return;
    }
    setCloseNotice(true);
  }

  return (
    <div className="flex min-h-[100svh] flex-col bg-[#FFF8F0] text-ink">
      {/* Minimal branded driver header — zero marketing clutter */}
      <header className="bg-brand px-5 py-4 text-white shadow-xs">
        <div className="mx-auto flex w-full max-w-md items-center justify-between">
          <WaydidiLogo className="h-[34px] w-[90px] text-white" />
          <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold tracking-wide text-white">
            Driver LINE Connect
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-7 sm:px-5">
        {success ? (
          <section
            aria-live="polite"
            className="rounded-3xl border border-emerald-200 bg-white p-6 shadow-sm"
          >
            <div className="flex flex-col items-center text-center">
              <div className="grid size-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                <CheckCircle2 size={32} aria-hidden="true" />
              </div>
              <span className="mt-4 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                {success.alreadyBound
                  ? "เชื่อมต่อไว้แล้ว · Already Connected"
                  : "เชื่อมต่อสำเร็จ · Driver Connected"}
              </span>
              <h1 className="mt-3 font-home text-2xl font-bold tracking-[-.02em] text-ink">
                เชื่อมต่อบัญชี LINE สำเร็จ
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Your Waydidi driver profile is now linked to LINE for instant trip offers.
              </p>
            </div>

            <dl className="mt-6 space-y-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-4 text-sm">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-500">ชื่อคนขับ · Driver</dt>
                <dd className="text-right font-semibold text-ink">{success.driver.fullName}</dd>
              </div>
              <div className="flex items-start justify-between gap-3 border-t border-slate-200/70 pt-3">
                <dt className="inline-flex items-center gap-1.5 text-slate-500">
                  <CarFront size={15} className="text-brand-deep" aria-hidden="true" />
                  ประเภทรถ · Vehicle
                </dt>
                <dd className="text-right font-semibold text-ink">
                  {formatDriverVehicleType(success.driver.vehicleType)}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 border-t border-slate-200/70 pt-3">
                <dt className="inline-flex items-center gap-1.5 text-slate-500">
                  <MapPin size={15} className="text-brand-deep" aria-hidden="true" />
                  พื้นที่ประจำ · Base
                </dt>
                <dd className="text-right font-semibold text-ink">
                  {success.driver.baseLocation || "Thailand"}
                </dd>
              </div>
              {typeof success.driver.driverScore === "number" && (
                <div className="flex items-start justify-between gap-3 border-t border-slate-200/70 pt-3">
                  <dt className="inline-flex items-center gap-1.5 text-slate-500">
                    <Star size={15} className="text-brand-deep" aria-hidden="true" />
                    คะแนนคนขับ · Score
                  </dt>
                  <dd className="text-right font-semibold tabular-nums text-ink">
                    {success.driver.driverScore.toFixed(1)}
                  </dd>
                </div>
              )}
            </dl>

            <button
              type="button"
              onClick={handleCloseWindow}
              className="mt-6 flex min-h-[52px] w-full cursor-pointer items-center justify-center rounded-full bg-brand px-6 text-base font-bold text-white shadow-sm transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2"
            >
              ปิดและกลับสู่ LINE · Close &amp; Return to LINE
            </button>

            {closeNotice && (
              <p role="status" className="mt-3 text-center text-xs leading-relaxed text-slate-600">
                คุณสามารถปิดหน้าต่างนี้และกลับไปที่แชท LINE ได้เลย
                <br />
                You can close this tab and return to the LINE app.
              </p>
            )}
          </section>
        ) : (
          <section
            aria-live="polite"
            className="rounded-3xl border border-orange-100 bg-white p-6 shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-orange-50 text-brand-deep">
                <ShieldCheck size={24} aria-hidden="true" />
              </div>
              <div>
                <h1 className="font-home text-xl font-bold leading-snug tracking-[-.02em] text-ink">
                  เชื่อมต่อบัญชีคนขับกับ LINE
                </h1>
                <p className="text-xs font-medium text-slate-500">
                  Connect your Waydidi Driver account
                </p>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              ยืนยันเบอร์โทรศัพท์ที่ลงทะเบียนกับ Waydidi เพื่อรับงานและแจ้งเตือนทริปผ่าน LINE โดยตรง
              <span className="mt-1 block text-xs text-slate-500">
                Verify your registered phone number to receive Waydidi trip offers directly in LINE.
              </span>
            </p>

            {phase.kind === "initializing" && (
              <div
                role="status"
                className="mt-6 flex flex-col items-center gap-3 rounded-2xl bg-orange-50/70 px-4 py-8 text-center"
              >
                <Loader2 size={28} className="animate-spin text-brand-deep" aria-hidden="true" />
                <p className="text-sm font-semibold text-ink">
                  กำลังเชื่อมต่อกับ LINE… · Connecting to LINE…
                </p>
              </div>
            )}

            {phase.kind === "not_configured" && (
              <div
                role="alert"
                className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
              >
                <div className="flex items-start gap-2.5">
                  <Smartphone size={18} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">
                      ยังไม่ได้ตั้งค่า LINE Driver LIFF
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-amber-900">
                      LINE Driver LIFF is not configured in this environment yet. Please open this
                      page from the official Waydidi Driver LINE menu or contact Operations.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {phase.kind === "outside_line_login" && (
              <div className="mt-6 space-y-4">
                <div className="rounded-2xl border border-orange-200 bg-orange-50/80 p-4 text-sm text-ink">
                  <div className="flex items-start gap-2.5">
                    <Smartphone size={18} className="mt-0.5 shrink-0 text-brand-deep" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">กรุณาเปิดลิงก์นี้ในแอป LINE</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-700">
                        For the fastest experience, open this link inside the LINE app. Or sign in
                        with your LINE account below to continue.
                      </p>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLineLogin}
                  className="flex min-h-[52px] w-full cursor-pointer items-center justify-center rounded-full bg-[#06C755] px-6 text-base font-bold text-white shadow-sm transition hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06C755] focus-visible:ring-offset-2"
                >
                  เข้าสู่ระบบด้วย LINE · Continue with LINE
                </button>
              </div>
            )}

            {phase.kind === "sdk_error" && (
              <div className="mt-6 space-y-4">
                <div
                  role="alert"
                  className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle size={18} className="mt-0.5 shrink-0 text-red-600" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">ไม่สามารถโหลดข้อมูลจาก LINE ได้</p>
                      <p className="mt-1 text-xs leading-relaxed text-red-800">{phase.message}</p>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void initializeLiff()}
                  className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-5 text-sm font-bold text-ink transition hover:bg-slate-50"
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  ลองใหม่อีกครั้ง · Try again
                </button>
              </div>
            )}

            {phase.kind === "ready" && (
              <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
                {!phase.inClient && (
                  <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                    เปิดผ่านเบราว์เซอร์ภายนอก — สามารถยืนยันเบอร์และเชื่อมต่อ LINE ได้ตามปกติ
                  </p>
                )}

                <div>
                  <label
                    htmlFor="driver-bind-phone"
                    className="block text-sm font-semibold text-ink"
                  >
                    เบอร์โทรศัพท์ที่ลงทะเบียน · Registered phone
                  </label>
                  <div className="mt-2 flex min-h-[52px] items-center gap-2.5 rounded-2xl border-2 border-slate-200 bg-white px-3.5 transition focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
                    <Phone size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
                    <input
                      id="driver-bind-phone"
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                      disabled={submitting}
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      placeholder="081-234-5678"
                      className="min-w-0 flex-1 bg-transparent text-base font-medium tabular-nums text-ink outline-none placeholder:text-slate-400"
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    รองรับ 06x, 08x, 09x หรือ +66… · Thai mobile format (06x, 08x, 09x, or +66)
                  </p>
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs leading-relaxed text-red-900"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle
                        size={16}
                        className="mt-0.5 shrink-0 text-red-600"
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <p className="font-semibold">{formError.th}</p>
                        <p className="text-red-800">{formError.en}</p>
                      </div>
                    </div>
                    {formError.code === "EXPIRED_ID_TOKEN" && (
                      <button
                        type="button"
                        onClick={handleLineLogin}
                        className="mt-2.5 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-bold text-red-800 shadow-xs hover:bg-red-100"
                      >
                        <RefreshCw size={13} aria-hidden="true" />
                        เชื่อมต่อ LINE ใหม่ · Refresh LINE sign-in
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  aria-busy={submitting}
                  className="flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-brand px-5 text-center text-sm font-bold text-white shadow-sm transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={18} className="animate-spin" aria-hidden="true" />
                      <span>กำลังตรวจสอบ… · Verifying…</span>
                    </>
                  ) : (
                    <span>ยืนยันและเชื่อมต่อบัญชี LINE / Verify &amp; Connect LINE</span>
                  )}
                </button>
              </form>
            )}
          </section>
        )}

        <p className="mt-6 text-center text-xs text-slate-500">
          Waydidi Driver Operations · Secure LINE LIFF verification
        </p>
      </main>
    </div>
  );
}
