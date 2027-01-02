import { cityAttractionPhotos } from './city-attractions';
import { limitVehicles, routeHasAllPrices } from './vehicle-routes';
import type { Point } from './geo';

export type TransferPlace = Point & {slug: string; name: string; destination: string};
const place = (slug: string, name: string, lat: number, lng: number, destination: string): TransferPlace => ({slug,name,lat,lng,destination});
const bkk=place('bkk-airport','Suvarnabhumi Airport (BKK)',13.6900,100.7501,'bangkok');
const dmk=place('dmk-airport','Don Mueang Airport (DMK)',13.9126,100.6067,'bangkok');
const bangkok=place('bangkok','Bangkok city centre',13.7466,100.5347,'bangkok');
const pattaya=place('pattaya','Pattaya',12.9346,100.8836,'pattaya');
const huahin=place('hua-hin','Hua Hin',12.5684,99.9577,'hua-hin');
const ayutthaya=place('ayutthaya','Ayutthaya',14.3532,100.5689,'ayutthaya');
const kanchanaburi=place('kanchanaburi','Kanchanaburi',14.0228,99.5328,'kanchanaburi');
// Mainland pier only: this route does not promise an island hotel or ferry crossing.
const pier=place('koh-chang-ferry-pier','Ao Thammachat ferry pier (mainland)',12.1758,102.3023,'koh-chang');
const hkt=place('phuket-airport','Phuket Airport (HKT)',8.1132,98.3169,'phuket');
const patong=place('patong','Patong',7.8961,98.2966,'phuket');
const kata=place('kata','Kata Beach',7.8204,98.2995,'phuket');
const khaolak=place('khao-lak','Khao Lak',8.6441,98.2520,'khao-lak');
const krabi=place('krabi','Krabi town',8.0863,98.9063,'krabi');
const kbv=place('krabi-airport','Krabi Airport (KBV)',8.0993,98.9862,'krabi');
const aonang=place('ao-nang','Ao Nang',8.0343,98.8236,'krabi');
const cnx=place('chiang-mai','Chiang Mai',18.7883,98.9853,'chiang-mai');
const cnxAirport=place('chiang-mai-airport','Chiang Mai Airport (CNX)',18.7668,98.9626,'chiang-mai');
const rai=place('chiang-rai','Chiang Rai',19.9105,99.8406,'chiang-rai');
const pai=place('pai','Pai',19.3582,98.4404,'pai');
const sukhothai=place('sukhothai','Sukhothai',17.0078,99.8230,'sukhothai');
const khaoyai=place('khao-yai','Khao Yai (Pak Chong)',14.7083,101.4167,'khao-yai');
const rayong=place('rayong','Rayong',12.6814,101.2816,'rayong');
const saiyok=place('sai-yok','Sai Yok',14.4408,98.8520,'sai-yok');
const laemchabang=place('laem-chabang','Laem Chabang Port',13.0833,100.8833,'laem-chabang');
const utp=place('u-tapao-airport','U-Tapao Airport (UTP)',12.6799,101.0050,'rayong');
const laemsok=place('laem-sok-pier','Laem Sok ferry pier (mainland)',12.0310,102.5850,'koh-kood');
const banphe=place('ban-phe-pier','Ban Phe pier (mainland)',12.6331,101.4411,'rayong');
const chonburi=place('chonburi','Chonburi & Bang Saen',13.3611,100.9847,'chonburi');
export type TransferRoute = {slug:string;from:TransferPlace;to:TransferPlace;distanceMeters:number;durationMinutes:number};
// Editorial road-distance / driving-time estimates, not live directions. Exact addresses,
// traffic and date are priced again by the existing Google-backed booking flow.
const pairs: [TransferPlace,TransferPlace,number,number][] = [
 [bkk,bangkok,32,45],[dmk,bangkok,27,45],
 [bkk,pattaya,125,110],[dmk,pattaya,165,150],[bangkok,pattaya,150,140],
 [bkk,huahin,230,210],[dmk,huahin,225,210],[bangkok,huahin,200,190],
 [bangkok,ayutthaya,80,90],[dmk,ayutthaya,60,60],
 [bangkok,kanchanaburi,145,150],[bkk,pier,310,270],[bangkok,pier,330,290],
 [bkk,laemsok,335,295],[bangkok,laemsok,355,315],
 [hkt,patong,40,60],[hkt,kata,47,75],[hkt,khaolak,80,90],[hkt,krabi,145,160],
 [kbv,aonang,26,40],[krabi,aonang,18,30],
 [cnx,rai,185,210],[cnx,pai,130,180],
 [bangkok,sukhothai,430,330],[bangkok,khaoyai,180,170],[bangkok,rayong,180,160],[bkk,rayong,165,145],
 [bkk,utp,145,130],[bangkok,utp,165,150],[utp,pattaya,40,45],[utp,rayong,38,45],[utp,banphe,55,60],
 [bangkok,saiyok,200,200],[bangkok,laemchabang,125,110],[bangkok,cnx,700,540],
 [pattaya,rayong,60,60],[pattaya,banphe,80,75],[pattaya,huahin,345,290],[pattaya,pier,250,230],[pattaya,laemsok,275,255],
 [rayong,chonburi,95,90],[rayong,huahin,390,330],[rayong,pier,195,180],[rayong,laemsok,220,205],
 [banphe,pier,185,170],[banphe,laemsok,210,195],
 [bkk,kanchanaburi,170,165],[bkk,saiyok,225,215],[bkk,laemchabang,105,95],
 [hkt,aonang,155,170],[kbv,krabi,15,25],
 [cnxAirport,cnx,6,20],[cnxAirport,rai,190,215],[cnxAirport,pai,135,185],
];
export const TRANSFER_ROUTES: TransferRoute[] = pairs.flatMap(([from,to,km,durationMinutes])=>[
 {slug:`${from.slug}-to-${to.slug}`,from,to,distanceMeters:km*1000,durationMinutes},
 {slug:`${to.slug}-to-${from.slug}`,from:to,to:from,distanceMeters:km*1000,durationMinutes},
]);

