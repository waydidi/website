"use client";

import { Building2, Check, ChevronDown, ChevronUp, Copy, KeyRound, Plus, Send, Wallet, Webhook, X } from "lucide-react";
import { Modal, ModalClose, ModalTitle } from "@/components/ui/modal";
import { Fragment, useCallback, useEffect, useState } from "react";
import { PartnerQr } from "@/components/partner/tools";
import { KIT_ROUTES } from "@/lib/partner-kit";

type PayoutSummary = {
  configured: boolean;
  method: string;
  accountName: string;
  bankName: string | null;
  accountNumberMasked: string;
  whtEntityType: string;
  defaultWhtBps: number;
};

type Row = {
  id: string;
  slug: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  kind: string;
  commission_percent: number;
  discount_percent: number;
  status: string;
  notes: string | null;
  clicks30: number;
  bookings: number;
  sales: number;
  pending: number;
  earned: number;
  paid: number;
  dashboardUrl: string;
  website?: string | null;
  audience?: string | null;
  pitch?: string | null;
  created_at?: string;
  completed: number;
  tier: string;
  rate: number;
  readyToPay?: number;
  inHold?: number;
  minPayoutThb?: number;
  meetsThreshold?: boolean;
  payoutSummary?: PayoutSummary | null;
  autoApplyDiscount?: boolean;
  postbackUrl?: string | null;
  hasPostbackSecret?: boolean;
  postbackSecretLast4?: string | null;
};

type PostbackDelivery = {
  id: string;
  event: string;
  bookingReference: string | null;
  url: string;
  statusCode: number | null;
  ok: boolean;
  error: string | null;
  durationMs: number | null;
  createdAt: string;
};

type Payout = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  rides: number;
  amount: number;
  unpaid: number;
  paid_at: string | null;
  readyToPay?: number;
  inHold?: number;
  minPayoutThb?: number;
  meetsThreshold?: boolean;
  payoutSummary?: PayoutSummary | null;
};

type Booking = {
  booking_reference: string;
  via: string;
  fare_before_discount: number;
  discount: number;
  commission: number;
  paid_at: string | null;
  customer_name: string;
  pickup_date: string;
  pickup: string;
  dropoff: string;
  state: "pending" | "earned" | "cancelled";
};

type HubPartnerStatus = "pending" | "approved" | "paused" | "declined";

type HubPartner = {
  id: string;
  businessName: string;
  contactName: string;
  email: string;
  category: string;
  status: string;
  referralCode: string;
  username: string | null;
  hasPassword: boolean;
  passwordUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  autoApplyDiscount?: boolean;
};

type HubPayoutRow = {
  id: string;
  businessName: string;
  contactName: string;
  email: string;
  phone: string | null;
  category: string;
  status: string;
  referralCode: string;
  commissionPercent: number;
  unpaidMinor: number;
  unpaidRides: number;
  eligibleMinor: number;
  eligibleRides: number;
  heldMinor: number;
  heldRides: number;
  paidMinor: number;
  paidRides: number;
  lastSettledAt: string | null;
  minPayoutMinor: number;
  meetsThreshold: boolean;
  defaultWhtBps: number;
  payoutProfile: PayoutSummary | null;
};

type PayoutTarget = {
  source: "affiliate" | "partner_hub";
  id: string;
  name: string;
  gross: number;
  month?: string;
  readyToPay?: number;
  inHold?: number;
  defaultWhtBps?: number;
  payoutSummary?: PayoutSummary | null;
  idempotencyKey?: string;
};

function normalizeWhtBps(bps: number | undefined): 0 | 300 | 500 {
  if (bps === 500) return 500;
  if (bps === 300) return 300;
  return 0;
}

function formatPayoutMethodLabel(summary: PayoutSummary): string {
  if (summary.method === "thai_bank") return summary.bankName?.trim() || "Thai Bank";
  if (summary.method === "wise") return "Wise";
  return "PromptPay";
}

const WHT_OPTIONS: readonly { bps: 0 | 300 | 500; label: string; hint: string }[] = [
  { bps: 0, label: "0%", hint: "No WHT" },
  { bps: 300, label: "3%", hint: "Thai service WHT" },
  { bps: 500, label: "5%", hint: "Brokerage / foreign WHT" },
];

const HUB_STATUS_STYLE: Record<string, [string, string]> = {
  pending: ["Pending", "bg-amber-50 text-amber-800 border-amber-200"],
  approved: ["Approved", "bg-emerald-50 text-emerald-700 border-emerald-200"],
  paused: ["Paused", "bg-slate-100 text-slate-600 border-slate-200"],
  declined: ["Declined", "bg-red-50 text-red-700 border-red-200"],
};

const thb = (n: number) =>
  `฿${n.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
const minorToThb = (minor: number) => Math.round(minor) / 100;
const formatShortDate = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
};

function createIdempotencyKey(): string {
  return crypto.randomUUID();
}
const KINDS: [string, string][] = [
  ["creator", "Blogger / creator"],
  ["hotel", "Hotel / stay"],
  ["guide", "Guide / tours"],
  ["business", "Local business"],
  ["other", "Other"],
];
const EMPTY = {
  id: "",
  name: "",
  slug: "",
  code: "",
  email: "",
  phone: "",
  kind: "creator",
  commissionPercent: "8",
  discountPercent: "5",
  status: "active",
  notes: "",
  autoApplyDiscount: false,
  postbackUrl: "",
  postbackSecret: "",
  hasPostbackSecret: false,
  postbackSecretLast4: "",
  clearPostbackSecret: false,
  savedPostbackUrl: "",
};
const box = "min-w-0 rounded-2xl border border-slate-200 bg-white";

/** Neutralize spreadsheet formula triggers (=, +, -, @, tab, CR) even after leading whitespace. */
export function csvCell(v: unknown): string {
  const raw = String(v ?? "");
  const safe = /^\s*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatMonthLabel(monthKey: string): string {
  return new Date(`${monthKey}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          window.setTimeout(() => setDone(false), 1500);
        });
      }}
      aria-label={`Copy ${text}`}
      className="grid size-7 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
    >
      {done ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
    </button>
  );
}

