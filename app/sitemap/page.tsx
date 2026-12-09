import type { Metadata } from "next";
import Link from "next/link";
import { PublicFooter } from "@/components/public-footer";
import { JsonLd, SHARE_IMAGE, breadcrumbSchema } from "@/components/seo";
import { loadHtmlSitemapSections } from "@/lib/html-sitemap";
import { SITE_URL } from "@/lib/public-content";

const PAGE_TITLE = "Waydidi Sitemap | Private Transfers Across Thailand";
const PAGE_DESCRIPTION =
  "Browse all Waydidi private transfer services, Thailand destinations, airports, sightseeing stops, travel guides, partner programs, and policies.";

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/sitemap` },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: `${SITE_URL}/sitemap`,
    type: "website",
    images: [SHARE_IMAGE],
  },
};

export const dynamic = "force-dynamic";

const crumbs = [
  { name: "Home", path: "/" },
  { name: "Waydidi Sitemap", path: "/sitemap" },
];

export default async function SitemapPage() {
  const sections = await loadHtmlSitemapSections();

  return (
    <div className="min-h-screen bg-white font-home text-[#171D21]">
      <main className="mx-auto max-w-[1200px] px-5 pb-12 pt-8 sm:px-3 sm:pb-16 sm:pt-12">
        <JsonLd data={breadcrumbSchema(crumbs)} />

        {/* Never use <header> as the first child of <main>; globals.css hides it after .public-path-header. */}
        <div className="mb-8 sm:mb-12">
          <nav aria-label="Breadcrumb">
            <Link
              href="/sitemap"
              aria-current="page"
              className="inline-block text-[14px] font-medium leading-[28px] text-[#171D21] underline sm:leading-[1.33]"
            >
              Waydidi Sitemap
            </Link>
          </nav>
          <h1 className="mt-4 text-[32px] font-medium leading-[1.1] tracking-[-0.5px] text-[#171D21] sm:text-[44px]">
            Waydidi Sitemap
          </h1>
        </div>

        <div className="space-y-8 sm:space-y-12">
          {sections.map((section) => (
            <section key={section.id} aria-labelledby={`sitemap-${section.id}`}>
              <h2
                id={`sitemap-${section.id}`}
                className="mb-2 text-[22px] font-medium leading-[1.15] tracking-[-0.25px] text-[#171D21] sm:text-[28px] sm:leading-[1.1]"
              >
                {section.title}
              </h2>
              <p className="text-[18px] font-normal leading-[1.15] tracking-[-0.25px] text-[#4C5258]">
                {section.description}
              </p>
              <ul className="mt-8 grid grid-cols-2 justify-items-start gap-3 sm:grid-cols-3 min-[60rem]:grid-cols-4 min-[75rem]:grid-cols-5">
                {section.links.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="block text-[14px] font-medium leading-[1.33] text-brand-deep transition-colors hover:text-[#8A4500] hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
