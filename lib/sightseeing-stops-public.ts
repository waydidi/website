import type { SecurityDatabase } from "./worker-db";

export type CorridorGroupId = "bangkok-hua-hin" | "bangkok-pattaya" | "bangkok-ayutthaya" | "phuket";

export type StopCorridor = {
  id: string;
  label: string;
  pickup: string;
  dropoff: string;
  typicalDrive: string;
  detourMinutes: number;
};

export type PublicSightseeingStop = {
  slug: string;
  seedKeys: readonly string[];
  name: string;
  thaiName: string;
  province: string;
  region: string;
  corridorGroup: CorridorGroupId;
  tagline: string;
  description: string;
  recommendedDurationLabel: string;
  durationMinutes: number;
  extraStopFeeThb: number;
  openingHours: string;
  bestTimeOfDay: string;
  ticketNote: string;
  dressCode: string | null;
  heroImage: string;
  corridors: readonly StopCorridor[];
  insiderTips: readonly string[];
  highlights: readonly string[];
  faq: readonly { q: string; a: string }[];
  source: "curated" | "d1_merged" | "d1_live";
};

export type PublishedD1StopRow = {
  id: string;
  slug?: string | null;
  seedKey?: string | null;
  name: string;
  description?: string | null;
  area?: string | null;
  photo?: string | null;
  priceMinor: number;
  durationMinutes: number;
};

export const CORRIDOR_GROUPS: readonly { id: CorridorGroupId; label: string; summary: string }[] = [
  {
    id: "bangkok-hua-hin",
    label: "Bangkok ↔ Hua Hin & West",
    summary: "Iconic railway & canal markets along Highway 35 toward Hua Hin and Kanchanaburi.",
  },
  {
    id: "bangkok-pattaya",
    label: "Bangkok ↔ Pattaya & East Coast",
    summary: "Open-air architecture parks, tropical gardens, and wildlife stops off Motorway 7.",
  },
  {
    id: "bangkok-ayutthaya",
    label: "Bangkok ↔ Ayutthaya & North",
    summary: "UNESCO brick ruins and royal river temples en route from BKK/DMK north.",
  },
  {
    id: "phuket",
    label: "Phuket Airport ↔ Beaches",
    summary: "Hilltop Andaman viewpoints along your HKT airport transfer to Kata, Karon, or Rawai.",
  },
] as const;

