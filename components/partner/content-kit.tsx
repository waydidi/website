"use client";

import { Check, Copy, ImageDown, Smartphone } from "lucide-react";
import { FadeArc } from "@/components/loading-ui/fade-arc";
import QRCode from "qrcode";
import { useState } from "react";
import { KIT_ROUTES, kitCaption, type KitLang, type KitRoute } from "@/lib/partner-kit";

const LANGS: readonly [KitLang, string][] = [
  ["en", "English"],
  ["th", "ไทย"],
  ["zh", "中文"],
];

const STORY_COPY: Record<
  KitLang,
  {
    eyebrow: string;
    fromPrice: (p: number) => string;
    offSuffix: (d: number) => string;
    perks: string;
    scanHeading: string;
    scanSub: string;
    footer: (slug: string) => string;
  }
> = {
  en: {
    eyebrow: "WAYDIDI · PRIVATE THAILAND TRANSFERS",
    fromPrice: (p) => `From ฿${p.toLocaleString("en-US")} / private car`,
    offSuffix: (d) => `${d}% OFF`,
    perks: "Fixed price · Private driver · Flight tracking included",
    scanHeading: "Scan to book",
    scanSub: "Instant fixed-price quote",
    footer: (slug) => `Scan or tap link in bio · waydidi.com/go/${slug}`,
  },
  th: {
    eyebrow: "WAYDIDI · รถรับส่งส่วนตัวทั่วไทย",
    fromPrice: (p) => `เริ่มต้น ฿${p.toLocaleString("en-US")} / คัน`,
    offSuffix: (d) => `ลด ${d}%`,
    perks: "ราคาคงที่ · คนขับส่วนตัว · ติดตามไฟลต์บินฟรี",
    scanHeading: "สแกนเพื่อจองทันที",
    scanSub: "เช็กราคาเหมาจ่ายล่วงหน้า",
    footer: (slug) => `สแกนหรือกดลิงก์หน้าโปรไฟล์ · waydidi.com/go/${slug}`,
  },
  zh: {
    eyebrow: "WAYDIDI · 泰国私人专车接送",
    fromPrice: (p) => `每车 ฿${p.toLocaleString("en-US")} 起`,
    offSuffix: (d) => `立减 ${d}%`,
    perks: "一口价 · 专属司机 · 含航班实时追踪",
    scanHeading: "扫码立即预订",
    scanSub: "透明固定报价，无隐藏费用",
    footer: (slug) => `扫码或点击主页链接 · waydidi.com/go/${slug}`,
  },
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const hasSpaces = /\s/.test(text);
  const tokens = hasSpaces ? text.split(/\s+/) : Array.from(text);
  const joiner = hasSpaces ? " " : "";
  const lines: string[] = [];
  let current = "";

  for (const token of tokens) {
    const candidate = current ? `${current}${joiner}${token}` : token;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (!current) {
      // Single long word / CJK/Thai segment: break by character
      let chunk = "";
      for (const ch of Array.from(token)) {
        if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
          lines.push(chunk);
          chunk = ch;
          if (lines.length >= maxLines) break;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
    } else {
      lines.push(current);
      current = token;
    }
    if (lines.length >= maxLines) break;
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

function triggerDownload(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function renderJpegPhotoDataUrl(imageSrc: string): Promise<string> {
  const img = await loadImage(imageSrc);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || 1200;
  canvas.height = img.naturalHeight || 675;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  ctx.fillStyle = "#18121E";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.92);
}

export async function renderStoryCardDataUrl(options: {
  route: KitRoute;
  lang: KitLang;
  slug: string;
  code: string;
  discount: number;
  price?: number;
}): Promise<string> {
  const { route, lang, slug, code, discount, price } = options;
  const copy = STORY_COPY[lang];
  const W = 1080;
  const H = 1920;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  // 1. Background photo (center-cropped cover fit) with warm fallback gradient
  const bgFallback = ctx.createLinearGradient(0, 0, 0, H);
  bgFallback.addColorStop(0, "#2A1E36");
  bgFallback.addColorStop(1, "#140F1A");
  ctx.fillStyle = bgFallback;
  ctx.fillRect(0, 0, W, H);

  try {
    const photo = await loadImage(route.image);
    const scale = Math.max(W / photo.naturalWidth, H / photo.naturalHeight);
    const drawW = photo.naturalWidth * scale;
    const drawH = photo.naturalHeight * scale;
    const dx = (W - drawW) / 2;
    const dy = (H - drawH) / 2;
    ctx.drawImage(photo, dx, dy, drawW, drawH);
  } catch {
    // Keep clean gradient fallback if photo fails to decode
  }

  // 2. Editorial top + bottom dark gradient scrims for crisp AAA text contrast
  const topScrim = ctx.createLinearGradient(0, 0, 0, 440);
  topScrim.addColorStop(0, "rgba(18, 12, 24, 0.78)");
  topScrim.addColorStop(1, "rgba(18, 12, 24, 0)");
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, 440);

  const bottomScrim = ctx.createLinearGradient(0, 680, 0, H);
  bottomScrim.addColorStop(0, "rgba(18, 12, 24, 0)");
  bottomScrim.addColorStop(0.28, "rgba(18, 12, 24, 0.68)");
  bottomScrim.addColorStop(0.55, "rgba(18, 12, 24, 0.90)");
  bottomScrim.addColorStop(1, "rgba(18, 12, 24, 0.98)");
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, 680, W, H - 680);

  // 3. Top Waydidi brand pill
  ctx.font = "800 28px system-ui, -apple-system, 'Segoe UI', sans-serif";
  const pillTextW = ctx.measureText(copy.eyebrow).width;
  const pillW = Math.min(W - 120, pillTextW + 76);
  const pillH = 74;
  const pillX = (W - pillW) / 2;
  const pillY = 92;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 37);
  ctx.fillStyle = "#FF8A05";
  ctx.fill();
  ctx.fillStyle = "#21140A";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(copy.eyebrow, W / 2, pillY + pillH / 2 + 1, pillW - 44);

  // 4. Bold localized route headline + price pill
  const padX = 80;
  const contentW = W - padX * 2;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = "900 68px system-ui, -apple-system, 'Segoe UI', sans-serif";
  const titleLines = wrapCanvasText(ctx, route.title[lang], contentW, 3);
  const lineHeight = 84;
  const hasPrice = Boolean(price && price > 0);
  const titleBlockH = titleLines.length * lineHeight;
  const titleStartY = (hasPrice ? 1055 : 1130) - titleBlockH + lineHeight;

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = "#FFFFFF";
  titleLines.forEach((line, i) => {
    ctx.fillText(line, padX, titleStartY + i * lineHeight);
  });
  ctx.restore();

  if (hasPrice && price) {
    const priceLabel = copy.fromPrice(price);
    ctx.font = "800 32px system-ui, -apple-system, 'Segoe UI', sans-serif";
    const priceTextW = ctx.measureText(priceLabel).width;
    const badgeW = Math.min(contentW, priceTextW + 56);
    const badgeH = 66;
    const badgeY = titleStartY + (titleLines.length - 1) * lineHeight + 34;
    drawRoundedRect(ctx, padX, badgeY, badgeW, badgeH, 33);
    ctx.fillStyle = "#059669";
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(priceLabel, padX + 28, badgeY + badgeH / 2 + 1, badgeW - 40);
  }

  // 5. High-contrast amber promo card
  const promoY = 1210;
  const promoH = 156;
  drawRoundedRect(ctx, padX, promoY, contentW, promoH, 32);
  ctx.fillStyle = "#FF8A05";
  ctx.fill();

  const promoHeadline =
    discount > 0 ? `CODE: ${code} · ${copy.offSuffix(discount)}` : `CODE: ${code}`;
  ctx.fillStyle = "#21140A";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 48px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText(promoHeadline, W / 2, promoY + 62, contentW - 56);

  ctx.font = "700 26px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillStyle = "rgba(33, 20, 10, 0.84)";
  ctx.fillText(copy.perks, W / 2, promoY + 116, contentW - 56);

  // 6. Burned-in scannable white-framed QR card
  const qrCardY = 1404;
  const qrCardH = 340;
  drawRoundedRect(ctx, padX, qrCardY, contentW, qrCardH, 36);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();

  const storyParams = new URLSearchParams({
    ref: slug,
    rebook: "chat",
    pickup: route.pickup,
    dropoff: route.dropoff,
    subid: `story-${route.id}`.slice(0, 40),
  });
  const trackedStoryUrl = `https://waydidi.com/?${storyParams.toString()}`;
  const qrDataUrl = await QRCode.toDataURL(trackedStoryUrl, {
    width: 280,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#1F1726", light: "#FFFFFF" },
  });
  const qrImg = await loadImage(qrDataUrl);
  const qrBoxSize = 276;
  const qrX = padX + 32;
  const qrY = qrCardY + (qrCardH - qrBoxSize) / 2;
  drawRoundedRect(ctx, qrX - 8, qrY - 8, qrBoxSize + 16, qrBoxSize + 16, 22);
  ctx.strokeStyle = "#FF8A05";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.drawImage(qrImg, qrX, qrY, qrBoxSize, qrBoxSize);

  const infoX = qrX + qrBoxSize + 44;
  const infoMaxW = padX + contentW - infoX - 32;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#211726";
  ctx.font = "900 44px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText(copy.scanHeading, infoX, qrCardY + 62, infoMaxW);

  ctx.fillStyle = "#5B616E";
  ctx.font = "600 28px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText(copy.scanSub, infoX, qrCardY + 124, infoMaxW);

  drawRoundedRect(ctx, infoX, qrCardY + 188, infoMaxW, 66, 18);
  ctx.fillStyle = "#FFF2E2";
  ctx.fill();
  ctx.fillStyle = "#B85E00";
  ctx.font = "800 27px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textBaseline = "middle";
  ctx.fillText(`waydidi.com/go/${slug}`, infoX + 20, qrCardY + 221, infoMaxW - 40);

  // 7. Footer CTA
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.font = "700 29px system-ui, -apple-system, 'Segoe UI', sans-serif";
  ctx.fillText(copy.footer(slug), W / 2, 1834, contentW);

  return canvas.toDataURL("image/jpeg", 0.92);
}

