import { env } from 'cloudflare:workers';
import { matchPublishedArea, pricesForArea } from './pricing';
import { quoteTransferRoute, TRANSFER_ROUTES, type TransferRoute } from './transfer-routes';

export const transferPagesEnabled = () => (env as unknown as Record<string,unknown>).TRANSFER_ROUTE_PAGES === '1';
/** Reads published rules only. No calls to Google or paid translation during indexing. */
export async function publishedTransferRoutes() {
 if (!transferPagesEnabled()) return [];
 const priced=[];
 // Bounded sequential reads avoid one parallel D1 operation per route on a cache miss.
 for (const route of TRANSFER_ROUTES) {
  const quote=await quoteTransferRoute(route,{matchArea:matchPublishedArea,prices:pricesForArea});
  if(quote)priced.push(quote);
 }
 return priced;
}
export async function publishedTransferRoute(slug:string) {
 if(!transferPagesEnabled())return null;
 const route=TRANSFER_ROUTES.find(r=>r.slug===slug);
 return route ? quoteTransferRoute(route,{matchArea:matchPublishedArea,prices:pricesForArea}) : null;
}

export type TransferRoutePageData = {
  route: TransferRoute;
  /** Live D1-calculated fares (minor THB) ONLY when every required vehicle rule is published & valid; null otherwise. Never fallback/demo fares. */
  pricesMinor: Record<string, number> | null;
  /** True only when TRANSFER_ROUTE_PAGES === '1' AND live D1 pricing succeeded. Governs SEO indexability and Offer JSON-LD. */
  indexable: boolean;
};

/**
 * Resolves a curated transfer route page from the strict `TRANSFER_ROUTES` allowlist.
 * Runs at most one bounded D1 pricing quote with zero Google API calls and zero fallback fares.
 */
export async function resolveTransferRoutePage(slug: string): Promise<TransferRoutePageData | null> {
  const route = TRANSFER_ROUTES.find((r) => r.slug === slug);
  if (!route) return null;
  const quote = await quoteTransferRoute(route, {
    matchArea: matchPublishedArea,
    prices: pricesForArea,
  }).catch(() => null);
  return {
    route,
    pricesMinor: quote ? quote.pricesMinor : null,
    indexable: transferPagesEnabled() && quote !== null,
  };
}