export const CURATED_SIGHTSEEING_STOPS: readonly PublicSightseeingStop[] = [
  {
    slug: "maeklong-railway-market",
    seedKeys: ["bkk-maeklong-railway", "maeklong-railway-market", "draft-maeklong-hua-hin"],
    name: "Maeklong Railway Market",
    thaiName: "ตลาดร่มหุบ (แม่กลอง)",
    province: "Samut Songkhram",
    region: "Gulf Coast & West Corridor",
    corridorGroup: "bangkok-hua-hin",
    tagline: "Watch market vendors fold back their awnings inches from an active commuter train.",
    description:
      "Located directly on the Mae Klong rail line just off Highway 35, Talad Rom Hub (Umbrella Pulldown Market) is one of Thailand's most memorable en-route stops between Bangkok and Hua Hin. Eight times a day, a bell rings, stallholders retract canvas canopies and slide seafood baskets back in seconds, and the train glides calmly through the narrow aisle before business resumes immediately.",
    recommendedDurationLabel: "1h – 1.5h",
    durationMinutes: 75,
    extraStopFeeThb: 600,
    openingHours: "Daily 06:30 – 17:30",
    bestTimeOfDay: "08:00 – 11:30 (matches the 08:30 & 11:10 train passings)",
    ticketNote: "Free market entry. Fresh coconut ice cream and snacks cost ฿40–฿100.",
    dressCode: "Casual light clothing and closed-toe walking shoes (wet market walkways).",
    heroImage: "/destinations/hua-hin.webp",
    corridors: [
      {
        id: "bkk-hua-hin",
        label: "Suvarnabhumi Airport (BKK) → Hua Hin",
        pickup: "Suvarnabhumi Airport (BKK)",
        dropoff: "Hua Hin, Prachuap Khiri Khan",
        typicalDrive: "3h – 3h 30m",
        detourMinutes: 12,
      },
      {
        id: "bangkok-hua-hin",
        label: "Bangkok Hotel → Hua Hin / Cha-am",
        pickup: "Bangkok City Hotel",
        dropoff: "Hua Hin, Prachuap Khiri Khan",
        typicalDrive: "2h 45m – 3h 15m",
        detourMinutes: 10,
      },
      {
        id: "bangkok-kanchanaburi",
        label: "Bangkok → Kanchanaburi",
        pickup: "Bangkok City Hotel",
        dropoff: "Kanchanaburi",
        typicalDrive: "2h 30m – 3h",
        detourMinutes: 25,
      },
    ],
    insiderTips: [
      "Time your pickup from Bangkok so you arrive 25 minutes before the scheduled train crossings at 08:30, 11:10, 14:30, or 17:40 (departures at 06:20, 09:00, 11:30, 15:30).",
      "Stand behind the painted red line near the station end for clear video angles without blocking local shoppers or vendors.",
      "Pair Maeklong with Damnoen Saduak Floating Market (20 minutes apart) on a Bangkok → Hua Hin transfer if you leave Bangkok before 07:30.",
    ],
    highlights: [
      "Front-row view of the iconic awning fold-back as the commuter train passes",
      "Authentic local seafood, tropical fruit, and Samut Songkhram palm-sugar sweets",
      "Your luggage stays locked inside the air-conditioned vehicle while your driver waits curbside",
    ],
    faq: [
      {
        q: "Does the Maeklong train run every day?",
        a: "Yes, the State Railway of Thailand runs four arrivals and four departures daily, though occasional 5–15 minute delays are normal. Arriving 20–30 minutes ahead ensures you never miss the passing.",
      },
      {
        q: "Is there safe parking for my luggage while I walk the tracks?",
        a: "Yes. Your private Waydidi driver parks nearby and stays with your vehicle and suitcases for the entire stop.",
      },
    ],
    source: "curated",
  },
  {
    slug: "damnoen-saduak-floating-market",
    seedKeys: ["bkk-damnoen-saduak", "damnoen-saduak-floating-market", "draft-damnoen-hua-hin", "draft-damnoen-kanchanaburi"],
    name: "Damnoen Saduak Floating Market",
    thaiName: "ตลาดน้ำดำเนินสะดวก",
    province: "Ratchaburi",
    region: "Gulf Coast & West Corridor",
    corridorGroup: "bangkok-hua-hin",
    tagline: "Glide past wooden sampan boats serving mango sticky rice, boat noodles, and pomelo.",
    description:
      "Built along a 32-kilometre royal canal dug in 1866, Damnoen Saduak is Thailand's most famous floating market. Adding it as a structured stop on your private transfer from Bangkok to Hua Hin or Kanchanaburi lets you step off the highway, hire a peaceful electric or paddle boat directly at the main canal pier, and continue straight to your beach or riverside resort without backtracking to Bangkok.",
    recommendedDurationLabel: "1.5h – 2h",
    durationMinutes: 105,
    extraStopFeeThb: 900,
    openingHours: "Daily 07:00 – 14:00 (busiest 08:30 – 11:30)",
    bestTimeOfDay: "07:30 – 09:30 before large tour coaches arrive",
    ticketNote: "Market walkway entry is free. Direct pier paddle boats are ~฿400–฿600/boat (negotiate before boarding).",
    dressCode: "Sun hat, sunglasses, and comfortable sandals.",
    heroImage: "/destinations/kanchanaburi.webp",
    corridors: [
      {
        id: "bkk-hua-hin-ds",
        label: "Bangkok → Hua Hin / Cha-am",
        pickup: "Bangkok City Hotel",
        dropoff: "Hua Hin, Prachuap Khiri Khan",
        typicalDrive: "3h",
        detourMinutes: 25,
      },
      {
        id: "bkk-kanchanaburi-ds",
        label: "Bangkok / BKK → Kanchanaburi",
        pickup: "Suvarnabhumi Airport (BKK)",
        dropoff: "Kanchanaburi",
        typicalDrive: "2h 45m – 3h 15m",
        detourMinutes: 20,
      },
      {
        id: "hua-hin-bkk-ds",
        label: "Hua Hin → Suvarnabhumi Airport (BKK)",
        pickup: "Hua Hin, Prachuap Khiri Khan",
        dropoff: "Suvarnabhumi Airport (BKK)",
        typicalDrive: "3h 15m",
        detourMinutes: 25,
      },
    ],
    insiderTips: [
      "Aim to reach the canal before 09:30 when the morning air is cooler and boat traffic moves smoothly through the main bridge.",
      "Ask your Waydidi driver to drop you at the central market bridge pier rather than roadside commission piers 2 km outside the market.",
      "Bring small THB notes (฿20 and ฿100 bills) for boat-to-boat noodle bowls, coconut pancakes (khanom krok), and fresh pomelo.",
    ],
    highlights: [
      "Classic long-tail & wooden paddle-boat canal ride past stilt teak houses",
      "Freshly cooked Thai boat noodles and mango sticky rice handed right from sampans",
      "Zero backtracking — continue directly south to Hua Hin or west to the River Kwai",
    ],
    faq: [
      {
        q: "Are boat rides included in the Waydidi extra stop fee?",
        a: "The fixed ฿900 stop fee covers your private vehicle detour and driver waiting time for up to 2 hours. You pay the canal boat operator directly at the pier so you can choose a paddle or motorized boat.",
      },
    ],
    source: "curated",
  },
  {
    slug: "sanctuary-of-truth-pattaya",
    seedKeys: ["pty-sanctuary-of-truth", "sanctuary-of-truth-pattaya", "draft-sanctuary-truth-pattaya"],
    name: "Sanctuary of Truth (Pattaya)",
    thaiName: "ปราสาทสัจธรรม พัทยา",
    province: "Chonburi (North Pattaya)",
    region: "East Coast & Pattaya Corridor",
    corridorGroup: "bangkok-pattaya",
    tagline: "A towering 105-metre hand-carved teak museum overlooking the Gulf of Thailand.",
    description:
      "Rising above Rachavate Cape in Naklua, the Sanctuary of Truth is the largest all-wood carved architectural structure in the world — assembled using traditional mortise-and-tenon joinery without structural metal nails. Because it sits right on the northern approach into Pattaya off Motorway 7, it is the smartest cultural stop before afternoon hotel check-in or on your ride back to Suvarnabhumi Airport.",
    recommendedDurationLabel: "2h",
    durationMinutes: 120,
    extraStopFeeThb: 1000,
    openingHours: "Daily 08:00 – 18:00 (guided tours every 30 min)",
    bestTimeOfDay: "09:00 – 11:00 or 15:00 – 17:00 for warm coastal light",
    ticketNote: "Museum entrance ticket (~฿500 adult / ฿250 child) is purchased on-site and includes a guided tour and safety helmet.",
    dressCode: "Modest attire covering shoulders and knees is strictly required (sarongs available at the entrance).",
    heroImage: "/destinations/pattaya.webp",
    corridors: [
      {
        id: "bkk-pattaya-sot",
        label: "Suvarnabhumi Airport (BKK) → Pattaya / Jomtien",
        pickup: "Suvarnabhumi Airport (BKK)",
        dropoff: "Pattaya, Chonburi",
        typicalDrive: "1h 45m – 2h",
        detourMinutes: 10,
      },
      {
        id: "bangkok-pattaya-sot",
        label: "Bangkok Hotel → Pattaya",
        pickup: "Bangkok City Hotel",
        dropoff: "Pattaya, Chonburi",
        typicalDrive: "2h – 2h 30m",
        detourMinutes: 10,
      },
      {
        id: "pattaya-rayong-sot",
        label: "Pattaya → Rayong / Ban Phe Pier (Koh Samet)",
        pickup: "Pattaya, Chonburi",
        dropoff: "Ban Phe Pier, Rayong",
        typicalDrive: "1h 15m",
        detourMinutes: 15,
      },
    ],
    insiderTips: [
      "English guided tours depart on the half-hour and explain the intricate Thai, Khmer, Chinese, and Indian carvings — well worth joining for 45 minutes.",
      "Great way to bridge the gap between a morning Bangkok hotel check-out (11:00) and Pattaya resort check-in (15:00).",
      "Walk down to the wooden seaside viewpoint behind the sanctuary for panoramic Gulf of Thailand photos before heading back to your car.",
    ],
    highlights: [
      "105-metre hand-carved teakwood halls crafted by live resident master carvers",
      "Guided architectural tour included with museum admission",
      "Right on North Pattaya's Naklua headland — minimal detour off Motorway 7",
    ],
    faq: [
      {
        q: "Can we visit the Sanctuary of Truth before hotel check-in with all our suitcases?",
        a: "Yes — that is the #1 reason travelers book this stop. Your suitcases stay safely locked inside your private Waydidi car or minivan with your driver at the shaded parking lot.",
      },
    ],
    source: "curated",
  },
  {
    slug: "wat-mahathat-ayutthaya",
    seedKeys: ["ayutthaya-wat-mahathat", "wat-mahathat-ayutthaya"],
    name: "Wat Mahathat & Ayutthaya Historical Park",
    thaiName: "วัดมหาธาตุ อุทยานประวัติศาสตร์พระนครศรีอยุธยา",
    province: "Phra Nakhon Si Ayutthaya",
    region: "Bangkok & Central Plains",
    corridorGroup: "bangkok-ayutthaya",
    tagline: "Explore the UNESCO temple ruins and iconic Buddha head entwined in banyan roots.",
    description:
      "Once the glittering 14th-century capital of Siam, Ayutthaya Historical Park sits barely 60 minutes north of Don Mueang Airport (DMK) and 80 minutes from central Bangkok. Stopping at Wat Mahathat and neighboring Wat Phra Si Sanphet turns a straightforward transfer north toward Khao Yai, Lopburi, or Kanchanaburi into an unforgettable heritage chapter.",
    recommendedDurationLabel: "2h – 3h",
    durationMinutes: 150,
    extraStopFeeThb: 1200,
    openingHours: "Daily 08:00 – 18:30",
    bestTimeOfDay: "08:00 – 10:30 or 15:30 – 17:30 (cooler golden-hour brick glow)",
    ticketNote: "Foreign visitor ticket is ฿50 per temple (or ฿220 multi-temple pass for 6 sites).",
    dressCode: "Respectful temple attire covering shoulders and knees.",
    heroImage: "/destinations/ayutthaya.webp",
    corridors: [
      {
        id: "dmk-ayutthaya",
        label: "Don Mueang Airport (DMK) → Ayutthaya / Khao Yai",
        pickup: "Don Mueang International Airport (DMK)",
        dropoff: "Khao Yai, Nakhon Ratchasima",
        typicalDrive: "2h 30m",
        detourMinutes: 20,
      },
      {
        id: "bkk-ayutthaya",
        label: "Suvarnabhumi Airport (BKK) → Ayutthaya",
        pickup: "Suvarnabhumi Airport (BKK)",
        dropoff: "Ayutthaya Historical Park",
        typicalDrive: "1h 20m – 1h 45m",
        detourMinutes: 5,
      },
      {
        id: "ayutthaya-kanchanaburi",
        label: "Bangkok → Ayutthaya → Kanchanaburi",
        pickup: "Bangkok City Hotel",
        dropoff: "Kanchanaburi",
        typicalDrive: "3h",
        detourMinutes: 35,
      },
    ],
    insiderTips: [
      "When photographing the famous Buddha head in the banyan tree roots at Wat Mahathat, crouch or kneel so your head stays lower than the statue — park attendants enforce this respectfully.",
      "With 2.5 hours, you can comfortably walk Wat Mahathat, cross the shaded park lawn to Wat Ratchaburana, and make a quick photo stop at Wat Phra Si Sanphet.",
      "Ask your driver to pick up grilled river prawns (Goong Mae Nam) or roti sai mai cotton-candy crepes near the park exit before continuing your drive.",
    ],
    highlights: [
      "UNESCO World Heritage red-brick prangs and serene sandstone Buddha rows",
      "The world-famous banyan-tree Buddha head inside Wat Mahathat",
      "Cool AC wait and luggage security between temple walks",
    ],
    faq: [
      {
        q: "Can we visit two nearby temples inside the 2.5-hour stop?",
        a: "Yes. Wat Mahathat and Wat Ratchaburana sit directly across the street from each other (a 3-minute walk), so both fit comfortably in one stop.",
      },
    ],
    source: "curated",
  },
  {
    slug: "ancient-city-muang-boran",
    seedKeys: ["bkk-ancient-city", "ancient-city-muang-boran", "draft-ancient-city-pattaya"],
    name: "Ancient City (Muang Boran)",
    thaiName: "เมืองโบราณ สมุทรปราการ",
    province: "Samut Prakan",
    region: "Bangkok & East Coast Gateway",
    corridorGroup: "bangkok-pattaya",
    tagline: "Wander 120 scaled architectural replicas of Thailand's palaces and temples — 35 minutes from BKK.",
    description:
      "Shaped like the map of Thailand across 200 tranquil landscaped acres in Samut Prakan, the Ancient City (Muang Boran) is the world's largest outdoor museum. Sitting right between Suvarnabhumi Airport (BKK) and the highway south to Pattaya or west to Hua Hin, it is an extraordinary, crowd-free first or final stop in Thailand.",
    recommendedDurationLabel: "2h – 3h",
    durationMinutes: 150,
    extraStopFeeThb: 1200,
    openingHours: "Daily 09:00 – 19:00",
    bestTimeOfDay: "09:00 – 12:00 or 15:00 – 18:00 (golden reflections on Pavilion of the Enlightened)",
    ticketNote: "Entrance ticket (~฿700 adult) includes tram or bicycle; 4-seat golf carts rent on-site (~฿350/hour).",
    dressCode: "Comfortable sun-friendly clothing; shoulders covered when stepping inside royal pavilion halls.",
    heroImage: "/destinations/bangkok.webp",
    corridors: [
      {
        id: "bkk-pattaya-ac",
        label: "Suvarnabhumi Airport (BKK) → Pattaya",
        pickup: "Suvarnabhumi Airport (BKK)",
        dropoff: "Pattaya, Chonburi",
        typicalDrive: "2h",
        detourMinutes: 20,
      },
      {
        id: "bangkok-pattaya-ac",
        label: "Bangkok Hotel → Pattaya / Rayong",
        pickup: "Bangkok City Hotel",
        dropoff: "Pattaya, Chonburi",
        typicalDrive: "2h 15m",
        detourMinutes: 20,
      },
      {
        id: "pattaya-bkk-ac",
        label: "Pattaya → Suvarnabhumi Airport (BKK)",
        pickup: "Pattaya, Chonburi",
        dropoff: "Suvarnabhumi Airport (BKK)",
        typicalDrive: "2h",
        detourMinutes: 20,
      },
    ],
    insiderTips: [
      "Rent an electric golf cart at the main gate (bring your passport or driver's license) — the park is massive and a cart lets you cover the Pavilion of the Enlightened, Sumeru Mountain, and Sanphet Prasat Palace effortlessly in 2 hours.",
      "Ideal for evening international departures out of BKK: check out of Pattaya at noon, enjoy 2.5 peaceful hours at Muang Boran, and arrive at BKK Departures just 35 minutes later.",
      "Visit the lakeside floating market zone inside the park for shaded Thai iced coffee and lunch.",
    ],
    highlights: [
      "Over 120 handcrafted full-scale and scaled landmarks from every Thai kingdom",
      "Only 35 minutes from Suvarnabhumi Airport (BKK) — perfect before late-night flights",
      "Peaceful canals, lotus ponds, and electric golf-cart exploration for families",
    ],
    faq: [
      {
        q: "How far is Ancient City from Suvarnabhumi Airport (BKK)?",
        a: "Approximately 30–35 minutes by private car via Bang Na–Trat / Kanchanaphisek Ring Road, making it one of the easiest airport-day stops in Bangkok.",
      },
    ],
    source: "curated",
  },
  {
    slug: "nong-nooch-tropical-garden",
    seedKeys: ["pty-nong-nooch", "nong-nooch-tropical-garden"],
    name: "Nong Nooch Tropical Garden",
    thaiName: "สวนนงนุช พัทยา",
    province: "Chonburi (Sattahip)",
    region: "East Coast & Pattaya Corridor",
    corridorGroup: "bangkok-pattaya",
    tagline: "500 acres of botanical gardens, Dinosaur Valley sculptures, and Thai cultural shows.",
    description:
      "Recognized among the world's top ten botanical gardens, Nong Nooch sits just 20 minutes south of Jomtien along Sukhumvit Road toward Sattahip, U-Tapao Airport, Rayong, and Koh Chang piers. Families love its shaded skywalk through rare cycads and palms, life-sized Dinosaur Valley, French formal gardens, and air-conditioned Thai cultural theatre.",
    recommendedDurationLabel: "2h – 2.5h",
    durationMinutes: 135,
    extraStopFeeThb: 1000,
    openingHours: "Daily 08:00 – 18:00",
    bestTimeOfDay: "09:00 – 12:00 (shaded walkways & 10:30 cultural show)",
    ticketNote: "Garden entry (~฿600 adult) with optional sightseeing bus (~฿100) and cultural show add-on.",
    dressCode: "Breathable casual wear, sun protection, and comfortable sneakers.",
    heroImage: "/destinations/rayong.webp",
    corridors: [
      {
        id: "bkk-pattaya-nn",
        label: "Suvarnabhumi Airport (BKK) → South Pattaya / Sattahip",
        pickup: "Suvarnabhumi Airport (BKK)",
        dropoff: "Jomtien Beach, Pattaya",
        typicalDrive: "2h",
        detourMinutes: 15,
      },
      {
        id: "pattaya-koh-chang-nn",
        label: "Pattaya → Koh Chang Ferry Pier (Trat)",
        pickup: "Pattaya, Chonburi",
        dropoff: "Ao Thammachat Pier, Trat",
        typicalDrive: "3h 30m",
        detourMinutes: 10,
      },
      {
        id: "pattaya-rayong-nn",
        label: "Pattaya → Rayong / U-Tapao Airport (UTP)",
        pickup: "Pattaya, Chonburi",
        dropoff: "Rayong",
        typicalDrive: "1h 15m",
        detourMinutes: 8,
      },
    ],
    insiderTips: [
      "Take the covered elevated Skywalk straight to the French Garden and Dinosaur Valley — it keeps kids out of direct midday sun and offers panoramic views.",
      "If you want to watch the 45-minute Thai Classical Dance & Muay Thai showcase, check the 10:30, 13:30, or 15:30 showtimes when planning your departure.",
      "The hop-on sightseeing shuttle bus inside the park saves significant walking if traveling with toddlers or grandparents.",
    ],
    highlights: [
      "One of Asia's largest private collections of palms, orchids, and bonsai",
      "Life-sized Dinosaur Valley — a massive hit with traveling families",
      "Directly on the southern corridor linking Pattaya to Rayong and Trat piers",
    ],
    faq: [
      {
        q: "Is 2 hours enough for Nong Nooch Tropical Garden?",
        a: "Yes — 2 to 2.5 hours lets you ride the internal sightseeing bus across the French Garden, Skywalk, Cactus Garden, and Dinosaur Valley without rushing.",
      },
    ],
    source: "curated",
  },
  {
    slug: "big-buddha-phuket",
    seedKeys: ["hkt-big-buddha", "big-buddha-phuket"],
    name: "Wat Phra Yai & Big Buddha Phuket",
    thaiName: "พระพุทธมิ่งมงคลเอกนาคคีรี (พระใหญ่ภูเก็ต)",
    province: "Phuket (Nakkerd Hills)",
    region: "Andaman Coast · Phuket",
    corridorGroup: "phuket",
    tagline: "360-degree Andaman Sea views from Phuket's iconic 45-metre white marble hilltop statue.",
    description:
      "Crowning the 400-metre Nakkerd Hills between Chalong, Kata, and Karon, Phuket's white Burmese marble Big Buddha rewards travelers with sweeping views over Chalong Bay, Kata Beach, and Promthep Cape. Adding a hilltop stop during your Phuket Airport (HKT) transfer to southern beaches—or en route to the airport—lets you capture Phuket's signature panorama with zero extra taxi trips.",
    recommendedDurationLabel: "1h – 1.5h",
    durationMinutes: 75,
    extraStopFeeThb: 700,
    openingHours: "Daily 06:30 – 18:30 (check current hilltop terrace access status locally)",
    bestTimeOfDay: "08:30 – 10:30 (clearest visibility) or 16:30 – 18:00 (sunset glow)",
    ticketNote: "Free entrance (small voluntary temple donation appreciated). Check local terrace open hours with your driver.",
    dressCode: "Active Buddhist sanctuary — cover shoulders and knees (no swimwear or sheer beach cover-ups).",
    heroImage: "/destinations/phuket.webp",
    corridors: [
      {
        id: "hkt-kata-karon",
        label: "Phuket Airport (HKT) → Kata / Karon Beach",
        pickup: "Phuket International Airport (HKT)",
        dropoff: "Kata Beach, Phuket",
        typicalDrive: "1h 15m – 1h 30m",
        detourMinutes: 20,
      },
      {
        id: "hkt-rawai-naiharn",
        label: "Phuket Airport (HKT) → Rawai / Nai Harn",
        pickup: "Phuket International Airport (HKT)",
        dropoff: "Rawai, Phuket",
        typicalDrive: "1h 15m – 1h 30m",
        detourMinutes: 18,
      },
      {
        id: "patong-hkt",
        label: "Patong / Kata Hotel → Phuket Airport (HKT)",
        pickup: "Patong Beach, Phuket",
        dropoff: "Phuket International Airport (HKT)",
        typicalDrive: "1h 15m",
        detourMinutes: 25,
      },
    ],
    insiderTips: [
      "Morning arrivals (before 10:30) usually enjoy the clearest blue-water visibility across Chalong Bay and Koh Lone before afternoon clouds gather.",
      "Do not carry food bags or open snacks near the parking rim — wild macaques live along the hillside road and are bold around plastic bags.",
      "If any upper marble terrace zone has temporary maintenance restrictions, your driver can seamlessly include nearby Wat Chalong and Karon Viewpoint within the same stop window.",
    ],
    highlights: [
      "360-degree hilltop views over Kata, Karon, and Chalong Bay",
      "45-metre white Burmese marble Buddha statue and serene brass wind bells",
      "Convenient detour on HKT ↔ Kata, Karon, Chalong, or Rawai transfers",
    ],
    faq: [
      {
        q: "Can a sedan or minivan safely drive up the Nakkerd Hill road?",
        a: "Yes. Waydidi assigns local Phuket drivers experienced with the steep paved Nakkerd Hill climb in well-maintained sedans, SUVs, and VIP vans.",
      },
    ],
    source: "curated",
  },
  {
    slug: "khao-kheow-open-zoo",
    seedKeys: ["pty-khao-kheow-zoo", "khao-kheow-open-zoo"],
    name: "Khao Kheow Open Zoo",
    thaiName: "สวนสัตว์เปิดเขาเขียว",
    province: "Chonburi (Si Racha)",
    region: "East Coast & Pattaya Corridor",
    corridorGroup: "bangkok-pattaya",
    tagline: "Home of Moo Deng the pygmy hippo — lush open-range wildlife sanctuary off Motorway 7.",
    description:
      "Tucked against the forested foothills of Si Racha just 15 minutes off the Bangkok–Pattaya Motorway (Route 7), Khao Kheow Open Zoo spans 2,000 lush acres of open-air habitats for over 8,000 animals — including Thailand's beloved pygmy hippo Moo Deng, swimming elephants, lemur island, and hand-fed giraffes. It is the #1 family transfer stop between Bangkok/BKK and Pattaya.",
    recommendedDurationLabel: "2h – 3h",
    durationMinutes: 150,
    extraStopFeeThb: 1100,
    openingHours: "Daily 08:00 – 17:00",
    bestTimeOfDay: "08:30 – 11:00 (pygmy hippos & giraffes are most active during morning feeding)",
    ticketNote: "Foreign admission ~฿350 adult / ฿120 child. On-site electric golf carts rent for ~฿550/2 hours.",
    dressCode: "Light outdoor clothing, breathable shoes, and mosquito repellent.",
    heroImage: "/destinations/chonburi.webp",
    corridors: [
      {
        id: "bkk-pattaya-kkz",
        label: "Suvarnabhumi Airport (BKK) → Pattaya",
        pickup: "Suvarnabhumi Airport (BKK)",
        dropoff: "Pattaya, Chonburi",
        typicalDrive: "1h 45m – 2h",
        detourMinutes: 18,
      },
      {
        id: "bangkok-pattaya-kkz",
        label: "Bangkok City Hotel → Pattaya / Jomtien",
        pickup: "Bangkok City Hotel",
        dropoff: "Pattaya, Chonburi",
        typicalDrive: "2h",
        detourMinutes: 18,
      },
      {
        id: "bkk-koh-chang-kkz",
        label: "Bangkok → Koh Chang / Rayong",
        pickup: "Bangkok City Hotel",
        dropoff: "Rayong",
        typicalDrive: "2h 30m",
        detourMinutes: 20,
      },
    ],
    insiderTips: [
      "Head straight to the Hippopotamus zone between 08:30 and 10:00 — Moo Deng and the pygmy hippos are spritzed and fed in the morning before napping in the midday heat.",
      "Renting a 4-seat or 6-seat golf cart inside the zoo is the easiest way to navigate the hills between the Green Zone (hippos, giraffes, penguins) and the Pink Zone (swimming elephant show at 11:00 and 14:30).",
      "Weekday mornings have almost zero queues compared to Saturday/Sunday afternoons.",
    ],
    highlights: [
      "See Moo Deng and the pygmy hippo family during morning feeding",
      "Hand-feed giraffes, visit Lemur Island, and watch the underwater swimming elephant pool",
      "Only 15 minutes off Motorway 7 between Suvarnabhumi Airport and Pattaya",
    ],
    faq: [
      {
        q: "Can our Waydidi driver drive us around inside the zoo?",
        a: "Your Waydidi driver drops you right at the main ticketing plaza and waits with your luggage in the shaded lot; inside the park, renting a zoo golf cart or taking the open-air tram gives you the best close-up stops.",
      },
    ],
    source: "curated",
  },
];