/** Creator Media Kit 2.0: mobile-ready JPEG photo, 9:16 Story card with burned-in QR, and 3-language captions. */
export function ContentKit({
  slug,
  code,
  discount,
  prices,
  theme = "light",
}: {
  slug: string;
  code: string;
  discount: number;
  prices: Record<string, number>;
  theme?: "light" | "partner-hub";
}) {
  const isHub = theme === "partner-hub";
  const [lang, setLang] = useState<KitLang>("en");
  const [copied, setCopied] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  async function handleJpegDownload(route: KitRoute) {
    const key = `jpeg:${route.id}`;
    if (busyKey === key) return;
    setBusyKey(key);
    try {
      const dataUrl = await renderJpegPhotoDataUrl(route.image);
      triggerDownload(dataUrl, `waydidi-${route.id}.jpg`);
    } catch {
      triggerDownload(route.image, `waydidi-${route.id}.webp`);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleStoryDownload(route: KitRoute) {
    const key = `story:${route.id}`;
    if (busyKey === key) return;
    setBusyKey(key);
    try {
      const dataUrl = await renderStoryCardDataUrl({
        route,
        lang,
        slug,
        code,
        discount,
        price: prices[route.id],
      });
      triggerDownload(dataUrl, `waydidi-${route.id}-story.jpg`);
    } catch {
      triggerDownload(route.image, `waydidi-${route.id}.webp`);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div data-media-kit="v2">
      <div
        role="tablist"
        aria-label="Content kit language"
        className={`mb-4 inline-flex rounded-full p-1 ${
          isHub ? "border border-[var(--ph-border)] bg-[var(--ph-surface-subtle)]" : "bg-slate-100"
        }`}
      >
        {LANGS.map(([k, l]) => {
          const active = lang === k;
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setLang(k)}
              className={`cursor-pointer rounded-full px-4 py-1.5 text-[13.5px] font-semibold transition ${
                active
                  ? isHub
                    ? "bg-brand text-ink shadow-xs"
                    : "bg-white text-brand-darker shadow-sm"
                  : isHub
                    ? "text-[var(--ph-text-muted)] hover:text-[var(--ph-text)]"
                    : "text-slate-600 hover:text-plum"
              }`}
            >
              {l}
            </button>
          );
        })}
      </div>

      <ul className="grid gap-4 sm:grid-cols-2">
        {KIT_ROUTES.map((r) => {
          const q = new URLSearchParams({ ref: slug, rebook: "chat", pickup: r.pickup, dropoff: r.dropoff });
          const text = kitCaption(r, lang, { link: `https://waydidi.com/?${q}`, code, discount, price: prices[r.id] });
          const jpegBusy = busyKey === `jpeg:${r.id}`;
          const storyBusy = busyKey === `story:${r.id}`;

          return (
            <li
              key={r.id}
              data-kit-route={r.id}
              className={`overflow-hidden rounded-2xl border ${
                isHub
                  ? "border-[var(--ph-border)] bg-[var(--ph-surface-subtle)]"
                  : "border-slate-200 bg-white"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- local route photos reused for offscreen JPEG/Story canvas exports */}
              <img src={r.image} alt={r.title.en} className="aspect-[16/9] w-full object-cover" loading="lazy" />
              <div className="p-4">
                <p className={`font-bold ${isHub ? "text-[var(--ph-text)]" : "text-plum"}`}>{r.title[lang]}</p>
                <p
                  className={`mt-2 whitespace-pre-line break-words [overflow-wrap:anywhere] rounded-xl p-3 text-[13.5px] leading-6 ${
                    isHub
                      ? "border border-[var(--ph-border)] bg-[var(--ph-surface)] text-[var(--ph-text)]"
                      : "bg-slate-50 text-slate-700"
                  }`}
                >
                  {text}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void navigator.clipboard.writeText(text).then(() => {
                        setCopied(r.id);
                        window.setTimeout(() => setCopied(null), 1500);
                      })
                    }
                    className="col-span-2 inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-brand px-4 text-[13px] font-bold text-ink transition hover:bg-brand-hover"
                  >
                    {copied === r.id ? (
                      <>
                        <Check size={15} aria-hidden="true" />
                        Copied caption
                      </>
                    ) : (
                      <>
                        <Copy size={15} aria-hidden="true" />
                        Copy caption
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={jpegBusy}
                    onClick={() => void handleJpegDownload(r)}
                    data-kit-jpeg-btn={r.id}
                    className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold transition disabled:opacity-60 ${
                      isHub
                        ? "border border-[var(--ph-border)] bg-[var(--ph-surface)] text-[var(--ph-text)] hover:border-brand"
                        : "border border-slate-200 bg-slate-50 text-plum hover:border-brand hover:bg-brand-wash"
                    }`}
                  >
                    {jpegBusy ? (
                      <FadeArc className="size-3.5" aria-hidden="true" />
                    ) : (
                      <ImageDown size={14} aria-hidden="true" />
                    )}
                    {jpegBusy ? "Saving…" : "JPEG Photo"}
                  </button>

                  <button
                    type="button"
                    disabled={storyBusy}
                    onClick={() => void handleStoryDownload(r)}
                    data-kit-story-btn={r.id}
                    className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold transition disabled:opacity-60 ${
                      isHub
                        ? "bg-[var(--ph-badge-bg)] text-[var(--ph-badge-text)] hover:opacity-90"
                        : "bg-brand-tint text-brand-darker hover:opacity-90"
                    }`}
                  >
                    {storyBusy ? (
                      <FadeArc className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Smartphone size={14} aria-hidden="true" />
                    )}
                    {storyBusy ? "Building…" : "9:16 Story"}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
