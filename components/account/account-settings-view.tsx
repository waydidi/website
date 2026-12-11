"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Pencil, X } from "lucide-react";
import { NeedHelpCard } from "@/components/account/need-help-card";

const PHONE_PATTERN = /^[+\d][\d\s()-]{5,39}$/;

export function AccountSettingsView({
  initialName,
  initialSurname,
  email,
  initialPhone,
  initialMarketingOptIn,
}: {
  initialName: string;
  initialSurname: string;
  email: string;
  initialPhone: string;
  initialMarketingOptIn: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [surname, setSurname] = useState(initialSurname);
  const [phone, setPhone] = useState(initialPhone);
  const [marketingOptIn, setMarketingOptIn] = useState(initialMarketingOptIn);
  const [marketingSaving, setMarketingSaving] = useState(false);
  const [marketingError, setMarketingError] = useState("");

  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [draftName, setDraftName] = useState(initialName);
  const [draftSurname, setDraftSurname] = useState(initialSurname);
  const [nameSaving, setNameSaving] = useState(false);
  const [nameError, setNameError] = useState("");

  const [phoneModalOpen, setPhoneModalOpen] = useState(false);
  const [draftPhone, setDraftPhone] = useState(initialPhone);
  const [phoneSaving, setPhoneSaving] = useState(false);
  const [phoneError, setPhoneError] = useState("");

  const displayName = [name.trim(), surname.trim()].filter(Boolean).join(" ") || "Not set";
  const displayPhone = phone.trim() || "Not set";

  function openNameModal() {
    setDraftName(name);
    setDraftSurname(surname);
    setNameError("");
    setNameModalOpen(true);
  }

  function openPhoneModal() {
    setDraftPhone(phone);
    setPhoneError("");
    setPhoneModalOpen(true);
  }

  async function saveName(event: FormEvent) {
    event.preventDefault();
    if (nameSaving) return;
    const nextName = draftName.trim();
    const nextSurname = draftSurname.trim();
    setNameSaving(true);
    setNameError("");
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nextName, surname: nextSurname }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setNameError(data.error ?? "Could not update your name. Please try again.");
        return;
      }
      setName(nextName);
      setSurname(nextSurname);
      setNameModalOpen(false);
      router.refresh();
    } catch {
      setNameError("Network error. Please try again.");
    } finally {
      setNameSaving(false);
    }
  }

  async function savePhone(event: FormEvent) {
    event.preventDefault();
    if (phoneSaving) return;
    const nextPhone = draftPhone.trim();
    if (nextPhone && !PHONE_PATTERN.test(nextPhone)) {
      setPhoneError("Enter a valid phone number.");
      return;
    }
    setPhoneSaving(true);
    setPhoneError("");
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: nextPhone }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setPhoneError(data.error ?? "Could not update your mobile number. Please try again.");
        return;
      }
      setPhone(nextPhone);
      setPhoneModalOpen(false);
      router.refresh();
    } catch {
      setPhoneError("Network error. Please try again.");
    } finally {
      setPhoneSaving(false);
    }
  }

  async function toggleMarketing() {
    if (marketingSaving) return;
    const next = !marketingOptIn;
    setMarketingOptIn(next);
    setMarketingError("");
    setMarketingSaving(true);
    try {
      const response = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marketingOptIn: next }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setMarketingOptIn(!next);
        setMarketingError(data.error ?? "Could not update your email preference.");
        return;
      }
      router.refresh();
    } catch {
      setMarketingOptIn(!next);
      setMarketingError("Could not update your email preference.");
    } finally {
      setMarketingSaving(false);
    }
  }

  const cardClass =
    "rounded-2xl border border-slate-200/75 bg-white px-5 py-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:px-6";
  const inputClass =
    "mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-[15px] text-plum outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20";

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-[30px] font-bold tracking-[-.03em] text-plum sm:text-[34px]">Account</h1>
        <p className="mt-1.5 text-[15px] text-slate-500">Manage your account settings</p>
      </header>

      <div className="space-y-4">
        {/* Card 1: Personal information */}
        <section aria-labelledby="personal-info-heading" className={cardClass}>
          <h2 id="personal-info-heading" className="text-[20px] font-bold tracking-[-.02em] text-plum">
            Personal information
          </h2>
          <div className="mt-4 divide-y divide-slate-200/75">
            <div className="flex items-center justify-between gap-4 pb-4">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-plum">Name</p>
                <p className="mt-0.5 truncate text-[15px] text-slate-500">{displayName}</p>
              </div>
              <button
                type="button"
                onClick={openNameModal}
                aria-label="Edit name"
                className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-brand-tint text-brand-deep transition hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
              >
                <Pencil size={17} aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 pt-4">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-plum">Mobile number</p>
                <p className="mt-0.5 truncate text-[15px] text-slate-500">{displayPhone}</p>
              </div>
              <button
                type="button"
                onClick={openPhoneModal}
                aria-label="Edit mobile number"
                className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-brand-tint text-brand-deep transition hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
              >
                <Pencil size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        {/* Card 2: Email address */}
        <section aria-labelledby="email-address-heading" className={cardClass}>
          <h2 id="email-address-heading" className="text-[20px] font-bold tracking-[-.02em] text-plum">
            Email address
          </h2>
          <p className="mt-4 break-all text-[15px] text-plum">{email}</p>
        </section>

        {/* Card 3: Notifications */}
        <section aria-labelledby="notifications-heading" className={cardClass}>
          <h2 id="notifications-heading" className="text-[20px] font-bold tracking-[-.02em] text-plum">
            Notifications
          </h2>
          <div className="mt-4 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p id="marketing-emails-label" className="text-[15px] font-semibold text-plum">
                Marketing emails
              </p>
              <p id="marketing-emails-desc" className="mt-1 text-[14px] leading-relaxed text-slate-500">
                Offers, travel tips and reminders about bookings you didn&apos;t finish. Emails about your trips are always sent.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={marketingOptIn}
              aria-labelledby="marketing-emails-label"
              aria-describedby="marketing-emails-desc"
              disabled={marketingSaving}
              onClick={toggleMarketing}
              className={`relative mt-0.5 inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 disabled:opacity-60 ${
                marketingOptIn ? "bg-brand" : "bg-slate-400"
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block size-5 rounded-full bg-white shadow-sm transition-transform ${
                  marketingOptIn ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>
          {marketingError ? (
            <p role="alert" className="mt-3 text-[13px] font-semibold text-red-600">
              {marketingError}
            </p>
          ) : null}
        </section>

        {/* Card 4: Need help? */}
        <NeedHelpCard />
      </div>

      {/* Edit Name Modal */}
      <DialogPrimitive.Root open={nameModalOpen} onOpenChange={setNameModalOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-black/45 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content className="fixed inset-x-0 bottom-0 z-[81] flex max-h-[85dvh] flex-col rounded-t-[24px] bg-white p-6 text-plum shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[440px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl">
            <div className="flex items-center justify-between gap-4">
              <DialogPrimitive.Title className="text-[20px] font-bold tracking-[-.02em] text-plum">
                Edit name
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                aria-label="Close"
                className="grid size-9 cursor-pointer place-items-center rounded-full bg-brand-tint text-brand-deep transition hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
              >
                <X size={18} strokeWidth={2.4} />
              </DialogPrimitive.Close>
            </div>
            <DialogPrimitive.Description className="mt-1 text-[14px] text-slate-500">
              Update the name used to pre-fill your next booking.
            </DialogPrimitive.Description>

            <form onSubmit={saveName} className="mt-5 space-y-4">
              <div>
                <label htmlFor="account-first-name" className="block text-[13px] font-bold text-slate-700">
                  First name
                </label>
                <input
                  id="account-first-name"
                  type="text"
                  autoComplete="given-name"
                  maxLength={80}
                  value={draftName}
                  onChange={(e) => {
                    setDraftName(e.target.value);
                    if (nameError) setNameError("");
                  }}
                  placeholder="First name"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="account-surname" className="block text-[13px] font-bold text-slate-700">
                  Surname
                </label>
                <input
                  id="account-surname"
                  type="text"
                  autoComplete="family-name"
                  maxLength={80}
                  value={draftSurname}
                  onChange={(e) => {
                    setDraftSurname(e.target.value);
                    if (nameError) setNameError("");
                  }}
                  placeholder="Surname"
                  className={inputClass}
                />
              </div>

              {nameError ? (
                <p role="alert" className="text-[13px] font-semibold text-red-600">
                  {nameError}
                </p>
              ) : null}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setNameModalOpen(false)}
                  className="min-h-[44px] cursor-pointer rounded-full border border-slate-200 px-5 text-[14px] font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={nameSaving}
                  className="min-h-[44px] cursor-pointer rounded-full bg-brand px-6 text-[14px] font-black text-ink transition hover:bg-brand-hover disabled:opacity-60"
                >
                  {nameSaving ? "Saving…" : "Save"}
                </button>
              </div>
            </form>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* Edit Mobile Number Modal */}
      <DialogPrimitive.Root open={phoneModalOpen} onOpenChange={setPhoneModalOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-black/45 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content className="fixed inset-x-0 bottom-0 z-[81] flex max-h-[85dvh] flex-col rounded-t-[24px] bg-white p-6 text-plum shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[440px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl">
            <div className="flex items-center justify-between gap-4">
              <DialogPrimitive.Title className="text-[20px] font-bold tracking-[-.02em] text-plum">
                Edit mobile number
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                aria-label="Close"
                className="grid size-9 cursor-pointer place-items-center rounded-full bg-brand-tint text-brand-deep transition hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
              >
                <X size={18} strokeWidth={2.4} />
              </DialogPrimitive.Close>
            </div>
            <DialogPrimitive.Description className="mt-1 text-[14px] text-slate-500">
              Used for driver arrival updates and booking contact.
            </DialogPrimitive.Description>

            <form onSubmit={savePhone} className="mt-5 space-y-4">
              <div>
                <label htmlFor="account-mobile-number" className="block text-[13px] font-bold text-slate-700">
                  Mobile number
                </label>
                <input
                  id="account-mobile-number"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  maxLength={40}
                  value={draftPhone}
                  onChange={(e) => {
                    setDraftPhone(e.target.value);
                    if (phoneError) setPhoneError("");
                  }}
                  placeholder="+66 81 234 5678"
                  aria-invalid={Boolean(phoneError)}
                  className={inputClass}
                />
                <p className="mt-1.5 text-[12px] text-slate-500">
                  Include country code (e.g. +66 81 234 5678), or leave empty to clear.
                </p>
              </div>

              {phoneError ? (
                <p role="alert" className="text-[13px] font-semibold text-red-600">
                  {phoneError}
                </p>
              ) : null}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPhoneModalOpen(false)}
                  className="min-h-[44px] cursor-pointer rounded-full border border-slate-200 px-5 text-[14px] font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={phoneSaving}
                  className="min-h-[44px] cursor-pointer rounded-full bg-brand px-6 text-[14px] font-black text-ink transition hover:bg-brand-hover disabled:opacity-60"
                >
                  {phoneSaving ? "Saving…" : "Save"}
                </button>
              </div>
            </form>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
