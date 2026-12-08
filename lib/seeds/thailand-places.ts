// Curated 14-city Thailand starter catalog for Admin → Attractions bulk import.
// Reuses BANGKOK_PLACES (keeping existing seed keys & coordinates) and adds top private-driver
// tourist stops across the 13 remaining PLACE_AREAS with null coordinates so real GPS coordinates
// and opening hours are fetched from Google Places at import time.
import type { AttractionInput } from "@/lib/attractions";
import { PLACE_AREAS, type BEST_TIMES, type MEAL_SLOTS, type PlaceArea, type PlaceType, type VIBES } from "@/lib/place-taxonomy";
import { BANGKOK_PLACES, type SeedPlace } from "@/lib/seeds/bangkok-places";

export type StarterPlace = {
  key: string;
  name: string;
  area: PlaceArea;
  category: PlaceType;
  durationMin: number;
  popular: boolean;
  neighbourhood?: string | null;
  bestTime?: (typeof BEST_TIMES)[number] | null;
  vibes?: (typeof VIBES)[number][];
  mealSlots?: (typeof MEAL_SLOTS)[number][];
  priceLevel?: number | null;
  shortLine: string;
  description?: string | null;
  highlights?: string[];
  tags?: string[];
  openTime?: string | null;
  closeTime?: string | null;
  lastEntry?: string | null;
  closedDays?: number[];
  dressCode?: string | null;
  dropoffNote?: string | null;
  reservationNote?: string | null;
  internalNotes?: string | null;
  latitude: number | null;
  longitude: number | null;
  programs?: SeedPlace["programs"];
};

const VERIFY = "Starter entry — check opening hours, entrance fees, exact pin, drop-off point and photos before publishing.";

const BANGKOK_POPULAR_KEYS = new Set([
  "bkk-grand-palace",
  "bkk-wat-pho",
  "bkk-wat-arun",
  "bkk-wat-traimit",
  "bkk-golden-mount",
  "bkk-wat-paknam",
  "bkk-jim-thompson",
  "bkk-erawan-shrine",
  "bkk-mahanakhon",
  "bkk-sky-bar",
  "bkk-yaowarat-food",
  "bkk-talat-noi",
  "bkk-chatuchak",
  "bkk-jodd-fairs",
  "bkk-asiatique",
  "bkk-iconsiam",
  "bkk-ancient-city",
  "bkk-river-cruise",
  "bkk-rajadamnern",
  "bkk-sea-life",
  "bkk-damnoen-saduak",
  "bkk-maeklong-railway",
  "pty-sanctuary-of-truth",
  "pty-buddha-mountain",
]);

// Map entries in BANGKOK_PLACES whose real city is Pattaya or Ratchaburi to their proper area,
// preserving their exact seedKey so route-stop drafts and existing DB rows deduplicate seamlessly.
const BANGKOK_SEED_AREA_OVERRIDE: Partial<Record<string, PlaceArea>> = {
  "pty-sanctuary-of-truth": "Pattaya",
  "pty-buddha-mountain": "Pattaya",
  "bkk-damnoen-saduak": "Ratchaburi",
  "bkk-maeklong-railway": "Ratchaburi",
};

function fromBangkokSeed(p: SeedPlace): StarterPlace {
  const area = BANGKOK_SEED_AREA_OVERRIDE[p.key] ?? "Bangkok";
  return {
    key: p.key,
    name: p.name,
    area,
    category: p.category as PlaceType,
    durationMin: p.durationMin,
    popular: BANGKOK_POPULAR_KEYS.has(p.key),
    neighbourhood: p.neighbourhood ?? null,
    bestTime: (p.bestTime as StarterPlace["bestTime"]) ?? null,
    vibes: (p.vibes as StarterPlace["vibes"]) ?? [],
    mealSlots: (p.mealSlots as StarterPlace["mealSlots"]) ?? [],
    priceLevel: p.priceLevel ?? null,
    shortLine: p.shortLine ?? p.name,
    description: p.description ?? null,
    highlights: p.highlights ?? [],
    tags: p.tags ?? [],
    openTime: p.openTime ?? null,
    closeTime: p.closeTime ?? null,
    lastEntry: p.lastEntry ?? null,
    closedDays: p.closedDays ?? [],
    dressCode: p.dressCode ?? null,
    dropoffNote: p.dropoffNote ?? null,
    reservationNote: p.reservationNote ?? null,
    internalNotes: p.internalNotes ?? VERIFY,
    latitude: p.latitude,
    longitude: p.longitude,
    programs: p.programs,
  };
}

type NewCityEntry = Omit<StarterPlace, "area" | "latitude" | "longitude">;

function cityEntries(area: PlaceArea, entries: NewCityEntry[]): StarterPlace[] {
  return entries.map((e) => ({ ...e, area, latitude: null, longitude: null }));
}

const REUSED_SEED_PLACES: StarterPlace[] = BANGKOK_PLACES.map(fromBangkokSeed);

const PHUKET_PLACES = cityEntries("Phuket", [
  { key: "hkt-big-buddha", name: "Big Buddha Phuket", category: "temple", durationMin: 60, popular: true, neighbourhood: "Nakkerd Hill", bestTime: "morning", vibes: ["instagram", "family"], dressCode: "Shoulders and knees covered", tags: ["temple", "viewpoint", "photo"], shortLine: "45-metre white marble Buddha overlooking southern Phuket" },
  { key: "hkt-wat-chalong", name: "Wat Chalong (Wat Chaiyathararam)", category: "temple", durationMin: 60, popular: true, neighbourhood: "Chalong", bestTime: "morning", vibes: ["family", "instagram"], dressCode: "Shoulders and knees covered", tags: ["temple", "photo"], shortLine: "Phuket's largest and most revered Buddhist temple" },
  { key: "hkt-old-town", name: "Phuket Old Town (Thalang Road)", category: "sight", durationMin: 90, popular: true, neighbourhood: "Phuket Town", bestTime: "afternoon", vibes: ["instagram", "local-favourite", "family"], tags: ["photo", "shopping", "cafe"], shortLine: "Colourful Sino-Portuguese shophouses, cafés and heritage lanes" },
  { key: "hkt-promthep-cape", name: "Promthep Cape", category: "viewpoint", durationMin: 45, popular: true, neighbourhood: "Rawai", bestTime: "sunset", vibes: ["instagram", "romantic", "family"], tags: ["viewpoint", "photo", "outdoor"], shortLine: "Phuket's iconic southern headland for Andaman sunsets" },
  { key: "hkt-karon-viewpoint", name: "Karon Viewpoint", category: "viewpoint", durationMin: 30, popular: true, neighbourhood: "Kata-Karon", bestTime: "afternoon", vibes: ["instagram", "budget"], tags: ["viewpoint", "photo"], shortLine: "Sweeping panorama over Kata Noi, Kata and Karon beaches" },
  { key: "hkt-patong-bangla", name: "Patong Beach & Bangla Road", category: "nightlife", durationMin: 90, popular: true, neighbourhood: "Patong", bestTime: "night", vibes: ["local-favourite"], tags: ["beach", "night"], shortLine: "Phuket's liveliest beachfront strip and neon walking street" },
  { key: "hkt-elephant-jungle", name: "Elephant Jungle Sanctuary Phuket", category: "animal", durationMin: 180, popular: true, neighbourhood: "Kathu / Cherng Talay", bestTime: "morning", vibes: ["family"], tags: ["animal", "outdoor"], shortLine: "Ethical hands-on elephant sanctuary with feeding and mud spa" },
  { key: "hkt-carnival-magic", name: "Carnival Magic Phuket", category: "theme-park", durationMin: 180, popular: true, neighbourhood: "Kamala", bestTime: "night", vibes: ["family", "instagram"], tags: ["show", "night"], shortLine: "Illuminated Thai cultural carnival park and parade show" },
  { key: "hkt-fantasea", name: "Phuket FantaSea", category: "show", durationMin: 180, popular: false, neighbourhood: "Kamala", bestTime: "night", vibes: ["family"], tags: ["show", "night"], shortLine: "Large-scale Thai cultural stage show and buffet village" },
  { key: "hkt-naka-market", name: "Naka Weekend Market", category: "market", durationMin: 90, popular: true, neighbourhood: "Wichit", bestTime: "night", vibes: ["budget", "local-favourite", "family"], closedDays: [1, 2, 3, 4, 5], tags: ["market", "night"], shortLine: "Phuket's biggest weekend night market for street food and finds" },
  { key: "hkt-rassada-pier", name: "Rassada Pier", category: "activity", durationMin: 30, popular: true, neighbourhood: "Phuket Town", bestTime: "morning", vibes: ["family"], tags: ["boat", "pier"], shortLine: "Main ferry and speedboat pier for Phi Phi and Koh Lanta" },
  { key: "hkt-chalong-pier", name: "Chalong Pier", category: "activity", durationMin: 30, popular: true, neighbourhood: "Chalong", bestTime: "morning", vibes: ["family"], tags: ["boat", "pier"], shortLine: "Departure hub for Coral Island, Racha and southern boat trips" },
  { key: "hkt-kata-noi", name: "Kata Noi Beach", category: "beach", durationMin: 90, popular: false, neighbourhood: "Kata", bestTime: "afternoon", vibes: ["romantic", "family"], tags: ["beach", "outdoor"], shortLine: "Quiet cove with clear turquoise water and soft white sand" },
  { key: "hkt-freedom-beach", name: "Freedom Beach", category: "beach", durationMin: 120, popular: false, neighbourhood: "Patong South", bestTime: "morning", vibes: ["instagram", "romantic"], tags: ["beach", "outdoor"], shortLine: "Secluded white-sand bay tucked behind forested headlands" },
  { key: "hkt-ma-doo-bua", name: "Ma Doo Bua Cafe", category: "cafe", durationMin: 60, popular: true, neighbourhood: "Thalang", bestTime: "morning", vibes: ["instagram"], mealSlots: ["breakfast", "brunch", "lunch"], tags: ["cafe", "photo"], shortLine: "Giant Victoria water-lily pond café famous for drone photos" },
  { key: "hkt-hanuman-world", name: "Hanuman World Phuket", category: "activity", durationMin: 120, popular: false, neighbourhood: "Wichit", bestTime: "morning", vibes: ["family"], tags: ["adventure", "outdoor"], shortLine: "Rainforest zipline park, roller ride and canopy skywalk" },
  { key: "hkt-bangla-boxing", name: "Bangla Boxing Stadium", category: "show", durationMin: 150, popular: false, neighbourhood: "Patong", bestTime: "night", vibes: ["local-favourite"], tags: ["night", "show"], shortLine: "Live Muay Thai fight nights in the heart of Patong" },
]);