/** Cities with a route hub at /transfers/city/<slug>; a slug matches a place's `destination`. */
export const TRANSFER_CITIES:{slug:string;name:string}[]=[
 ['bangkok','Bangkok'],['pattaya','Pattaya'],['hua-hin','Hua Hin'],['ayutthaya','Ayutthaya'],['kanchanaburi','Kanchanaburi'],['koh-chang','Koh Chang'],['koh-kood','Koh Kood'],
 ['phuket','Phuket'],['khao-lak','Khao Lak'],['krabi','Krabi'],['chiang-mai','Chiang Mai'],['chiang-rai','Chiang Rai'],['pai','Pai'],
 ['sukhothai','Sukhothai'],['khao-yai','Khao Yai'],['rayong','Rayong'],['chonburi','Chonburi'],['sai-yok','Sai Yok'],['laem-chabang','Laem Chabang'],
].map(([slug,name])=>({slug,name}));
export const transferCity=(slug:string)=>TRANSFER_CITIES.find(c=>c.slug===slug);
export function cityRoutes<T extends TransferRoute>(routes:T[],slug:string){
 return {from:routes.filter(r=>r.from.destination===slug),to:routes.filter(r=>r.to.destination===slug)};
}
/** Only cities with at least one priced route get a hub. */
export function transferHubs(routes:TransferRoute[]){
 return TRANSFER_CITIES.filter(c=>routes.some(r=>r.from.destination===c.slug||r.to.destination===c.slug));
}

export type TransferRegionId = 'bangkok-central' | 'east-gulf' | 'south' | 'north' | 'other';
export type TransferRegionGroup<T extends TransferRoute = TransferRoute> = { id: TransferRegionId; title: string; routes: T[] };
const REGION_TITLES: Record<TransferRegionId, string> = {
 'bangkok-central': 'Bangkok & Central',
 'east-gulf': 'East Coast & Gulf Islands',
 south: 'Phuket, Krabi & South',
 north: 'Chiang Mai & North',
 other: 'More Thailand transfers',
};
/** Place `destination` slug to region. Anything not listed lands in the `other` bucket, never dropped. */
const DESTINATION_REGION: Record<string, Exclude<TransferRegionId, 'other'>> = {
 bangkok: 'bangkok-central', ayutthaya: 'bangkok-central', kanchanaburi: 'bangkok-central', 'sai-yok': 'bangkok-central', 'khao-yai': 'bangkok-central', 'hua-hin': 'bangkok-central',
 pattaya: 'east-gulf', rayong: 'east-gulf', chonburi: 'east-gulf', 'laem-chabang': 'east-gulf', 'koh-chang': 'east-gulf', 'koh-kood': 'east-gulf',
 phuket: 'south', 'khao-lak': 'south', krabi: 'south',
 'chiang-mai': 'north', 'chiang-rai': 'north', pai: 'north', sukhothai: 'north',
};
/**
 * Pure grouping for the /transfers index: the four regions in a fixed order, then `other` only when a route
 * fits none. A route sits in the non-central region of its two ends, so both directions share a group
 * (Pattaya to Hua Hin is East Coast either way). Regional groups can be empty; callers hide those.
 */
