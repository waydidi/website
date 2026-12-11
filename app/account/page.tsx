import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AccountShell } from "@/components/account/account-shell";
import { AccountSettingsView } from "@/components/account/account-settings-view";
import { requireCustomer } from "@/lib/customer-auth";
import { agencyForCustomer } from "@/lib/agency";

export const metadata: Metadata = { title: "Account · Waydidi", robots: { index: false, follow: false } };

export default async function AccountPage() {
  const customer = await requireCustomer("/account");
  const agency = await agencyForCustomer(customer).catch(() => null);

  return (
    <AccountShell name={customer.name} email={customer.email}>
      {agency ? (
        <Link
          href="/agency"
          className="mb-5 flex items-center justify-between gap-4 rounded-2xl bg-brand px-5 py-4 text-ink shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition hover:bg-brand-hover"
        >
          <span className="min-w-0">
            <span className="block text-[11px] font-bold uppercase tracking-[.14em] text-ink/75">Agency portal</span>
            <span className="block truncate text-[17px] font-black text-ink">{agency.agencyName}</span>
          </span>
          <ChevronRight size={20} className="shrink-0 text-ink" aria-hidden="true" />
        </Link>
      ) : null}

      <AccountSettingsView
        initialName={customer.name ?? ""}
        initialSurname={customer.surname ?? ""}
        email={customer.email}
        initialPhone={customer.phone ?? ""}
        initialMarketingOptIn={Boolean(customer.marketingOptIn)}
      />
    </AccountShell>
  );
}
