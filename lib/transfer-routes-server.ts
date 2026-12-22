import * as React from 'react';
import { env } from 'cloudflare:workers';
import { loadPublishedPricingSnapshot, type Point, type PublishedPricingSnapshot } from './pricing';
import { quoteTransferRoute, TRANSFER_ROUTES, type PricedTransfer, type TransferRoute } from './transfer-routes';

function perRenderCache<T extends (...args: never[]) => unknown>(fn: T): T {
  const maybeCache = (React as { cache?: <F extends (...args: never[]) => unknown>(f: F) => F }).cache;
  return typeof maybeCache === 'function' ? maybeCache(fn) : fn;
}

function snapshotDeps(snapshot: PublishedPricingSnapshot) {
  return {
    matchArea: async (destination: Point, origin?: Point) => snapshot.matchArea(destination, origin),
    prices: async (areaId: string, distanceMeters: number) => snapshot.pricesForArea(areaId, distanceMeters),
  };
}

export const transferPagesEnabled = () => (env as unknown as Record<string,unknown>).TRANSFER_ROUTE_PAGES === '1';

const loadPublishedTransferRoutes = perRenderCache(async (): Promise<PricedTransfer[]> => {
  if (!transferPagesEnabled()) return [];
  const snapshot = await loadPublishedPricingSnapshot();
  const deps = snapshotDeps(snapshot);
  const priced: PricedTransfer[] = [];
  for (const route of TRANSFER_ROUTES) {
    const quote = await quoteTransferRoute(route, deps);
    if (quote) priced.push(quote);
  }
  return priced;
});

/** Reads published rules via a single pricing snapshot (<= 2 D1 queries). No Google or paid translation calls. */
export async function publishedTransferRoutes(): Promise<PricedTransfer[]> {
  return loadPublishedTransferRoutes();
}

export async function publishedTransferRoute(slug: string): Promise<PricedTransfer | null> {
  if (!transferPagesEnabled()) return null;
  const route = TRANSFER_ROUTES.find((r) => r.slug === slug);
  if (!route) return null;
  const snapshot = await loadPublishedPricingSnapshot();
  return quoteTransferRoute(route, snapshotDeps(snapshot));
}

export type TransferRoutePageData = {
  route: TransferRoute;
  /** Live D1-calculated fares (minor THB) ONLY when every required vehicle rule is published & valid; null otherwise. Never fallback/demo fares. */
  pricesMinor: Record<string, number> | null;
  /** True only when TRANSFER_ROUTE_PAGES === '1' AND live D1 pricing succeeded. Governs SEO indexability and Offer JSON-LD. */
  indexable: boolean;
};

const loadTransferRoutePage = perRenderCache(async (slug: string): Promise<TransferRoutePageData | null> => {
  const route = TRANSFER_ROUTES.find((r) => r.slug === slug);
  if (!route) return null;
  const quote = await loadPublishedPricingSnapshot()
    .then((snapshot) => quoteTransferRoute(route, snapshotDeps(snapshot)))
    .catch(() => null);
  return {
    route,
    pricesMinor: quote ? quote.pricesMinor : null,
    indexable: transferPagesEnabled() && quote !== null,
  };
});

/**
 * Resolves a curated transfer route page from the strict `TRANSFER_ROUTES` allowlist.
 * Deduplicated per React Server render and backed by the single published pricing snapshot.
 */
export async function resolveTransferRoutePage(slug: string): Promise<TransferRoutePageData | null> {
  return loadTransferRoutePage(slug);
}
