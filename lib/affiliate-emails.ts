import { WHATSAPP } from "@/lib/contact";
import { sendTripEmail } from "@/lib/email";
import { SITE_URL } from "@/lib/site";
import { tripSecretHmacHex } from "@/lib/trip-secret";

export type PartnerEmailRecipient = {
  id: string;
  name: string;
  email: string | null;
  slug?: string;
  code?: string;
  commission_percent?: number;
  discount_percent?: number;
  link_version?: number;
};

async function signedDashboardUrl(id: string, linkVersion = 0): Promise<string> {
  const key = (await tripSecretHmacHex(`aff-dash:${id}:${linkVersion}`)).slice(0, 32);
  return `${SITE_URL}/partner/${id}/${key}`;
}

function formatThbFromMinor(minor: number): string {
  const thb = minor / 100;
  return `฿${thb.toLocaleString("en-US", { minimumFractionDigits: thb % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

function formatThb(thb: number): string {
  return `฿${Math.round(thb).toLocaleString("en-US")}`;
}

/** 1. Welcome email sent on application approval or manual active partner creation. */
export async function sendPartnerWelcomeEmail(a: PartnerEmailRecipient): Promise<boolean> {
  if (!a.email || !a.slug || !a.code) return false;
  const commission = a.commission_percent ?? 8;
  const discount = a.discount_percent ?? 5;
  const link = await signedDashboardUrl(a.id, a.link_version ?? 0);
  const res = await sendTripEmail({
    to: a.email,
    kicker: "Waydidi Partners",
    title: "Welcome to Waydidi Partners",
    intro: `Hi ${a.name}, your partner account is ready. Share your link or code: you earn ${commission}% of every completed ride, and your customers get ${discount}% off with your code.`,
    rows: [
      ["Your link", `${SITE_URL}/?ref=${a.slug}`],
      ["Your code", a.code],
      ["You earn", `${commission}% per completed ride`],
      ["Customer discount", `${discount}% with your code`],
    ],
    cta: "Open my partner dashboard",
    link,
    footer: `Keep the dashboard link private: it opens your account without a password. Questions? WhatsApp ${WHATSAPP}.`,
    tag: `partner-welcome-${a.id}`,
  }).catch(() => null);
  return res?.status === "sent";
}

/** 2. Decline email sent when a partner application is declined. */
export async function sendPartnerDeclineEmail(a: Pick<PartnerEmailRecipient, "id" | "name" | "email">): Promise<boolean> {
  if (!a.email) return false;
  const res = await sendTripEmail({
    to: a.email,
    kicker: "Waydidi Partners",
    title: "Update on your Waydidi partner application",
    intro: `Hi ${a.name}, thank you for applying to Waydidi Partners. We aren't able to approve your application right now, as we're prioritizing active Thailand travel channels and hospitality desks.`,
    rows: [
      ["Application status", "Not approved at this time"],
      ["Re-apply", "Welcome anytime as your audience or travel volume grows"],
    ],
    cta: "Visit Waydidi Partners",
    link: `${SITE_URL}/partners`,
    footer: `If you'd like to share more details about your Thailand travel traffic, message us on WhatsApp ${WHATSAPP}.`,
    tag: `partner-decline-${a.id}`,
  }).catch(() => null);
  return res?.status === "sent";
}

/** 3. Dashboard link rotated email sent when admin generates a new private dashboard URL. */
export async function sendPartnerLinkRotatedEmail(
  a: Pick<PartnerEmailRecipient, "id" | "name" | "email">,
  nextVersion: number,
): Promise<boolean> {
  if (!a.email) return false;
  const link = await signedDashboardUrl(a.id, nextVersion);
  const res = await sendTripEmail({
    to: a.email,
    kicker: "Waydidi Partners",
    title: "Your new private partner dashboard link",
    intro: `Hi ${a.name}, your Waydidi partner dashboard link has been refreshed. Your previous dashboard link is no longer active—please bookmark the new link below.`,
    rows: [
      ["Link version", `v${nextVersion}`],
      ["Previous link", "Revoked immediately"],
    ],
    cta: "Open my new dashboard link",
    link,
    footer: `Keep this link private: anyone with it can view your partner stats and payout settings. Questions? WhatsApp ${WHATSAPP}.`,
    tag: `partner-newlink-${a.id}-v${nextVersion}`,
  }).catch(() => null);
  return res?.status === "sent";
}