function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "stop";
}

function safePublicImageUrl(url: string | null | undefined, fallback: string): string {
  if (!url) return fallback;
  const trimmed = url.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed)) return trimmed;
  return fallback;
}

function formatDurationRange(minutes: number): string {
  const clamped = Math.max(30, Math.min(480, Math.round(minutes)));
  const hours = clamped / 60;
  if (Number.isInteger(hours)) return `${hours}h`;
  return `${Math.round(hours * 10) / 10}h`;
}

function inferCorridorGroup(area: string | null | undefined): CorridorGroupId {
  const lowered = (area ?? "").toLowerCase();
  if (lowered.includes("phuket") || lowered.includes("krabi") || lowered.includes("andaman")) return "phuket";
  if (lowered.includes("ayutthaya") || lowered.includes("khao yai") || lowered.includes("north")) return "bangkok-ayutthaya";
  if (lowered.includes("hua hin") || lowered.includes("kanchanaburi") || lowered.includes("ratchaburi") || lowered.includes("samut songkhram")) return "bangkok-hua-hin";
  return "bangkok-pattaya";
}

/**
 * Pure merge helper combining the curated Thailand catalog with published D1 stop offers.
 * Live D1 pricing & durations override matching curated entries; brand-new published D1 stops append cleanly.
 */