const PATTAYA_PLACES = cityEntries("Pattaya", [
  { key: "pty-nong-nooch", name: "Nong Nooch Tropical Garden", category: "nature", durationMin: 150, popular: true, neighbourhood: "Na Jomtien", bestTime: "morning", vibes: ["family", "instagram"], tags: ["garden", "outdoor", "photo"], shortLine: "Expansive botanical gardens, dinosaur valley and Thai cultural shows" },
  { key: "pty-floating-market", name: "Pattaya Floating Market", category: "market", durationMin: 90, popular: true, neighbourhood: "Jomtien", bestTime: "afternoon", vibes: ["family", "instagram"], tags: ["market", "boat", "photo"], shortLine: "Four-region Thai floating market with canal boats and snacks" },
  { key: "pty-bali-hai-pier", name: "Bali Hai Pier", category: "activity", durationMin: 30, popular: true, neighbourhood: "South Pattaya", bestTime: "morning", vibes: ["family"], tags: ["boat", "pier"], shortLine: "Main ferry and speedboat pier for Koh Larn (Coral Island)" },
  { key: "pty-pratumnak-viewpoint", name: "Pratumnak Hill Viewpoint (Khao Pattaya)", category: "viewpoint", durationMin: 40, popular: true, neighbourhood: "Pratumnak", bestTime: "sunset", vibes: ["instagram", "budget"], tags: ["viewpoint", "photo"], shortLine: "Classic sweeping view of Pattaya Bay's crescent coastline" },
  { key: "pty-terminal-21", name: "Terminal 21 Pattaya", category: "shopping", durationMin: 90, popular: true, neighbourhood: "North Pattaya", bestTime: "afternoon", vibes: ["family", "rainy-day", "wheelchair"], tags: ["shopping", "food"], shortLine: "Airport-themed mall with world-city floors and Pier 21 food court" },
  { key: "pty-underwater-world", name: "Underwater World Pattaya", category: "animal", durationMin: 90, popular: false, neighbourhood: "South Pattaya", bestTime: "midday", vibes: ["family", "rainy-day"], tags: ["animal", "aquarium"], shortLine: "100-metre underwater acrylic tunnel with sharks and rays" },
  { key: "pty-ramayana-waterpark", name: "Ramayana Water Park", category: "theme-park", durationMin: 240, popular: true, neighbourhood: "Na Jomtien", bestTime: "morning", vibes: ["family"], tags: ["waterpark", "outdoor"], shortLine: "Thailand's largest water park with 20+ slides and lazy rivers" },
  { key: "pty-aquaverse", name: "Columbia Pictures Aquaverse", category: "theme-park", durationMin: 240, popular: false, neighbourhood: "Bang Saray", bestTime: "morning", vibes: ["family"], tags: ["waterpark", "outdoor"], shortLine: "Movie-themed water and amusement park south of Pattaya" },
  { key: "pty-tiffanys-show", name: "Tiffany's Show Pattaya", category: "show", durationMin: 90, popular: true, neighbourhood: "North Pattaya", bestTime: "night", vibes: ["family", "rainy-day"], tags: ["show", "night"], shortLine: "Pattaya's flagship cabaret stage spectacular since 1974" },
  { key: "pty-alcazar-show", name: "Alcazar Cabaret Show", category: "show", durationMin: 90, popular: false, neighbourhood: "Central Pattaya", bestTime: "night", vibes: ["family", "rainy-day"], tags: ["show", "night"], shortLine: "High-energy musical and costumed cabaret theatre show" },
  { key: "pty-silverlake-vineyard", name: "Silverlake Vineyard", category: "sight", durationMin: 60, popular: false, neighbourhood: "Na Jomtien", bestTime: "afternoon", vibes: ["romantic", "instagram"], tags: ["photo", "outdoor"], shortLine: "Scenic lakeside vineyard and Italian-style gardens near Khao Chi Chan" },
  { key: "pty-mini-siam", name: "Mini Siam", category: "museum", durationMin: 75, popular: false, neighbourhood: "North Pattaya", bestTime: "afternoon", vibes: ["family", "instagram"], tags: ["photo", "outdoor"], shortLine: "Miniature park of Thai temples and world monuments" },
  { key: "pty-big-buddha", name: "Wat Phra Yai (Big Buddha Hill)", category: "temple", durationMin: 40, popular: true, neighbourhood: "Pratumnak", bestTime: "morning", vibes: ["family", "budget"], dressCode: "Shoulders and knees covered", tags: ["temple", "viewpoint"], shortLine: "18-metre golden hilltop Buddha guarded by Naga stairs" },
]);

