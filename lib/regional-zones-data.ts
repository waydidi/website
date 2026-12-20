// Regional non-Bangkok origin-zone polygons for bidirectional pricing origin scopes.
// Polygons mirror the published D1 areas (utp-airport-pattaya, utp-airport-rayong,
// bangkok-ban-phe-koh-samet / utp-airport-ban-phe-koh-samet, and chiang-mai hourly area)
// so origin-scope matching stays strictly disjoint from neighboring zones.
import type { Point } from "./geo";
import { HOURLY_AREAS } from "./hourly-areas-data";

const toPoints = (rings: [number, number][][]): Point[][] =>
  rings.map((ring) => ring.map(([lat, lng]) => ({ lat, lng })));

/** Pattaya, Naklua & Jomtien polygon (strictly north/west of U-Tapao Airport UTP). */
export const PATTAYA_POLYGONS: Point[][] = toPoints([[[12.8089,101.032],[12.802,101.0296],[12.7974,101.0173],[12.7866,101.0132],[12.7676,101.012],[12.7672,100.9941],[12.7577,100.9819],[12.7724,100.975],[12.7767,100.9672],[12.7719,100.9594],[12.7767,100.9548],[12.7953,100.9489],[12.8021,100.9265],[12.8177,100.9268],[12.8187,100.9218],[12.8238,100.9188],[12.8553,100.9184],[12.8665,100.9109],[12.8646,100.8933],[12.91,100.8558],[12.9186,100.8559],[12.9301,100.8621],[12.9252,100.8693],[12.936,100.8822],[12.9454,100.8846],[12.9708,100.8831],[12.9753,100.8928],[12.9718,100.8948],[12.9711,100.9017],[12.99,100.921],[13.0058,100.9273],[13.0281,100.9246],[13.0394,100.9183],[13.0422,100.92],[13.0656,100.9129],[13.0696,100.9177],[13.0712,100.9326],[13.0793,100.9352],[13.0798,100.9435],[13.084,100.9488],[13.0847,100.952],[13.0468,100.9541],[13.0528,100.9628],[13.0519,100.9802],[13.0413,100.9918],[13.0407,101.0051],[13.0329,101.0137],[13.0227,101.019],[13.0291,101.0255],[13.0245,101.0287],[13.0265,101.0381],[13.0194,101.0575],[13.0087,101.0637],[13.0088,101.07],[13.0015,101.0755],[13.0042,101.0828],[12.9978,101.0907],[12.9753,101.0959],[12.9729,101.1036],[12.9627,101.0978],[12.9597,101.0914],[12.9469,101.0886],[12.9422,101.0917],[12.931,101.0865],[12.9154,101.0886],[12.9043,101.0761],[12.8999,101.0807],[12.8955,101.0798],[12.8922,101.0741],[12.8834,101.072],[12.8801,101.0745],[12.8581,101.0615],[12.8524,101.0648],[12.8351,101.0635],[12.8253,101.0575],[12.8228,101.0526],[12.8151,101.05],[12.8089,101.032]]]);

/** Rayong City & Map Ta Phut polygon (lng 101.12..101.348; strictly excludes UTP, Ban Chang, and Ban Phe >= 101.352). */
export const RAYONG_CITY_POLYGONS: Point[][] = toPoints([[[12.762,101.12],[12.762,101.24],[12.755,101.348],[12.635,101.348],[12.63,101.24],[12.64,101.12],[12.762,101.12]]]);

/** Ban Phe Pier & Koh Samet multi-polygon (mainland piers east of lng 101.352 + Koh Samet island). */
export const BAN_PHE_KOH_SAMET_POLYGONS: Point[][] = toPoints([[[12.658,101.352],[12.685,101.405],[12.685,101.478],[12.668,101.525],[12.628,101.528],[12.616,101.485],[12.614,101.44],[12.586,101.418],[12.586,101.398],[12.618,101.358],[12.658,101.352]],[[12.578,101.452],[12.577,101.472],[12.558,101.473],[12.536,101.462],[12.512,101.454],[12.51,101.44],[12.534,101.438],[12.564,101.439],[12.578,101.452]]]);

/** Mueang Chiang Mai city polygon from HOURLY_AREAS (Old City, Nimman, Ping River). */
export const CHIANG_MAI_CITY_POLYGONS: Point[][] = toPoints(
  HOURLY_AREAS.find((area) => area.slug === "chiang-mai")?.polygons ?? [],
);

/**
 * Patong Beach, Patong town, Kalim & Tri Trang headland polygon (Phuket west coast).
 * Strictly disjoint from HKT Airport (8.1132, 98.3169), Kamala (north >= 7.932),
 * Karon/Kata (south <= 7.866), Kathu/Phuket Town (east >= 98.325), and Rawai.
 */
export const PATONG_POLYGONS: Point[][] = toPoints([
  [
    [7.924, 98.275],
    [7.924, 98.312],
    [7.905, 98.314],
    [7.875, 98.314],
    [7.872, 98.288],
    [7.872, 98.265],
    [7.893, 98.262],
    [7.912, 98.272],
    [7.924, 98.275],
  ],
]);

/**
 * Ao Nang, Nopparat Thara, Klong Muang & Tub Kaek coastal polygon (mirrors published kbv-airport-ao-nang).
 * Strictly excludes Krabi Town (east >= 98.885) and Krabi Airport KBV (8.0993, 98.9862).
 */
export const AO_NANG_POLYGONS: Point[][] = toPoints([
  [
    [8.135, 98.73],
    [8.135, 98.875],
    [8, 98.875],
    [8, 98.73],
    [8.135, 98.73],
  ],
]);
