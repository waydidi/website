"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { ArrowLeft, ImagePlus, Lock, Save, Smartphone } from "lucide-react";
import { CampaignBody } from "@/components/promotions/campaign-body";
import {
  emptyPromotionContent,
  promotionSlug,
  promotionTerms,
  type PromotionContent,
} from "@/lib/promotion-content";
import type { PromoInput } from "@/lib/promo-admin";

export const PROMOTION_VEHICLES = [
  { id: "economy_sedan", label: "Economy sedan" },
  { id: "comfort_sedan", label: "Comfort" },
  { id: "comfort_bmw", label: "Comfort BMW" },
  { id: "comfort_suv", label: "SUV" },
  { id: "premium_minivan", label: "Minivan" },
  { id: "luxury_minivan", label: "Premium Minivan" },
] as const;

export const emptyPromotion = (): PromoInput => ({
  code: "",
  title: "",
  discountType: "percent",
  discountValue: 10,
  maxDiscount: null,
  minFare: 0,
  startsAt: null,
  endsAt: null,
  maxUses: null,
  perCustomerLimit: 1,
  firstBookingOnly: false,
  service: "any",
  vehicles: [],
  offerTerms: [],
  showOnHomepage: false,
  status: "draft",
});

const inputClass =
  "mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100";

