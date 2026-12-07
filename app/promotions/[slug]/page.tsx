import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { WaydidiFooter } from "@/components/home/footer";
import { CampaignBody } from "@/components/promotions/campaign-body";
import { PromotionsHeader } from "@/components/promotions/promotions-header";
import { promotionTerms } from "@/lib/promotion-content";
import { publishedPromotionPage } from "@/lib/promotion-pages";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

function escapeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const p = await publishedPromotionPage(slug).catch(() => null);
  if (!p) {
    return {
      title: "Promotion not found | Waydidi",
      robots: { index: false, follow: false },
    };
  }
  const canonical = `${SITE_URL}/promotions/${p.slug}`;
  return {
    title: `${p.seo_title || p.title} | Waydidi`,
    description: p.seo_description || p.excerpt,
    alternates: { canonical },
    openGraph: {
      title: p.title,
      description: p.excerpt,
      type: "article",
      url: canonical,
      images: p.image ? [`${SITE_URL}${p.image}`] : [],
    },
    twitter: {
      card: p.image ? "summary_large_image" : "summary",
      title: p.title,
      description: p.excerpt,
    },
  };
}

export default async function PromotionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const p = await publishedPromotionPage(slug).catch(() => null);
  if (!p) notFound();

  let offerTerms: string[] = [];
  try {
    const parsed: unknown = JSON.parse(p.offer_terms_json || "[]");
    if (Array.isArray(parsed)) {
      offerTerms = parsed.filter((item): item is string => typeof item === "string");
    }
  } catch {
    /* optional terms */
  }

  const terms = promotionTerms({
    minFare: p.min_fare,
    perCustomerLimit: p.per_customer_limit,
    firstBookingOnly: Boolean(p.first_booking_only),
    service: p.service,
    offerTerms,
  });

  const discount =
    p.discount_type === "percent"
      ? `${p.discount_value}% off${
          p.max_discount ? ` · up to THB ${p.max_discount.toLocaleString("en-US")}` : ""
        }`
      : `THB ${p.discount_value.toLocaleString("en-US")} off`;

  const schema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: p.title,
    description: p.seo_description || p.excerpt,
    url: `${SITE_URL}/promotions/${p.slug}`,
    dateModified: p.updated_at,
    publisher: { "@type": "Organization", name: "Waydidi", url: SITE_URL },
  };

  return (
    <div className="min-h-screen bg-white text-ink">
      <PromotionsHeader />

      <main className="mx-auto max-w-[960px] px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 text-[13px] text-[#6B7280]"
        >
          <Link href="/" className="transition hover:text-brand-deep hover:underline">
            Home
          </Link>
          <ChevronRight size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
          <Link href="/promotions" className="transition hover:text-brand-deep hover:underline">
            Promotions
          </Link>
          <ChevronRight size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
          <span aria-current="page" className="truncate font-semibold text-[#3D4245]">
            {p.title}
          </span>
        </nav>

        <CampaignBody
          title={p.title}
          code={p.code}
          discount={discount}
          startsAt={p.starts_at}
          endsAt={p.ends_at}
          terms={terms}
          minFare={p.min_fare}
          service={p.service}
          firstBookingOnly={Boolean(p.first_booking_only)}
          updatedAt={p.updated_at}
          content={{
            slug: p.slug,
            excerpt: p.excerpt,
            body: p.body,
            image: p.image,
            imageAlt: p.image_alt,
            seoTitle: p.seo_title,
            seoDescription: p.seo_description,
            published: true,
          }}
        />
      </main>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: escapeJsonLd(schema),
        }}
      />

      <WaydidiFooter />
    </div>
  );
}
