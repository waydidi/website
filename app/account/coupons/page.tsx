import type { Metadata } from "next";
import { AccountShell, PageTitle } from "@/components/account/account-shell";
import { CouponWallet } from "@/components/account/coupon-wallet";
import { GiftWallet } from "@/components/account/gift-wallet";
import { LoyaltyCard } from "@/components/account/loyalty-card";
import { MysteryBoxes } from "@/components/account/mystery-boxes";
import { NeedHelpCard } from "@/components/account/need-help-card";
import { TierCard } from "@/components/account/tier-badge";
import { listMemberBoxes } from "@/lib/boxes";
import { requireCustomer } from "@/lib/customer-auth";
import { listMemberGifts } from "@/lib/gifts";
import { loyaltyStatus } from "@/lib/loyalty";
import { memberTierStatus } from "@/lib/member-tier";
import { listMemberCoupons } from "@/lib/promo-db";

export const metadata: Metadata = { title: "My coupons · Waydidi", robots: { index: false, follow: false } };

export default async function CouponsPage() {
  const customer = await requireCustomer("/account/coupons");
  // Independent lookups run together; boxes are listed after gifts, which issues new ones.
  const [loyalty, tier, gifts, coupons] = await Promise.all([
    loyaltyStatus(customer.id).catch(() => null),
    memberTierStatus(customer.id).catch(() => null),
    listMemberGifts(customer.id).catch(() => []),
    listMemberCoupons({ email: customer.email, phone: customer.phone ?? "", customerId: customer.id }).catch(() => []),
  ]);
  const boxes = await listMemberBoxes(customer.id).catch(() => []);
  const hasRewards = boxes.length > 0 || gifts.length > 0 || coupons.length > 0;

  return (
    <AccountShell name={customer.name} email={customer.email}>
      <PageTitle title="My coupons" subtitle="Offers and rewards for your next Waydidi ride" />

      <div className="space-y-4">
        {hasRewards ? (
          <>
            {tier ? <TierCard status={tier} /> : null}
            {loyalty ? <LoyaltyCard status={loyalty} /> : null}
            <MysteryBoxes boxes={boxes} />
            <GiftWallet gifts={gifts} />
            {coupons.length > 0 ? <CouponWallet coupons={coupons} /> : null}
          </>
        ) : (
          <>
            <div className="px-4 py-10 text-center sm:py-12">
              <h2 className="text-[24px] font-bold tracking-[-.02em] text-plum sm:text-[26px]">No coupons yet</h2>
              <p className="mt-2 text-[15px] text-slate-500">Your available coupons and rewards will appear here</p>
            </div>
            {tier ? <TierCard status={tier} /> : null}
            {loyalty ? <LoyaltyCard status={loyalty} /> : null}
          </>
        )}

        <NeedHelpCard />
      </div>
    </AccountShell>
  );
}