function Field({
  name,
  children,
  wide,
}: {
  name: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={`block text-sm font-medium ${wide ? "sm:col-span-2" : ""}`}>
      {name}
      {children}
    </label>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="mb-4 text-base font-semibold">{title}</h2>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

const localDateTime = (iso: string | null | undefined) =>
  iso ? new Date(Date.parse(iso) + 7 * 3600000).toISOString().slice(0, 16) : "";

const isoDateTime = (value: string) =>
  value ? new Date(`${value}:00+07:00`).toISOString() : null;

export function PromotionEditor({
  initial,
  content,
}: {
  initial?: PromoInput;
  content?: PromotionContent | null;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<PromoInput>(() => initial ?? emptyPromotion());
  const [page, setPage] = useState<PromotionContent>(() => content ?? emptyPromotionContent());
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [slugEdited, setSlugEdited] = useState(Boolean(content?.slug));
  const [permalinkLocked, setPermalinkLocked] = useState(Boolean(content?.published));

  const set = <K extends keyof PromoInput>(key: K, value: PromoInput[K]) =>
    setDraft((old) => ({ ...old, [key]: value }));

  const pageSet = <K extends keyof PromotionContent>(key: K, value: PromotionContent[K]) =>
    setPage((old) => ({ ...old, [key]: value }));

  const discount =
    draft.discountType === "percent"
      ? `${draft.discountValue}% off${
          draft.maxDiscount ? ` · up to THB ${draft.maxDiscount.toLocaleString("en-US")}` : ""
        }`
      : `THB ${draft.discountValue.toLocaleString("en-US")} off`;

  const terms = promotionTerms(draft);

  async function save(publish: boolean, activate = false) {
    setBusy(true);
    setMessage("");
    const status = activate ? "active" : draft.status;
    const resolvedSlug = page.slug || promotionSlug(draft.title);
    try {
      const response = await fetch("/api/admin/promotions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          status,
          page: { ...page, slug: resolvedSlug, published: publish },
        }),
      });
      const data: { error?: string; id?: string; slug?: string } = await response.json();
      if (!response.ok || !data.id) {
        throw new Error(data.error || "Couldn't save the promotion.");
      }
      setDraft((old) => ({ ...old, id: data.id, status }));
      setPage((old) => ({ ...old, slug: data.slug || resolvedSlug, published: publish }));
      if (publish) setPermalinkLocked(true);
      setMessage(
        publish
          ? "Promotion published. Its page is visible during the valid period."
          : "Promotion saved.",
      );
      if (!initial?.id) router.replace(`/admin/promotions/${data.id}`);
      else router.refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Couldn't save the promotion.");
    } finally {
      setBusy(false);
    }
  }

  async function upload(file?: File) {
    if (!file) return;
    setUploading(true);
    setMessage("");
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/admin/promotions/images", {
        method: "POST",
        body,
      });
      const data: { url?: string; error?: string } = await response.json();
      if (!response.ok || !data.url) {
        throw new Error(data.error || "Couldn't upload this image.");
      }
      pageSet("image", data.url);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Couldn't upload this image.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <main data-admin-workspace className="px-4 py-6 text-slate-900 sm:px-8">
      <Link
        href="/admin/promotions"
        className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Promotions
      </Link>

      <header className="my-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">
            {initial?.id ? "Edit Promotion" : "Add Promotion"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Write your campaign and see its page as you go.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || uploading}
            onClick={() => void save(page.published)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium disabled:opacity-50"
          >
            <Save size={16} aria-hidden="true" />
            {busy ? "Saving…" : page.published ? "Save changes" : "Save draft"}
          </button>
          <button
            type="button"
            disabled={busy || uploading}
            onClick={() => void save(true, !permalinkLocked)}
            className="min-h-11 cursor-pointer rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-50"
          >
            {page.published ? "Update published page" : "Publish promotion"}
          </button>
        </div>
      </header>

      {message && (
        <p role="status" className="mb-5 rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm">
          {message}
        </p>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-5">
          <Panel title="Campaign content">
            <Field name="Campaign name" wide>
              <input
                aria-label="Campaign name"
                value={draft.title}
                maxLength={120}
                onChange={(e) => {
                  set("title", e.target.value);
                  if (!slugEdited && !permalinkLocked) {
                    pageSet("slug", promotionSlug(e.target.value));
                  }
                }}
                className={inputClass}
                placeholder="Your next Bangkok escape"
              />
            </Field>
            <Field name="Short introduction" wide>
              <textarea
                aria-label="Short introduction"
                value={page.excerpt}
                maxLength={400}
                onChange={(e) => pageSet("excerpt", e.target.value)}
                rows={3}
                className={inputClass}
              />
            </Field>
            <Field name="Campaign story" wide>
              <textarea
                aria-label="Campaign story"
                value={page.body}
                maxLength={20000}
                onChange={(e) => pageSet("body", e.target.value)}
                rows={12}
                className={`${inputClass} leading-relaxed`}
                placeholder={
                  "Tell customers about this offer.\n\n## How to use your code\n\nUse **bold text** and [links](/)."
                }
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">
                Separate paragraphs with a blank line. Use ## for headings, **bold**, and
                [label](url) for links.
              </span>
            </Field>
          </Panel>

          <Panel title="Campaign image">
            <div className="sm:col-span-2">
              {page.image && (
                // eslint-disable-next-line @next/next/no-img-element -- dynamic uploaded campaign artwork from /api/promotion-images
                <img
                  src={page.image}
                  alt={page.imageAlt}
                  className="mb-4 max-h-64 w-full rounded-lg object-contain"
                />
              )}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-orange-300 bg-orange-50 px-5 py-4 text-sm font-medium">
                <ImagePlus size={18} aria-hidden="true" />
                {uploading ? "Uploading…" : page.image ? "Replace image" : "Upload image"}
                <input
                  aria-label="Upload campaign image"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading}
                  className="sr-only"
                  onChange={(e) => {
                    void upload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {page.image && (
                <button
                  type="button"
                  onClick={() => pageSet("image", "")}
                  className="ml-3 text-sm font-medium text-red-700 hover:underline"
                >
                  Remove
                </button>
              )}
              <p className="mt-2 text-xs text-slate-500">
                JPG, PNG or WebP, up to 5 MB. Use original artwork for Waydidi.
              </p>
            </div>
            <Field name="Image description" wide>
              <input
                value={page.imageAlt}
                maxLength={200}
                onChange={(e) => pageSet("imageAlt", e.target.value)}
                className={inputClass}
                placeholder="Describe the image for people who cannot see it"
              />
            </Field>
          </Panel>

          <Panel title="Promotion code and discount">
            <Field name="Promotion code">
              <input
                aria-label="Promotion code"
                value={draft.code}
                maxLength={32}
                onChange={(e) => set("code", e.target.value.toUpperCase())}
                className={`${inputClass} uppercase tracking-wider`}
                placeholder="BANGKOK10"
              />
            </Field>
            <Field name="Discount type">
              <select
                value={draft.discountType}
                onChange={(e) =>
                  set("discountType", e.target.value === "fixed" ? "fixed" : "percent")
                }
                className={inputClass}
              >
                <option value="percent">Percentage (%)</option>
                <option value="fixed">Fixed amount (THB)</option>
              </select>
            </Field>
            <Field name={draft.discountType === "percent" ? "Percent off" : "THB off"}>
              <input
                type="number"
                min={1}
                max={draft.discountType === "percent" ? 100 : 1000000}
                value={draft.discountValue}
                onChange={(e) => set("discountValue", Number(e.target.value))}
                className={inputClass}
              />
            </Field>
            <Field name="Maximum discount (THB, optional)">
              <input
                type="number"
                min={0}
                value={draft.maxDiscount ?? ""}
                onChange={(e) =>
                  set("maxDiscount", e.target.value ? Number(e.target.value) : null)
                }
                className={inputClass}
                disabled={draft.discountType !== "percent"}
              />
            </Field>
            <Field name="Minimum fare (THB)">
              <input
                type="number"
                min={0}
                value={draft.minFare}
                onChange={(e) => set("minFare", Number(e.target.value))}
                className={inputClass}
              />
            </Field>
            <Field name="Total uses allowed (optional)">
              <input
                type="number"
                min={0}
                value={draft.maxUses ?? ""}
                onChange={(e) => set("maxUses", e.target.value ? Number(e.target.value) : null)}
                className={inputClass}
                placeholder="Unlimited"
              />
            </Field>
            <Field name="Uses per customer">
              <input
                type="number"
                min={1}
                max={100}
                value={draft.perCustomerLimit}
                onChange={(e) => set("perCustomerLimit", Number(e.target.value))}
                className={inputClass}
              />
            </Field>
            <Field name="Service">
              <select
                value={draft.service}
                onChange={(e) =>
                  set(
                    "service",
                    e.target.value === "transfer"
                      ? "transfer"
                      : e.target.value === "hourly"
                        ? "hourly"
                        : e.target.value === "return"
                          ? "return"
                          : "any",
                  )
                }
                className={inputClass}
              >
                <option value="any">Transfers and hourly</option>
                <option value="transfer">Transfers</option>
                <option value="hourly">By the hour</option>
                <option value="return">Round trips</option>
              </select>
            </Field>
            <fieldset className="sm:col-span-2">
              <legend className="text-sm font-medium">Vehicles (leave empty for all)</legend>
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2.5">
                {PROMOTION_VEHICLES.map((vehicle) => (
                  <label key={vehicle.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={draft.vehicles.includes(vehicle.id)}
                      onChange={(e) =>
                        set(
                          "vehicles",
                          e.target.checked
                            ? [...draft.vehicles, vehicle.id]
                            : draft.vehicles.filter((id) => id !== vehicle.id),
                        )
                      }
                    />
                    {vehicle.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.firstBookingOnly}
                onChange={(e) => set("firstBookingOnly", e.target.checked)}
              />
              First booking only
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft.showOnHomepage}
                onChange={(e) => set("showOnHomepage", e.target.checked)}
              />
              Show offer on homepage
            </label>
            <Field name="Terms and conditions (one per line)" wide>
              <textarea
                value={draft.offerTerms.join("\n")}
                onChange={(e) => set("offerTerms", e.target.value.split("\n"))}
                rows={5}
                className={inputClass}
              />
            </Field>
          </Panel>

          <Panel title="Schedule and publishing">
            <Field name="Valid from (Bangkok time)">
              <input
                type="datetime-local"
                value={localDateTime(draft.startsAt)}
                onChange={(e) => set("startsAt", isoDateTime(e.target.value))}
                className={inputClass}
              />
            </Field>
            <Field name="Valid until (Bangkok time)">
              <input
                type="datetime-local"
                value={localDateTime(draft.endsAt)}
                onChange={(e) => set("endsAt", isoDateTime(e.target.value))}
                className={inputClass}
              />
            </Field>
            <Field name="Code status">
              <select
                value={draft.status}
                onChange={(e) =>
                  set(
                    "status",
                    e.target.value === "active"
                      ? "active"
                      : e.target.value === "paused"
                        ? "paused"
                        : "draft",
                  )
                }
                className={inputClass}
              >
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </select>
            </Field>
            <label className="flex items-center gap-2 self-end pb-3 text-sm">
              <input
                type="checkbox"
                checked={page.published}
                onChange={(e) => pageSet("published", e.target.checked)}
              />
              Publish campaign page
            </label>
          </Panel>

          <Panel title="Page address and search preview">
            <Field name="Page address" wide>
              <div className="mt-1 flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-500">
                <span>/promotions/</span>
                <input
                  aria-label="Page address"
                  value={page.slug}
                  disabled={permalinkLocked}
                  onChange={(e) => {
                    setSlugEdited(true);
                    pageSet("slug", promotionSlug(e.target.value));
                  }}
                  className="min-h-11 min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none disabled:text-slate-500"
                />
              </div>
              {permalinkLocked && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-normal text-amber-800">
                  <Lock size={13} aria-hidden="true" />
                  Published page addresses are permanent so shared links continue to work.
                </p>
              )}
            </Field>
            <Field name="SEO title" wide>
              <input
                value={page.seoTitle}
                maxLength={120}
                onChange={(e) => pageSet("seoTitle", e.target.value)}
                className={inputClass}
                placeholder={draft.title}
              />
            </Field>
            <Field name="Search description" wide>
              <textarea
                value={page.seoDescription}
                maxLength={300}
                onChange={(e) => pageSet("seoDescription", e.target.value)}
                rows={3}
                className={inputClass}
                placeholder={page.excerpt}
              />
            </Field>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
              <p className="text-xs text-emerald-700">
                waydidi.com/promotions/{page.slug || "your-campaign"}
              </p>
              <p className="mt-1 text-lg text-blue-800">
                {page.seoTitle || draft.title || "Campaign title"} | Waydidi
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {page.seoDescription ||
                  page.excerpt ||
                  "Write a useful summary of this promotion."}
              </p>
            </div>
          </Panel>
        </div>

        <aside
          className="sticky top-5 flex min-w-0 flex-col items-center"
          aria-label="Live phone preview"
        >
          <div className="mb-4 flex items-center gap-2 text-sm font-medium text-slate-600">
            <Smartphone size={18} aria-hidden="true" />
            Live phone preview · scroll inside
          </div>
          <div className="w-full max-w-[375px] rounded-[48px] bg-slate-900 p-[10px] shadow-xl">
            <div className="relative overflow-hidden rounded-[39px] bg-white">
              <div
                className="absolute left-1/2 top-3 z-10 h-6 w-24 -translate-x-1/2 rounded-full bg-slate-900"
                aria-hidden="true"
              />
              <div
                className="flex h-11 items-center justify-between bg-white px-7 text-xs font-semibold"
                aria-hidden="true"
              >
                <span>9:41</span>
                <span>▮▮▮ 100%</span>
              </div>
              <div
                data-testid="promotion-phone-screen"
                tabIndex={0}
                aria-label="Scrollable promotion phone preview"
                className="h-[650px] overflow-y-auto overscroll-contain [scrollbar-width:thin]"
                onClickCapture={(e) => {
                  if (e.target instanceof Element && e.target.closest("a")) {
                    e.preventDefault();
                  }
                }}
              >
                <CampaignBody
                  title={draft.title}
                  code={draft.code}
                  discount={discount}
                  startsAt={draft.startsAt ?? null}
                  endsAt={draft.endsAt ?? null}
                  terms={terms}
                  content={page}
                  preview
                />
              </div>
              <div className="flex h-7 justify-center bg-white pt-3" aria-hidden="true">
                <span className="h-1 w-28 rounded-full bg-slate-900" />
              </div>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
