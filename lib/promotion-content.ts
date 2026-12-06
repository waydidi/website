import { z } from "zod";

export const PROMOTION_IMAGE_NAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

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
      .refine(
        (value) =>
          !value ||
          (value.startsWith("/api/promotion-images/") &&
            PROMOTION_IMAGE_NAME_RE.test(value.slice("/api/promotion-images/".length))),
        "Upload a promotion image.",
      ),
    imageAlt: z.string().trim().max(200),
    seoTitle: z.string().trim().max(120),
    seoDescription: z.string().trim().max(300),
    published: z.boolean(),
  })
  .strict();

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