const KRABI_PLACES = cityEntries("Krabi", [
  { key: "kbv-tiger-cave", name: "Tiger Cave Temple (Wat Tham Sua)", category: "temple", durationMin: 120, popular: true, neighbourhood: "Krabi Town", bestTime: "morning", vibes: ["instagram", "budget"], dressCode: "Shoulders and knees covered", tags: ["temple", "hiking", "viewpoint"], shortLine: "Hilltop golden Buddha reached via 1,260 steep limestone steps" },
  { key: "kbv-emerald-pool", name: "Emerald Pool (Sa Morakot)", category: "nature", durationMin: 120, popular: true, neighbourhood: "Khlong Thom", bestTime: "morning", vibes: ["family", "instagram"], tags: ["nature", "outdoor", "swim"], shortLine: "Crystal-clear mineral lagoon tucked inside lowland rainforest" },
  { key: "kbv-hot-springs", name: "Krabi Hot Springs Waterfall (Namtok Ron)", category: "nature", durationMin: 60, popular: true, neighbourhood: "Khlong Thom", bestTime: "morning", vibes: ["family", "romantic"], tags: ["nature", "outdoor"], shortLine: "Natural geothermal stream cascading into warm rock soaking pools" },
  { key: "kbv-ao-nang-beach", name: "Ao Nang Beach", category: "beach", durationMin: 90, popular: true, neighbourhood: "Ao Nang", bestTime: "sunset", vibes: ["family", "romantic"], tags: ["beach", "outdoor"], shortLine: "Krabi's main beach promenade framed by limestone karsts" },
  { key: "kbv-ao-nam-mao-pier", name: "Ao Nam Mao Pier", category: "activity", durationMin: 30, popular: true, neighbourhood: "Ao Nam Mao", bestTime: "morning", vibes: ["family"], tags: ["boat", "pier"], shortLine: "Longtail boat launch for Railay East and nearby islands" },
  { key: "kbv-night-market", name: "Krabi Town Walking Street Night Market", category: "market", durationMin: 90, popular: true, neighbourhood: "Krabi Town", bestTime: "night", vibes: ["budget", "local-favourite", "family"], closedDays: [1, 2, 3, 4], tags: ["market", "night"], shortLine: "Weekend night market with southern Thai food, crafts and music" },
  { key: "kbv-wat-kaew", name: "Wat Kaew Korawaram", category: "temple", durationMin: 40, popular: false, neighbourhood: "Krabi Town", bestTime: "morning", vibes: ["instagram", "budget"], dressCode: "Shoulders and knees covered", tags: ["temple", "photo"], shortLine: "White-and-gold hilltop temple above central Krabi Town" },
  { key: "kbv-klong-root", name: "Klong Root (Clear Water Canal)", category: "activity", durationMin: 90, popular: true, neighbourhood: "Nong Thale", bestTime: "morning", vibes: ["family", "instagram"], tags: ["kayak", "nature", "outdoor"], shortLine: "Spring-fed clear jungle canal ideal for easy kayaking" },
  { key: "kbv-dragon-crest", name: "Dragon Crest Mountain (Khao Ngon Nak)", category: "nature", durationMin: 210, popular: false, neighbourhood: "Tubkaek", bestTime: "morning", vibes: ["instagram"], tags: ["hiking", "viewpoint", "nature"], shortLine: "Rewarding jungle hike to a dramatic cliffside sea overlook" },
  { key: "kbv-railay-pier", name: "Railay & Phra Nang Cave (via Ao Nang Boat)", category: "beach", durationMin: 180, popular: true, neighbourhood: "Railay", bestTime: "morning", vibes: ["instagram", "romantic"], tags: ["beach", "boat", "photo"], shortLine: "Boat-only peninsula of sheer cliffs, caves and white sand" },
  { key: "kbv-din-daeng-doi", name: "Din Daeng Doi Viewpoint", category: "viewpoint", durationMin: 60, popular: true, neighbourhood: "Nong Thale", bestTime: "morning", vibes: ["instagram", "romantic"], tags: ["viewpoint", "photo", "cafe"], shortLine: "360-degree sunrise viewpoint over misty karst peaks and sea" },
  { key: "kbv-shell-fossil", name: "Shell Fossil Beach (Susan Hoi)", category: "sight", durationMin: 45, popular: false, neighbourhood: "Sai Thai", bestTime: "afternoon", vibes: ["family", "budget"], tags: ["nature", "sight"], shortLine: "Rare 40-million-year-old fossilised shell slabs along the coast" },
  { key: "kbv-nopparat-thara-pier", name: "Nopparat Thara Pier", category: "activity", durationMin: 30, popular: false, neighbourhood: "Ao Nang", bestTime: "morning", vibes: ["family"], tags: ["boat", "pier"], shortLine: "Speedboat departure point for 4-Island, Hong and Phi Phi tours" },
]);

const PHANG_NGA_PLACES = cityEntries("Phang Nga", [
  { key: "png-samet-nangshe", name: "Samet Nangshe Viewpoint", category: "viewpoint", durationMin: 60, popular: true, neighbourhood: "Takua Thung", bestTime: "morning", vibes: ["instagram", "romantic"], tags: ["viewpoint", "photo"], shortLine: "Breathtaking panorama across Phang Nga Bay's limestone islands" },
  { key: "png-surakul-pier", name: "Surakul Pier (Phang Nga Bay)", category: "activity", durationMin: 180, popular: true, neighbourhood: "Kasom", bestTime: "morning", vibes: ["family", "instagram"], tags: ["boat", "pier", "island"], shortLine: "Longtail boat gateway to James Bond Island and Koh Panyee" },
  { key: "png-wat-suwan-kuha", name: "Wat Suwan Kuha (Monkey Cave Temple)", category: "temple", durationMin: 45, popular: true, neighbourhood: "Takua Thung", bestTime: "morning", vibes: ["family"], dressCode: "Shoulders and knees covered", tags: ["temple", "cave"], shortLine: "15-metre golden Reclining Buddha inside a limestone cavern" },
  { key: "png-khao-lak-bang-niang", name: "Khao Lak Beach & Bang Niang Market", category: "market", durationMin: 90, popular: true, neighbourhood: "Khao Lak", bestTime: "sunset", vibes: ["family", "local-favourite"], tags: ["beach", "market"], shortLine: "Laid-back sunset coast paired with Khao Lak's lively evening market" },
  { key: "png-little-amazon", name: "Little Amazon Takua Pa (Klong Sang Nae)", category: "nature", durationMin: 75, popular: true, neighbourhood: "Takua Pa", bestTime: "morning", vibes: ["family", "instagram"], tags: ["boat", "nature"], shortLine: "Gentle canoe paddle under ancient banyan trees and mangroves" },
  { key: "png-lampi-waterfall", name: "Lampi Waterfall", category: "nature", durationMin: 60, popular: false, neighbourhood: "Thai Mueang", bestTime: "morning", vibes: ["family", "budget"], tags: ["waterfall", "nature"], shortLine: "Easy-access multi-tier rainforest waterfall with swimming pool" },
  { key: "png-khao-lak-elephants", name: "Khao Lak Elephant Sanctuary", category: "animal", durationMin: 150, popular: true, neighbourhood: "Khao Lak", bestTime: "morning", vibes: ["family"], tags: ["animal", "outdoor"], shortLine: "Ethical elephant care and riverside walk in Khao Lak" },
  { key: "png-tap-lamu-pier", name: "Tap Lamu Pier", category: "activity", durationMin: 30, popular: true, neighbourhood: "Khao Lak", bestTime: "morning", vibes: ["family"], tags: ["boat", "pier"], shortLine: "Main speedboat pier for Similan and Surin Islands" },
  { key: "png-takua-pa-old-town", name: "Takua Pa Old Town", category: "hidden-gem", durationMin: 60, popular: false, neighbourhood: "Takua Pa", bestTime: "afternoon", vibes: ["instagram", "local-favourite"], tags: ["photo", "history"], shortLine: "Quiet Sino-Portuguese tin-mining street with vintage tea shops" },
  { key: "png-sai-rung-waterfall", name: "Sai Rung Waterfall", category: "nature", durationMin: 45, popular: false, neighbourhood: "Khao Lak", bestTime: "morning", vibes: ["family", "budget"], tags: ["waterfall", "nature"], shortLine: "Single-drop jungle waterfall popular for quick swims near Khao Lak" },
  { key: "png-tsunami-memorial", name: "International Tsunami Museum (Police Boat 813)", category: "museum", durationMin: 40, popular: false, neighbourhood: "Bang Niang", bestTime: "any", vibes: ["family", "rainy-day"], tags: ["history", "museum"], shortLine: "Memorial site of patrol boat 813 washed inland in 2004" },
]);

