"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CircleHelp,
  Code2,
  Heading2,
  ImagePlus,
  LayoutList,
  List,
  ListOrdered,
  Lock,
  Pilcrow,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { CampaignBody } from "@/components/promotions/campaign-body";
import {
  emptyPromotionContent,
  isSafePromotionImageUrl,
  MAX_INLINE_PROMOTION_IMAGES,
  parsePromotionBody,
  promotionSlug,
  promotionTerms,
  serializePromotionBlocks,
  type PromotionBlock,
  type PromotionContent,
} from "@/lib/promotion-content";
import type { PromoInput } from "@/lib/promo-admin";
import { CLIENT_VEHICLE_CAPACITY } from "@/lib/vehicle-catalog";

export const PROMOTION_VEHICLES = [
  { id: "economy_sedan", label: CLIENT_VEHICLE_CAPACITY.economy_sedan.name },
  { id: "comfort_sedan", label: CLIENT_VEHICLE_CAPACITY.comfort_sedan.name },
  { id: "comfort_bmw", label: CLIENT_VEHICLE_CAPACITY.comfort_bmw.name },
  { id: "comfort_suv", label: CLIENT_VEHICLE_CAPACITY.comfort_suv.name },
  { id: "premium_minivan", label: CLIENT_VEHICLE_CAPACITY.premium_minivan.name },
  { id: "luxury_minivan", label: CLIENT_VEHICLE_CAPACITY.luxury_minivan.name },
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

const BLOCK_TYPES: readonly {
  type: PromotionBlock["type"];
  label: string;
  shortLabel: string;
  icon: typeof Pilcrow;
}[] = [
  { type: "heading", label: "Heading (LMWN bar)", shortLabel: "Heading", icon: Heading2 },
  { type: "paragraph", label: "Paragraph", shortLabel: "Paragraph", icon: Pilcrow },
  { type: "image", label: "Picture", shortLabel: "Picture", icon: ImagePlus },
  { type: "list", label: "Bullet list", shortLabel: "Bullets", icon: List },
  { type: "steps", label: "How-to-apply steps", shortLabel: "Steps", icon: ListOrdered },
  { type: "faq", label: "FAQ Q&A", shortLabel: "FAQ", icon: CircleHelp },
];

function createEmptyBlock(type: PromotionBlock["type"]): PromotionBlock {
  switch (type) {
    case "heading":
      return { type: "heading", text: "" };
    case "paragraph":
      return { type: "paragraph", text: "" };
    case "image":
      return { type: "image", src: "", alt: "", caption: "" };
    case "list":
      return { type: "list", items: [""] };
    case "steps":
      return { type: "steps", items: [""] };
    case "faq":
      return { type: "faq", items: [{ q: "", a: "" }] };
  }
}

function createLmwnTemplateBlocks(): PromotionBlock[] {
  return [
    { type: "heading", text: "Offer highlights" },
    {
      type: "paragraph",
      text: "Book a private English-speaking driver across Thailand and enjoy instant savings when you apply this promo code before checkout.",
    },
    { type: "image", src: "", alt: "", caption: "" },
    { type: "heading", text: "How to apply this promo code" },
    {
      type: "steps",
      items: [
        "Choose your pickup, drop-off, date, and private vehicle on waydidi.com.",
        "Check that your ride meets the minimum fare and eligible service rules.",
        "Enter the promo code in the promotion field at checkout.",
        "Confirm the discounted THB total before completing payment.",
      ],
    },
    { type: "heading", text: "Frequently Asked Questions" },
    {
      type: "faq",
      items: [
        {
          q: "Who can use this promo code?",
          a: "Eligible travelers booking within the valid campaign window can apply this code once per customer.",
        },
        {
          q: "Does this discount cover airport Meet & Greet?",
          a: "The discount applies to the base vehicle fare on qualifying routes; optional add-ons are billed separately.",
        },
      ],
    },
  ];
}

async function uploadPromotionImageFile(file: File): Promise<string> {
  const body = new FormData();
  body.append("file", file);
  const response = await fetch("/api/admin/promotions/images", {
    method: "POST",
    body,
  });
  const data: { url?: string; error?: string } = await response.json().catch(() => ({}));
  if (!response.ok || !data.url) {
    throw new Error(data.error || "Couldn't upload this image.");
  }
  return data.url;
}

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

function InlineImageBlockEditor({
  block,
  onChange,
  onUploadBusy,
}: {
  block: Extract<PromotionBlock, { type: "image" }>;
  onChange: (next: Extract<PromotionBlock, { type: "image" }>) => void;
  onUploadBusy: (busy: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hasValidSrc = Boolean(block.src && isSafePromotionImageUrl(block.src));

  async function handleFile(file?: File) {
    if (!file) return;
    setBusy(true);
    onUploadBusy(true);
    setError("");
    try {
      const url = await uploadPromotionImageFile(file);
      onChange({ ...block, src: url });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn't upload this picture.");
    } finally {
      setBusy(false);
      onUploadBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {hasValidSrc ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          {/* eslint-disable-next-line @next/next/no-img-element -- uploaded inline promotion picture from /api/promotion-images */}
          <img
            src={block.src}
            alt={block.alt || "Uploaded inline campaign picture"}
            className="max-h-56 w-full object-cover"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 py-2 text-xs">
            <span className="truncate font-mono text-slate-500">{block.src}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-3 font-semibold text-brand-deep hover:bg-orange-100 disabled:opacity-50"
            >
              <Upload size={13} aria-hidden="true" />
              {busy ? "Uploading…" : "Replace picture"}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="flex min-h-32 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-orange-300 bg-[#FFF9F2] px-4 py-6 text-sm font-semibold text-brand-deep transition hover:border-brand hover:bg-orange-50 disabled:opacity-50"
        >
          <ImagePlus size={22} aria-hidden="true" />
          <span>{busy ? "Uploading picture…" : "Click to upload picture (JPG, PNG, WebP · max 5 MB)"}</span>
        </button>
      )}

      <input
        ref={inputRef}
        aria-label="Upload inline campaign picture"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy}
        className="sr-only"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {error && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-medium text-slate-700">
          Alt text
          <input
            type="text"
            value={block.alt}
            maxLength={200}
            onChange={(e) => onChange({ ...block, alt: e.target.value })}
            placeholder="Describe what the picture shows"
            className={inputClass}
          />
        </label>
        <label className="block text-xs font-medium text-slate-700">
          Caption (optional)
          <input
            type="text"
            value={block.caption ?? ""}
            maxLength={240}
            onChange={(e) => onChange({ ...block, caption: e.target.value })}
            placeholder="Shown centered below the picture"
            className={inputClass}
          />
        </label>
      </div>
    </div>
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
  const [blocks, setBlocks] = useState<PromotionBlock[]>(() =>
    parsePromotionBody((content ?? emptyPromotionContent()).body),
  );
  const [rawMode, setRawMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [inlineUploadsBusy, setInlineUploadsBusy] = useState(0);
  const [message, setMessage] = useState("");
  const [slugEdited, setSlugEdited] = useState(Boolean(content?.slug));
  const [permalinkLocked, setPermalinkLocked] = useState(Boolean(content?.published));

  const set = <K extends keyof PromoInput>(key: K, value: PromoInput[K]) =>
    setDraft((old) => ({ ...old, [key]: value }));

  const pageSet = <K extends keyof PromotionContent>(key: K, value: PromotionContent[K]) =>
    setPage((old) => ({ ...old, [key]: value }));

  const anyUploadBusy = uploading || inlineUploadsBusy > 0;
  const inlineImageCount = blocks.filter((b) => b.type === "image").length;

  function applyBlocks(nextBlocks: PromotionBlock[]) {
    setBlocks(nextBlocks);
    pageSet("body", serializePromotionBlocks(nextBlocks));
  }

  function addBlock(type: PromotionBlock["type"]) {
    if (type === "image" && inlineImageCount >= MAX_INLINE_PROMOTION_IMAGES) return;
    applyBlocks([...blocks, createEmptyBlock(type)]);
  }

  function updateBlock(index: number, nextBlock: PromotionBlock) {
    applyBlocks(blocks.map((b, i) => (i === index ? nextBlock : b)));
  }

  function moveBlock(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    const copy = [...blocks];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    applyBlocks(copy);
  }

  function removeBlock(index: number) {
    applyBlocks(blocks.filter((_, i) => i !== index));
  }

  function insertLmwnTemplate() {
    const template = createLmwnTemplateBlocks();
    const next = blocks.length > 0 ? [...blocks, ...template] : template;
    if (next.filter((b) => b.type === "image").length > MAX_INLINE_PROMOTION_IMAGES) {
      applyBlocks(
        next.filter((b, idx) => b.type !== "image" || idx < blocks.length),
      );
      return;
    }
    setRawMode(false);
    applyBlocks(next);
  }

  function toggleMode(nextRaw: boolean) {
    if (nextRaw === rawMode) return;
    if (!nextRaw) {
      setBlocks(parsePromotionBody(page.body));
    } else {
      pageSet("body", serializePromotionBlocks(blocks));
    }
    setRawMode(nextRaw);
  }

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
    const bodyToSave = rawMode ? page.body : serializePromotionBlocks(blocks);
    try {
      const response = await fetch("/api/admin/promotions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          status,
          page: { ...page, body: bodyToSave, slug: resolvedSlug, published: publish },
        }),
      });
      const data: { error?: string; id?: string; slug?: string } = await response.json();
      if (!response.ok || !data.id) {
        throw new Error(data.error || "Couldn't save the promotion.");
      }
      setDraft((old) => ({ ...old, id: data.id, status }));
      setPage((old) => ({
        ...old,
        body: bodyToSave,
        slug: data.slug || resolvedSlug,
        published: publish,
      }));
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
      const url = await uploadPromotionImageFile(file);
      pageSet("image", url);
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
            Compose campaign blocks, pictures, and rules with a live phone preview.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || anyUploadBusy}
            onClick={() => void save(page.published)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium disabled:opacity-50"
          >
            <Save size={16} aria-hidden="true" />
            {busy ? "Saving…" : page.published ? "Save changes" : "Save draft"}
          </button>
          <button
            type="button"
            disabled={busy || anyUploadBusy}
            onClick={() => void save(true, !permalinkLocked)}
            className="min-h-11 cursor-pointer rounded-lg bg-brand px-5 py-2.5 text-sm font-bold text-ink transition hover:bg-brand-hover disabled:opacity-50"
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

            {/* Visual Block + Picture Composer */}
            <div className="sm:col-span-2" data-testid="promotion-block-composer">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-slate-900">Campaign story</span>
                  <span className="rounded-full bg-[#FFF0DF] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-deep">
                    {inlineImageCount}/{MAX_INLINE_PROMOTION_IMAGES} pictures
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={insertLmwnTemplate}
                    className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-orange-200 bg-[#FFF9F2] px-3 text-xs font-semibold text-brand-deep transition hover:bg-orange-100"
                  >
                    <Sparkles size={13} aria-hidden="true" />
                    Insert LMWN template
                  </button>
                  <div
                    role="group"
                    aria-label="Story editor mode"
                    className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold"
                  >
                    <button
                      type="button"
                      aria-pressed={!rawMode}
                      onClick={() => toggleMode(false)}
                      className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full px-3 transition ${
                        !rawMode ? "bg-white text-ink shadow-xs" : "text-slate-600 hover:text-ink"
                      }`}
                    >
                      <LayoutList size={13} aria-hidden="true" />
                      Visual blocks
                    </button>
                    <button
                      type="button"
                      aria-pressed={rawMode}
                      onClick={() => toggleMode(true)}
                      className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full px-3 transition ${
                        rawMode ? "bg-white text-ink shadow-xs" : "text-slate-600 hover:text-ink"
                      }`}
                    >
                      <Code2 size={13} aria-hidden="true" />
                      Raw markdown
                    </button>
                  </div>
                </div>
              </div>

              {rawMode ? (
                <div className="mt-3">
                  <textarea
                    aria-label="Campaign story"
                    value={page.body}
                    maxLength={20000}
                    onChange={(e) => pageSet("body", e.target.value)}
                    rows={12}
                    className={`${inputClass} font-mono leading-relaxed`}
                    placeholder={
                      "## Offer highlights\n\nTell customers about this offer.\n\n![Alt text](/api/promotion-images/<uuid>.png \"Optional caption\")"
                    }
                  />
                  <span className="mt-1.5 block text-xs font-normal text-slate-500">
                    Use ## for LMWN headings, - for bullets, 1. for steps, ### for FAQ questions,
                    and uploaded /api/promotion-images/ URLs for pictures.
                  </span>
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  {blocks.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-600">
                      No story blocks yet. Add a heading, paragraph, picture, list, steps, or FAQ
                      below — or click <strong>Insert LMWN template</strong> to start fast.
                    </div>
                  ) : (
                    blocks.map((block, index) => {
                      const meta = BLOCK_TYPES.find((t) => t.type === block.type);
                      const Icon = meta?.icon ?? Pilcrow;
                      return (
                        <div
                          key={index}
                          data-block-type={block.type}
                          className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs transition focus-within:border-orange-300"
                        >
                          <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                              <Icon size={14} className="text-brand-deep" aria-hidden="true" />
                              {meta?.label ?? block.type}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => moveBlock(index, -1)}
                                aria-label="Move block up"
                                className="grid size-8 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
                              >
                                <ArrowUp size={15} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={index === blocks.length - 1}
                                onClick={() => moveBlock(index, 1)}
                                aria-label="Move block down"
                                className="grid size-8 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
                              >
                                <ArrowDown size={15} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeBlock(index)}
                                aria-label="Delete block"
                                className="grid size-8 cursor-pointer place-items-center rounded-lg text-red-600 hover:bg-red-50"
                              >
                                <Trash2 size={15} aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {block.type === "heading" && (
                            <input
                              type="text"
                              value={block.text}
                              maxLength={160}
                              onChange={(e) =>
                                updateBlock(index, { type: "heading", text: e.target.value })
                              }
                              placeholder="Section heading (displays with Waydidi orange bar)"
                              className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-home text-base font-bold text-[#3D4245] outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
                            />
                          )}

                          {block.type === "paragraph" && (
                            <textarea
                              rows={3}
                              value={block.text}
                              onChange={(e) =>
                                updateBlock(index, { type: "paragraph", text: e.target.value })
                              }
                              placeholder="Write offer details… Supports **bold** and [links](/)."
                              className={inputClass}
                            />
                          )}

                          {block.type === "image" && (
                            <InlineImageBlockEditor
                              block={block}
                              onChange={(next) => updateBlock(index, next)}
                              onUploadBusy={(isBusy) =>
                                setInlineUploadsBusy((count) => Math.max(0, count + (isBusy ? 1 : -1)))
                              }
                            />
                          )}

                          {(block.type === "list" || block.type === "steps") && (
                            <div className="space-y-2">
                              {block.items.map((item, itemIdx) => (
                                <div key={itemIdx} className="flex items-center gap-2">
                                  <span className="w-6 shrink-0 text-center text-xs font-bold text-brand-deep">
                                    {block.type === "steps" ? `${itemIdx + 1}.` : "•"}
                                  </span>
                                  <input
                                    type="text"
                                    value={item}
                                    onChange={(e) =>
                                      updateBlock(index, {
                                        ...block,
                                        items: block.items.map((x, k) =>
                                          k === itemIdx ? e.target.value : x,
                                        ),
                                      })
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        updateBlock(index, {
                                          ...block,
                                          items: [
                                            ...block.items.slice(0, itemIdx + 1),
                                            "",
                                            ...block.items.slice(itemIdx + 1),
                                          ],
                                        });
                                      }
                                    }}
                                    placeholder={
                                      block.type === "steps"
                                        ? `Step ${itemIdx + 1}`
                                        : "Condition or highlight"
                                    }
                                    className="min-h-10 flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-orange-400"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateBlock(index, {
                                        ...block,
                                        items:
                                          block.items.length > 1
                                            ? block.items.filter((_, k) => k !== itemIdx)
                                            : [""],
                                      })
                                    }
                                    aria-label="Remove item"
                                    className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  >
                                    <X size={15} aria-hidden="true" />
                                  </button>
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() =>
                                  updateBlock(index, { ...block, items: [...block.items, ""] })
                                }
                                className="inline-flex min-h-9 cursor-pointer items-center text-xs font-semibold text-brand-deep hover:underline"
                              >
                                + Add {block.type === "steps" ? "step" : "bullet"}
                              </button>
                            </div>
                          )}

                          {block.type === "faq" && (
                            <div className="space-y-3">
                              {block.items.map((item, itemIdx) => (
                                <div
                                  key={itemIdx}
                                  className="rounded-lg border border-slate-200 bg-[#F5F7FA] p-3"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-extrabold text-brand-deep">Q</span>
                                    <input
                                      type="text"
                                      value={item.q}
                                      onChange={(e) =>
                                        updateBlock(index, {
                                          type: "faq",
                                          items: block.items.map((x, k) =>
                                            k === itemIdx ? { ...x, q: e.target.value } : x,
                                          ),
                                        })
                                      }
                                      placeholder="Question travelers ask"
                                      className="min-h-9 flex-1 rounded-md border border-slate-200 bg-white px-2.5 text-sm font-semibold outline-none focus:border-orange-400"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateBlock(index, {
                                          type: "faq",
                                          items:
                                            block.items.length > 1
                                              ? block.items.filter((_, k) => k !== itemIdx)
                                              : [{ q: "", a: "" }],
                                        })
                                      }
                                      aria-label="Remove question"
                                      className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                                    >
                                      <X size={15} aria-hidden="true" />
                                    </button>
                                  </div>
                                  <textarea
                                    rows={2}
                                    value={item.a}
                                    onChange={(e) =>
                                      updateBlock(index, {
                                        type: "faq",
                                        items: block.items.map((x, k) =>
                                          k === itemIdx ? { ...x, a: e.target.value } : x,
                                        ),
                                      })
                                    }
                                    placeholder="Clear, concise answer"
                                    className="mt-2 w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-sm outline-none focus:border-orange-400"
                                  />
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() =>
                                  updateBlock(index, {
                                    type: "faq",
                                    items: [...block.items, { q: "", a: "" }],
                                  })
                                }
                                className="inline-flex min-h-9 cursor-pointer items-center text-xs font-semibold text-brand-deep hover:underline"
                              >
                                + Add question
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}

                  {/* + Add block toolbar */}
                  <div className="rounded-xl border border-slate-200 bg-[#FAFBFC] p-3">
                    <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                      + Add block
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {BLOCK_TYPES.map(({ type, label, icon: Icon }) => {
                        const disabled =
                          type === "image" && inlineImageCount >= MAX_INLINE_PROMOTION_IMAGES;
                        return (
                          <button
                            key={type}
                            type="button"
                            disabled={disabled}
                            onClick={() => addBlock(type)}
                            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#3D4245] transition hover:border-brand hover:bg-[#FFF9F2] hover:text-brand-deep disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <Icon size={14} className="text-brand-deep" aria-hidden="true" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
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
                  minFare={draft.minFare}
                  service={draft.service}
                  firstBookingOnly={draft.firstBookingOnly}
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
