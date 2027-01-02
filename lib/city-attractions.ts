export type CityAttractionPhoto = { src: string; alt: string };

/**
 * Curated top-attraction local `.webp` photo sets keyed by destination slug.
 * Add 5 verified landscape photos for a city here so every transfer route touching
 * that city automatically surfaces its attractions in `transferRouteGallery`.
 */
export const CITY_ATTRACTION_PHOTOS: Record<string, readonly CityAttractionPhoto[]> = {
  bangkok: [
    {
      src: "/destinations/attractions/bangkok/wat-arun.webp",
      alt: "Wat Arun (Temple of Dawn), Bangkok",
    },
    {
      src: "/destinations/attractions/bangkok/grand-palace.webp",
      alt: "The Grand Palace & Wat Phra Kaew, Bangkok",
    },
    {
      src: "/destinations/attractions/bangkok/wat-pho.webp",
      alt: "Wat Pho (Temple of the Reclining Buddha), Bangkok",
    },
    {
      src: "/destinations/attractions/bangkok/chinatown-yaowarat.webp",
      alt: "Yaowarat Road (Chinatown), Bangkok",
    },
    {
      src: "/destinations/attractions/bangkok/city-skyline.webp",
      alt: "Bangkok City Skyline at Twilight",
    },
  ],
  pattaya: [
    {
      src: "/destinations/attractions/pattaya/sanctuary-of-truth.webp",
      alt: "The Sanctuary of Truth, Pattaya",
    },
    {
      src: "/destinations/attractions/pattaya/pattaya-beach.webp",
      alt: "Pattaya Beach & Bay, Pattaya",
    },
    {
      src: "/destinations/attractions/pattaya/koh-larn.webp",
      alt: "Koh Larn (Coral Island), Pattaya",
    },
    {
      src: "/destinations/attractions/pattaya/nong-nooch-garden.webp",
      alt: "Nong Nooch Tropical Garden, Pattaya",
    },
    {
      src: "/destinations/attractions/pattaya/khao-chi-chan.webp",
      alt: "Khao Chi Chan (Buddha Mountain), Pattaya",
    },
  ],
};

export function cityAttractionPhotos(destinationSlug: string): readonly CityAttractionPhoto[] | null {
  const list = CITY_ATTRACTION_PHOTOS[destinationSlug];
  return list && list.length > 0 ? list : null;
}