export function AdminAffiliates() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [qr, setQr] = useState<Row | null>(null);
  const [kit, setKit] = useState<Record<string, string> | null>(null);
  const [kitMsg, setKitMsg] = useState("");

  // V2 Payout modal state
  const [payoutTarget, setPayoutTarget] = useState<PayoutTarget | null>(null);
  const [whtBps, setWhtBps] = useState<0 | 300 | 500>(0);
  const [includeHeld, setIncludeHeld] = useState(false);
  const [transferReference, setTransferReference] = useState("");
  const [payoutBusy, setPayoutBusy] = useState(false);
  const [payoutError, setPayoutError] = useState("");
  const [payoutNotice, setPayoutNotice] = useState("");

  // Partner Hub (Hotels & Stores) state
  const [hubPartners, setHubPartners] = useState<HubPartner[] | null>(null);
  const [hubError, setHubError] = useState("");
  const [hubNotice, setHubNotice] = useState("");
  const [hubActionId, setHubActionId] = useState<string | null>(null);
  const [hubLoginTarget, setHubLoginTarget] = useState<HubPartner | null>(null);
  const [hubUsername, setHubUsername] = useState("");
  const [hubPassword, setHubPassword] = useState("");
  const [hubStatus, setHubStatus] = useState<HubPartnerStatus>("approved");
  const [hubAutoApplyDiscount, setHubAutoApplyDiscount] = useState(false);
  const [hubModalBusy, setHubModalBusy] = useState(false);
  const [hubModalError, setHubModalError] = useState("");

  // Partner Hub (Hotels & Stores) payouts state
  const [hubPayoutMonth, setHubPayoutMonth] = useState("");
  const [hubPayouts, setHubPayouts] = useState<HubPayoutRow[] | null>(null);
  const [hubHoldCutoff, setHubHoldCutoff] = useState("");
  const [hubPayoutError, setHubPayoutError] = useState("");

  // S2S Postback test ping & delivery logs state
  const [pingBusy, setPingBusy] = useState(false);
  const [pingResult, setPingResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [deliveriesOpen, setDeliveriesOpen] = useState(false);
  const [deliveriesLoading, setDeliveriesLoading] = useState(false);
  const [deliveries, setDeliveries] = useState<PostbackDelivery[] | null>(null);

  useEffect(() => {
    void fetch("/api/admin/affiliates?kit=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { prices: {} }))
      .then((d: { prices: Record<string, number> }) =>
        setKit(Object.fromEntries(KIT_ROUTES.map((r) => [r.id, d.prices[r.id] ? String(d.prices[r.id]) : ""]))),
      );
  }, []);

  async function saveKit() {
    setKitMsg("");
    const r = await fetch("/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "kit-prices", prices: kit }),
    });
    setKitMsg(r.ok ? "Saved. Partners see the new prices in their content kit." : "Couldn't save.");
  }

  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - i);
    return d.toISOString().slice(0, 7);
  });
  const [month, setMonth] = useState(months[1] ?? months[0]);
  const [payouts, setPayouts] = useState<Payout[] | null>(null);

  const loadPayouts = useCallback(async (m: string) => {
    setPayouts(null);
    const r = await fetch(`/api/admin/affiliates?payouts=${m}`, { cache: "no-store" });
    setPayouts(r.ok ? ((await r.json()) as { payouts: Payout[] }).payouts : []);
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => void loadPayouts(month), 0);
    return () => window.clearTimeout(t);
  }, [month, loadPayouts]);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/affiliates", { cache: "no-store" });
    setRows(r.ok ? ((await r.json()) as { affiliates: Row[] }).affiliates : []);
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const loadHubPartners = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/partner-hub/credentials", { cache: "no-store" });
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        setHubError(d.error ?? "Could not load Partner Hub accounts.");
        setHubPartners([]);
        return;
      }
      const d = (await r.json()) as { partners?: HubPartner[] };
      setHubError("");
      setHubPartners(Array.isArray(d.partners) ? d.partners : []);
    } catch {
      setHubError("Could not load Partner Hub accounts.");
      setHubPartners([]);
    }
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => void loadHubPartners(), 0);
    return () => window.clearTimeout(t);
  }, [loadHubPartners]);

  const loadHubPayouts = useCallback(async (selectedMonth: string) => {
    setHubPayouts(null);
    setHubPayoutError("");
    try {
      const qs = selectedMonth ? `?month=${encodeURIComponent(selectedMonth)}` : "";
      const r = await fetch(`/api/admin/partner-hub/payouts${qs}`, { cache: "no-store" });
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { error?: string };
        setHubPayoutError(d.error ?? "Could not load Partner Hub payouts.");
        setHubPayouts([]);
        return;
      }
      const d = (await r.json()) as {
        holdCutoff?: string;
        partners?: HubPayoutRow[];
      };
      setHubHoldCutoff(d.holdCutoff ?? "");
      setHubPayouts(Array.isArray(d.partners) ? d.partners : []);
    } catch {
      setHubPayoutError("Could not load Partner Hub payouts.");
      setHubPayouts([]);
    }
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => void loadHubPayouts(hubPayoutMonth), 0);
    return () => window.clearTimeout(t);
  }, [hubPayoutMonth, loadHubPayouts]);

  function openPayoutModal(target: Omit<PayoutTarget, "idempotencyKey">) {
    setPayoutTarget({ ...target, idempotencyKey: createIdempotencyKey() });
    setWhtBps(normalizeWhtBps(target.defaultWhtBps ?? target.payoutSummary?.defaultWhtBps));
    setIncludeHeld(false);
    setTransferReference("");
    setPayoutError("");
  }

  const hasHoldSplit =
    payoutTarget !== null &&
    typeof payoutTarget.readyToPay === "number" &&
    typeof payoutTarget.inHold === "number" &&
    payoutTarget.inHold > 0;
  const effectiveGross = payoutTarget
    ? hasHoldSplit
      ? includeHeld
        ? payoutTarget.gross
        : payoutTarget.readyToPay!
      : payoutTarget.gross
    : 0;
  const heldBonusAmount =
    payoutTarget && hasHoldSplit ? Math.max(0, payoutTarget.gross - payoutTarget.readyToPay!) : 0;

  async function submitPayout(e: React.FormEvent) {
    e.preventDefault();
    if (!payoutTarget || payoutBusy) return;
    if (effectiveGross <= 0) {
      setPayoutError("No rides are past the 14-day hold yet. Check 'Include completed rides still in 14-day refund hold' to pay early.");
      return;
    }
    setPayoutBusy(true);
    setPayoutError("");
    try {
      const ref = transferReference.trim();
      if (payoutTarget.source === "partner_hub") {
        const payload: Record<string, unknown> = {
          partnerId: payoutTarget.id,
          whtBps,
          ...(payoutTarget.month ? { month: payoutTarget.month } : {}),
          ...(includeHeld ? { includeHeld: true } : {}),
          ...(ref ? { transferReference: ref } : {}),
          ...(payoutTarget.idempotencyKey ? { idempotencyKey: payoutTarget.idempotencyKey } : {}),
        };
        const r = await fetch("/api/admin/partner-hub/payouts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const d = (await r.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
          netMinor?: number;
          emailSent?: boolean;
          duplicate?: boolean;
        };
        if (!r.ok) {
          if (r.status === 409 && d.code === "RIDES_IN_HOLD") {
            setPayoutError(
              d.error ??
                "Completed rides are still in the 14-day refund hold. Tick 'Include completed rides still in 14-day refund hold' to settle early.",
            );
            return;
          }
          setPayoutError(d.error ?? "Could not record Partner Hub payout. Please try again.");
          return;
        }
        const paidName = payoutTarget.name;
        const netAmt =
          typeof d.netMinor === "number"
            ? minorToThb(d.netMinor)
            : Math.max(0, Math.round((effectiveGross - (effectiveGross * whtBps) / 10000) * 100) / 100);
        setPayoutTarget(null);
        const emailSuffix = d.emailSent
          ? " · Remittance email sent."
          : " · Remittance email not sent.";
        setPayoutNotice(
          `Marked ${thb(netAmt)} net paid to ${paidName}${whtBps ? ` (after ${whtBps / 100}% WHT)` : ""}${d.duplicate ? " (already recorded)" : ""}${emailSuffix}`,
        );
        await loadHubPayouts(hubPayoutMonth);
        return;
      }

      const payload: Record<string, unknown> = {
        action: "pay",
        id: payoutTarget.id,
        whtBps,
        ...(payoutTarget.month ? { month: payoutTarget.month } : {}),
        ...(includeHeld ? { includeHeld: true } : {}),
        ...(ref ? { transferReference: ref } : {}),
      };
      const r = await fetch("/api/admin/affiliates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) {
        setPayoutError(d.error ?? "Could not record payout. Please try again.");
        return;
      }
      const paidName = payoutTarget.name;
      const paidId = payoutTarget.id;
      const whtAmt = Math.round((effectiveGross * whtBps) / 10000);
      const netAmt = Math.max(0, effectiveGross - whtAmt);
      setPayoutTarget(null);
      setPayoutNotice(`Marked ${thb(netAmt)} net paid to ${paidName}${whtBps ? ` (after ${whtBps / 100}% WHT)` : ""}.`);
      if (open === paidId) setOpen(null);
      await Promise.all([loadPayouts(month), load()]);
    } catch {
      setPayoutError("Network error recording payout. Please try again.");
    } finally {
      setPayoutBusy(false);
    }
  }

  function csv() {
    if (!payouts) return;
    const lines = [
      ["Partner", "Email", "Phone", "Bank / PromptPay notes", "Completed rides", "Commission (THB)", "Unpaid (THB)"]
        .map(csvCell)
        .join(","),
      ...payouts.map((p) =>
        [p.name, p.email, p.phone, p.notes, p.rides, p.amount, p.unpaid].map(csvCell).join(","),
      ),
    ];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`\uFEFF${lines.join("\n")}`], { type: "text/csv;charset=utf-8" }));
    a.download = `waydidi-partner-payouts-${month}.csv`;
    a.click();
  }

  function openPartnerForm(next: typeof EMPTY) {
    setForm(next);
    setError("");
    setPingResult(null);
    setDeliveriesOpen(false);
    setDeliveries(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setError("");
    const payload: Record<string, unknown> = {
      id: form.id,
      name: form.name,
      slug: form.slug,
      code: form.code,
      email: form.email,
      phone: form.phone,
      kind: form.kind,
      commissionPercent: form.commissionPercent,
      discountPercent: form.discountPercent,
      status: form.status,
      notes: form.notes,
      autoApplyDiscount: form.autoApplyDiscount,
      postbackUrl: form.postbackUrl.trim(),
      clearPostbackSecret: form.clearPostbackSecret,
    };
    if (form.postbackSecret.trim()) {
      payload.postbackSecret = form.postbackSecret.trim();
    }
    const r = await fetch("/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) {
      setError(d.error ?? "Couldn't save.");
      return;
    }
    setForm(null);
    void load();
  }

  async function loadDeliveries(id: string) {
    setDeliveriesLoading(true);
    try {
      const r = await fetch(`/api/admin/affiliates?deliveries=${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      const d = (await r.json().catch(() => ({}))) as { deliveries?: PostbackDelivery[] };
      setDeliveries(r.ok && Array.isArray(d.deliveries) ? d.deliveries : []);
    } catch {
      setDeliveries([]);
    } finally {
      setDeliveriesLoading(false);
    }
  }

  async function toggleDeliveries(id: string) {
    if (deliveriesOpen) {
      setDeliveriesOpen(false);
      return;
    }
    setDeliveriesOpen(true);
    await loadDeliveries(id);
  }

  async function sendTestPing(id: string) {
    if (pingBusy) return;
    setPingBusy(true);
    setPingResult(null);
    try {
      const r = await fetch("/api/admin/affiliates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test-postback", id }),
      });
      const d = (await r.json().catch(() => ({}))) as {
        ok?: boolean;
        statusCode?: number | null;
        durationMs?: number;
        error?: string;
      };
      if (r.ok && d.ok) {
        const ms = typeof d.durationMs === "number" ? ` · ${d.durationMs}ms` : "";
        setPingResult({ ok: true, text: `HTTP ${d.statusCode ?? 200}${ms}` });
      } else {
        const statusPart = d.statusCode ? `HTTP ${d.statusCode} · ` : "";
        setPingResult({ ok: false, text: `${statusPart}${d.error ?? "Test ping failed"}` });
      }
      if (deliveriesOpen) {
        await loadDeliveries(id);
      }
    } catch {
      setPingResult({ ok: false, text: "Network error sending test ping." });
    } finally {
      setPingBusy(false);
    }
  }

  async function showBookings(id: string) {
    if (open === id) {
      setOpen(null);
      return;
    }
    setOpen(id);
    setBookings(null);
    const r = await fetch(`/api/admin/affiliates?id=${encodeURIComponent(id)}`, { cache: "no-store" });
    setBookings(r.ok ? ((await r.json()) as { bookings: Booking[] }).bookings : []);
  }

  async function decide(a: Row, action: "approve" | "decline") {
    if (action === "decline" && !window.confirm(`Decline ${a.name}'s application?`)) return;
    const r = await fetch("/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, id: a.id }),
    });
    const d = (await r.json().catch(() => ({}))) as { emailed?: boolean; error?: string };
    if (!r.ok) window.alert(d.error ?? "Couldn't update.");
    else if (action === "approve")
      window.alert(
        d.emailed
          ? `${a.name} is approved. We emailed them their link, code and dashboard.`
          : `${a.name} is approved, but the welcome email couldn't be sent. Copy their dashboard link from the list and send it yourself.`,
      );
    void load();
  }

  async function newLink(a: Row) {
    if (!window.confirm(`Make a new dashboard link for ${a.name}? The old link stops working.`)) return;
    await fetch("/api/admin/affiliates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "new-link", id: a.id }),
    });
    void load();
  }

  async function updateHubStatus(partner: HubPartner, status: HubPartnerStatus) {
    if (status === "declined" && !window.confirm(`Decline Partner Hub application for ${partner.businessName}?`)) {
      return;
    }
    setHubActionId(partner.id);
    setHubError("");
    setHubNotice("");
    try {
      const r = await fetch("/api/admin/partner-hub/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partnerId: partner.id, status }),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) {
        setHubError(d.error ?? `Could not update ${partner.businessName}.`);
        return;
      }
      setHubNotice(`${partner.businessName} marked ${status}.`);
      await loadHubPartners();
    } catch {
      setHubError("Network error updating Partner Hub status.");
    } finally {
      setHubActionId(null);
    }
  }

  function openHubLoginModal(partner: HubPartner) {
    setHubLoginTarget(partner);
    setHubUsername(partner.username ?? "");
    setHubPassword("");
    const safeStatus: HubPartnerStatus =
      partner.status === "pending" ||
      partner.status === "approved" ||
      partner.status === "paused" ||
      partner.status === "declined"
        ? partner.status
        : "pending";
    setHubStatus(safeStatus);
    setHubAutoApplyDiscount(Boolean(partner.autoApplyDiscount));
    setHubModalError("");
  }

  async function submitHubLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!hubLoginTarget || hubModalBusy) return;
    const cleanUsername = hubUsername.trim().toLowerCase();
    const cleanPassword = hubPassword;

    if (cleanPassword && cleanPassword.length < 8) {
      setHubModalError("Password must be at least 8 characters.");
      return;
    }
    if (cleanUsername && !hubLoginTarget.hasPassword && !cleanPassword) {
      setHubModalError("Set a password (minimum 8 characters) when assigning a Partner ID for the first time.");
      return;
    }

    const payload: {
      partnerId: string;
      username?: string | null;
      password?: string;
      status?: HubPartnerStatus;
      autoApplyDiscount?: boolean;
    } = { partnerId: hubLoginTarget.id };

    if (cleanUsername && cleanUsername !== (hubLoginTarget.username ?? "")) {
      payload.username = cleanUsername;
    }
    if (cleanPassword) {
      payload.password = cleanPassword;
    }
    if (hubStatus !== hubLoginTarget.status) {
      payload.status = hubStatus;
    }
    if (hubAutoApplyDiscount !== Boolean(hubLoginTarget.autoApplyDiscount)) {
      payload.autoApplyDiscount = hubAutoApplyDiscount;
    }

    if (
      payload.username === undefined &&
      payload.password === undefined &&
      payload.status === undefined &&
      payload.autoApplyDiscount === undefined
    ) {
      setHubModalError("Enter a Partner ID, a new password, or change the account status or auto-discount setting.");
      return;
    }

    setHubModalBusy(true);
    setHubModalError("");
    try {
      const r = await fetch("/api/admin/partner-hub/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) {
        setHubModalError(d.error ?? "Could not save Partner Hub login.");
        return;
      }
      const name = hubLoginTarget.businessName;
      setHubLoginTarget(null);
      setHubPassword("");
      setHubNotice(`Partner Hub login updated for ${name}.`);
      await loadHubPartners();
    } catch {
      setHubModalError("Network error saving Partner Hub login.");
    } finally {
      setHubModalBusy(false);
    }
  }

  const applied = (rows ?? []).filter((r) => r.status === "applied");
  const partners = (rows ?? []).filter((r) => r.status === "active" || r.status === "paused");
  const totals = partners.reduce(
    (t, r) => ({
      bookings: t.bookings + r.bookings,
      sales: t.sales + r.sales,
      owed: t.owed + r.earned,
      pending: t.pending + r.pending,
    }),
    { bookings: 0, sales: 0, owed: 0, pending: 0 },
  );
  const pendingHubCount = (hubPartners ?? []).filter((p) => p.status === "pending").length;
  const field = "h-10 w-full rounded-lg border border-slate-300 px-3 text-[14px] outline-none focus:border-brand";

  const modalWhtAmount = payoutTarget
    ? payoutTarget.source === "partner_hub"
      ? Math.round((effectiveGross * 100 * whtBps) / 10000) / 100
      : Math.round((effectiveGross * whtBps) / 10000)
    : 0;
  const modalNetPayout = payoutTarget
    ? Math.max(0, Math.round((effectiveGross - modalWhtAmount) * 100) / 100)
    : 0;

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Bookings via partners", String(totals.bookings)],
          ["Sales", thb(totals.sales)],
          ["Commission owed (completed)", thb(totals.owed)],
          ["Pending (upcoming rides)", thb(totals.pending)],
        ].map(([k, v]) => (
          <div key={k} className={`${box} p-4`}>
            <p className="text-[12.5px] text-slate-500">{k}</p>
            <p className="mt-1 text-[22px] font-bold">{v}</p>
          </div>
        ))}
      </div>

      {payoutNotice && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[13.5px] font-semibold text-emerald-800">
          {payoutNotice}
        </p>
      )}

      {applied.length > 0 && (
        <section className={`${box} border-[#F6B46E]`}>
          <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
            <h2 className="text-[15px] font-bold">New applications</h2>
            <span className="rounded-full bg-brand-tint px-2 py-0.5 text-[12px] font-bold text-brand-darker">
              {applied.length} waiting
            </span>
          </div>
          <ul className="divide-y divide-slate-100">
            {applied.map((a) => (
              <li
                key={a.id}
                className="grid gap-2 px-4 py-3 text-[13.5px] sm:grid-cols-[1fr_auto] sm:items-start"
              >
                <div className="min-w-0">
                  <p className="font-semibold">
                    {a.name}{" "}
                    <span className="font-normal text-slate-500">
                      · {KINDS.find(([k]) => k === a.kind)?.[1] ?? a.kind}
                      {a.audience ? ` · ${a.audience}` : ""}
                    </span>
                  </p>
                  <p className="text-slate-600">
                    {a.email}
                    {a.phone ? ` · ${a.phone}` : ""}
                    {a.website ? (
                      <>
                        {" "}
                        ·{" "}
                        <a
                          href={/^https?:\/\//.test(a.website) ? a.website : `https://${a.website}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-brand-darker underline"
                        >
                          {a.website}
                        </a>
                      </>
                    ) : null}
                  </p>
                  {a.pitch && (
                    <p className="mt-1 whitespace-pre-line rounded-lg bg-slate-50 p-2 text-slate-700">{a.pitch}</p>
                  )}
                  <p className="mt-1 text-[12px] text-slate-500">
                    Will get: waydidi.com/?ref={a.slug} · code {a.code} · {a.commission_percent}% /{" "}
                    {a.discount_percent}% off (change with Edit before approving)
                  </p>
                </div>
                <div className="flex gap-1.5 sm:justify-end">
                  <button
                    type="button"
                    onClick={() => void decide(a, "approve")}
                    className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      openPartnerForm({
                        ...EMPTY,
                        id: a.id,
                        name: a.name,
                        slug: a.slug,
                        code: a.code,
                        email: a.email ?? "",
                        phone: a.phone ?? "",
                        kind: a.kind,
                        commissionPercent: String(a.commission_percent),
                        discountPercent: String(a.discount_percent),
                        status: "applied",
                        notes: a.notes ?? "",
                        autoApplyDiscount: Boolean(a.autoApplyDiscount),
                        postbackUrl: a.postbackUrl ?? "",
                        savedPostbackUrl: a.postbackUrl ?? "",
                        hasPostbackSecret: Boolean(a.hasPostbackSecret),
                        postbackSecretLast4: a.postbackSecretLast4 ?? "",
                      });
                    }}
                    className="rounded-lg px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void decide(a, "decline")}
                    className="rounded-lg px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={box}>
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="text-[15px] font-bold">Affiliate partners</h2>
          <button
            type="button"
            onClick={() => openPartnerForm({ ...EMPTY })}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand px-4 text-[13.5px] font-bold text-ink transition hover:bg-brand-hover"
          >
            <Plus size={16} />
            Add partner
          </button>
        </div>
        {rows === null ? (
          <p className="p-4 text-slate-500">Loading…</p>
        ) : partners.length === 0 ? (
          <p className="p-4 text-[14px] text-slate-500">
            No partners yet. Add your first one: they get a link like waydidi.com/?ref=name and a code for their
            followers.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-[13.5px]">
              <thead className="text-[12px] text-slate-500">
                <tr>
                  <th className="px-4 py-2">Partner</th>
                  <th className="px-2 py-2">Link · code</th>
                  <th className="px-2 py-2">Rate</th>
                  <th className="px-2 py-2">Clicks (30d)</th>
                  <th className="px-2 py-2">Bookings</th>
                  <th className="px-2 py-2">Sales</th>
                  <th className="px-2 py-2">Owed</th>
                  <th className="px-2 py-2">Pending</th>
                  <th className="pl-2 pr-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {partners.map((a) => (
                  <Fragment key={a.id}>
                    <tr className="align-middle">
                      <td className="px-4 py-3">
                        <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                          <span>{a.name}</span>
                          {a.status === "paused" && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                              Paused
                            </span>
                          )}
                          {a.autoApplyDiscount && (
                            <span
                              data-partner-auto-discount-pill="true"
                              className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700"
                            >
                              Auto-discount
                            </span>
                          )}
                          {Boolean(a.postbackUrl) && (
                            <span
                              data-partner-webhook-pill="true"
                              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700"
                            >
                              <Webhook size={11} aria-hidden="true" />
                              Webhook
                            </span>
                          )}
                        </p>
                        <p className="text-[12px] text-slate-500">
                          {KINDS.find(([k]) => k === a.kind)?.[1] ?? a.kind}
                          {a.email ? ` · ${a.email}` : ""}
                        </p>
                      </td>
                      <td className="px-2 py-3">
                        <span className="flex items-center gap-1 font-mono text-[12.5px]">
                          waydidi.com/?ref={a.slug}
                          <CopyButton text={`https://waydidi.com/?ref=${a.slug}`} />
                        </span>
                        <span className="flex items-center gap-1 font-mono text-[12.5px] text-brand-darker">
                          {a.code}
                          <CopyButton text={a.code} />
                        </span>
                        <span className="flex items-center gap-1 text-[12px] text-slate-500">
                          Dashboard link
                          <CopyButton text={a.dashboardUrl} />
                          <button
                            type="button"
                            onClick={() => void newLink(a)}
                            className="font-semibold underline underline-offset-2 hover:text-brand-darker"
                          >
                            New
                          </button>
                        </span>
                      </td>
                      <td className="px-2 py-3 text-[12.5px]">
                        <span className="font-semibold">
                          {a.tier} · {a.rate}%
                        </span>{" "}
                        to them
                        <br />
                        <span className="text-slate-500">
                          {a.discount_percent}% off with code · {a.completed} rides
                        </span>
                      </td>
                      <td className="px-2 py-3">{a.clicks30}</td>
                      <td className="px-2 py-3">{a.bookings}</td>
                      <td className="whitespace-nowrap px-2 py-3">{thb(a.sales)}</td>
                      <td className="whitespace-nowrap px-2 py-3 font-semibold text-emerald-700">
                        <span>{thb(a.earned)}</span>
                        {typeof a.readyToPay === "number" && typeof a.inHold === "number" && a.inHold > 0 && (
                          <span className="mt-0.5 block text-[11px] font-medium text-slate-500">
                            Ready {thb(a.readyToPay)} · 14d hold {thb(a.inHold)}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-3 text-amber-700">{thb(a.pending)}</td>
                      <td className="whitespace-nowrap pl-2 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => setQr(a)}
                          className="rounded-lg px-2 py-1 font-semibold text-slate-600 hover:bg-slate-100"
                        >
                          QR
                        </button>
                        <button
                          type="button"
                          onClick={() => void showBookings(a.id)}
                          className="rounded-lg px-2 py-1 font-semibold text-brand-darker hover:bg-brand-wash"
                        >
                          {open === a.id ? "Hide" : "Bookings"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            openPartnerForm({
                              ...EMPTY,
                              id: a.id,
                              name: a.name,
                              slug: a.slug,
                              code: a.code,
                              email: a.email ?? "",
                              phone: a.phone ?? "",
                              kind: a.kind,
                              commissionPercent: String(a.commission_percent),
                              discountPercent: String(a.discount_percent),
                              status: a.status,
                              notes: a.notes ?? "",
                              autoApplyDiscount: Boolean(a.autoApplyDiscount),
                              postbackUrl: a.postbackUrl ?? "",
                              savedPostbackUrl: a.postbackUrl ?? "",
                              hasPostbackSecret: Boolean(a.hasPostbackSecret),
                              postbackSecretLast4: a.postbackSecretLast4 ?? "",
                            });
                          }}
                          className="rounded-lg px-2 py-1 font-semibold text-slate-600 hover:bg-slate-100"
                        >
                          Edit
                        </button>
                        {a.earned > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              openPayoutModal({
                                source: "affiliate",
                                id: a.id,
                                name: a.name,
                                gross: a.earned,
                                readyToPay: a.readyToPay,
                                inHold: a.inHold,
                                payoutSummary: a.payoutSummary,
                              })
                            }
                            className="ml-1 rounded-lg bg-plum px-2.5 py-1 font-semibold text-white hover:opacity-90"
                          >
                            Mark paid
                          </button>
                        )}
                      </td>
                    </tr>
                    {open === a.id && (
                      <tr>
                        <td colSpan={9} className="bg-slate-50 px-4 py-3">
                          {bookings === null ? (
                            <p className="text-slate-500">Loading…</p>
                          ) : bookings.length === 0 ? (
                            <p className="text-slate-500">No bookings yet.</p>
                          ) : (
                            <table className="w-full text-[13px]">
                              <thead className="text-slate-500">
                                <tr>
                                  <th className="py-1 text-left">Booking</th>
                                  <th className="text-left">Ride</th>
                                  <th className="text-left">Via</th>
                                  <th className="text-left">Paid by customer</th>
                                  <th className="text-left">Commission</th>
                                </tr>
                              </thead>
                              <tbody>
                                {bookings.map((b) => (
                                  <tr key={b.booking_reference} className="border-t border-slate-200">
                                    <td className="py-1.5 font-mono">{b.booking_reference}</td>
                                    <td>
                                      {b.pickup_date} · {b.customer_name} · {b.pickup} → {b.dropoff}
                                    </td>
                                    <td>{b.via === "code" ? "Code" : "Link"}</td>
                                    <td>
                                      {thb(b.fare_before_discount - b.discount)}
                                      {b.discount > 0 && (
                                        <span className="text-slate-500"> ({thb(b.discount)} off)</span>
                                      )}
                                    </td>
                                    <td>
                                      <span
                                        className={`rounded-full px-2 py-0.5 text-[11.5px] font-bold ${
                                          b.state === "cancelled"
                                            ? "bg-slate-100 text-slate-500 line-through"
                                            : b.paid_at
                                              ? "bg-emerald-50 text-emerald-700"
                                              : b.state === "earned"
                                                ? "bg-brand-tint text-brand-darker"
                                                : "bg-amber-50 text-amber-800"
                                        }`}
                                      >
                                        {thb(b.commission)}{" "}
                                        {b.state === "cancelled"
                                          ? "cancelled"
                                          : b.paid_at
                                            ? "paid"
                                            : b.state === "earned"
                                              ? "owed"
                                              : "pending"}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Partner Hub Applications & Accounts (Hotels & Stores) */}
      <section className={box} data-partner-hub-admin="true">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Building2 size={16} className="text-brand-deep" aria-hidden="true" />
            <h2 className="text-[15px] font-bold">Partner Hub accounts (Hotels &amp; Stores)</h2>
            {pendingHubCount > 0 && (
              <span className="rounded-full bg-brand-tint px-2 py-0.5 text-[12px] font-bold text-brand-darker">
                {pendingHubCount} pending
              </span>
            )}
          </div>
          <span className="text-[12px] text-slate-500">Sign-in portal: /partner/sign-in</span>
        </div>

        {hubError && (
          <p role="alert" className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">
            {hubError}
          </p>
        )}
        {hubNotice && (
          <p role="status" className="mx-4 mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] font-semibold text-emerald-800">
            {hubNotice}
          </p>
        )}

        {hubPartners === null ? (
          <p className="p-4 text-slate-500">Loading Partner Hub accounts…</p>
        ) : hubPartners.length === 0 ? (
          <p className="p-4 text-[14px] text-slate-500">
            No Partner Hub applications yet. Hotels and stores applying from /partners appear here for approval and
            login setup.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-[13.5px]">
              <thead className="text-[12px] text-slate-500">
                <tr>
                  <th className="px-4 py-2">Business</th>
                  <th>Referral code</th>
                  <th>Status</th>
                  <th>Portal login</th>
                  <th className="pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hubPartners.map((p) => {
                  const [statusLabel, statusClass] =
                    HUB_STATUS_STYLE[p.status] ?? [p.status, "bg-slate-100 text-slate-700 border-slate-200"];
                  const acting = hubActionId === p.id;
                  return (
                    <tr key={p.id} className="align-middle">
                      <td className="px-4 py-3">
                        <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                          <span>{p.businessName}</span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600">
                            {p.category}
                          </span>
                          {p.autoApplyDiscount && (
                            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                              Auto-discount
                            </span>
                          )}
                        </p>
                        <p className="text-[12px] text-slate-500">
                          {p.contactName} · {p.email}
                        </p>
                      </td>
                      <td>
                        <span className="inline-flex items-center gap-1 font-mono text-[12.5px] font-semibold text-brand-darker">
                          {p.referralCode}
                          <CopyButton text={p.referralCode} />
                        </span>
                      </td>
                      <td>
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11.5px] font-bold ${statusClass}`}>
                          {statusLabel}
                        </span>
                      </td>
                      <td>
                        {p.hasPassword ? (
                          <div className="text-[12.5px]">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11.5px] font-bold text-emerald-800">
                              Has login
                            </span>
                            {p.username && (
                              <span className="mt-0.5 block font-mono text-[11.5px] text-slate-600">
                                ID: {p.username}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[11.5px] font-semibold text-amber-900">
                            No password set
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap pr-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {p.status !== "approved" && (
                            <button
                              type="button"
                              disabled={acting}
                              onClick={() => void updateHubStatus(p, "approved")}
                              className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[12.5px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                            >
                              Approve
                            </button>
                          )}
                          {p.status === "approved" && (
                            <button
                              type="button"
                              disabled={acting}
                              onClick={() => void updateHubStatus(p, "paused")}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              Pause
                            </button>
                          )}
                          {p.status === "pending" && (
                            <button
                              type="button"
                              disabled={acting}
                              onClick={() => void updateHubStatus(p, "declined")}
                              className="rounded-lg px-2.5 py-1 text-[12.5px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              Decline
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => openHubLoginModal(p)}
                            className="inline-flex items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-[12.5px] font-bold text-ink transition hover:bg-brand-hover disabled:opacity-50"
                          >
                            <KeyRound size={13} aria-hidden="true" />
                            Set login
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Partner Hub Payouts (Hotels & Stores) */}
      <section className={box} data-partner-hub-payouts="true">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Wallet size={16} className="text-brand-deep" aria-hidden="true" />
            <h2 className="text-[15px] font-bold">Partner Hub payouts (Hotels &amp; Stores)</h2>
            {hubHoldCutoff && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-semibold text-slate-600">
                14d hold cutoff: {hubHoldCutoff}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <select
              value={hubPayoutMonth}
              onChange={(e) => setHubPayoutMonth(e.target.value)}
              aria-label="Partner Hub payout month"
              className="h-9 rounded-lg border border-slate-300 px-2.5 text-[13.5px]"
            >
              <option value="">All unpaid</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {hubPayoutError && (
          <p role="alert" className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">
            {hubPayoutError}
          </p>
        )}

        {hubPayouts === null ? (
          <p className="p-4 text-slate-500">Loading Partner Hub payouts…</p>
        ) : hubPayouts.length === 0 ? (
          <p className="p-4 text-[14px] text-slate-500">
            {hubPayoutMonth
              ? "No Partner Hub completed rides found in this month."
              : "No Partner Hub partners with completed rides yet."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-[13.5px]">
              <thead className="text-[12px] text-slate-500">
                <tr>
                  <th className="px-4 py-2">Partner</th>
                  <th className="px-2 py-2">Payout profile</th>
                  <th className="px-2 py-2">Rides</th>
                  <th className="px-2 py-2">Unpaid</th>
                  <th className="px-2 py-2">Paid</th>
                  <th className="pl-2 pr-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hubPayouts.map((p) => {
                  const unpaidThb = minorToThb(p.unpaidMinor);
                  const eligibleThb = minorToThb(p.eligibleMinor);
                  const heldThb = minorToThb(p.heldMinor);
                  const paidThb = minorToThb(p.paidMinor);
                  const minThb = minorToThb(p.minPayoutMinor);
                  const profile = p.payoutProfile;
                  return (
                    <tr key={p.id} className="align-middle">
                      <td className="px-4 py-3">
                        <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                          <span>{p.businessName}</span>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600">
                            {p.category}
                          </span>
                        </p>
                        <p className="text-[12px] text-slate-500">
                          {p.email}
                          {p.phone ? ` · ${p.phone}` : ""}
                        </p>
                      </td>
                      <td className="max-w-[290px] px-2 py-3 text-[12.5px] text-slate-600">
                        {profile?.configured ? (
                          <div
                            data-hub-payout-profile-badge="true"
                            className="inline-flex flex-col gap-0.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[12px] text-slate-800"
                          >
                            <span className="font-semibold text-ink">
                              {formatPayoutMethodLabel(profile)} · {profile.accountName}
                            </span>
                            <span className="font-mono text-[11.5px] text-slate-600">
                              {profile.accountNumberMasked} · {profile.defaultWhtBps / 100}% WHT
                            </span>
                          </div>
                        ) : (
                          <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11.5px] font-semibold text-slate-500">
                            No payout profile set
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-3 text-[12.5px] text-slate-700">
                        <span className="font-semibold text-ink">{p.unpaidRides}</span> unpaid
                        <span className="block text-[11.5px] text-slate-500">{p.paidRides} paid</span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-3">
                        <span className={p.unpaidMinor > 0 ? "font-semibold text-emerald-700" : "text-slate-400"}>
                          {p.unpaidMinor > 0 ? thb(unpaidThb) : "Settled"}
                        </span>
                        {p.unpaidMinor > 0 && (
                          <span className="mt-0.5 block text-[11.5px] text-slate-600">
                            Ready: <strong className="text-emerald-700">{thb(eligibleThb)}</strong>
                            {p.heldMinor > 0 && (
                              <>
                                {" "}· 14d hold: <strong className="text-amber-800">{thb(heldThb)}</strong>
                              </>
                            )}
                          </span>
                        )}
                        {p.unpaidMinor > 0 && p.meetsThreshold === false && (
                          <span className="mt-1 inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            Below {thb(minThb)} min
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2 py-3">
                        <span className="font-semibold text-ink">{thb(paidThb)}</span>
                        {p.lastSettledAt && (
                          <span className="mt-0.5 block text-[11.5px] text-slate-500">
                            Last {formatShortDate(p.lastSettledAt)}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap pl-2 pr-4 text-right">
                        {p.unpaidMinor > 0 && (
                          <button
                            type="button"
                            data-hub-mark-paid={p.id}
                            onClick={() =>
                              openPayoutModal({
                                source: "partner_hub",
                                id: p.id,
                                name: p.businessName,
                                gross: unpaidThb,
                                month: hubPayoutMonth || undefined,
                                readyToPay: eligibleThb,
                                inHold: heldThb,
                                defaultWhtBps: p.defaultWhtBps,
                                payoutSummary: p.payoutProfile,
                              })
                            }
                            className="rounded-lg bg-plum px-3 py-1.5 font-semibold text-white hover:opacity-90"
                          >
                            Mark paid
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={box}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="text-[15px] font-bold">Monthly payouts</h2>
          <div className="flex items-center gap-2">
            <select
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              aria-label="Month"
              className="h-9 rounded-lg border border-slate-300 px-2 text-[13.5px]"
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={csv}
              disabled={!payouts?.length}
              className="h-9 rounded-lg border border-slate-300 px-3 text-[13px] font-semibold disabled:opacity-50"
            >
              Download CSV
            </button>
          </div>
        </div>
        {payouts === null ? (
          <p className="p-4 text-slate-500">Loading…</p>
        ) : payouts.length === 0 ? (
          <p className="p-4 text-[14px] text-slate-500">No completed partner rides in this month.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[13.5px]">
              <thead className="text-[12px] text-slate-500">
                <tr>
                  <th className="px-4 py-2">Partner</th>
                  <th className="px-2 py-2">Pay to</th>
                  <th className="px-2 py-2">Rides</th>
                  <th className="px-2 py-2">Commission</th>
                  <th className="px-2 py-2">Unpaid</th>
                  <th className="pl-2 pr-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payouts.map((p) => {
                  const summary = p.payoutSummary;
                  const minThb = p.minPayoutThb ?? 1000;
                  return (
                    <tr key={p.id} className="align-middle">
                      <td className="px-4 py-3">
                        <p className="font-semibold">{p.name}</p>
                        <p className="text-[12px] text-slate-500">
                          {p.email ?? ""}
                          {p.phone ? ` · ${p.phone}` : ""}
                        </p>
                      </td>
                      <td className="max-w-[290px] px-2 py-3 text-[12.5px] text-slate-600">
                        {summary?.configured ? (
                          <div
                            data-admin-payout-profile-badge="true"
                            className="inline-flex flex-col gap-0.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[12px] text-slate-800"
                          >
                            <span className="font-semibold text-ink">
                              {formatPayoutMethodLabel(summary)} · {summary.accountName}
                            </span>
                            <span className="font-mono text-[11.5px] text-slate-600">
                              {summary.accountNumberMasked} · {summary.defaultWhtBps / 100}% WHT
                            </span>
                          </div>
                        ) : p.notes ? (
                          <span className="whitespace-pre-line">{p.notes}</span>
                        ) : (
                          <span className="text-slate-400">No bank details yet (add with Edit)</span>
                        )}
                      </td>
                      <td className="px-2 py-3">{p.rides}</td>
                      <td className="whitespace-nowrap px-2 py-3">{thb(p.amount)}</td>
                      <td className="whitespace-nowrap px-2 py-3">
                        <span className={p.unpaid ? "font-semibold text-emerald-700" : "text-slate-400"}>
                          {p.unpaid ? thb(p.unpaid) : "Paid"}
                        </span>
                        {p.unpaid > 0 && (typeof p.readyToPay === "number" || typeof p.inHold === "number") && (
                          <span className="mt-0.5 block text-[11.5px] text-slate-600">
                            Ready: <strong className="text-emerald-700">{thb(p.readyToPay ?? 0)}</strong>
                            {(p.inHold ?? 0) > 0 && (
                              <>
                                {" "}· 14d hold: <strong className="text-amber-800">{thb(p.inHold ?? 0)}</strong>
                              </>
                            )}
                          </span>
                        )}
                        {p.unpaid > 0 && p.meetsThreshold === false && (
                          <span className="mt-1 inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            Below {thb(minThb)} min
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap pl-2 pr-4 text-right">
                        {p.unpaid > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              openPayoutModal({
                                source: "affiliate",
                                id: p.id,
                                name: p.name,
                                gross: p.unpaid,
                                month,
                                readyToPay: p.readyToPay,
                                inHold: p.inHold,
                                payoutSummary: p.payoutSummary,
                              })
                            }
                            className="rounded-lg bg-plum px-3 py-1.5 font-semibold text-white hover:opacity-90"
                          >
                            Mark paid
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-slate-100 px-4 py-2 text-[12px] text-slate-500">
          Rides count in the month of their pickup date, once completed. Tiers: Silver after 10 lifetime completed
          rides (+2%), Gold after 30 (+4%), on top of each partner&apos;s own rate; the rate is fixed on each booking
          when it&apos;s made.
        </p>
      </section>

      <section className={box}>
        <div className="border-b border-slate-100 px-4 py-3">
          <h2 className="text-[15px] font-bold">Content kit prices</h2>
          <p className="text-[12.5px] text-slate-500">
            &quot;From&quot; price per car shown in the partners&apos; ready-made captions (EN / TH / ZH). Leave empty
            to leave the price out.
          </p>
        </div>
        {kit && (
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {KIT_ROUTES.map((r) => (
              <label key={r.id} className="grid gap-1 text-[13px] font-semibold">
                {r.title.en}
                <span className="flex items-center rounded-lg border border-slate-300 px-3 focus-within:border-brand">
                  <span className="text-slate-400">฿</span>
                  <input
                    inputMode="numeric"
                    value={kit[r.id] ?? ""}
                    onChange={(e) => setKit({ ...kit, [r.id]: e.target.value.replace(/\D/g, "") })}
                    placeholder="e.g. 1200"
                    className="h-10 w-full bg-transparent px-1.5 font-normal outline-none"
                  />
                </span>
              </label>
            ))}
          </div>
        )}
        <div className="flex items-center gap-3 border-t border-slate-100 px-4 py-3">
          <button
            type="button"
            onClick={() => void saveKit()}
            className="h-9 rounded-lg bg-plum px-4 text-[13px] font-semibold text-white"
          >
            Save prices
          </button>
          {kitMsg && <span className="text-[13px] font-semibold text-brand-darker">{kitMsg}</span>}
        </div>
      </section>

      <Modal open={!!qr} onClose={() => setQr(null)} className="max-w-sm rounded-2xl p-6 shadow-2xl">
        {qr && (
          <>
            <ModalClose
              aria-label="Close"
              className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100"
            >
              <X size={20} />
            </ModalClose>
            <ModalTitle className="text-[18px] font-bold">{qr.name}</ModalTitle>
            <p className="mb-3 text-[13px] text-slate-500">waydidi.com/?ref={qr.slug}</p>
            <PartnerQr
              url={`https://waydidi.com/?ref=${qr.slug}`}
              name={qr.name}
              code={qr.code}
              discount={qr.discount_percent}
            />
          </>
        )}
      </Modal>

      {/* V2 Payout Modal */}
      {payoutTarget && (
        <Modal
          open
          onClose={() => setPayoutTarget(null)}
          locked={payoutBusy}
          onInteractOutside={(e) => e.preventDefault()}
          asChild
        >
          <form
            onSubmit={submitPayout}
            data-affiliate-payout-modal="true"
            className="max-h-[92dvh] max-w-md overflow-y-auto rounded-2xl p-6 shadow-2xl"
          >
            <ModalClose
              aria-label="Close"
              className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100"
            >
              <X size={20} />
            </ModalClose>
            <ModalTitle className="text-[19px] font-bold text-ink">Record partner payout</ModalTitle>
            <p className="mt-1 text-[13.5px] text-slate-600">
              <strong className="text-ink">{payoutTarget.name}</strong> ·{" "}
              {payoutTarget.month ? formatMonthLabel(payoutTarget.month) : "All unpaid completed rides"}
            </p>

            <div className="mt-4 space-y-4">
              {payoutTarget.payoutSummary?.configured && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[12.5px] text-slate-800">
                  <p className="font-bold text-ink">
                    {formatPayoutMethodLabel(payoutTarget.payoutSummary)} · {payoutTarget.payoutSummary.accountName}
                  </p>
                  <p className="mt-0.5 font-mono text-[12px] text-slate-600">
                    {payoutTarget.payoutSummary.accountNumberMasked} · Default WHT{" "}
                    {payoutTarget.payoutSummary.defaultWhtBps / 100}%
                  </p>
                </div>
              )}

              {hasHoldSplit && (
                <label
                  data-include-held-checkbox="true"
                  className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[12.5px] font-semibold text-amber-950"
                >
                  <input
                    type="checkbox"
                    checked={includeHeld}
                    onChange={(e) => {
                      setIncludeHeld(e.target.checked);
                      setPayoutError("");
                    }}
                    className="mt-0.5 size-4 shrink-0 accent-brand"
                  />
                  <span>
                    Include completed rides still in 14-day refund hold (+{thb(heldBonusAmount)})
                  </span>
                </label>
              )}

              <fieldset>
                <legend className="text-[13px] font-semibold text-ink">Withholding Tax (WHT)</legend>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {WHT_OPTIONS.map((opt) => {
                    const active = whtBps === opt.bps;
                    return (
                      <button
                        key={opt.bps}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setWhtBps(opt.bps)}
                        className={`cursor-pointer rounded-xl border px-3 py-2 text-left transition ${
                          active
                            ? "border-brand bg-brand text-ink shadow-xs"
                            : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <span className="block text-[15px] font-bold">{opt.label}</span>
                        <span className={`block text-[11px] ${active ? "text-ink/85" : "text-slate-500"}`}>
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <label className="grid gap-1 text-[13px] font-semibold text-ink">
                Transfer reference <span className="font-normal text-slate-500">(optional bank / PromptPay ref)</span>
                <input
                  value={transferReference}
                  onChange={(e) => setTransferReference(e.target.value)}
                  placeholder="e.g. KBANK-20261208-01"
                  maxLength={120}
                  className={field}
                />
              </label>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-[13.5px]">
                <div className="flex items-center justify-between text-slate-600">
                  <span>
                    {hasHoldSplit && !includeHeld
                      ? "Gross ready commission (past 14d hold)"
                      : "Gross unpaid commission"}
                  </span>
                  <span className="font-semibold text-ink">{thb(effectiveGross)}</span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-slate-600">
                  <span>Withholding tax ({whtBps / 100}%)</span>
                  <span className="font-semibold text-slate-700">−{thb(modalWhtAmount)}</span>
                </div>
                <div className="mt-2 flex items-baseline justify-between border-t border-slate-200 pt-2">
                  <span className="font-bold text-ink">Net payout</span>
                  <span className="text-[20px] font-extrabold text-emerald-700">{thb(modalNetPayout)}</span>
                </div>
              </div>
            </div>

            {payoutError && (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">
                {payoutError}
              </p>
            )}

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={payoutBusy}
                onClick={() => setPayoutTarget(null)}
                className="h-11 rounded-xl border border-slate-300 bg-white px-4 text-[14px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={payoutBusy || effectiveGross <= 0}
                className="h-11 flex-1 rounded-xl bg-brand font-bold text-ink transition hover:bg-brand-hover disabled:opacity-60"
              >
                {payoutBusy ? "Recording payout…" : `Confirm payout (${thb(modalNetPayout)})`}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Partner Hub Set Login Modal */}
      {hubLoginTarget && (
        <Modal
          open
          onClose={() => setHubLoginTarget(null)}
          locked={hubModalBusy}
          onInteractOutside={(e) => e.preventDefault()}
          asChild
        >
          <form
            onSubmit={submitHubLogin}
            data-partner-hub-login-modal="true"
            className="max-h-[92dvh] max-w-md overflow-y-auto rounded-2xl p-6 shadow-2xl"
          >
            <ModalClose
              aria-label="Close"
              className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100"
            >
              <X size={20} />
            </ModalClose>
            <ModalTitle className="text-[19px] font-bold text-ink">Partner Hub login</ModalTitle>
            <p className="mt-1 text-[13px] text-slate-600">
              <strong className="text-ink">{hubLoginTarget.businessName}</strong> · {hubLoginTarget.email} (
              <span className="font-mono">{hubLoginTarget.referralCode}</span>)
            </p>

            <div className="mt-4 grid gap-3">
              <label className="grid gap-1 text-[13px] font-semibold text-ink">
                Partner ID / Username
                <input
                  value={hubUsername}
                  onChange={(e) => setHubUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ""))}
                  placeholder="e.g. siam.grand.hotel"
                  maxLength={50}
                  className={field}
                />
                <span className="text-[11.5px] font-normal text-slate-500">
                  3–50 characters (letters, numbers, dots, underscores, hyphens). Partners can also sign in with their
                  work email.
                </span>
              </label>

              <label className="grid gap-1 text-[13px] font-semibold text-ink">
                {hubLoginTarget.hasPassword ? "New password (optional)" : "Password (required, min 8 chars)"}
                <input
                  type="password"
                  autoComplete="new-password"
                  value={hubPassword}
                  onChange={(e) => setHubPassword(e.target.value)}
                  placeholder={hubLoginTarget.hasPassword ? "Leave blank to keep existing password" : "Minimum 8 characters"}
                  minLength={hubPassword ? 8 : undefined}
                  maxLength={200}
                  className={field}
                />
              </label>

              <label className="grid gap-1 text-[13px] font-semibold text-ink">
                Account status
                <select
                  value={hubStatus}
                  onChange={(e) => setHubStatus(e.target.value as HubPartnerStatus)}
                  className={field}
                >
                  <option value="pending">Pending</option>
                  <option value="approved">Approved (can sign in)</option>
                  <option value="paused">Paused</option>
                  <option value="declined">Declined</option>
                </select>
              </label>

              <label
                data-hub-auto-discount-toggle="true"
                className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[13px] font-semibold text-ink"
              >
                <input
                  type="checkbox"
                  checked={hubAutoApplyDiscount}
                  onChange={(e) => setHubAutoApplyDiscount(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-brand"
                />
                <span>
                  Auto-apply discount on <code className="font-mono">?ref=</code> link
                  <span className="mt-0.5 block text-[11.5px] font-normal text-slate-600">
                    Guests clicking this partner&apos;s referral link get their discount automatically at checkout (never
                    stacks with explicit promo codes).
                  </span>
                </span>
              </label>
            </div>

            {hubModalError && (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-700">
                {hubModalError}
              </p>
            )}

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={hubModalBusy}
                onClick={() => setHubLoginTarget(null)}
                className="h-11 rounded-xl border border-slate-300 bg-white px-4 text-[14px] font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={hubModalBusy}
                className="h-11 flex-1 rounded-xl bg-brand font-bold text-ink transition hover:bg-brand-hover disabled:opacity-60"
              >
                {hubModalBusy ? "Saving login…" : "Save login"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      <p className="text-[12.5px] text-slate-500">
        Commission is earned when the ride is completed, on what the customer actually paid. Cancelled rides earn
        nothing. A partner link is remembered for 30 days (the last link clicked wins); a partner&apos;s code also gives
        the customer their discount. Partners can&apos;t earn on their own bookings, and store (QR) bookings don&apos;t
        count.
      </p>

      {form && (
        <Modal
          open
          onClose={() => setForm(null)}
          locked={busy}
          onInteractOutside={(e) => e.preventDefault()}
          asChild
        >
          <form onSubmit={save} className="max-h-[92dvh] max-w-lg overflow-y-auto rounded-2xl p-6 shadow-2xl">
            <ModalClose
              aria-label="Close"
              className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100"
            >
              <X size={20} />
            </ModalClose>
            <ModalTitle className="text-[20px] font-bold">{form.id ? "Edit partner" : "Add partner"}</ModalTitle>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-[13px] font-semibold sm:col-span-2">
                Name
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className={field}
                  placeholder="e.g. Mint Travels"
                />
              </label>
              <label className="grid gap-1 text-[13px] font-semibold">
                Link name
                <input
                  required
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
                  className={field}
                  placeholder="mint"
                />
                <span className="font-normal text-slate-500">waydidi.com/?ref={form.slug || "…"}</span>
              </label>
              <label className="grid gap-1 text-[13px] font-semibold">
                Code
                <input
                  required
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })}
                  className={field}
                  placeholder="MINT5"
                />
                <span className="font-normal text-slate-500">Typed in the promo code box</span>
              </label>
              <label className="grid gap-1 text-[13px] font-semibold">
                Commission to partner (%)
                <input
                  required
                  inputMode="decimal"
                  value={form.commissionPercent}
                  onChange={(e) => setForm({ ...form, commissionPercent: e.target.value })}
                  className={field}
                />
              </label>
              <label className="grid gap-1 text-[13px] font-semibold">
                Customer discount with code (%)
                <input
                  required
                  inputMode="decimal"
                  value={form.discountPercent}
                  onChange={(e) => setForm({ ...form, discountPercent: e.target.value })}
                  className={field}
                />
              </label>
              <label className="grid gap-1 text-[13px] font-semibold">
                Email
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={field}
                />
              </label>
              <label className="grid gap-1 text-[13px] font-semibold">
                Phone
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className={field}
                />
              </label>
              <label className="grid gap-1 text-[13px] font-semibold">
                Type
                <select
                  value={form.kind}
                  onChange={(e) => setForm({ ...form, kind: e.target.value })}
                  className={field}
                >
                  {KINDS.map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              {form.status === "applied" ? (
                <div className="grid gap-1 text-[13px] font-semibold">
                  <span>Status</span>
                  <p
                    data-applied-status-lock="true"
                    className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] font-medium leading-snug text-amber-900"
                  >
                    Waiting for approval — use Approve button to activate and email partner
                  </p>
                </div>
              ) : (
                <label className="grid gap-1 text-[13px] font-semibold">
                  Status
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className={field}
                  >
                    <option value="active">Active</option>
                    <option value="paused">Paused (link and code stop working)</option>
                  </select>
                </label>
              )}
              <label
                data-affiliate-auto-discount-toggle="true"
                className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[13px] font-semibold text-ink sm:col-span-2"
              >
                <input
                  type="checkbox"
                  checked={form.autoApplyDiscount}
                  onChange={(e) => setForm({ ...form, autoApplyDiscount: e.target.checked })}
                  className="mt-0.5 size-4 shrink-0 accent-brand"
                />
                <span>
                  Auto-apply discount on <code className="font-mono">?ref=</code> link
                  <span className="mt-0.5 block text-[11.5px] font-normal text-slate-600">
                    Visitors clicking their link receive their customer discount automatically at checkout (never stacks
                    with explicit promo codes).
                  </span>
                </span>
              </label>

              <div
                data-affiliate-postback-section="true"
                className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 sm:col-span-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-ink">
                    <Webhook size={14} className="text-brand-deep" aria-hidden="true" />
                    S2S Postback Webhook (optional)
                  </span>
                  {form.hasPostbackSecret && (
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700">
                      Secret saved · ••••{form.postbackSecretLast4 || "****"}
                    </span>
                  )}
                </div>

                <label className="grid gap-1 text-[12.5px] font-semibold text-ink">
                  Postback URL (HTTPS)
                  <input
                    type="url"
                    value={form.postbackUrl}
                    onChange={(e) => setForm({ ...form, postbackUrl: e.target.value })}
                    placeholder="https://partner.example.com/webhooks/waydidi"
                    className={field}
                  />
                </label>

                <label className="grid gap-1 text-[12.5px] font-semibold text-ink">
                  Signing Secret (HMAC-SHA256)
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={form.postbackSecret}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        postbackSecret: e.target.value,
                        clearPostbackSecret: e.target.value ? false : form.clearPostbackSecret,
                      })
                    }
                    placeholder={
                      form.hasPostbackSecret
                        ? "Leave blank to keep saved secret"
                        : "Optional shared secret for HMAC signature"
                    }
                    className={field}
                  />
                </label>

                {form.id && form.hasPostbackSecret && (
                  <label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.clearPostbackSecret}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          clearPostbackSecret: e.target.checked,
                          postbackSecret: e.target.checked ? "" : form.postbackSecret,
                        })
                      }
                      className="size-3.5 accent-brand"
                    />
                    Clear saved signing secret
                  </label>
                )}

                {form.id && Boolean(form.savedPostbackUrl) && (
                  <div className="space-y-2.5 border-t border-slate-200 pt-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={pingBusy}
                        onClick={() => void sendTestPing(form.id)}
                        data-postback-test-btn="true"
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-plum px-3 text-[12.5px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                      >
                        <Send size={13} aria-hidden="true" />
                        {pingBusy ? "Pinging…" : "Send test ping"}
                      </button>

                      <button
                        type="button"
                        onClick={() => void toggleDeliveries(form.id)}
                        data-postback-deliveries-btn="true"
                        className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-[12.5px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Recent deliveries
                        {deliveriesOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>

                      {pingResult && (
                        <span
                          role="status"
                          data-postback-ping-result="true"
                          className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold ${
                            pingResult.ok
                              ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border border-red-200 bg-red-50 text-red-700"
                          }`}
                        >
                          {pingResult.text}
                        </span>
                      )}
                    </div>

                    {deliveriesOpen && (
                      <div
                        data-postback-deliveries-panel="true"
                        className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2.5 text-[12px]"
                      >
                        {deliveriesLoading ? (
                          <p className="text-slate-500">Loading recent deliveries…</p>
                        ) : !deliveries || deliveries.length === 0 ? (
                          <p className="text-slate-500">No postback deliveries recorded yet.</p>
                        ) : (
                          <ul className="divide-y divide-slate-100">
                            {deliveries.map((item) => (
                              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                                <div className="min-w-0">
                                  <span className="font-mono font-semibold text-ink">{item.event}</span>
                                  {item.bookingReference && (
                                    <span className="ml-1.5 font-mono text-slate-500">{item.bookingReference}</span>
                                  )}
                                  {item.error && (
                                    <span className="block truncate text-[11px] text-red-600">{item.error}</span>
                                  )}
                                </div>
                                <div className="flex shrink-0 items-center gap-2 tabular-nums">
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                      item.ok
                                        ? "bg-emerald-50 text-emerald-700"
                                        : "bg-red-50 text-red-700"
                                    }`}
                                  >
                                    {item.statusCode ? `HTTP ${item.statusCode}` : item.ok ? "OK" : "ERR"}
                                  </span>
                                  {typeof item.durationMs === "number" && (
                                    <span className="text-slate-500">{item.durationMs}ms</span>
                                  )}
                                  <span className="text-[11px] text-slate-400">
                                    {item.createdAt.slice(0, 16).replace("T", " ")}
                                  </span>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <label className="grid gap-1 text-[13px] font-semibold sm:col-span-2">
                Notes (bank / PromptPay, agreement…)
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={2}
                  className="w-full rounded-lg border border-slate-300 p-3 text-[14px] outline-none focus:border-brand"
                />
              </label>
            </div>
            {error && (
              <p role="alert" className="mt-3 text-[14px] text-red-600">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="mt-5 h-11 w-full rounded-xl bg-brand font-bold text-ink transition hover:bg-brand-hover disabled:opacity-60"
            >
              {busy ? "Saving…" : "Save partner"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