/**
 * 4. New booking attributed email (STRICTLY ZERO customer PII: route summary, pickup date,
 * estimated pending commission, and optional SubID only).
 */
export async function sendPartnerBookingAttributedEmail(input: {
  email: string | null | undefined;
  partnerName: string;
  partnerId?: string;
  linkVersion?: number;
  dashboardUrl?: string | null;
  reference: string;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  estimatedCommissionThb: number;
  via: string;
  subId?: string | null;
}): Promise<boolean> {
  if (!input.email) return false;
  const link =
    input.dashboardUrl ||
    (input.partnerId ? await signedDashboardUrl(input.partnerId, input.linkVersion ?? 0) : `${SITE_URL}/partner/hub`);
  const viaLabel =
    input.via === "code" ? "Promo code" : input.via === "chat" ? "Chat / Quote" : "Referral link";
  const rows: Array<[string, string]> = [
    ["Route", `${input.pickup.slice(0, 80)} → ${input.dropoff.slice(0, 80)}`],
    ["Pickup date", input.pickupDate],
    ["Attribution", input.subId ? `${viaLabel} · SubID: ${input.subId}` : viaLabel],
    ["Est. commission", `${formatThb(input.estimatedCommissionThb)} (pending ride completion)`],
  ];
  const res = await sendTripEmail({
    to: input.email,
    kicker: "Waydidi Partners",
    title: "New booking attributed to your partner account",
    intro: `Hi ${input.partnerName}, a new Waydidi transfer was just booked through your partner channel. Commission becomes eligible for payout 14 days after the completed ride.`,
    rows,
    cta: "View partner dashboard",
    link,
    footer: `For guest privacy, customer details are never included in partner notifications. Questions? WhatsApp ${WHATSAPP}.`,
    tag: `partner-booking-${input.reference}`,
  }).catch(() => null);
  return res?.status === "sent";
}

/** 5. Tier upgrade email sent once per tier (Silver at 10 rides, Gold at 30 rides). */
export async function sendPartnerTierUpgradeEmail(
  a: Pick<PartnerEmailRecipient, "id" | "name" | "email" | "link_version">,
  input: { tierId: string; tierName: string; newRatePercent: number; completedRides: number },
): Promise<boolean> {
  if (!a.email) return false;
  const link = await signedDashboardUrl(a.id, a.link_version ?? 0);
  const res = await sendTripEmail({
    to: a.email,
    kicker: "Waydidi Partners",
    title: `Congrats! You unlocked ${input.tierName} tier (${input.newRatePercent}%)`,
    intro: `Hi ${a.name}, you've reached ${input.completedRides} completed rides with Waydidi and automatically moved up to ${input.tierName} tier. All new referred bookings now earn ${input.newRatePercent}% commission.`,
    rows: [
      ["New tier", input.tierName],
      ["New commission rate", `${input.newRatePercent}% per completed ride`],
      ["Completed rides", String(input.completedRides)],
    ],
    cta: "Open my partner dashboard",
    link,
    footer: `Thank you for growing with Waydidi. Questions? WhatsApp ${WHATSAPP}.`,
    tag: `partner-tier-${a.id}-${input.tierId}`,
  }).catch(() => null);
  return res?.status === "sent";
}

