import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicFooter } from "@/components/public-footer";
import {
  Breadcrumbs,
  JsonLd,
  breadcrumbSchema,
  transferIndexSchema,
} from "@/components/seo";
import {
  publishedTransferRoutes,
  transferPagesEnabled,
} from "@/lib/transfer-routes-server";
import {
  groupTransferRoutesByRegion,
  transferHubs,
} from "@/lib/transfer-routes";
import { SITE_URL } from "@/lib/site";
import en from "@/messages/en.json";

export const metadata: Metadata = {
  title: "Thailand private transfer routes | Waydidi",
  description: en["transfers.description"],
  alternates: { canonical: `${SITE_URL}/transfers` },
  openGraph: {
    title: "Thailand private transfer routes | Waydidi",
    description: en["transfers.description"],
    url: `${SITE_URL}/transfers`,
    type: "website",
  },
};

export default async function Transfers() {
  if (!transferPagesEnabled()) notFound();
  const routes = await publishedTransferRoutes();
  const crumbs = [
    { name: "Home", path: "/" },
    { name: en["transfers.title"], path: "/transfers" },
  ];
  const priceBySlug = new Map(
    routes.map((route) => [
      route.slug,
      Math.min(...Object.values(route.pricesMinor)),
    ]),
  );
  const regionGroups = groupTransferRoutesByRegion(routes).filter(
    (group) => group.routes.length > 0,
  );
  const hubs = transferHubs(routes);

  return (
    <main className="font-home bg-canvas text-[#15161C]">
      <section className="mx-auto max-w-[1160px] px-5 py-10 sm:py-14 lg:px-8">
        <Breadcrumbs crumbs={crumbs} className="text-[13px] text-[#5B616E]" />
        <JsonLd data={[breadcrumbSchema(crumbs), transferIndexSchema(routes)]} />

        <h1 className="mt-5 text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-[#15161C] sm:text-[36px] lg:text-[38px]">
          {en["transfers.title"]}
        </h1>
        <p className="mt-3.5 max-w-2xl text-[15px] leading-[1.65] text-[#4A4F5A] sm:text-[16px]">
          {en["transfers.description"]}
        </p>
        <p className="mt-2.5 max-w-2xl text-[14px] leading-[1.6] text-[#5B616E]">
          {en["transfers.estimate"]}
        </p>

        {regionGroups.length > 0 ? (
          <nav
            aria-label="Transfer regions"
            className="mt-6 flex flex-wrap gap-2"
          >
            {regionGroups.map((group) => (
              <a
                key={group.id}
                href={`#region-${group.id}`}
                className="inline-flex min-h-tap items-center gap-1.5 rounded-full border border-black/[0.1] bg-white px-4 py-1.5 text-[13.5px] font-semibold text-[#15161C] transition hover:border-brand/70 hover:text-brand-deep"
              >
                <span>{group.title}</span>
                <span className="text-[12px] font-medium tabular-nums text-[#5B616E]">
                  {group.routes.length}
                </span>
              </a>
            ))}
          </nav>
        ) : null}

        {hubs.length > 0 ? (
          <nav
            aria-label={en["transfers.byCity"]}
            className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[14px]"
          >
            {hubs.map((city) => (
              <Link
                key={city.slug}
                href={`/transfers/city/${city.slug}`}
                className="font-medium text-brand-deep underline underline-offset-4 hover:text-[#15161C]"
              >
                {city.name}
              </Link>
            ))}
          </nav>
        ) : null}

        {regionGroups.length > 0 ? (
          <div className="mt-10 space-y-10">
            {regionGroups.map((group) => (
              <section
                key={group.id}
                id={`region-${group.id}`}
                aria-labelledby={`region-heading-${group.id}`}
                className="scroll-mt-24"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-black/[0.08] pb-3">
                  <h2
                    id={`region-heading-${group.id}`}
                    className="text-[22px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#15161C] sm:text-[26px]"
                  >
                    {group.title}
                  </h2>
                  <span className="text-[13.5px] font-medium tabular-nums text-[#5B616E]">
                    {group.routes.length}{" "}
                    {group.routes.length === 1 ? "route" : "routes"}
                  </span>
                </div>

                <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {group.routes.map((route) => {
                    const minMinor = priceBySlug.get(route.slug);
                    return (
                      <li key={route.slug}>
                        <Link
                          href={`/transfers/${route.slug}`}
                          className="flex h-full flex-col justify-between rounded-2xl border border-black/[0.08] bg-white p-5 transition hover:border-brand/60 hover:shadow-[0_4px_14px_rgba(21,22,28,0.06)]"
                        >
                          <h3 className="text-[17px] font-semibold leading-[1.3] text-[#15161C] sm:text-[18px]">
                            {route.from.name} to {route.to.name}
                          </h3>
                          {minMinor !== undefined ? (
                            <p className="mt-3 text-[15px] font-semibold tabular-nums text-brand-deep">
                              {en["transfers.from"]} ฿
                              {(minMinor / 100).toLocaleString("en-US")}
                            </p>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <p className="mt-8 text-[15px] text-[#4A4F5A]">
            {en["transfers.empty"]}
          </p>
        )}
      </section>
      <PublicFooter />
    </main>
  );
}
