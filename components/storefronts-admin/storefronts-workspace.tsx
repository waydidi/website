"use client";

import { PlaceInput } from "@/components/booking-form/place-input";
import { isSafeStorefrontLogoUrl } from "@/components/storefront-cobrand-lockup";
import { WaydidiLogo } from "@/components/waydidi-logo";
import {
  Eye,
  ImagePlus,
  LoaderCircle,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Booking = {
  reference: string;
  customerName: string;
  pickupDate: string;
  pickupTime: string;
  pickup: string;
  dropoff: string;
  status: string;
  total: number;
  discount: number;
  commission: number;
  cashAtStore: boolean;
  settledAt: string | null;
  state: "pending" | "earned" | "cancelled";
};

type StorefrontTxStatus = "pending" | "paid" | "cash_at_store" | "cancelled" | "refunded";

type CollectedTransaction = {
  bookingReference: string;
  storefrontId: string;
  storefrontSlug: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  serviceType: string;
  vehicle: string;
  pickup: string;
  dropoff: string;
  pickupDate: string;
  pickupTime: string;
  fareBeforeDiscount: number;
  discountPercent: number;
  discount: number;
  totalPaid: number;
  commissionPercent: number;
  commission: number;
  paymentMethod: string;
  paymentStatus: StorefrontTxStatus;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type TransactionsPayload = {
  store: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    discountPercent: number;
    commissionPercent: number;
    active: boolean;
  };
  summary: {
    scans30: number;
    totalTransactions: number;
    paidTransactions: number;
    totalRevenue: number;
    totalDiscount: number;
    totalCommission: number;
  };
  transactions: CollectedTransaction[];
};

type Store = {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  contactName: string | null;
  phone: string | null;
  area: string | null;
  discountPercent: number;
  commissionPercent: number;
  active: boolean;
  scans30: number;
  transactionCount: number;
  bookings: Booking[];
  revenue: number;
  stats: {
    earned: number;
    pendingCommission: number;
    cashHeld: number;
    balance: number;
  };
};

const thb = (n: number) => `THB ${Math.round(n).toLocaleString("en-US")}`;
const field =
  "mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[15px] outline-none focus:border-brand";
const label = "block text-[13px] font-medium text-slate-600";
const STATE: Record<Booking["state"], [string, string]> = {
  pending: ["Upcoming", "bg-sky-100 text-sky-800"],
  earned: ["Earned", "bg-emerald-100 text-emerald-800"],
  cancelled: ["Cancelled", "bg-slate-200 text-slate-600"],
};
const TX_STATUS: Record<StorefrontTxStatus, [string, string]> = {
  paid: ["Paid", "bg-emerald-100 text-emerald-800"],
  pending: ["Pending", "bg-amber-100 text-amber-800"],
  cash_at_store: ["Cash at store", "bg-sky-100 text-sky-800"],
  cancelled: ["Cancelled", "bg-slate-200 text-slate-600"],
  refunded: ["Refunded", "bg-rose-100 text-rose-800"],
};

function StatCard({ title, value, sub }: { title: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-[14px] text-slate-500">{title}</p>
      <p className="mt-1 text-[26px] font-semibold text-night">{value}</p>
      <p className="text-[13px] text-slate-500">{sub}</p>
    </div>
  );
}

function Balance({ value }: { value: number }) {
  if (!value) return <span className="text-slate-400">Settled</span>;
  return value > 0 ? (
    <span className="font-semibold text-[#B45309]">Store owes {thb(value)}</span>
  ) : (
    <span className="font-semibold text-[#15803D]">You owe {thb(-value)}</span>
  );
}

function StoreThumb({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  if (isSafeStorefrontLogoUrl(logoUrl)) {
    return (
      <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1">
        {/* eslint-disable-next-line @next/next/no-img-element -- served from /api/storefront-logos/[name] */}
        <img src={logoUrl} alt={name} className="max-h-full max-w-full object-contain" />
      </span>
    );
  }
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-[13px] font-bold text-brand-deep">
      {initials || "QR"}
    </span>
  );
}

// Printable A4 poster with co-branded Waydidi + Store logo header and QR code.
function printPoster(store: Store, url: string, svg: string) {
  const w = window.open("", "_blank", "width=800,height=1000");
  if (!w) return;
  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const safeLogo = isSafeStorefrontLogoUrl(store.logoUrl)
    ? `${location.origin}${store.logoUrl}`
    : null;
  const brandLockup = safeLogo
    ? `<div class="lockup"><img class="wd" src="${location.origin}/waydidi-logo.png" alt="Waydidi"><span class="sep"></span><img class="partner" src="${esc(safeLogo)}" alt="${esc(store.name)}"></div>`
    : `<div class="lockup"><img class="wd" src="${location.origin}/waydidi-logo.png" alt="Waydidi"><span class="sep"></span><span class="partner-pill">${esc(store.name)}</span></div>`;

  w.document.write(`<!doctype html><html><head><title>${esc(store.name)} · Waydidi QR poster</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#1F1726}
.p{width:210mm;height:297mm;display:flex;flex-direction:column}.top{background:#FF8A05;color:#fff;padding:16mm 16mm 14mm;text-align:center}
.lockup{display:inline-flex;align-items:center;justify-content:center;gap:6mm}
.lockup .wd{height:16mm;width:auto}
.lockup .sep{display:inline-block;width:1.5px;height:14mm;background:rgba(255,255,255,0.6)}
.lockup .partner{max-height:16mm;max-width:60mm;object-fit:contain;background:#fff;padding:2mm 3mm;border-radius:3mm}
.lockup .partner-pill{font-size:16pt;font-weight:700;padding:2.5mm 5mm;border:1.5px solid rgba(255,255,255,0.65);border-radius:999px;background:rgba(255,255,255,0.16)}
.top h1{font-size:32pt;margin:9mm 0 3mm;line-height:1.05}.top p{font-size:15pt;margin:0;opacity:.95}
.mid{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6mm;padding:10mm}
.qr{width:120mm;height:120mm;padding:5mm;border:3px solid #FF8A05;border-radius:10mm}.qr svg{width:100%;height:100%}
.deal{font-size:22pt;font-weight:700;color:#15803D}.store{font-size:14pt;color:#6B6170}.url{font-size:11pt;color:#6B6170}
.bot{background:#FFF0DF;padding:7mm;text-align:center;font-size:13pt}</style></head><body><div class="p">
<div class="top">${brandLockup}<h1>Scan to book<br>your private ride</h1><p>Co-branded Waydidi homepage · Airport transfers · City rides · Day trips</p></div>
<div class="mid"><div class="qr">${svg}</div>${store.discountPercent > 0 ? `<div class="deal">${store.discountPercent}% off special price</div>` : ""}<div class="store">Partnered with ${esc(store.name)}</div><div class="url">${esc(url)}</div></div>
<div class="bot">Scan to open the co-branded Waydidi homepage · Confirmation sent to WhatsApp and email</div></div>
<script>setTimeout(function(){window.print()},600)</script></body></html>`);
  w.document.close();
}

function QrDialog({ store, onClose }: { store: Store | null; onClose: () => void }) {
  const [svg, setSvg] = useState("");
  const url = store
    ? `${typeof window === "undefined" ? "" : window.location.origin}/s/${store.slug}`
    : "";
  useEffect(() => {
    if (!store) return;
    void QRCode.toString(url, {
      type: "svg",
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#1F1726", light: "#ffffff" },
    }).then(setSvg);
  }, [store, url]);

  const safeLogo = store && isSafeStorefrontLogoUrl(store.logoUrl) ? store.logoUrl : null;

  return (
    <Dialog
      open={Boolean(store)}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="rounded-[28px] border-0 bg-white p-6 sm:max-w-md"
      >
        <DialogHeader className="flex-row items-center justify-between text-left">
          <div>
            <DialogTitle className="text-[22px]">{store?.name} QR code</DialogTitle>
            <DialogDescription>
              Opens the co-branded Waydidi homepage (/s/{store?.slug}) with automatic partner
              attribution.
            </DialogDescription>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-10 place-items-center rounded-full bg-slate-100"
          >
            <X size={20} />
          </button>
        </DialogHeader>

        {store && (
          <div className="mt-1 flex items-center justify-center rounded-2xl bg-brand px-4 py-3 text-white">
            <WaydidiLogo className="h-[30px] w-[79px]" />
            <span aria-hidden="true" className="mx-3 h-5 w-px bg-white/50" />
            {safeLogo ? (
              // eslint-disable-next-line @next/next/no-img-element -- served from /api/storefront-logos/[name]
              <img
                src={safeLogo}
                alt={store.name}
                className="h-7 max-w-[120px] rounded-sm bg-white/95 object-contain px-1.5 py-0.5"
              />
            ) : (
              <span className="truncate rounded-full border border-white/40 bg-white/15 px-2.5 py-0.5 text-[12px] font-bold">
                {store.name}
              </span>
            )}
          </div>
        )}

        <div
          className="mx-auto mt-3 w-64 rounded-2xl border-4 border-brand p-3"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <p className="mt-3 break-all text-center font-mono text-[13px] text-slate-600">{url}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            disabled={!svg}
            onClick={() => store && printPoster(store, url, svg)}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 font-semibold text-white"
          >
            <Printer size={17} />
            Print A4 poster
          </button>
          <button
            type="button"
            onClick={() => void navigator.clipboard?.writeText(url)}
            className="inline-flex h-11 items-center rounded-full border border-slate-200 px-5 font-medium"
          >
            Copy link
          </button>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-11 items-center rounded-full border border-slate-200 px-5 font-medium"
          >
            Open storefront
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({
  store,
  open,
  onClose,
}: {
  store: Store | null;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [f, setF] = useState({
    name: "",
    slug: "",
    logoUrl: "",
    contactName: "",
    phone: "",
    area: "",
    discountPercent: "10",
    commissionPercent: "10",
    active: true,
  });
  const [busy, setBusy] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the store being edited into the form
    setF(
      store
        ? {
            name: store.name,
            slug: store.slug,
            logoUrl: store.logoUrl ?? "",
            contactName: store.contactName ?? "",
            phone: store.phone ?? "",
            area: store.area ?? "",
            discountPercent: String(store.discountPercent),
            commissionPercent: String(store.commissionPercent),
            active: store.active,
          }
        : {
            name: "",
            slug: "",
            logoUrl: "",
            contactName: "",
            phone: "",
            area: "",
            discountPercent: "10",
            commissionPercent: "10",
            active: true,
          },
    );
    setError("");
    setLogoError("");
  }, [store, open]);

  async function handleLogoUpload(file: File | null) {
    if (!file) return;
    setLogoError("");
    if (file.size > 5 * 1024 * 1024) {
      setLogoError("Logo must be 5 MB or smaller.");
      return;
    }
    const form = new FormData();
    form.append("file", file);
    setUploadingLogo(true);
    try {
      const res = await fetch("/api/admin/storefronts/logos", {
        method: "POST",
        body: form,
      });
      const out = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !out.url || !isSafeStorefrontLogoUrl(out.url)) {
        setLogoError(out.error ?? "Could not upload logo. Use JPG, PNG, or WebP (max 5 MB).");
        return;
      }
      setF((cur) => ({ ...cur, logoUrl: out.url! }));
    } catch {
      setLogoError("Network error while uploading store logo.");
    } finally {
      setUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function save() {
    setBusy(true);
    setError("");
    const body = {
      ...(store ? { id: store.id } : {}),
      name: f.name,
      slug: store ? undefined : f.slug.trim() || undefined,
      logoUrl: f.logoUrl.trim() || null,
      contactName: f.contactName,
      phone: f.phone,
      area: f.area,
      discountPercent: Number(f.discountPercent) || 0,
      commissionPercent: Number(f.commissionPercent) || 0,
      active: f.active,
    };
    const res = await fetch("/api/admin/storefronts", {
      method: store ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const out = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
    setBusy(false);
    if (!res?.ok) {
      setError(out?.error ?? "Could not save.");
      return;
    }
    onClose();
    router.refresh();
  }

  const safePreviewLogo = isSafeStorefrontLogoUrl(f.logoUrl) ? f.logoUrl : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-h-[90dvh] overflow-y-auto rounded-[28px] border-0 bg-white p-6 sm:max-w-lg"
      >
        <DialogHeader className="flex-row items-center justify-between text-left">
          <div>
            <DialogTitle className="text-[22px]">
              {store ? "Edit storefront" : "Add storefront"}
            </DialogTitle>
            <DialogDescription>Rate changes apply to new bookings only.</DialogDescription>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-10 place-items-center rounded-full bg-slate-100"
          >
            <X size={20} />
          </button>
        </DialogHeader>

        <div className="grid gap-3 pt-2 sm:grid-cols-2">
          <label className={`${label} sm:col-span-2`}>
            Store name
            <input
              className={field}
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="Siam Hotel front desk"
            />
          </label>
          {!store && (
            <label className={`${label} sm:col-span-2`}>
              Link code (optional)
              <input
                className={field}
                value={f.slug}
                onChange={(e) =>
                  setF({
                    ...f,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                  })
                }
                placeholder="siam-hotel"
              />
              <span className="mt-1 block text-[12px] text-slate-500">
                The QR opens /s/{f.slug || "store-name"}. Can&apos;t be changed later.
              </span>
            </label>
          )}

          {/* Store Logo Upload + Live Co-Branded Header Preview */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[13px] font-semibold text-night">Store logo (co-branding)</p>
                <p className="text-[12px] text-slate-500">
                  JPG, PNG, or WebP up to 5 MB · shown next to Waydidi in the site header.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handleLogoUpload(e.target.files?.[0] ?? null)}
                  className="hidden"
                  aria-label="Upload store logo"
                />
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 text-[13px] font-semibold text-night hover:border-brand disabled:opacity-60"
                >
                  {uploadingLogo ? (
                    <LoaderCircle size={15} className="animate-spin" />
                  ) : (
                    <ImagePlus size={15} />
                  )}
                  {safePreviewLogo ? "Replace logo" : "Upload logo"}
                </button>
                {safePreviewLogo && (
                  <button
                    type="button"
                    onClick={() => setF((cur) => ({ ...cur, logoUrl: "" }))}
                    className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full border border-red-200 bg-white px-3 text-[12.5px] font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 size={14} />
                    Remove
                  </button>
                )}
              </div>
            </div>

            {logoError && (
              <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
                {logoError}
              </p>
            )}

            {/* Live miniature Waydidi | Store Logo header preview */}
            <div className="mt-3">
              <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[.06em] text-slate-500">
                Live header preview
              </p>
              <div
                data-cobrand-preview="true"
                className="flex h-12 items-center justify-between rounded-xl bg-brand px-4 text-white shadow-xs"
              >
                <div className="flex min-w-0 items-center">
                  <WaydidiLogo className="h-[26px] w-[68px] shrink-0" />
                  <span aria-hidden="true" className="mx-2.5 h-5 w-px shrink-0 bg-white/50" />
                  {safePreviewLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- preview uploaded logo
                    <img
                      src={safePreviewLogo}
                      alt={f.name || "Store logo preview"}
                      className="h-6 max-w-[96px] shrink-0 rounded-xs object-contain"
                    />
                  ) : (
                    <span className="truncate rounded-full border border-white/40 bg-white/15 px-2.5 py-0.5 text-[11.5px] font-bold">
                      {f.name.trim() || "Store logo"}
                    </span>
                  )}
                </div>
                <span className="text-[12px] font-semibold text-ink/90">Menu ☰</span>
              </div>
            </div>
          </div>

          <label className={label}>
            Special price (% off)
            <input
              type="number"
              min={0}
              max={50}
              className={field}
              value={f.discountPercent}
              onChange={(e) => setF({ ...f, discountPercent: e.target.value })}
            />
          </label>
          <label className={label}>
            Commission (% of fare)
            <input
              type="number"
              min={0}
              max={50}
              className={field}
              value={f.commissionPercent}
              onChange={(e) => setF({ ...f, commissionPercent: e.target.value })}
            />
          </label>
          <label className={label}>
            Contact name
            <input
              className={field}
              value={f.contactName}
              onChange={(e) => setF({ ...f, contactName: e.target.value })}
            />
          </label>
          <label className={label}>
            Phone
            <input
              className={field}
              value={f.phone}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
            />
          </label>
          <label className={`${label} sm:col-span-2`}>
            Area
            <PlaceInput
              className={field}
              value={f.area}
              onChange={(v) => setF((cur) => ({ ...cur, area: v }))}
              placeholder="Search Google Maps, e.g. Sukhumvit, Bangkok"
            />
          </label>
          <label className="flex items-center gap-2 text-[14px] font-medium sm:col-span-2">
            <input
              type="checkbox"
              checked={f.active}
              onChange={(e) => setF({ ...f, active: e.target.checked })}
              className="size-4 accent-brand"
            />
            QR code active (customers can book)
          </label>
        </div>
        {error && (
          <p className="mt-3 rounded-xl bg-red-50 p-3 text-[14px] text-red-700">{error}</p>
        )}
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy || uploadingLogo || f.name.trim().length < 2}
          className="mt-4 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-brand px-6 font-semibold text-white disabled:opacity-50"
        >
          {busy && <LoaderCircle size={16} className="animate-spin" />}
          {store ? "Save" : "Add storefront"}
        </button>
      </DialogContent>
    </Dialog>
  );
}

function DetailDialog({ store, onClose }: { store: Store | null; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [txState, setTxState] = useState<{
    storeId: string | null;
    loading: boolean;
    error: string;
    payload: TransactionsPayload | null;
  }>({ storeId: null, loading: false, error: "", payload: null });

  const loadTransactions = useCallback((storeId: string) => {
    setTxState((cur) => ({
      storeId,
      loading: true,
      error: "",
      payload: cur.storeId === storeId ? cur.payload : null,
    }));
    void fetch(`/api/admin/storefronts/${encodeURIComponent(storeId)}/transactions?limit=200`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load collected transactions.");
        return (await res.json()) as TransactionsPayload;
      })
      .then((data) => {
        setTxState({ storeId, loading: false, error: "", payload: data });
      })
      .catch(() => {
        setTxState((cur) =>
          cur.storeId === storeId
            ? { ...cur, loading: false, error: "Could not load collected transactions." }
            : cur,
        );
      });
  }, []);

  useEffect(() => {
    if (!store) return;
    let active = true;
    const storeId = store.id;
    void fetch(`/api/admin/storefronts/${encodeURIComponent(storeId)}/transactions?limit=200`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load collected transactions.");
        return (await res.json()) as TransactionsPayload;
      })
      .then((data) => {
        if (active) setTxState({ storeId, loading: false, error: "", payload: data });
      })
      .catch(() => {
        if (active) {
          setTxState({
            storeId,
            loading: false,
            error: "Could not load collected transactions.",
            payload: null,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [store]);

  const activePayload = store && txState.storeId === store.id ? txState.payload : null;
  const loadingTx = store !== null && (txState.loading || txState.storeId !== store.id);
  const txError = store && txState.storeId === store.id ? txState.error : "";

  async function settle() {
    if (
      !store ||
      !window.confirm(
        `Mark ${store.name} as settled? This covers every completed ride not settled yet.`,
      )
    ) {
      return;
    }
    setBusy(true);
    await fetch("/api/admin/storefronts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: store.id, settle: true }),
    }).catch(() => null);
    setBusy(false);
    onClose();
    router.refresh();
  }

  const summary = activePayload?.summary ?? {
    scans30: store?.scans30 ?? 0,
    totalTransactions: store?.transactionCount ?? 0,
    paidTransactions: 0,
    totalRevenue: store?.revenue ?? 0,
    totalDiscount: 0,
    totalCommission: store?.stats.earned ?? 0,
  };
  const transactions = activePayload?.transactions ?? [];

  return (
    <Dialog
      open={Boolean(store)}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-h-[90dvh] overflow-y-auto rounded-[28px] border-0 bg-white p-6 sm:max-w-5xl"
      >
        {store && (
          <>
            <DialogHeader className="flex-row items-center justify-between gap-3 text-left">
              <div className="flex min-w-0 items-center gap-3">
                <StoreThumb name={store.name} logoUrl={store.logoUrl} />
                <div className="min-w-0">
                  <DialogTitle className="truncate text-[22px]">{store.name}</DialogTitle>
                  <DialogDescription>
                    /s/{store.slug} · {store.discountPercent}% special price ·{" "}
                    {store.commissionPercent}% commission{store.area ? ` · ${store.area}` : ""}
                  </DialogDescription>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadTransactions(store.id)}
                  disabled={loadingTx}
                  aria-label="Refresh transactions"
                  className="grid size-10 place-items-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 disabled:opacity-50"
                >
                  <RefreshCw size={17} className={loadingTx ? "animate-spin" : ""} />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="grid size-10 place-items-center rounded-full bg-slate-100"
                >
                  <X size={20} />
                </button>
              </div>
            </DialogHeader>

            {/* Collected Storefront Performance KPIs */}
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[12px] text-slate-500">Scans (30d)</p>
                <p className="text-[20px] font-semibold text-night">{summary.scans30}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[12px] text-slate-500">Transactions</p>
                <p className="text-[20px] font-semibold text-night">{summary.totalTransactions}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[12px] text-slate-500">Paid</p>
                <p className="text-[20px] font-semibold text-emerald-700">
                  {summary.paidTransactions}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[12px] text-slate-500">Revenue</p>
                <p className="text-[18px] font-semibold text-night">{thb(summary.totalRevenue)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[12px] text-slate-500">Commission</p>
                <p className="text-[18px] font-semibold text-brand-deep">
                  {thb(summary.totalCommission)}
                </p>
              </div>
            </div>

            {/* Settlement summary */}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                <span>
                  Unsettled commission:{" "}
                  <strong className="text-night">{thb(store.stats.earned)}</strong>
                </span>
                <span>
                  Cash held by store:{" "}
                  <strong className="text-night">{thb(store.stats.cashHeld)}</strong>
                </span>
                <span>
                  Balance: <Balance value={store.stats.balance} />
                </span>
              </div>
              {(store.stats.earned > 0 || store.stats.balance !== 0) && (
                <button
                  type="button"
                  onClick={() => void settle()}
                  disabled={busy}
                  className="inline-flex h-9 items-center gap-2 rounded-full bg-[#15803D] px-4 text-[13px] font-semibold text-white disabled:opacity-60"
                >
                  {busy && <LoaderCircle size={15} className="animate-spin" />}
                  Mark settled
                </button>
              )}
            </div>

            {/* Collected customer transactions table */}
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[15px] font-semibold text-night">
                  Collected customer transactions
                </h3>
                {loadingTx && (
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] text-slate-500">
                    <LoaderCircle size={14} className="animate-spin" />
                    Loading…
                  </span>
                )}
              </div>

              {txError && (
                <p className="mb-3 rounded-xl bg-red-50 p-3 text-[13px] text-red-700">{txError}</p>
              )}

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[820px] text-left text-[13.5px]">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      {[
                        "Booking Ref",
                        "Customer",
                        "Route & Date",
                        "Service & Vehicle",
                        "Total & Discount",
                        "Commission",
                        "Payment Status",
                      ].map((h) => (
                        <th key={h} className="px-3 py-2.5 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-3 py-8 text-center text-slate-500">
                          {loadingTx
                            ? "Loading collected transactions…"
                            : "No collected transactions yet."}
                        </td>
                      </tr>
                    ) : (
                      transactions.map((tx) => {
                        const [statusLabel, statusClass] = TX_STATUS[tx.paymentStatus] ?? [
                          tx.paymentStatus,
                          "bg-slate-100 text-slate-700",
                        ];
                        return (
                          <tr
                            key={tx.bookingReference}
                            className="border-t border-slate-100 align-top"
                          >
                            <td className="px-3 py-2.5">
                              <Link
                                href={`/admin/journeys/${tx.bookingReference}`}
                                className="font-semibold text-brand-darker hover:underline"
                              >
                                {tx.bookingReference}
                              </Link>
                              <span className="block text-[11.5px] text-slate-400">
                                {tx.paymentMethod}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="font-medium text-night">{tx.customerName}</p>
                              <p className="text-[12px] text-slate-500">{tx.customerEmail}</p>
                              <p className="text-[12px] text-slate-500">{tx.customerPhone}</p>
                            </td>
                            <td className="max-w-[240px] px-3 py-2.5">
                              <p className="truncate font-medium text-night" title={tx.pickup}>
                                {tx.pickup}
                              </p>
                              <p className="truncate text-[12px] text-slate-600" title={tx.dropoff}>
                                → {tx.dropoff}
                              </p>
                              <p className="mt-0.5 text-[12px] text-slate-500">
                                {tx.pickupDate} · {tx.pickupTime}
                              </p>
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="capitalize text-night">{tx.serviceType}</p>
                              <p className="text-[12px] text-slate-500">{tx.vehicle}</p>
                            </td>
                            <td className="px-3 py-2.5 tabular-nums">
                              <p className="font-semibold text-night">{thb(tx.totalPaid)}</p>
                              {tx.discount > 0 && (
                                <p className="text-[12px] text-emerald-700">
                                  −{thb(tx.discount)} ({tx.discountPercent}%)
                                </p>
                              )}
                            </td>
                            <td className="px-3 py-2.5 tabular-nums">
                              <p className="font-semibold text-brand-deep">
                                {thb(tx.commission)}
                              </p>
                              <p className="text-[12px] text-slate-500">{tx.commissionPercent}%</p>
                            </td>
                            <td className="px-3 py-2.5">
                              <span
                                className={`inline-flex rounded-md px-2 py-0.5 text-[12px] font-semibold ${statusClass}`}
                              >
                                {statusLabel}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Legacy booking settlement list fallback when older bookings exist without transaction rows */}
            {transactions.length === 0 && store.bookings.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <p className="mb-2 text-[13px] font-medium text-slate-500">Earlier bookings</p>
                <table className="w-full min-w-[620px] text-left text-[14px]">
                  <thead className="text-slate-500">
                    <tr>
                      {["Booking", "Pickup", "Paid", "Total", "Commission", ""].map((h) => (
                        <th key={h} className="px-2 py-2 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {store.bookings.map((b) => (
                      <tr key={b.reference} className="border-t border-slate-100">
                        <td className="px-2 py-2">
                          <Link
                            href={`/admin/journeys/${b.reference}`}
                            className="font-semibold text-brand-darker hover:underline"
                          >
                            {b.reference}
                          </Link>
                          <span className="block text-[12px] text-slate-500">{b.customerName}</span>
                        </td>
                        <td className="px-2">
                          {b.pickupDate} {b.pickupTime}
                        </td>
                        <td className="px-2">{b.cashAtStore ? "Cash at store" : "Card"}</td>
                        <td className="px-2">{thb(b.total)}</td>
                        <td className="px-2">{thb(b.commission)}</td>
                        <td className="px-2">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[12px] font-semibold ${
                              b.settledAt ? "bg-violet-100 text-violet-800" : STATE[b.state][1]
                            }`}
                          >
                            {b.settledAt ? "Settled" : STATE[b.state][0]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function StorefrontsWorkspace({ stores }: { stores: Store[] }) {
  const [editing, setEditing] = useState<Store | null>(null);
  const [adding, setAdding] = useState(false);
  const [qr, setQr] = useState<Store | null>(null);
  const [viewing, setViewing] = useState<Store | null>(null);

  const totalScans30 = stores.reduce((n, s) => n + (s.scans30 ?? 0), 0);
  const transactions = stores.reduce(
    (n, s) => n + Math.max(s.transactionCount ?? 0, s.bookings.length),
    0,
  );
  const earned = stores.reduce((n, s) => n + s.stats.earned, 0);
  const pending = stores.reduce((n, s) => n + s.stats.pendingCommission, 0);
  const owed = stores.reduce((n, s) => n + Math.max(0, s.stats.balance), 0);

  return (
    <div className="grid gap-5 px-4 pb-10 pt-4 sm:px-8">
      <div className="-mt-[52px] -mb-1 flex justify-end">
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-brand px-4 text-[15px] font-semibold text-white hover:bg-brand-strong"
        >
          <Plus size={17} strokeWidth={2.5} />
          Add storefront
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard
          title="Storefronts"
          value={String(stores.length)}
          sub={`${stores.filter((s) => s.active).length} active`}
        />
        <StatCard title="QR scans (30d)" value={String(totalScans30)} sub="Partner QR visits" />
        <StatCard title="Transactions" value={String(transactions)} sub="Collected QR orders" />
        <StatCard
          title="Commission earned"
          value={thb(earned)}
          sub={`${thb(pending)} on upcoming rides`}
        />
        <StatCard
          title="Cash to collect"
          value={thb(owed)}
          sub="From stores, after commission"
        />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[980px] text-left text-[14px]">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              {[
                "Store",
                "QR Scans (30d)",
                "Special price",
                "Commission",
                "Transactions",
                "Revenue",
                "Balance",
                "Status",
                "",
              ].map((h) => (
                <th key={h} className="px-5 py-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stores.length === 0 && (
              <tr>
                <td colSpan={9} className="px-5 py-14 text-center text-slate-500">
                  No storefronts yet. Tap “Add storefront” to create your first co-branded QR
                  poster.
                </td>
              </tr>
            )}
            {stores.map((s) => (
              <tr key={s.id} className="border-t border-slate-100">
                <td className="h-[68px] px-5">
                  <div className="flex items-center gap-3">
                    <StoreThumb name={s.name} logoUrl={s.logoUrl} />
                    <div>
                      <p className="font-medium text-night">{s.name}</p>
                      <p className="text-[13px] text-slate-500">
                        /s/{s.slug}
                        {s.area ? ` · ${s.area}` : ""}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-5 font-medium tabular-nums">{s.scans30 ?? 0}</td>
                <td className="px-5">{s.discountPercent}% off</td>
                <td className="px-5">{s.commissionPercent}%</td>
                <td className="px-5 tabular-nums">
                  {Math.max(s.transactionCount ?? 0, s.bookings.length)}
                </td>
                <td className="px-5 tabular-nums">{thb(s.revenue)}</td>
                <td className="px-5">
                  <Balance value={s.stats.balance} />
                </td>
                <td className="px-5">
                  <StatusSwitch id={s.id} name={s.name} active={s.active} />
                </td>
                <td className="px-5">
                  <span className="flex items-center gap-3 text-slate-500">
                    <button
                      type="button"
                      onClick={() => setQr(s)}
                      aria-label={`QR code for ${s.name}`}
                      title="QR poster"
                      className="hover:text-brand-darker"
                    >
                      <QrCode size={19} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(s)}
                      aria-label={`Edit ${s.name}`}
                      title="Edit store & logo"
                      className="hover:text-brand-darker"
                    >
                      <Pencil size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewing(s)}
                      aria-label={`Transactions for ${s.name}`}
                      title="Collected transactions & commission"
                      className="hover:text-brand-darker"
                    >
                      <Eye size={19} />
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <EditDialog
        store={editing}
        open={adding || Boolean(editing)}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
      />
      <QrDialog store={qr} onClose={() => setQr(null)} />
      <DetailDialog store={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}

// On (LINE MAN green) / off (red) switch for a storefront's QR.
function StatusSwitch({ id, name, active }: { id: string; name: string; active: boolean }) {
  const router = useRouter();
  const [on, setOn] = useState(active);
  const [busy, setBusy] = useState(false);
  async function flip() {
    const next = !on;
    setOn(next);
    setBusy(true);
    const res = await fetch("/api/admin/storefronts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, toggle: true, active: next }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      setOn(!next);
      return;
    }
    router.refresh();
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${name} QR ${on ? "on" : "off"}`}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        void flip();
      }}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-70 ${
        on ? "bg-line-green" : "bg-[#E53935]"
      }`}
    >
      <span
        className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${
          on ? "left-[22px]" : "left-0.5"
        }`}
      />
    </button>
  );
}
