import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { PublicFooter } from "@/components/public-footer";
import { Breadcrumbs, JsonLd, breadcrumbSchema, type Crumb } from "@/components/seo";

export type LegalTocItem = {
  id: string;
  label: string;
};

export type LegalSiblingLink = {
  label: string;
  href: string;
  prefix?: string;
  suffix?: string;
};

export type LegalDocumentPageProps = {
  title: string;
  documentHeading: string;
  crumbs: Crumb[];
  effectiveLabel: string;
  siblingLink?: LegalSiblingLink;
  toc?: LegalTocItem[];
  beforeSections?: React.ReactNode;
  children: React.ReactNode;
};

export const LEGAL_LINK_CLASS =
  "font-medium text-brand-deep underline underline-offset-2 hover:text-ink";

/**
 * Shared legal-document page shell for /terms and /refund-policy.
 * Locks hero height, centered 640px reading column, typography scale, and footer
 * geometry 1:1 across desktop (1440px), tablet (768px), and mobile (390px).
 * Uses <section aria-label="Document header"> instead of <header> so the
 * .public-path-header + main > header:first-child rule in app/globals.css never hides it.
 */
export function LegalDocumentPage({
  title,
  documentHeading,
  crumbs,
  effectiveLabel,
  siblingLink,
  toc,
  beforeSections,
  children,
}: LegalDocumentPageProps) {
  return (
    <main className="font-home bg-white text-ink">
      <JsonLd data={breadcrumbSchema(crumbs)} />

      <section
        aria-label="Document header"
        data-legal-hero="true"
        className="relative flex min-h-[264px] items-center overflow-hidden bg-plum py-[80px] text-white md:min-h-[312px] md:py-[120px] lg:min-h-[332px]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,138,5,0.18),transparent_55%)]"
        />
        <div className="relative mx-auto w-full max-w-[1200px] px-3 text-center md:px-5 lg:px-3">
          <Breadcrumbs
            crumbs={crumbs}
            className="mb-3 flex justify-center text-[12px] leading-[18px] text-white/75 [&_a:hover]:text-white [&_ol]:justify-center"
          />
          <h1 className="text-[32px] font-medium leading-[1.1] tracking-[-0.25px] text-white md:text-[36px] md:tracking-[-0.5px] lg:text-[56px]">
            {title}
          </h1>
        </div>
      </section>

      <div
        data-legal-body="true"
        className="mx-auto max-w-[640px] px-3 py-6 md:px-5 md:py-12 lg:px-3"
      >
        <div className="mb-6 text-center md:mb-8">
          <p className="mb-4 text-[18px] font-semibold leading-[1.15] tracking-[-0.25px] text-plum md:mb-6 md:text-[22px]">
            {documentHeading}
          </p>
          <p className="mb-3 text-[14px] leading-[1.45] text-slate-600">{effectiveLabel}</p>
          {siblingLink && (
            <p className="mb-3 text-[14px] leading-[1.45] text-slate-600">
              {siblingLink.prefix}
              <Link href={siblingLink.href} className={LEGAL_LINK_CLASS}>
                {siblingLink.label}
              </Link>
              {siblingLink.suffix ?? "."}
            </p>
          )}
        </div>

        {toc && toc.length > 0 && (
          <details className="group mb-6 rounded-2xl border border-slate-200 bg-canvas px-4 py-1 text-left md:mb-8">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-semibold text-plum [&::-webkit-details-marker]:hidden">
              <span>On this page</span>
              <ChevronDown
                aria-hidden="true"
                className="size-4 shrink-0 text-slate-500 transition-transform duration-200 group-open:rotate-180"
              />
            </summary>
            <nav aria-label="On this page" className="border-t border-slate-200/80 pb-3 pt-2">
              <ol className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
                {toc.map((item, idx) => (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      className="inline-flex min-h-[44px] w-full items-center py-1 text-[13.5px] font-medium leading-[1.35] text-brand-deep underline-offset-2 hover:text-ink hover:underline"
                    >
                      {idx + 1}. {item.label}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </details>
        )}

        {beforeSections}
        {children}
      </div>

      <PublicFooter />
    </main>
  );
}

export function LegalSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-h`}
      className="my-4 scroll-mt-24 pt-3 text-left md:my-6"
    >
      <h2
        id={`${id}-h`}
        className="mb-4 text-[18px] font-semibold leading-[1.15] tracking-[-0.25px] text-plum md:mb-6 md:text-[22px]"
      >
        {title}
      </h2>
      <div className="text-[14px] leading-[1.55] text-ink [&_p]:mb-4 [&_p:last-child]:mb-0">
        {children}
      </div>
    </section>
  );
}

export function LegalSubheading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-2 mt-5 text-[15px] font-bold leading-[1.35] text-plum md:text-[16px]">
      {children}
    </h3>
  );
}

export function LegalList({
  ordered = false,
  children,
}: {
  ordered?: boolean;
  children: React.ReactNode;
}) {
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag
      className={`mb-4 space-y-2 pl-5 text-[14px] leading-[1.55] text-ink ${ordered ? "list-decimal" : "list-disc"}`}
    >
      {children}
    </Tag>
  );
}

export function LegalCallout({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "warm";
  children: React.ReactNode;
}) {
  const palette =
    tone === "warm"
      ? "border-brand/25 bg-brand-wash text-ink"
      : "border-slate-200 bg-canvas text-slate-700";
  return (
    <div className={`my-4 rounded-2xl border p-4 text-[14px] leading-[1.55] ${palette}`}>
      {children}
    </div>
  );
}
