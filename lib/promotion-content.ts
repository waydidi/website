import { z } from "zod";

const PROMOTION_IMAGE_PREFIX = "/api/promotion-images/";

export const PROMOTION_IMAGE_NAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export const MAX_INLINE_PROMOTION_IMAGES = 10;

const FORBIDDEN_PROMOTION_HTML_RE = /<(?:script|iframe|object|embed|svg|img|style)\b/i;

export function isSafePromotionImageUrl(url: string): boolean {
  return (
    typeof url === "string" &&
    url.startsWith(PROMOTION_IMAGE_PREFIX) &&
    PROMOTION_IMAGE_NAME_RE.test(url.slice(PROMOTION_IMAGE_PREFIX.length))
  );
}

export type PromotionBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "image"; src: string; alt: string; caption?: string }
  | { type: "list"; items: string[] }
  | { type: "steps"; items: string[] }
  | { type: "faq"; items: { q: string; a: string }[] };

type ScannedMarkdownImage = {
  start: number;
  end: number;
  alt: string;
  src: string;
  caption?: string;
  validSyntax: boolean;
};

function unescapeAlt(raw: string): string {
  return raw.replace(/\\([\\[\]])/g, "$1");
}

function escapeAlt(raw: string): string {
  return raw
    .replace(/\r\n?|\n/g, " ")
    .replace(/([\\[\]])/g, "\\$1")
    .trim();
}