export function groupTransferRoutesByRegion<T extends TransferRoute>(routes: readonly T[]): TransferRegionGroup<T>[] {
 const order: TransferRegionId[] = ['bangkok-central', 'east-gulf', 'south', 'north', 'other'];
 const groups = new Map<TransferRegionId, T[]>(order.map(id => [id, []]));
 for (const route of routes) {
  const ends = [route.from.destination, route.to.destination].map(slug => DESTINATION_REGION[slug]).filter(Boolean);
  const id: TransferRegionId = ends.find(region => region !== 'bangkok-central') ?? ends[0] ?? 'other';
  groups.get(id)!.push(route);
 }
 return order
  .filter(id => id !== 'other' || groups.get(id)!.length > 0)
  .map(id => ({ id, title: REGION_TITLES[id], routes: groups.get(id)! }));
}

type PricingDeps = {
 matchArea:(destination:Point,origin?:Point)=>Promise<{id:string;pricingType:string;updatedAt?:string|null;publishedAt?:string|null}|null>;
 prices:(areaId:string,distanceMeters:number)=>Promise<Record<string,{total:number}>>;
};
export type PricedTransfer = TransferRoute & {pricesMinor:Record<string,number>;updatedAt?:string};
function validIsoTimestamp(raw: string | null | undefined): string | undefined {
 if (typeof raw !== 'string') return undefined;
 const trimmed = raw.trim();
 if (!trimmed) return undefined;
 const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed) ? `${trimmed.replace(' ', 'T')}Z` : trimmed;
 return Number.isFinite(Date.parse(normalized)) ? normalized : undefined;
}
/** No demo fares, network routing calls, or fallback prices. Missing pricing fails closed. */
export async function quoteTransferRoute(route:TransferRoute, deps:PricingDeps):Promise<PricedTransfer|null> {
 try {
  const area=await deps.matchArea({lat:route.to.lat,lng:route.to.lng},{lat:route.from.lat,lng:route.from.lng});
  if(!area || area.pricingType==='manual')return null;
  const from={latitude:route.from.lat,longitude:route.from.lng},to={latitude:route.to.lat,longitude:route.to.lng};
  const prices=limitVehicles(await deps.prices(area.id,route.distanceMeters),from,to,area.id);
  const entries=Object.entries(prices);
  // Match fare-quote's fail-closed guard AFTER stripping retired classes.
  if(!routeHasAllPrices(prices,from,to) || entries.some(([,p])=>!Number.isSafeInteger(p.total*100)||p.total<=0))return null;
  const updatedAt = validIsoTimestamp(area.updatedAt) ?? validIsoTimestamp(area.publishedAt);
  return {...route,pricesMinor:Object.fromEntries(entries.map(([id,p])=>[id,p.total*100])),...(updatedAt?{updatedAt}:{})};
 }catch{return null;}
}
export function transferBookingUrl(route:TransferRoute) {
 return '/?'+new URLSearchParams({rebook:'again',pickup:route.from.name,dropoff:route.to.name}).toString()+'#booking-search';
}

const RELATED_ROUTES_LIMIT = 12;

/**
 * Pure static related-route filtering over `TRANSFER_ROUTES` (zero D1 calls).
 * Exact place matches come first, followed by same-city matches, excluding `route.slug`.
 */
export function relatedTransferRoutes(
  route: TransferRoute,
  limit = RELATED_ROUTES_LIMIT,
): { fromOrigin: TransferRoute[]; toDestination: TransferRoute[] } {
  const max = Math.max(0, limit);
  const fromExact = TRANSFER_ROUTES.filter(
    (r) => r.slug !== route.slug && r.from.slug === route.from.slug,
  );
  const fromCity = TRANSFER_ROUTES.filter(
    (r) =>
      r.slug !== route.slug &&
      r.from.slug !== route.from.slug &&
      r.from.destination === route.from.destination,
  );
  const toExact = TRANSFER_ROUTES.filter(
    (r) => r.slug !== route.slug && r.to.slug === route.to.slug,
  );
  const toCity = TRANSFER_ROUTES.filter(
    (r) =>
      r.slug !== route.slug &&
      r.to.slug !== route.to.slug &&
      r.to.destination === route.to.destination,
  );
  return {
    fromOrigin: [...fromExact, ...fromCity].slice(0, max),
    toDestination: [...toExact, ...toCity].slice(0, max),
  };
}