const KOH_SAMUI_PLACES = cityEntries("Koh Samui", [
  { key: "usm-big-buddha", name: "Big Buddha Temple (Wat Phra Yai)", category: "temple", durationMin: 45, popular: true, neighbourhood: "Bang Rak", bestTime: "morning", vibes: ["family", "instagram"], dressCode: "Shoulders and knees covered", tags: ["temple", "photo"], shortLine: "12-metre golden seated Buddha on a small causeway island" },
  { key: "usm-wat-plai-laem", name: "Wat Plai Laem", category: "temple", durationMin: 45, popular: true, neighbourhood: "Plai Laem", bestTime: "morning", vibes: ["instagram", "family"], dressCode: "Shoulders and knees covered", tags: ["temple", "photo"], shortLine: "Lakeside temple featuring an 18-arm Guanyin statue" },
  { key: "usm-hin-ta-hin-yai", name: "Hin Ta & Hin Yai Rocks", category: "sight", durationMin: 40, popular: true, neighbourhood: "Lamai", bestTime: "afternoon", vibes: ["family", "budget"], tags: ["photo", "outdoor"], shortLine: "Samui's famous coastal granite rock formations and coconut caramel stalls" },
  { key: "usm-fishermans-village", name: "Fisherman's Village Bophut", category: "market", durationMin: 90, popular: true, neighbourhood: "Bophut", bestTime: "night", vibes: ["romantic", "family", "instagram"], tags: ["market", "beach", "night"], shortLine: "Beachfront walking street of boutiques, seafood and night market" },
  { key: "usm-na-muang-waterfall", name: "Na Muang Waterfall", category: "nature", durationMin: 60, popular: true, neighbourhood: "Na Mueang", bestTime: "morning", vibes: ["family", "budget"], tags: ["waterfall", "nature"], shortLine: "18-metre purple-rock jungle waterfall with natural swimming pool" },
  { key: "usm-overlap-stone", name: "Overlap Stone Viewpoint", category: "viewpoint", durationMin: 45, popular: true, neighbourhood: "Lamai", bestTime: "morning", vibes: ["instagram"], tags: ["viewpoint", "photo"], shortLine: "Dramatic perched boulder overlooking Lamai's palm-lined bay" },
  { key: "usm-lamai-viewpoint", name: "Lamai Viewpoint & Valentine Stone", category: "viewpoint", durationMin: 60, popular: false, neighbourhood: "Lamai", bestTime: "afternoon", vibes: ["family", "instagram"], tags: ["viewpoint", "photo"], shortLine: "Hilltop overlook with cable lift, café and heart-shaped boulder" },
  { key: "usm-secret-buddha-garden", name: "Secret Buddha Garden (Tarnim Magic Garden)", category: "hidden-gem", durationMin: 60, popular: false, neighbourhood: "Central Hills", bestTime: "morning", vibes: ["instagram"], tags: ["nature", "photo"], shortLine: "Mossy hilltop sculpture garden beside a mountain stream" },
  { key: "usm-chaweng-beach", name: "Chaweng Beach", category: "beach", durationMin: 90, popular: true, neighbourhood: "Chaweng", bestTime: "afternoon", vibes: ["family"], tags: ["beach", "outdoor"], shortLine: "Koh Samui's longest powder-sand beach with lively beach clubs" },
  { key: "usm-wat-khunaram", name: "Wat Khunaram (Mummified Monk)", category: "temple", durationMin: 30, popular: true, neighbourhood: "Hua Thanon", bestTime: "morning", vibes: ["local-favourite"], dressCode: "Shoulders and knees covered", tags: ["temple", "sight"], shortLine: "Temple housing the preserved seated body of revered monk Luang Pho Daeng" },
  { key: "usm-jungle-club", name: "The Jungle Club Viewpoint", category: "viewpoint", durationMin: 60, popular: true, neighbourhood: "Chaweng Noi", bestTime: "sunset", vibes: ["instagram", "romantic"], mealSlots: ["lunch", "afternoon", "dinner"], tags: ["viewpoint", "cafe", "photo"], shortLine: "Steep hillside terrace with beanbags and sweeping Chaweng views" },
  { key: "usm-silver-beach", name: "Silver Beach (Crystal Bay)", category: "beach", durationMin: 90, popular: false, neighbourhood: "Thong Takian", bestTime: "morning", vibes: ["romantic", "family"], tags: ["beach", "snorkel"], shortLine: "Compact boulder-framed bay with clear water and soft sand" },
]);

const HUA_HIN_PLACES = cityEntries("Hua Hin", [
  { key: "hhq-railway-station", name: "Hua Hin Railway Station", category: "sight", durationMin: 30, popular: true, neighbourhood: "Central Hua Hin", bestTime: "morning", vibes: ["instagram", "family", "budget"], tags: ["history", "photo"], shortLine: "Historic red-and-cream wooden station with royal waiting pavilion" },
  { key: "hhq-cicada-market", name: "Cicada Market", category: "market", durationMin: 90, popular: true, neighbourhood: "Khao Takiab", bestTime: "night", vibes: ["family", "instagram", "romantic"], closedDays: [1, 2, 3, 4], tags: ["market", "night"], shortLine: "Open-air weekend art, handmade crafts and garden dining market" },
  { key: "hhq-tamarind-market", name: "Tamarind Market", category: "market", durationMin: 75, popular: true, neighbourhood: "Khao Takiab", bestTime: "night", vibes: ["family", "local-favourite", "budget"], closedDays: [1, 2, 3], tags: ["market", "night", "food"], shortLine: "Lively weekend street-food garden right next to Cicada Market" },
  { key: "hhq-wat-huay-mongkol", name: "Wat Huay Mongkol", category: "temple", durationMin: 60, popular: true, neighbourhood: "Thap Tai", bestTime: "morning", vibes: ["family", "local-favourite"], dressCode: "Shoulders and knees covered", tags: ["temple", "photo"], shortLine: "Vast park temple home to the giant black statue of Luang Phor Thuad" },
  { key: "hhq-khao-takiab", name: "Khao Takiab (Monkey Mountain & Temple)", category: "viewpoint", durationMin: 60, popular: true, neighbourhood: "Khao Takiab", bestTime: "morning", vibes: ["family", "instagram"], tags: ["temple", "viewpoint", "beach"], shortLine: "Coastal headland temple with panoramic views over Hua Hin beach" },
  { key: "hhq-phraya-nakhon", name: "Phraya Nakhon Cave (Khao Sam Roi Yot)", category: "nature", durationMin: 180, popular: true, neighbourhood: "Sam Roi Yot", bestTime: "morning", vibes: ["instagram"], tags: ["cave", "hiking", "nature"], shortLine: "Sunlit cavern housing a royal pavilion; best in mid-morning light" },
  { key: "hhq-monsoon-valley", name: "Monsoon Valley Vineyard", category: "sight", durationMin: 90, popular: true, neighbourhood: "Nong Phlap", bestTime: "afternoon", vibes: ["romantic", "instagram"], mealSlots: ["lunch", "afternoon"], tags: ["vineyard", "photo", "food"], shortLine: "Hillside Thai winery with vineyard tours, tasting and terrace dining" },
  { key: "hhq-vana-nava", name: "Vana Nava Water Jungle", category: "theme-park", durationMin: 210, popular: true, neighbourhood: "Nong Kae", bestTime: "morning", vibes: ["family"], tags: ["waterpark", "outdoor"], shortLine: "Jungle-themed water park with headline slides and surf zone" },
  { key: "hhq-night-market", name: "Hua Hin Night Market", category: "market", durationMin: 75, popular: true, neighbourhood: "Central Hua Hin", bestTime: "night", vibes: ["budget", "local-favourite", "family"], tags: ["market", "night", "food"], shortLine: "Classic nightly street market known for grilled seafood and roti" },
  { key: "hhq-bluport", name: "Bluport Hua Hin Resort Mall", category: "shopping", durationMin: 75, popular: false, neighbourhood: "Nong Kae", bestTime: "afternoon", vibes: ["family", "rainy-day", "wheelchair"], tags: ["shopping", "food"], shortLine: "Air-conditioned coastal shopping mall with dining and cinema" },
  { key: "hhq-swiss-sheep-farm", name: "Swiss Sheep Farm Cha-am", category: "animal", durationMin: 75, popular: false, neighbourhood: "Cha-am", bestTime: "morning", vibes: ["family", "instagram"], tags: ["animal", "photo"], shortLine: "Family farm park with sheep feeding and European barn photo spots" },
  { key: "hhq-maruekhathaiyawan", name: "Mrigadayavan Palace (Maruekhathaiyawan)", category: "sight", durationMin: 75, popular: false, neighbourhood: "Cha-am", bestTime: "morning", vibes: ["instagram", "family"], dressCode: "Shoulders and knees covered", tags: ["palace", "history"], shortLine: "Breezy golden-teak seaside summer palace on stilts built in 1923" },
]);