export function mergePublishedD1Stops(
  curated: readonly PublicSightseeingStop[],
  publishedRows: readonly PublishedD1StopRow[],
): PublicSightseeingStop[] {
  const merged = curated.map((stop) => ({ ...stop }));
  const matchedIndices = new Map<string, number>();
  merged.forEach((stop, index) => {
    matchedIndices.set(stop.slug, index);
    for (const key of stop.seedKeys) matchedIndices.set(key.toLowerCase(), index);
  });

  for (const row of publishedRows) {
    if (!row.name || !row.name.trim()) continue;
    const candidateKeys = [
      row.slug?.toLowerCase(),
      row.seedKey?.toLowerCase(),
      row.id.toLowerCase(),
      slugifyName(row.name),
    ].filter((value): value is string => Boolean(value));

    let matchIndex: number | undefined;
    for (const key of candidateKeys) {
      if (matchedIndices.has(key)) {
        matchIndex = matchedIndices.get(key);
        break;
      }
    }

    const livePriceThb = Math.max(0, Math.round(row.priceMinor / 100));
    const liveDurationMin = Math.max(30, Math.min(480, Math.round(row.durationMinutes || 90)));

    if (matchIndex !== undefined) {
      const existing = merged[matchIndex];
      merged[matchIndex] = {
        ...existing,
        extraStopFeeThb: livePriceThb > 0 ? livePriceThb : existing.extraStopFeeThb,
        durationMinutes: liveDurationMin,
        recommendedDurationLabel: formatDurationRange(liveDurationMin),
        heroImage: safePublicImageUrl(row.photo, existing.heroImage),
        source: "d1_merged",
      };
      continue;
    }

    const slug = row.slug ? slugifyName(row.slug) : slugifyName(row.name);
    if (matchedIndices.has(slug)) continue;

    const group = inferCorridorGroup(row.area);
    const defaultCorridor: StopCorridor =
      group === "phuket"
        ? {
            id: `${slug}-hkt`,
            label: "Phuket Airport (HKT) → Beach Resort",
            pickup: "Phuket International Airport (HKT)",
            dropoff: "Patong Beach, Phuket",
            typicalDrive: "1h 15m",
            detourMinutes: 20,
          }
        : group === "bangkok-hua-hin"
          ? {
              id: `${slug}-hh`,
              label: "Bangkok → Hua Hin",
              pickup: "Bangkok City Hotel",
              dropoff: "Hua Hin, Prachuap Khiri Khan",
              typicalDrive: "3h",
              detourMinutes: 20,
            }
          : group === "bangkok-ayutthaya"
            ? {
                id: `${slug}-ayu`,
                label: "Bangkok → Ayutthaya",
                pickup: "Bangkok City Hotel",
                dropoff: "Ayutthaya",
                typicalDrive: "1h 30m",
                detourMinutes: 15,
              }
            : {
                id: `${slug}-pty`,
                label: "Suvarnabhumi Airport (BKK) → Pattaya",
                pickup: "Suvarnabhumi Airport (BKK)",
                dropoff: "Pattaya, Chonburi",
                typicalDrive: "2h",
                detourMinutes: 15,
              };

    matchedIndices.set(slug, merged.length);
    merged.push({
      slug,
      seedKeys: [row.id, ...(row.seedKey ? [row.seedKey] : [])],
      name: row.name.trim(),
      thaiName: row.area?.trim() || "Thailand",
      province: row.area?.trim() || "Thailand",
      region: row.area?.trim() || "Thailand Transfer Corridor",
      corridorGroup: group,
      tagline: `En-route private sightseeing stop (${formatDurationRange(liveDurationMin)}) with driver waiting.`,
      description:
        row.description?.trim() ||
        `Add a relaxed ${formatDurationRange(liveDurationMin)} private stop at ${row.name.trim()} along your Waydidi transfer corridor. Your driver parks nearby and keeps your luggage secure while you explore.`,
      recommendedDurationLabel: formatDurationRange(liveDurationMin),
      durationMinutes: liveDurationMin,
      extraStopFeeThb: livePriceThb || 800,
      openingHours: "Daily (confirm local hours with your driver)",
      bestTimeOfDay: "Morning or late afternoon for comfortable temperatures",
      ticketNote: "Entrance fees (if any) are paid directly on-site; stop fee covers private vehicle & driver wait.",
      dressCode: null,
      heroImage: safePublicImageUrl(row.photo, "/destinations/bangkok.webp"),
      corridors: [defaultCorridor],
      insiderTips: [
        "Keep your luggage locked inside your private Waydidi car so you can walk light.",
        "Confirm your return meeting spot with your driver on WhatsApp before stepping out.",
      ],
      highlights: [
        "Fixed extra stop fee with zero meter surprises",
        "Private vehicle and driver wait on-site with your luggage",
      ],
      faq: [
        {
          q: "Is the stop fee per person or per vehicle?",
          a: "The extra stop fee is a single fixed rate per vehicle for your entire private group.",
        },
      ],
      source: "d1_live",
    });
  }

  return merged;
}