export type TransferRouteGalleryPhoto = { src: string; alt: string };

const VERIFIED_DESTINATION_PHOTO_SLUGS = new Set([
  'ayutthaya',
  'bangkok',
  'chiang-mai',
  'chiang-rai',
  'chonburi',
  'hua-hin',
  'kanchanaburi',
  'khao-yai',
  'koh-chang',
  'koh-kood',
  'krabi',
  'lamphun',
  'pattaya',
  'phang-nga',
  'phuket',
  'rayong',
  'saraburi',
  'surat-thani',
  'trat',
]);

function verifiedDestinationPhoto(destinationSlug: string): string | null {
  return VERIFIED_DESTINATION_PHOTO_SLUGS.has(destinationSlug)
    ? `/destinations/${destinationSlug}.webp`
    : null;
}

/**
 * Deterministic photo gallery built strictly from verified local `.webp` files in `public/`.
 * - Distinct curated cities on both ends: interleaves destination and origin attractions so the
 *   4-photo Bento grid showcases both cities immediately and the lightbox exposes all 10 photos.
 * - Same curated city on both ends (e.g. airport to city centre): returns that city's 5 attractions.
 * - One curated end: destination end first, then origin end, padded from `fallbackPool` only if < 4.
 * - Neither end curated: exact 4-photo destination/origin + service fallback behavior.
 */
export function transferRouteGallery(route: TransferRoute): TransferRouteGalleryPhoto[] {
  const photos: TransferRouteGalleryPhoto[] = [];
  const seen = new Set<string>();
  const pushUnique = (src: string | null, alt: string) => {
    if (!src || seen.has(src)) return;
    seen.add(src);
    photos.push({ src, alt });
  };

  const toSlug = route.to.destination;
  const fromSlug = route.from.destination;
  const toAttractions = cityAttractionPhotos(toSlug);
  const fromAttractions = cityAttractionPhotos(fromSlug);

  if (toAttractions && fromAttractions && toSlug !== fromSlug) {
    const maxLen = Math.max(toAttractions.length, fromAttractions.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (toAttractions[i]) pushUnique(toAttractions[i].src, toAttractions[i].alt);
      if (fromAttractions[i]) pushUnique(fromAttractions[i].src, fromAttractions[i].alt);
    }
  } else if (toAttractions && toSlug === fromSlug) {
    for (const item of toAttractions) pushUnique(item.src, item.alt);
  } else if (toAttractions || fromAttractions) {
    if (toAttractions) {
      for (const item of toAttractions) pushUnique(item.src, item.alt);
    } else {
      pushUnique(
        verifiedDestinationPhoto(toSlug),
        `${route.to.name} — private transfer destination`,
      );
    }
    if (fromAttractions) {
      for (const item of fromAttractions) pushUnique(item.src, item.alt);
    } else {
      pushUnique(
        verifiedDestinationPhoto(fromSlug),
        `${route.from.name} — private transfer pickup`,
      );
    }
  } else {
    pushUnique(
      verifiedDestinationPhoto(toSlug),
      `${route.to.name} — private transfer destination`,
    );
    pushUnique(
      verifiedDestinationPhoto(fromSlug),
      `${route.from.name} — private transfer pickup`,
    );
  }

  const fallbackPool: TransferRouteGalleryPhoto[] = [
    {
      src: '/hero-driver-customer.webp',
      alt: `Waydidi private driver greeting passengers for ${route.from.name} to ${route.to.name}`,
    },
    {
      src: '/hero-home.webp',
      alt: `Private door-to-door car transfer from ${route.from.name} to ${route.to.name}`,
    },
    {
      src: '/hero-hourly.webp',
      alt: `Private chauffeur vehicle for ${route.from.name} to ${route.to.name} transfer`,
    },
    {
      src: '/how-it-works-meet.webp',
      alt: `Waydidi driver meet and greet at ${route.from.name}`,
    },
  ];
  for (const item of fallbackPool) {
    if (photos.length >= 4) break;
    pushUnique(item.src, item.alt);
  }

  return photos;
}