/** 6. Payout settled remittance email sent after an Owner-approved payout batch completes. */
export async function sendPartnerPayoutSettledEmail(
  a: Pick<PartnerEmailRecipient, "id" | "name" | "email" | "link_version">,
  input: {
    payoutId: string;
    ridesCount: number;
    grossMinor: number;
    whtMinor: number;
    netMinor: number;
    transferReference?: string | null;
    month?: string;
  },
): Promise<boolean> {
  if (!a.email) return false;
  const link = await signedDashboardUrl(a.id, a.link_version ?? 0);
  const rows: Array<[string, string]> = [
    ...(input.month ? ([["Payout period", input.month]] as Array<[string, string]>) : []),
    ["Completed rides", String(input.ridesCount)],
    ["Gross commission", formatThbFromMinor(input.grossMinor)],
    ["Withholding tax (WHT)", input.whtMinor > 0 ? `-${formatThbFromMinor(input.whtMinor)}` : "฿0"],
    ["Net paid", formatThbFromMinor(input.netMinor)],
    ...(input.transferReference ? ([["Transfer reference", input.transferReference]] as Array<[string, string]>) : []),
    ["Payout ID", input.payoutId],
  ];
  const res = await sendTripEmail({
    to: a.email,
    kicker: "Waydidi Partners",
    title: `Your partner payout of ${formatThbFromMinor(input.netMinor)} has been settled`,
    intro: `Hi ${a.name}, your Waydidi partner commission payout has been processed and recorded in our finance ledger.`,
    rows,
    cta: "View my partner dashboard",
    link,
    footer: `Keep this email as your remittance summary. Need a WHT certificate or help? WhatsApp ${WHATSAPP}.`,
    tag: `partner-payout-${input.payoutId}`,
  }).catch(() => null);
  return res?.status === "sent";
}

/** 7. Partner Hub payout settled remittance email (zero guest PII, links to Partner Hub Commission). */
export async function sendPartnerHubPayoutSettledEmail(
  partner: { id: string; businessName: string; email: string | null | undefined },
  input: {
    payoutId: string;
    ridesCount: number;
    grossMinor: number;
    whtMinor: number;
    netMinor: number;
    transferReference?: string | null;
    month?: string | null;
  },
): Promise<boolean> {
  if (!partner.email) return false;
  const rows: Array<[string, string]> = [
    ...(input.month ? ([["Payout period", input.month]] as Array<[string, string]>) : []),
    ["Completed rides", String(input.ridesCount)],
    ["Gross commission", formatThbFromMinor(input.grossMinor)],
    ["Withholding tax (WHT)", input.whtMinor > 0 ? `-${formatThbFromMinor(input.whtMinor)}` : "฿0"],
    ["Net paid", formatThbFromMinor(input.netMinor)],
    ...(input.transferReference ? ([["Transfer reference", input.transferReference]] as Array<[string, string]>) : []),
    ["Payout ID", input.payoutId],
  ];
  const res = await sendTripEmail({
    to: partner.email,
    kicker: "Waydidi Partner Hub",
    title: `Your Partner Hub payout of ${formatThbFromMinor(input.netMinor)} has been settled`,
    intro: `Hi ${partner.businessName}, your Waydidi Partner Hub commission payout has been processed and recorded in our finance ledger.`,
    rows,
    cta: "View my commission statement",
    link: `${SITE_URL}/partner/hub/commission`,
    footer: `Keep this email as your remittance summary. For guest privacy, customer details are never included. Need a WHT certificate or help? WhatsApp ${WHATSAPP}.`,
    tag: `partner-hub-payout-${input.payoutId}`,
  }).catch(() => null);
  return res?.status === "sent";
}

/** 8. Partner Hub self-service password reset email (single-use time-limited link). */
export async function sendPartnerPasswordResetEmail(input: {
  partnerId: string;
  businessName: string;
  email: string;
  resetUrl: string;
  expiresMinutes?: number;
}): Promise<boolean> {
  if (!input.email) return false;
  const expiresMinutes = input.expiresMinutes ?? 30;
  const res = await sendTripEmail({
    to: input.email,
    kicker: "Waydidi Partner Hub",
    title: "Reset your Partner Hub password",
    intro: `Hi ${input.businessName}, we received a request to reset your Partner Hub sign-in password. Use the single-use button below within ${expiresMinutes} minutes to set a new password.`,
    rows: [
      ["Account", input.businessName],
      ["Link expires", `${expiresMinutes} minutes`],
    ],
    cta: "Reset password",
    link: input.resetUrl,
    footer: `If you didn't request a password reset, you can safely ignore this email—your current password will stay unchanged. Need help? WhatsApp ${WHATSAPP}.`,
    tag: `partner-hub-reset-${input.partnerId}`,
  }).catch(() => null);
  return res?.status === "sent";
}