async function queryPublishedD1Stops(db: SecurityDatabase): Promise<PublishedD1StopRow[]> {
  const rows: PublishedD1StopRow[] = [];

  try {
    const res = await db
      .prepare(
        `SELECT o.id, a.seed_key AS seedKey, COALESCE(NULLIF(a.customer_name, ''), a.name) AS name,
                a.description, a.area, a.cover_image AS photo, o.price_minor AS priceMinor,
                o.duration_minutes AS durationMinutes
         FROM route_stop_offers o
         JOIN attractions a ON a.id = o.attraction_id
         WHERE o.active = 1 AND a.status = 'active'
         ORDER BY o.sort ASC, o.id ASC`,
      )
      .all<PublishedD1StopRow>();
    if (Array.isArray(res.results)) rows.push(...res.results);
  } catch {
    // Table may not exist in lightweight local preview — gracefully skip.
  }

  try {
    const res = await db
      .prepare(
        `SELECT id, slug, name, description, area, cover_image AS photo,
                price_minor AS priceMinor, duration_minutes AS durationMinutes
         FROM route_stops
         WHERE published = 1 OR active = 1
         ORDER BY sort_order ASC, id ASC`,
      )
      .all<PublishedD1StopRow>();
    if (Array.isArray(res.results)) rows.push(...res.results);
  } catch {
    // Optional route_stops table may not exist; route_stop_offers is primary in this schema.
  }

  return rows;
}