const CHIANG_MAI_PLACES = cityEntries("Chiang Mai", [
  { key: "cnx-doi-suthep", name: "Wat Phra That Doi Suthep", category: "temple", durationMin: 90, popular: true, neighbourhood: "Doi Suthep", bestTime: "morning", vibes: ["instagram", "family"], dressCode: "Shoulders and knees covered", tags: ["temple", "viewpoint", "photo"], shortLine: "Chiang Mai's sacred golden mountaintop temple overlooking the city" },
  { key: "cnx-doi-inthanon", name: "Doi Inthanon National Park", category: "nature", durationMin: 300, popular: true, neighbourhood: "Chom Thong", bestTime: "morning", vibes: ["family", "instagram"], tags: ["nature", "waterfall", "viewpoint"], shortLine: "Thailand's highest peak with twin royal pagodas, trails and waterfalls" },
  { key: "cnx-elephant-nature-park", name: "Elephant Nature Park", category: "animal", durationMin: 240, popular: true, neighbourhood: "Mae Taeng", bestTime: "morning", vibes: ["family"], tags: ["animal", "nature"], shortLine: "Renowned rescue and rehabilitation sanctuary for elephants" },
  { key: "cnx-wat-chedi-luang", name: "Wat Chedi Luang", category: "temple", durationMin: 45, popular: true, neighbourhood: "Old City", bestTime: "morning", vibes: ["instagram", "family"], dressCode: "Shoulders and knees covered", tags: ["temple", "history"], shortLine: "Towering 15th-century ruined brick chedi in the heart of Old City" },
  { key: "cnx-wat-phra-singh", name: "Wat Phra Singh Woramahawihan", category: "temple", durationMin: 45, popular: true, neighbourhood: "Old City", bestTime: "morning", vibes: ["family"], dressCode: "Shoulders and knees covered", tags: ["temple", "history"], shortLine: "Classic Lanna temple housing the revered Phra Singh Buddha" },
  { key: "cnx-wat-pha-lat", name: "Wat Pha Lat (Hidden Jungle Temple)", category: "temple", durationMin: 60, popular: true, neighbourhood: "Doi Suthep", bestTime: "morning", vibes: ["instagram", "romantic"], dressCode: "Shoulders and knees covered", tags: ["temple", "nature", "photo"], shortLine: "Peaceful moss-covered forest monastery beside a mountain stream" },
  { key: "cnx-wat-umong", name: "Wat Umong (Tunnel Temple)", category: "temple", durationMin: 45, popular: false, neighbourhood: "Suthep", bestTime: "morning", vibes: ["local-favourite"], dressCode: "Shoulders and knees covered", tags: ["temple", "nature"], shortLine: "700-year-old forest temple with underground meditation tunnels" },
  { key: "cnx-one-nimman", name: "Nimmanhaemin & One Nimman", category: "shopping", durationMin: 90, popular: true, neighbourhood: "Nimman", bestTime: "afternoon", vibes: ["instagram", "family"], tags: ["shopping", "cafe", "photo"], shortLine: "Trendy brick courtyard of design shops, cafés and evening food stalls" },
  { key: "cnx-sticky-waterfalls", name: "Bua Tong Sticky Waterfalls", category: "nature", durationMin: 120, popular: true, neighbourhood: "Mae Taeng", bestTime: "morning", vibes: ["family", "instagram"], tags: ["waterfall", "nature", "outdoor"], shortLine: "Grippy limestone cascades you can climb straight up barefoot" },
  { key: "cnx-mae-kampong", name: "Mae Kampong Village", category: "hidden-gem", durationMin: 150, popular: true, neighbourhood: "Mae On", bestTime: "morning", vibes: ["instagram", "romantic", "local-favourite"], tags: ["village", "cafe", "nature"], shortLine: "Cool misty hillside village of wooden teahouses and forest cafés" },
  { key: "cnx-night-bazaar", name: "Chiang Mai Night Bazaar", category: "market", durationMin: 90, popular: true, neighbourhood: "Chang Khlan", bestTime: "night", vibes: ["budget", "family"], tags: ["market", "night", "shopping"], shortLine: "Nightly street market for northern crafts, lanterns and street food" },
  { key: "cnx-tha-phae-gate", name: "Tha Phae Gate & Sunday Walking Street", category: "sight", durationMin: 75, popular: true, neighbourhood: "Old City", bestTime: "sunset", vibes: ["instagram", "budget", "family"], tags: ["history", "market", "photo"], shortLine: "Historic red-brick city gate and gateway to Sunday Walking Street" },
  { key: "cnx-warorot-market", name: "Warorot Market (Kad Luang)", category: "market", durationMin: 60, popular: false, neighbourhood: "Ping River", bestTime: "morning", vibes: ["local-favourite", "budget"], tags: ["market", "food"], shortLine: "Chiang Mai's bustling local market for northern sausages, tea and textiles" },
  { key: "cnx-royal-park-rajapruek", name: "Royal Park Rajapruek", category: "nature", durationMin: 90, popular: false, neighbourhood: "Hang Dong", bestTime: "morning", vibes: ["family", "instagram", "wheelchair"], tags: ["garden", "photo"], shortLine: "Lush botanical grounds anchored by the ornate Royal Pavilion" },
  { key: "cnx-baan-kang-wat", name: "Baan Kang Wat Artist Village", category: "hidden-gem", durationMin: 75, popular: false, neighbourhood: "Suthep", bestTime: "afternoon", vibes: ["instagram", "local-favourite"], closedDays: [1], tags: ["art", "cafe", "shopping"], shortLine: "Leafy community of indie ceramic studios, craft workshops and cafés" },
  { key: "cnx-grand-canyon", name: "Grand Canyon Water Park Chiang Mai", category: "theme-park", durationMin: 150, popular: false, neighbourhood: "Hang Dong", bestTime: "afternoon", vibes: ["family"], tags: ["waterpark", "outdoor"], shortLine: "Quarry lagoon with inflatable obstacle course, zipline and cliff jumps" },
  { key: "cnx-mon-jam", name: "Mon Jam Viewpoint", category: "viewpoint", durationMin: 120, popular: true, neighbourhood: "Mae Rim", bestTime: "morning", vibes: ["instagram", "romantic", "family"], tags: ["viewpoint", "nature", "photo"], shortLine: "Cool highland ridge of flower terraces and misty mountain views" },
]);

const KANCHANABURI_PLACES = cityEntries("Kanchanaburi", [
  { key: "kbi-river-kwai-bridge", name: "Bridge Over the River Kwai", category: "sight", durationMin: 45, popular: true, neighbourhood: "Kanchanaburi Town", bestTime: "morning", vibes: ["family", "instagram"], tags: ["history", "photo"], shortLine: "Famous WWII steel railway bridge still crossed by daily trains" },
  { key: "kbi-erawan-waterfalls", name: "Erawan National Park & Waterfalls", category: "nature", durationMin: 180, popular: true, neighbourhood: "Si Sawat", bestTime: "morning", vibes: ["family", "instagram"], tags: ["waterfall", "nature", "hiking"], shortLine: "Seven-tiered emerald limestone waterfalls in lush forest" },
  { key: "kbi-tham-krasae", name: "Tham Krasae & Death Railway Viaduct", category: "sight", durationMin: 60, popular: true, neighbourhood: "Sai Yok", bestTime: "midday", vibes: ["instagram", "family"], tags: ["history", "photo", "cave"], shortLine: "Cliffside wooden railway trestle and riverside Buddha cave" },
  { key: "kbi-hellfire-pass", name: "Hellfire Pass Interpretive Centre", category: "museum", durationMin: 90, popular: true, neighbourhood: "Sai Yok", bestTime: "morning", vibes: ["family"], tags: ["history", "museum", "hiking"], shortLine: "Moving WWII memorial museum and rock-cutting walking trail" },
  { key: "kbi-war-cemetery", name: "Kanchanaburi War Cemetery (Don Rak)", category: "sight", durationMin: 30, popular: true, neighbourhood: "Kanchanaburi Town", bestTime: "morning", vibes: ["family"], tags: ["history"], shortLine: "Immaculately kept Allied WWII cemetery near the train station" },
  { key: "kbi-jeath-museum", name: "JEATH War Museum", category: "museum", durationMin: 45, popular: false, neighbourhood: "Kanchanaburi Town", bestTime: "morning", vibes: ["rainy-day"], tags: ["history", "museum"], shortLine: "Riverside museum in a reconstructed bamboo POW hut" },
  { key: "kbi-safari-park", name: "Safari Park Open Zoo Kanchanaburi", category: "animal", durationMin: 120, popular: true, neighbourhood: "Bo Phloi", bestTime: "morning", vibes: ["family", "instagram"], tags: ["animal", "photo"], shortLine: "Drive-through safari famous for open-jeep giraffe encounters" },
  { key: "kbi-wat-tham-suea", name: "Wat Tham Suea (Tiger Cave Temple Kanchanaburi)", category: "temple", durationMin: 60, popular: true, neighbourhood: "Tha Muang", bestTime: "morning", vibes: ["instagram", "family"], dressCode: "Shoulders and knees covered", tags: ["temple", "viewpoint"], shortLine: "Giant golden hilltop Buddha overlooking bright green rice paddies" },
  { key: "kbi-skywalk", name: "Kanchanaburi Skywalk", category: "viewpoint", durationMin: 40, popular: true, neighbourhood: "Kanchanaburi Town", bestTime: "sunset", vibes: ["family", "instagram"], tags: ["viewpoint", "photo"], shortLine: "Glass riverfront walkway where the Kwai Yai and Kwai Noi meet" },
  { key: "kbi-giant-rain-tree", name: "Giant Rain Tree (Chamchuri)", category: "nature", durationMin: 30, popular: false, neighbourhood: "Dan Makham Tia", bestTime: "morning", vibes: ["instagram", "budget"], tags: ["nature", "photo"], shortLine: "Century-old rain tree with a sweeping 50-metre canopy" },
  { key: "kbi-mallika-city", name: "Mallika City R.E. 124", category: "museum", durationMin: 120, popular: false, neighbourhood: "Sai Yok", bestTime: "afternoon", vibes: ["family", "instagram"], tags: ["history", "photo"], shortLine: "Living heritage town recreating early-1900s Siam with Thai costumes" },
  { key: "kbi-sai-yok-noi", name: "Sai Yok Noi Waterfall", category: "nature", durationMin: 45, popular: false, neighbourhood: "Sai Yok", bestTime: "midday", vibes: ["family", "budget"], tags: ["waterfall", "nature"], shortLine: "Roadside limestone waterfall with a vintage WWII steam locomotive" },
]);

