"use client";

import {
  Building2,
  CheckCircle2,
  KeyRound,
  Lock,
  Store,
  X,
} from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import { useEffect, useState } from "react";
import { PayoutProfileCard } from "@/components/partner/payout-profile-card";
import type { PartnerMeDto } from "@/lib/partner-hub";
import type { PartnerCategory } from "@/lib/partner-hub-rules";

type SettingsState = {
  name: string;
  address: string;
  phone: string;
  category: PartnerCategory;
  updatedAt: string;
};

const CATEGORY_META: Record<PartnerCategory, { label: string; Icon: typeof Building2 }> = {
  hotel: { label: "Hotel", Icon: Building2 },
  store: { label: "Store", Icon: Store },
};

export function PartnerSettingsPanel({ initialPartner }: { initialPartner: PartnerMeDto }) {
  const [profile, setProfile] = useState<SettingsState>({
    name: initialPartner.businessName,
    address: initialPartner.address,
    phone: initialPartner.phone,
    category: initialPartner.category,
    updatedAt: initialPartner.updatedAt,
  });

  const [resetOpen, setResetOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwNotice, setPwNotice] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/partner-hub/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Partial<SettingsState> | null) => {
        if (!active || !data) return;
        setProfile((prev) => ({
          name: data.name ?? prev.name,
          address: data.address ?? prev.address,
          phone: data.phone ?? prev.phone,
          category: (data.category as PartnerCategory) ?? prev.category,
          updatedAt: data.updatedAt ?? prev.updatedAt,
        }));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!resetOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pwBusy) {
        setResetOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [resetOpen, pwBusy]);

  function openResetModal() {
    setPwError("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setResetOpen(true);
  }

  function closeResetModal() {
    if (pwBusy) return;
    setResetOpen(false);
    setPwError("");
  }

  async function onPasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPwError("");
    setPwNotice("");
    if (newPassword.length < 8) {
      setPwError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("New passwords do not match.");
      return;
    }
    setPwBusy(true);
    try {
      const res = await fetch("/api/partner-hub/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setPwError(data.error ?? "Could not reset password. Please try again.");
      } else {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setResetOpen(false);
        setPwNotice("Password updated.");
      }
    } catch {
      setPwError("Network error while resetting password. Please try again.");
    } finally {
      setPwBusy(false);
    }
  }

  const categoryInfo = CATEGORY_META[profile.category] ?? CATEGORY_META.hotel;
  const CategoryIcon = categoryInfo.Icon;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-[28px] font-black tracking-[-.03em] text-[var(--ph-text)] sm:text-[32px]">
          Setting
        </h1>
        <p className="mt-1 text-[14px] text-[var(--ph-text-muted)]">
          Partner profile details are fixed by Waydidi admin.
        </p>
      </header>

      <section
        aria-label="Partner profile settings"
        className="space-y-5 rounded-card border border-[var(--ph-border)] bg-[var(--ph-surface)] p-5 shadow-[var(--ph-shadow)] sm:p-7"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ph-border)] pb-4">
          <h2 className="text-[16px] font-bold text-[var(--ph-text)]">Partner profile</h2>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ph-surface-subtle)] px-3 py-1 text-[12px] font-bold text-[var(--ph-text-muted)]">
            <Lock size={13} aria-hidden="true" />
            Fixed by Waydidi admin
          </span>
        </div>

        {/* Fields from top to bottom: Name, Address, Phone number, Category */}
        <dl className="grid gap-4">
          <div className="grid gap-1.5">
            <dt className="text-[14px] font-bold text-[var(--ph-text)]">Name</dt>
            <dd className="flex min-h-tap items-center rounded-xl border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] px-3.5 py-2.5 text-[15px] font-semibold text-[var(--ph-text)]">
              {profile.name}
            </dd>
          </div>

          <div className="grid gap-1.5">
            <dt className="text-[14px] font-bold text-[var(--ph-text)]">Address</dt>
            <dd className="min-h-tap rounded-xl border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] px-3.5 py-3 text-[15px] leading-6 text-[var(--ph-text)]">
              {profile.address}
            </dd>
          </div>

          <div className="grid gap-1.5">
            <dt className="text-[14px] font-bold text-[var(--ph-text)]">Phone number</dt>
            <dd className="flex min-h-tap items-center rounded-xl border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] px-3.5 py-2.5 text-[15px] font-medium tabular-nums text-[var(--ph-text)]">
              {profile.phone}
            </dd>
          </div>

          <div className="grid gap-1.5">
            <dt className="text-[14px] font-bold text-[var(--ph-text)]">Category</dt>
            <dd className="flex min-h-tap items-center gap-2.5 rounded-xl border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] px-3.5 py-2.5 text-[15px] font-semibold text-[var(--ph-text)]">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand text-ink">
                <CategoryIcon size={16} aria-hidden="true" />
              </span>
              <span>{categoryInfo.label}</span>
            </dd>
          </div>
        </dl>

        <p className="text-[13px] text-[var(--ph-text-muted)]">
          To update your name, address, phone number, or category, please contact Waydidi admin.
        </p>

        {/* Reset password button */}
        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--ph-border)] pt-5">
          <button
            type="button"
            onClick={openResetModal}
            className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 text-[15px] font-bold text-ink transition hover:bg-brand-hover"
          >
            <KeyRound size={17} aria-hidden="true" />
            Reset password
          </button>

          <span
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-success"
          >
            {pwNotice && (
              <>
                <CheckCircle2 size={16} aria-hidden="true" />
                {pwNotice}
              </>
            )}
          </span>
        </div>
      </section>

      {/* Self-serve Payout & Tax Profile */}
      <PayoutProfileCard endpoint="/api/partner-hub/payout-profile" theme="partner-hub" />

      {/* Reset password dialog */}
      {resetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Reset password"
        >
          <button
            type="button"
            aria-label="Close reset password dialog"
            onClick={closeResetModal}
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
          />
          <div className="relative z-10 w-full max-w-md rounded-t-3xl border border-[var(--ph-border)] bg-[var(--ph-surface)] p-6 shadow-2xl sm:rounded-card">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--ph-badge-bg)] text-[var(--ph-badge-text)]">
                  <KeyRound size={18} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[19px] font-black text-[var(--ph-text)]">Reset password</h2>
                  <p className="text-[12.5px] text-[var(--ph-text-muted)]">
                    Updating signs out other devices.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeResetModal}
                disabled={pwBusy}
                aria-label="Close reset password dialog"
                className="grid size-tap place-items-center rounded-full bg-[var(--ph-surface-subtle)] text-[var(--ph-text)] disabled:opacity-50"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={onPasswordSubmit} className="mt-5 grid gap-4">
              <label className="grid gap-1.5 text-[13.5px] font-bold text-[var(--ph-text)]">
                Current password
                <input
                  required
                  type="password"
                  autoComplete="current-password"
                  maxLength={200}
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    setPwError("");
                  }}
                  className="min-h-tap w-full rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3.5 text-[16px] font-normal text-[var(--ph-text)] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
                />
              </label>

              <label className="grid gap-1.5 text-[13.5px] font-bold text-[var(--ph-text)]">
                New password
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={200}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setPwError("");
                  }}
                  placeholder="At least 8 characters"
                  className="min-h-tap w-full rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3.5 text-[16px] font-normal text-[var(--ph-text)] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
                />
              </label>

              <label className="grid gap-1.5 text-[13.5px] font-bold text-[var(--ph-text)]">
                Confirm new password
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={200}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setPwError("");
                  }}
                  className="min-h-tap w-full rounded-xl border border-[var(--ph-border)] bg-[var(--ph-input-bg)] px-3.5 text-[16px] font-normal text-[var(--ph-text)] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
                />
              </label>

              {pwError && (
                <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] font-semibold text-danger">
                  {pwError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={closeResetModal}
                  disabled={pwBusy}
                  className="inline-flex min-h-tap items-center justify-center rounded-full border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)] px-5 text-[14px] font-bold text-[var(--ph-text)] transition hover:border-brand disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="inline-flex min-h-tap items-center justify-center gap-2 rounded-full bg-brand px-6 text-[14px] font-bold text-ink transition hover:bg-brand-hover disabled:opacity-60"
                >
                  {pwBusy && <FadeArc className="size-4 text-current" aria-hidden="true" />}
                  {pwBusy ? "Updating…" : "Reset password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