/** Loads all public sightseeing stops, merging live published D1 route stops if available. */
export async function loadPublicSightseeingStops(explicitDb?: SecurityDatabase | null): Promise<PublicSightseeingStop[]> {
  let db = explicitDb ?? null;
  if (!db) {
    try {
      const mod = await import("cloudflare:workers");
      db = (mod.env?.DB as SecurityDatabase | undefined) ?? null;
    } catch {
      db = null;
    }
  }
  if (!db) return [...CURATED_SIGHTSEEING_STOPS];
  const d1Rows = await queryPublishedD1Stops(db);
  return mergePublishedD1Stops(CURATED_SIGHTSEEING_STOPS, d1Rows);
}

/** Looks up a single sightseeing stop by URL slug (curated + merged D1). */
export async function getPublicSightseeingStopBySlug(
  slug: string,
  explicitDb?: SecurityDatabase | null,
): Promise<PublicSightseeingStop | null> {
  const normalized = slug.trim().toLowerCase();
  if (!normalized || !/^[a-z0-9-]{2,80}$/.test(normalized)) return null;
  const all = await loadPublicSightseeingStops(explicitDb);
  return all.find((stop) => stop.slug === normalized) ?? null;
}

/** Builds a pre-filled homepage transfer search URL for booking a transfer with this sightseeing stop. */
export function buildStopBookingHref(stop: PublicSightseeingStop, corridor?: StopCorridor): string {
  const target = corridor ?? stop.corridors[0];
  const params = new URLSearchParams();
  params.set("rebook", "again");
  if (target) {
    params.set("pickup", target.pickup);
    params.set("dropoff", target.dropoff);
  }
  params.set("stop", stop.slug);
  return `/?${params.toString()}#booking-search`;
}