const AYUTTHAYA_PLACES = cityEntries("Ayutthaya", [
  { key: "ayu-wat-mahathat", name: "Wat Mahathat Ayutthaya", category: "temple", durationMin: 45, popular: true, neighbourhood: "Historical Park", bestTime: "morning", vibes: ["instagram", "family"], dressCode: "Shoulders and knees covered", tags: ["temple", "history", "photo"], shortLine: "Iconic stone Buddha head entwined in banyan tree roots" },
  { key: "ayu-wat-chaiwatthanaram", name: "Wat Chaiwatthanaram", category: "temple", durationMin: 60, popular: true, neighbourhood: "West Riverbank", bestTime: "sunset", vibes: ["instagram", "romantic"], dressCode: "Shoulders and knees covered", tags: ["temple", "history", "photo"], shortLine: "Khmer-style riverside temple ruins glowing at golden hour" },
  { key: "ayu-wat-phra-si-sanphet", name: "Wat Phra Si Sanphet", category: "temple", durationMin: 50, popular: true, neighbourhood: "Historical Park", bestTime: "morning", vibes: ["instagram", "family"], dressCode: "Shoulders and knees covered", tags: ["temple", "history", "photo"], shortLine: "Three iconic royal bell-shaped chedis on the old palace grounds" },
  { key: "ayu-wat-yai-chai-mongkhon", name: "Wat Yai Chai Mongkhon", category: "temple", durationMin: 50, popular: true, neighbourhood: "Southeast Island", bestTime: "morning", vibes: ["family", "instagram"], dressCode: "Shoulders and knees covered", tags: ["temple", "history"], shortLine: "Towering chedi ringed by saffron-robed seated Buddha statues" },
  { key: "ayu-wat-lokayasutharam", name: "Wat Lokayasutharam (Reclining Buddha)", category: "temple", durationMin: 30, popular: true, neighbourhood: "Historical Park", bestTime: "morning", vibes: ["family", "budget"], tags: ["temple", "photo"], shortLine: "37-metre outdoor Reclining Buddha draped in saffron cloth" },
  { key: "ayu-bang-pa-in", name: "Bang Pa-In Royal Palace", category: "sight", durationMin: 90, popular: true, neighbourhood: "Bang Pa-In", bestTime: "morning", vibes: ["family", "instagram"], dressCode: "Long trousers or skirt, covered shoulders", tags: ["palace", "history", "photo"], shortLine: "Riverside summer palace blending Thai, Chinese and European pavilions" },
  { key: "ayu-wat-ratchaburana", name: "Wat Ratchaburana", category: "temple", durationMin: 40, popular: false, neighbourhood: "Historical Park", bestTime: "morning", vibes: ["instagram"], dressCode: "Shoulders and knees covered", tags: ["temple", "history"], shortLine: "Well-preserved 15th-century prang with steep crypt staircase" },
  { key: "ayu-wat-phanan-choeng", name: "Wat Phanan Choeng", category: "temple", durationMin: 40, popular: false, neighbourhood: "River Confluence", bestTime: "morning", vibes: ["local-favourite", "family"], dressCode: "Shoulders and knees covered", tags: ["temple"], shortLine: "Active riverside temple housing a massive 19-metre golden Buddha" },
  { key: "ayu-floating-market", name: "Ayothaya Floating Market", category: "market", durationMin: 75, popular: false, neighbourhood: "Phai Ling", bestTime: "midday", vibes: ["family"], tags: ["market", "boat", "food"], shortLine: "Wooden boardwalk market with boat rides, snacks and souvenirs" },
  { key: "ayu-night-market", name: "Ayutthaya Night Market (Bang Ian)", category: "market", durationMin: 60, popular: false, neighbourhood: "City Island", bestTime: "night", vibes: ["budget", "local-favourite"], tags: ["market", "night", "food"], shortLine: "Evening food street for grilled river prawns and roti sai mai" },
  { key: "ayu-chao-sam-phraya", name: "Chao Sam Phraya National Museum", category: "museum", durationMin: 60, popular: false, neighbourhood: "City Island", bestTime: "midday", vibes: ["rainy-day", "family"], closedDays: [1, 2], tags: ["museum", "history"], shortLine: "Royal gold treasures and bronze Buddhas recovered from Ayutthaya's crypts" },
]);

