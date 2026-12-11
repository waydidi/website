import type { ReactNode } from "react";
import { AccountNav } from "@/components/account/account-nav";

export function AccountShell({ name, email, children }: { name: string | null; email: string; children: ReactNode }) {
  void name;
  void email;
  return (
    <div className="min-h-screen bg-[#F4F5F7] text-plum">
      <AccountNav />
      <main className="mx-auto w-full max-w-[680px] px-4 pb-24 pt-7 sm:px-6 sm:pt-10">
        {children}
      </main>
    </div>
  );
}

export function formatTripDate(date: string, time: string) {
  const parsed = new Date(`${date}T${time}:00+07:00`);
  if (!Number.isFinite(parsed.getTime())) return `${date} ${time}`;
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok",
  }).format(parsed);
}

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-[30px] font-bold tracking-[-.03em] text-plum sm:text-[34px]">{title}</h1>
      {subtitle ? <p className="mt-1.5 text-[15px] text-slate-500">{subtitle}</p> : null}
    </div>
  );
}