function escapeCaption(raw: string): string {
  return raw
    .replace(/\r\n?|\n/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .trim();
}

function cleanSingleLine(raw: string): string {
  return raw.replace(/\r\n?|\n/g, " ").trim();
}

/**
 * Scans a markdown string for every `![alt](...)` image construct, including malformed,
 * angle-bracketed (`<url>`), nested-paren (`javascript:alert(1)`), or unclosed targets
 * so server-side validation fails closed on every bypass attempt.
 */
function scanMarkdownImages(source: string): ScannedMarkdownImage[] {
  const results: ScannedMarkdownImage[] = [];
  let cursor = 0;

  while (cursor < source.length) {
    const start = source.indexOf("![", cursor);
    if (start === -1) break;

    // Locate closing `]` on the same line, respecting backslash escapes.
    let altEnd = start + 2;
    let foundAltEnd = false;
    while (altEnd < source.length && source[altEnd] !== "\n" && source[altEnd] !== "\r") {
      if (source[altEnd] === "\\" && altEnd + 1 < source.length) {
        altEnd += 2;
        continue;
      }
      if (source[altEnd] === "]") {
        foundAltEnd = true;
        break;
      }
      altEnd += 1;
    }

    if (!foundAltEnd || source[altEnd + 1] !== "(") {
      cursor = start + 2;
      continue;
    }

    const alt = unescapeAlt(source.slice(start + 2, altEnd));
    let pos = altEnd + 2;
    let lineEnd = pos;
    while (lineEnd < source.length && source[lineEnd] !== "\n" && source[lineEnd] !== "\r") {
      lineEnd += 1;
    }

    // Skip leading horizontal whitespace inside `(...)`.
    while (pos < lineEnd && (source[pos] === " " || source[pos] === "\t")) pos += 1;

    // Angle-bracket destination trick: `![](<https://...>)`
    if (pos < lineEnd && source[pos] === "<") {
      const closeAngle = source.indexOf(">", pos + 1);
      const closeParen = closeAngle !== -1 && closeAngle < lineEnd ? source.indexOf(")", closeAngle + 1) : -1;
      const end = closeParen !== -1 && closeParen < lineEnd ? closeParen + 1 : lineEnd;
      const rawSrc =
        closeAngle !== -1 && closeAngle < lineEnd
          ? source.slice(pos, closeAngle + 1)
          : source.slice(pos, lineEnd).trim();
      results.push({ start, end, alt, src: rawSrc, validSyntax: false });
      cursor = end;
      continue;
    }

    // Read destination URL token, tracking nested parens so e.g. `javascript:alert(1)` stays intact.
    const urlStart = pos;
    let parenDepth = 0;
    while (pos < lineEnd) {
      const ch = source[pos];
      if (ch === " " || ch === "\t") break;
      if (ch === "(") {
        parenDepth += 1;
      } else if (ch === ")") {
        if (parenDepth === 0) break;
        parenDepth -= 1;
      }
      pos += 1;
    }
    const src = source.slice(urlStart, pos);

    while (pos < lineEnd && (source[pos] === " " || source[pos] === "\t")) pos += 1;

    let caption: string | undefined;
    let validSyntax = false;
    let end = lineEnd;

    if (pos < lineEnd && source[pos] === ")") {
      validSyntax = src.length > 0;
      end = pos + 1;
    } else if (pos < lineEnd && (source[pos] === '"' || source[pos] === "'")) {
      const quote = source[pos];
      pos += 1;
      let cap = "";
      let closedQuote = false;
      while (pos < lineEnd) {
        if (source[pos] === "\\" && pos + 1 < lineEnd) {
          cap += source[pos + 1];
          pos += 2;
          continue;
        }
        if (source[pos] === quote) {
          closedQuote = true;
          pos += 1;
          break;
        }
        cap += source[pos];
        pos += 1;
      }
      while (pos < lineEnd && (source[pos] === " " || source[pos] === "\t")) pos += 1;
      if (closedQuote && pos < lineEnd && source[pos] === ")") {
        validSyntax = src.length > 0 && quote === '"';
        caption = cap;
        end = pos + 1;
      } else {
        const fallbackClose = source.indexOf(")", pos);
        end = fallbackClose !== -1 && fallbackClose < lineEnd ? fallbackClose + 1 : lineEnd;
        validSyntax = false;
      }
    } else {
      // Unclosed or malformed trailing tokens inside `(...)`.
      const fallbackClose = source.indexOf(")", pos);
      end = fallbackClose !== -1 && fallbackClose < lineEnd ? fallbackClose + 1 : lineEnd;
      const fullInner = source.slice(urlStart, fallbackClose !== -1 && fallbackClose < lineEnd ? fallbackClose : lineEnd).trim();
      results.push({ start, end, alt, src: fullInner || src, validSyntax: false });
      cursor = end;
      continue;
    }

    results.push({ start, end, alt, src, ...(caption !== undefined ? { caption } : {}), validSyntax });
    cursor = end;
  }

  return results;
}

export function extractPromotionBodyImages(body: string): string[] {
  return scanMarkdownImages(body).map((match) => match.src);
}

function parseStandaloneImageLine(trimmedLine: string): ScannedMarkdownImage | null {
  if (!trimmedLine.startsWith("![")) return null;
  const scanned = scanMarkdownImages(trimmedLine);
  if (scanned.length !== 1) return null;
  const match = scanned[0];
  if (match.start !== 0 || match.end !== trimmedLine.length) return null;
  return match;
}

const HEADING_RE = /^##\s+(.+)$/;
const FAQ_HEADING_RE = /^###\s+(.+)$/;
const BULLET_RE = /^[-*]\s+(.+)$/;
const STEP_RE = /^\d+\.\s+(.+)$/;

function isBlockStarter(trimmedLine: string): boolean {
  return (
    HEADING_RE.test(trimmedLine) ||
    FAQ_HEADING_RE.test(trimmedLine) ||
    BULLET_RE.test(trimmedLine) ||
    STEP_RE.test(trimmedLine) ||
    parseStandaloneImageLine(trimmedLine) !== null
  );
}

export function parsePromotionBody(body: string): PromotionBlock[] {
  const normalized = body.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const blocks: PromotionBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    const headingMatch = HEADING_RE.exec(trimmed);
    if (headingMatch) {
      blocks.push({ type: "heading", text: headingMatch[1].trim() });
      i += 1;
      continue;
    }

    const faqMatch = FAQ_HEADING_RE.exec(trimmed);
    if (faqMatch) {
      const q = faqMatch[1].trim();
      i += 1;
      const answerLines: string[] = [];
      while (i < lines.length) {
        const nextTrimmed = lines[i].trim();
        if (!nextTrimmed || isBlockStarter(nextTrimmed)) break;
        answerLines.push(nextTrimmed);
        i += 1;
      }
      const item = { q, a: answerLines.join("\n") };
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === "faq") {
        prev.items.push(item);
      } else {
        blocks.push({ type: "faq", items: [item] });
      }
      continue;
    }

    const imageMatch = parseStandaloneImageLine(trimmed);
    if (imageMatch) {
      if (imageMatch.validSyntax && isSafePromotionImageUrl(imageMatch.src)) {
        const caption = imageMatch.caption?.trim();
        blocks.push({
          type: "image",
          src: imageMatch.src,
          alt: imageMatch.alt.trim(),
          ...(caption ? { caption } : {}),
        });
      }
      i += 1;
      continue;
    }

    const bulletMatch = BULLET_RE.exec(trimmed);
    if (bulletMatch) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = BULLET_RE.exec(lines[i].trim());
        if (!m) break;
        items.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: "list", items });
      continue;
    }

    const stepMatch = STEP_RE.exec(trimmed);
    if (stepMatch) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = STEP_RE.exec(lines[i].trim());
        if (!m) break;
        items.push(m[1].trim());
        i += 1;
      }
      blocks.push({ type: "steps", items });
      continue;
    }

    const paragraphLines: string[] = [];
    while (i < lines.length) {
      const nextTrimmed = lines[i].trim();
      if (!nextTrimmed || isBlockStarter(nextTrimmed)) break;
      paragraphLines.push(lines[i].trimEnd());
      i += 1;
    }
    const text = paragraphLines.join("\n").trim();
    if (text) blocks.push({ type: "paragraph", text });
  }

  return blocks;
}