const KHAO_YAI_PLACES = cityEntries("Khao Yai", [
  { key: "kyi-national-park", name: "Khao Yai National Park & Haew Suwat Waterfall", category: "nature", durationMin: 180, popular: true, neighbourhood: "Khao Yai Park", bestTime: "morning", vibes: ["family", "instagram"], tags: ["nature", "waterfall", "wildlife"], shortLine: "UNESCO rainforest park with jungle viewpoints, gibbons and waterfalls" },
  { key: "kyi-pb-valley", name: "PB Valley Khao Yai Winery", category: "sight", durationMin: 90, popular: true, neighbourhood: "Phaya Yen", bestTime: "afternoon", vibes: ["romantic", "instagram"], mealSlots: ["lunch", "afternoon"], tags: ["vineyard", "photo"], shortLine: "Largest vineyard in Khao Yai with cellar tours and wine tasting" },
  { key: "kyi-primo-piazza", name: "Primo Piazza Khao Yai", category: "sight", durationMin: 60, popular: true, neighbourhood: "Mu Si", bestTime: "afternoon", vibes: ["family", "instagram"], tags: ["photo", "animal", "cafe"], shortLine: "Tuscan-style stone village with alpacas, sheep and gelato" },
  { key: "kyi-toscana-valley", name: "Toscana Valley", category: "sight", durationMin: 75, popular: true, neighbourhood: "Pong Ta Long", bestTime: "afternoon", vibes: ["romantic", "instagram", "luxury"], mealSlots: ["lunch", "dinner"], tags: ["photo", "restaurant"], shortLine: "Hillside Italian-inspired estate with leaning tower and bistros" },
  { key: "kyi-chokchai-farm", name: "Farm Chokchai", category: "animal", durationMin: 120, popular: true, neighbourhood: "Pak Chong", bestTime: "morning", vibes: ["family"], tags: ["animal", "family"], shortLine: "Working dairy farm with tractor tours, milking and steakhouse" },
  { key: "kyi-hokkaido-flower-park", name: "Hokkaido Flower Park Khao Yai", category: "nature", durationMin: 60, popular: true, neighbourhood: "Mu Si", bestTime: "morning", vibes: ["instagram", "family"], tags: ["garden", "photo", "cafe"], shortLine: "Seasonal flower hills, mountain backdrop and Japanese-style café" },
  { key: "kyi-midwinter", name: "Midwinter Khao Yai", category: "restaurant", durationMin: 90, popular: true, neighbourhood: "Nong Nam Daeng", bestTime: "sunset", vibes: ["romantic", "family", "instagram"], mealSlots: ["lunch", "dinner"], priceLevel: 3, tags: ["restaurant", "photo"], shortLine: "White European-castle restaurant with lawn seating and live music" },
  { key: "kyi-ban-mai-chay-nam", name: "Ban Mai Chay Nam", category: "restaurant", durationMin: 75, popular: false, neighbourhood: "Pak Chong", bestTime: "midday", vibes: ["family", "local-favourite"], mealSlots: ["lunch", "dinner"], tags: ["restaurant", "museum"], shortLine: "Riverside Thai restaurant doubling as a vintage collectibles museum" },
  { key: "kyi-pak-chong-night-market", name: "Pak Chong Night Market", category: "market", durationMin: 60, popular: false, neighbourhood: "Pak Chong", bestTime: "night", vibes: ["budget", "local-favourite"], tags: ["market", "night", "food"], shortLine: "Lively local evening market along Mittraphap Road for Thai street food" },
  { key: "kyi-granmonte-vineyard", name: "GranMonte Vineyard and Winery", category: "sight", durationMin: 90, popular: true, neighbourhood: "Phaya Yen", bestTime: "afternoon", vibes: ["romantic", "luxury"], mealSlots: ["lunch", "afternoon"], tags: ["vineyard", "restaurant"], shortLine: "Family-run boutique winery with guided tastings and VinCotto kitchen" },
  { key: "kyi-birders-lodge", name: "The Birder's Lodge Cafe", category: "cafe", durationMin: 60, popular: false, neighbourhood: "Mu Si", bestTime: "morning", vibes: ["instagram", "family"], mealSlots: ["breakfast", "brunch", "afternoon"], tags: ["cafe", "photo"], shortLine: "Wood-cabin specialty café and weekend farmers market" },
  { key: "kyi-wat-thep-phithak", name: "Wat Thep Phithak Punnaram", category: "temple", durationMin: 45, popular: false, neighbourhood: "Klang Dong", bestTime: "morning", vibes: ["family", "budget"], dressCode: "Shoulders and knees covered", tags: ["temple", "viewpoint"], shortLine: "45-metre white seated Buddha perched high on a green mountainside" },
]);

const KOH_CHANG_PLACES = cityEntries("Koh Chang", [
  { key: "kcg-white-sand-beach", name: "White Sand Beach (Had Sai Khao)", category: "beach", durationMin: 90, popular: true, neighbourhood: "White Sand", bestTime: "sunset", vibes: ["family", "romantic"], tags: ["beach", "outdoor"], shortLine: "Koh Chang's main soft-sand beach with sunset dining and fire shows" },
  { key: "kcg-klong-plu-waterfall", name: "Klong Plu Waterfall", category: "nature", durationMin: 90, popular: true, neighbourhood: "Klong Prao", bestTime: "morning", vibes: ["family", "instagram"], tags: ["waterfall", "nature"], shortLine: "Tall rainforest cascade with a deep cool swimming pool" },
  { key: "kcg-bang-bao-pier", name: "Bang Bao Pier & Fishing Village", category: "sight", durationMin: 90, popular: true, neighbourhood: "Bang Bao", bestTime: "midday", vibes: ["family", "instagram"], tags: ["boat", "pier", "restaurant"], shortLine: "Stilt-house seafood village and main pier for snorkeling trips" },
  { key: "kcg-kai-bae-viewpoint", name: "Kai Bae Viewpoint", category: "viewpoint", durationMin: 30, popular: true, neighbourhood: "Kai Bae", bestTime: "afternoon", vibes: ["instagram", "budget"], tags: ["viewpoint", "photo"], shortLine: "Cliffside outlook over four emerald islets off western Koh Chang" },
  { key: "kcg-lonely-beach", name: "Lonely Beach (Had Tha Nam)", category: "beach", durationMin: 90, popular: true, neighbourhood: "Lonely Beach", bestTime: "afternoon", vibes: ["budget", "romantic"], tags: ["beach", "outdoor"], shortLine: "Laid-back palm-fringed bay framed by jungle hills" },
  { key: "kcg-salak-phet-mangrove", name: "Salak Phet Mangrove Walkway", category: "nature", durationMin: 45, popular: false, neighbourhood: "Salak Phet", bestTime: "morning", vibes: ["instagram", "family"], tags: ["nature", "photo"], shortLine: "Red wooden boardwalk winding through quiet eastern mangroves" },
  { key: "kcg-mu-ko-chang-park", name: "Mu Ko Chang National Park", category: "nature", durationMin: 120, popular: false, neighbourhood: "Than Mayom", bestTime: "morning", vibes: ["family"], tags: ["nature", "waterfall"], shortLine: "Protected island rainforest, coastal trails and Than Mayom waterfall" },
  { key: "kcg-ao-sapparot-pier", name: "Ao Sapparot Ferry Pier", category: "activity", durationMin: 30, popular: true, neighbourhood: "North Coast", bestTime: "any", vibes: ["family"], tags: ["boat", "pier"], shortLine: "Main vehicle and passenger ferry terminal connecting to Trat mainland" },
  { key: "kcg-klong-prao-beach", name: "Klong Prao Beach", category: "beach", durationMin: 90, popular: false, neighbourhood: "Klong Prao", bestTime: "afternoon", vibes: ["family", "romantic"], tags: ["beach", "outdoor"], shortLine: "Wide quiet palm beach split by a gentle tidal estuary" },
  { key: "kcg-khlong-son-temple", name: "Wat Khlong Son", category: "temple", durationMin: 30, popular: false, neighbourhood: "Klong Son", bestTime: "morning", vibes: ["local-favourite"], dressCode: "Shoulders and knees covered", tags: ["temple"], shortLine: "Ornate white island temple near the northern ferry arrival road" },
]);

const RAYONG_PLACES = cityEntries("Rayong", [
  { key: "ryg-ban-phe-pier", name: "Ban Phe Pier (Koh Samet Ferry)", category: "activity", durationMin: 30, popular: true, neighbourhood: "Ban Phe", bestTime: "morning", vibes: ["family"], tags: ["boat", "pier"], shortLine: "Main ferry and speedboat terminal for Koh Samet plus dried seafood market" },
  { key: "ryg-khao-laem-ya", name: "Khao Laem Ya National Park", category: "viewpoint", durationMin: 90, popular: true, neighbourhood: "Phe", bestTime: "sunset", vibes: ["instagram", "romantic", "family"], tags: ["nature", "viewpoint", "photo"], shortLine: "Coastal wooden walkways, grassy headland and sea-sunset deck" },
  { key: "ryg-botanical-garden", name: "Rayong Botanical Garden", category: "nature", durationMin: 90, popular: true, neighbourhood: "Klaeng", bestTime: "morning", vibes: ["instagram", "family"], tags: ["nature", "boat", "photo"], shortLine: "Wetland paperbark forest explored by boat, kayak or bicycle" },
  { key: "ryg-suphattra-land", name: "Suphattra Land Fruit Orchard", category: "activity", durationMin: 120, popular: true, neighbourhood: "Ban Khai", bestTime: "morning", vibes: ["family", "local-favourite"], tags: ["food", "garden"], shortLine: "Tram-toured tropical orchard with all-you-can-eat seasonal fruit buffet" },
  { key: "ryg-mae-ram-phueng", name: "Mae Ram Phueng Beach", category: "beach", durationMin: 90, popular: true, neighbourhood: "Ta Phong", bestTime: "sunset", vibes: ["family", "budget"], tags: ["beach", "food"], shortLine: "12-kilometre local sandy coast lined with casual seafood spots" },
  { key: "ryg-yomjinda-old-town", name: "Yomjinda Old Town Street", category: "hidden-gem", durationMin: 60, popular: true, neighbourhood: "Rayong Town", bestTime: "afternoon", vibes: ["instagram", "local-favourite"], tags: ["history", "cafe", "photo"], shortLine: "Preserved wooden shophouse lane with heritage cafés and weekend stalls" },
  { key: "ryg-tulip-dome", name: "Miracle of Natural (Flora Exhibition Hall)", category: "nature", durationMin: 60, popular: true, neighbourhood: "Map Ta Phut", bestTime: "midday", vibes: ["family", "instagram", "rainy-day"], closedDays: [0], tags: ["garden", "photo"], shortLine: "Cool indoor glasshouse blooming year-round with tulips and winter flowers" },
  { key: "ryg-brookside-valley", name: "Brookside Valley Resort & Strawberry Town", category: "sight", durationMin: 75, popular: false, neighbourhood: "Samnak Thong", bestTime: "morning", vibes: ["family", "instagram"], tags: ["photo", "family"], shortLine: "Colourful hillside photo park and lakeside garden village" },
  { key: "ryg-tung-prong-thong", name: "Tung Prong Thong (Golden Mangrove Field)", category: "nature", durationMin: 60, popular: true, neighbourhood: "Pak Nam Prasae", bestTime: "morning", vibes: ["instagram", "family"], tags: ["nature", "photo"], shortLine: "Elevated boardwalk across sunlit golden-green mangrove treetops" },
  { key: "ryg-aquarium", name: "Rayong Aquarium", category: "animal", durationMin: 60, popular: false, neighbourhood: "Ban Phe", bestTime: "midday", vibes: ["family", "rainy-day", "budget"], closedDays: [1, 2], tags: ["animal", "aquarium"], shortLine: "Compact coastal marine aquarium with walk-through tunnel near Ban Phe" },
]);