export function serializePromotionBlocks(blocks: PromotionBlock[]): string {
  const parts: string[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case "heading": {
        const text = cleanSingleLine(block.text);
        if (text) parts.push(`## ${text}`);
        break;
      }
      case "paragraph": {
        const text = block.text.replace(/\r\n?/g, "\n").replace(/\n{2,}/g, "\n").trim();
        if (text) parts.push(text);
        break;
      }
      case "image": {
        const src = block.src.trim();
        if (!src || !isSafePromotionImageUrl(src)) break;
        const alt = escapeAlt(block.alt);
        const caption = block.caption ? escapeCaption(block.caption) : "";
        parts.push(caption ? `![${alt}](${src} "${caption}")` : `![${alt}](${src})`);
        break;
      }
      case "list": {
        const items = block.items.map(cleanSingleLine).filter(Boolean);
        if (items.length) parts.push(items.map((item) => `- ${item}`).join("\n"));
        break;
      }
      case "steps": {
        const items = block.items.map(cleanSingleLine).filter(Boolean);
        if (items.length) parts.push(items.map((item, idx) => `${idx + 1}. ${item}`).join("\n"));
        break;
      }
      case "faq": {
        const entries = block.items
          .map((item) => ({
            q: cleanSingleLine(item.q),
            a: item.a.replace(/\r\n?/g, "\n").replace(/\n{2,}/g, "\n").trim(),
          }))
          .filter((item) => item.q.length > 0);
        if (entries.length) {
          parts.push(
            entries.map((item) => (item.a ? `### ${item.q}\n${item.a}` : `### ${item.q}`)).join("\n\n"),
          );
        }
        break;
      }
    }
  }

  return parts.join("\n\n");
}

export const promotionSlug = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s-]+/g, "-")
    .slice(0, 90)
    .replace(/-$/, "");

export const promotionPageSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .min(1)
      .max(90)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use a lowercase, hyphenated page address."),
    excerpt: z.string().trim().max(400),
    body: z.string().trim().max(20000),
    image: z
      .string()
      .max(200)
      .refine((value) => !value || isSafePromotionImageUrl(value), "Upload a promotion image."),
    imageAlt: z.string().trim().max(200),
    seoTitle: z.string().trim().max(120),
    seoDescription: z.string().trim().max(300),
    published: z.boolean(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (FORBIDDEN_PROMOTION_HTML_RE.test(value.body)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["body"],
        message: "Raw HTML tags are not allowed in promotion content.",
      });
    }

    const images = scanMarkdownImages(value.body);
    if (images.length > MAX_INLINE_PROMOTION_IMAGES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["body"],
        message: `You can include at most ${MAX_INLINE_PROMOTION_IMAGES} inline images in a promotion.`,
      });
    }

    for (const img of images) {
      if (!img.validSyntax || !isSafePromotionImageUrl(img.src)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["body"],
          message: "Inline images must use uploaded Waydidi promotion image URLs.",
        });
        break;
      }
    }
  });

export type PromotionContent = z.infer<typeof promotionPageSchema>;

export function promotionTerms(rule: {
  minFare: number;
  perCustomerLimit: number;
  firstBookingOnly: boolean;
  service: string;
  offerTerms: string[];
}) {
  return [
    ...(rule.minFare ? [`Minimum fare THB ${rule.minFare.toLocaleString()}.`] : []),
    `${rule.perCustomerLimit} use${rule.perCustomerLimit === 1 ? "" : "s"} per customer.`,
    ...(rule.firstBookingOnly ? ["For your first Waydidi booking only."] : []),
    ...(rule.service === "hourly"
      ? ["Valid for hourly private drivers."]
      : rule.service === "transfer"
        ? ["Valid for private transfers."]
        : rule.service === "return"
          ? ["Valid for round-trip transfers."]
          : []),
    ...rule.offerTerms,
  ];
}

export const emptyPromotionContent = (): PromotionContent => ({
  slug: "",
  excerpt: "",
  body: "",
  image: "",
  imageAlt: "",
  seoTitle: "",
  seoDescription: "",
  published: false,
});

export function promotionDate(value: string | null) {
  if (!value) return "Open";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Open"
    : date.toLocaleDateString("en-GB", {
        timeZone: "Asia/Bangkok",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      });
}