const RATCHABURI_PLACES = cityEntries("Ratchaburi", [
  { key: "rat-khao-ngu", name: "Khao Ngu Stone Park", category: "nature", durationMin: 60, popular: true, neighbourhood: "Ko Phlapphla", bestTime: "sunset", vibes: ["instagram", "family", "budget"], tags: ["nature", "viewpoint", "photo"], shortLine: "Dramatic limestone quarry lake with suspension bridge and rock carvings" },
  { key: "rat-scenery-vintage-farm", name: "The Scenery Vintage Farm", category: "animal", durationMin: 90, popular: true, neighbourhood: "Suan Phueng", bestTime: "morning", vibes: ["family", "instagram"], tags: ["animal", "photo"], shortLine: "Hillside sheep farm with dog shows, archery and meadow photo spots" },
  { key: "rat-veneto-suan-phueng", name: "Veneto Suan Phueng", category: "sight", durationMin: 60, popular: false, neighbourhood: "Suan Phueng", bestTime: "afternoon", vibes: ["family", "instagram"], tags: ["photo", "cafe"], shortLine: "Lakeside Santorini-style photo park with swan boats and gardens" },
  { key: "rat-coro-field", name: "Coro Field", category: "cafe", durationMin: 60, popular: true, neighbourhood: "Suan Phueng", bestTime: "morning", vibes: ["family", "instagram"], mealSlots: ["breakfast", "lunch", "afternoon"], tags: ["cafe", "food", "garden"], shortLine: "Japanese-style agro-cafe famous for fresh melon desserts and farm workshops" },
  { key: "rat-wat-nong-hoi", name: "Wat Nong Hoi", category: "temple", durationMin: 45, popular: false, neighbourhood: "Khao Raeng", bestTime: "morning", vibes: ["family", "local-favourite"], dressCode: "Shoulders and knees covered", tags: ["temple", "viewpoint"], shortLine: "Hilltop Guanyin shrine overlooking Ratchaburi's plains" },
  { key: "rat-alpaca-hill", name: "Alpaca Hill Suan Phueng", category: "animal", durationMin: 120, popular: true, neighbourhood: "Suan Phueng", bestTime: "morning", vibes: ["family", "instagram"], tags: ["animal", "family"], shortLine: "Interactive hillside animal park with alpacas, wallabies and capybaras" },
  { key: "rat-baan-hom-tien", name: "Baan Hom Tien (Scented Candle House)", category: "hidden-gem", durationMin: 60, popular: false, neighbourhood: "Suan Phueng", bestTime: "afternoon", vibes: ["instagram", "family"], tags: ["shopping", "cafe", "photo"], shortLine: "Quirky hillside village of handmade scented candles and bamboo walkways" },
  { key: "rat-amphawa-market", name: "Amphawa Floating Market", category: "market", durationMin: 120, popular: true, neighbourhood: "Amphawa (combo)", bestTime: "sunset", vibes: ["local-favourite", "family", "instagram"], closedDays: [1, 2, 3, 4], tags: ["market", "boat", "night"], shortLine: "Weekend riverside market with boat-grilled seafood and firefly cruises" },
  { key: "rat-wat-khanon", name: "Wat Khanon Nang Yai Museum", category: "museum", durationMin: 60, popular: false, neighbourhood: "Photharam", bestTime: "morning", vibes: ["family", "rainy-day"], tags: ["museum", "history"], shortLine: "Living museum preserving 300 antique leather shadow puppets" },
]);

/** Complete 14-city curated Thailand starter catalog, ordered by PLACE_AREAS. */
export const THAILAND_STARTER_PLACES: readonly StarterPlace[] = PLACE_AREAS.flatMap((area) => {
  const fromReused = REUSED_SEED_PLACES.filter((p) => p.area === area);
  const extras =
    area === "Phuket" ? PHUKET_PLACES
    : area === "Pattaya" ? PATTAYA_PLACES
    : area === "Krabi" ? KRABI_PLACES
    : area === "Phang Nga" ? PHANG_NGA_PLACES
    : area === "Koh Samui" ? KOH_SAMUI_PLACES
    : area === "Hua Hin" ? HUA_HIN_PLACES
    : area === "Chiang Mai" ? CHIANG_MAI_PLACES
    : area === "Kanchanaburi" ? KANCHANABURI_PLACES
    : area === "Ayutthaya" ? AYUTTHAYA_PLACES
    : area === "Khao Yai" ? KHAO_YAI_PLACES
    : area === "Koh Chang" ? KOH_CHANG_PLACES
    : area === "Rayong" ? RAYONG_PLACES
    : area === "Ratchaburi" ? RATCHABURI_PLACES
    : [];
  return [...fromReused, ...extras];
});

export const STARTER_PLACE_BY_KEY = new Map<string, StarterPlace>(THAILAND_STARTER_PLACES.map((p) => [p.key, p]));

/** Converts a starter catalog entry into the AttractionInput shape (unverified draft). */
export function starterToInput(p: StarterPlace): AttractionInput {
  return {
    name: p.name,
    customerName: null,
    area: p.area,
    address: null,
    latitude: p.latitude,
    longitude: p.longitude,
    googlePlaceId: null,
    category: p.category,
    tags: p.tags ?? [],
    openTime: p.openTime ?? null,
    closeTime: p.closeTime ?? null,
    lastEntry: p.lastEntry ?? null,
    closedDays: p.closedDays ?? [],
    durationMin: p.durationMin,
    arrivalBufferMin: 0,
    bookingRequired: false,
    weatherSensitive: false,
    dressCode: p.dressCode ?? null,
    description: p.description ?? null,
    highlights: p.highlights ?? [],
    bring: [],
    coverImage: null,
    gallery: [],
    imageCredit: null,
    website: null,
    phone: null,
    internalNotes: p.internalNotes ?? VERIFY,
    supplierId: null,
    programs: (p.programs ?? []).map((x) => ({
      feeAdult: 0,
      feeChild: 0,
      feeIncluded: false,
      bookingRequired: false,
      arrivalBufferMin: 0,
      ...x,
    })),
    exceptions: [],
    status: "active",
    mealSlots: p.mealSlots ?? [],
    priceLevel: p.priceLevel ?? null,
    avgSpend: null,
    neighbourhood: p.neighbourhood ?? null,
    bestTime: p.bestTime ?? null,
    vibes: p.vibes ?? [],
    dropoffNote: p.dropoffNote ?? null,
    reservationNote: p.reservationNote ?? null,
    shortLine: p.shortLine ?? null,
    published: false,
    i18n: {},
  };
}
