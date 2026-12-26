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
    summary: "Railway and canal markets along Highway 35 toward Hua Hin and Kanchanaburi.",
  },
  {
    id: "bangkok-pattaya",
    label: "Bangkok ↔ Pattaya & East Coast",
    summary: "Open-air museums, gardens and a zoo just off Motorway 7.",
  },
  {
    id: "bangkok-ayutthaya",
    label: "Bangkok ↔ Ayutthaya & North",
    summary: "UNESCO-listed temple ruins north of BKK and DMK.",
  },
  {
    id: "phuket",
    label: "Phuket Airport ↔ Beaches",
    summary: "Hilltop viewpoints on the way from HKT to Kata, Karon or Rawai.",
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
    tagline: "Vendors pull back their awnings as the train rolls through the market.",
    description:
      "Talad Rom Hub (the Umbrella Pulldown Market) sits on the Mae Klong rail line just off Highway 35, between Bangkok and Hua Hin. Eight times a day a bell rings, stallholders fold their canopies and slide seafood baskets back, the train passes through the narrow aisle, and trading starts again within minutes.",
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
      "Time your Bangkok pickup to arrive 25 minutes before a train: scheduled passings are about 08:30, 11:10, 14:30 and 17:40 (departures about 06:20, 09:00, 11:30 and 15:30).",
      "Stand behind the painted line near the station end for a clear view without blocking shoppers or vendors.",
      "Pair Maeklong with Damnoen Saduak Floating Market (about 20 minutes apart) on a Bangkok to Hua Hin ride if you leave Bangkok before 07:30.",
    ],
    highlights: [
      "Front-row view of the awnings folding back as the train passes",
      "Local seafood, tropical fruit and Samut Songkhram palm-sugar sweets",
      "Your luggage stays locked in the car while your driver waits nearby",
    ],
    faq: [
      {
        q: "Does the Maeklong train run every day?",
        a: "Yes. The State Railway of Thailand runs four arrivals and four departures a day, and delays of 5 to 15 minutes are normal. Arriving 20 to 30 minutes early means you will not miss it.",
      },
      {
        q: "Is my luggage safe while I walk the market?",
        a: "Yes. Your Waydidi driver parks nearby and stays with the vehicle and your suitcases for the whole stop.",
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
    tagline: "Boat noodles, mango sticky rice and pomelo sold from wooden boats.",
    description:
      "Damnoen Saduak lies along a 32-kilometre canal dug in 1866 and is Thailand's best-known floating market. As a stop on a private ride from Bangkok to Hua Hin or Kanchanaburi, you leave the highway, take a paddle or motor boat from the main canal pier, and continue to your hotel without going back to Bangkok.",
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
      "Reach the canal before 09:30, when it is cooler and boat traffic under the main bridge moves freely.",
      "Ask your driver for the central market bridge pier rather than roadside commission piers about 2 km outside the market.",
      "Bring small notes (20 and 100 THB) for noodle bowls, coconut pancakes (khanom krok) and fresh pomelo.",
    ],
    highlights: [
      "Paddle or longtail boat ride past wooden stilt houses",
      "Boat noodles and mango sticky rice cooked on the boats",
      "No backtracking: continue south to Hua Hin or west to the River Kwai",
    ],
    faq: [
      {
        q: "Are boat rides included in the stop fee?",
        a: "No. The 900 THB stop fee covers the detour and up to 2 hours of driver waiting. You pay the boat operator at the pier, so you can choose a paddle or motor boat.",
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
    tagline: "A 105-metre hand-carved teak temple-museum above the Gulf of Thailand.",
    description:
      "The Sanctuary of Truth stands on Rachavate Cape in Naklua and is built almost entirely of carved wood, joined with traditional mortise-and-tenon joints rather than structural metal nails. It sits on the northern approach to Pattaya off Motorway 7, so it fits before an afternoon hotel check-in or on the way back to Suvarnabhumi.",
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
      "English tours leave on the half-hour and explain the Thai, Khmer, Chinese and Indian carvings; allow about 45 minutes.",
      "It fills the gap between an 11:00 Bangkok check-out and a 15:00 Pattaya check-in.",
      "Walk down to the wooden seaside viewpoint behind the sanctuary for photos before returning to the car.",
    ],
    highlights: [
      "105-metre carved teak halls, with carvers still working on site",
      "Guided tour included with the entrance ticket",
      "On the Naklua headland in North Pattaya, a short detour off Motorway 7",
    ],
    faq: [
      {
        q: "Can we visit before hotel check-in with all our suitcases?",
        a: "Yes, it is a common reason to book this stop. Your suitcases stay locked in your Waydidi car or minivan with your driver in the parking area.",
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
    tagline: "UNESCO temple ruins and the Buddha head held in banyan tree roots.",
    description:
      "Ayutthaya was the capital of Siam from the 14th to the 18th century, and its Historical Park sits about an hour north of Don Mueang Airport (DMK) and about 90 minutes from central Bangkok. A stop at Wat Mahathat and nearby Wat Phra Si Sanphet turns a transfer north toward Khao Yai, Lopburi or Kanchanaburi into a half-day among the ruins.",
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
      "When photographing the Buddha head in the banyan roots at Wat Mahathat, crouch or kneel so your head stays lower than the statue; attendants ask visitors to do this.",
      "With 2.5 hours you can walk Wat Mahathat, cross the park lawn to Wat Ratchaburana and make a photo stop at Wat Phra Si Sanphet.",
      "Ask your driver about grilled river prawns (goong mae nam) or roti sai mai near the park exit before you continue.",
    ],
    highlights: [
      "UNESCO World Heritage red-brick prangs and rows of sandstone Buddhas",
      "The Buddha head in the banyan tree roots at Wat Mahathat",
      "Air-conditioned car and locked luggage between temple walks",
    ],
    faq: [
      {
        q: "Can we visit two temples within the 2.5-hour stop?",
        a: "Yes. Wat Mahathat and Wat Ratchaburana face each other across the street (about a 3-minute walk), so both fit in one stop.",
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
    tagline: "120 scaled replicas of Thai palaces and temples, 35 minutes from BKK.",
    description:
      "The Ancient City (Muang Boran) in Samut Prakan is a large open-air museum laid out in the shape of Thailand, with more than 120 full-size and scaled replicas of temples, palaces and historic buildings. It sits between Suvarnabhumi Airport and the roads to Pattaya and Hua Hin, which makes it an easy first or last stop of a trip.",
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
      "Rent an electric golf cart at the main gate (bring a passport or driving licence); the park is large and a cart covers the Sanphet Prasat Palace, Sumeru Mountain and the Pavilion of the Enlightened in about 2 hours.",
      "For an evening flight from BKK, check out of Pattaya at noon, spend 2.5 hours here, and reach BKK departures about 35 minutes later.",
      "The lakeside market zone inside the park has shaded spots for Thai iced coffee and lunch.",
    ],
    highlights: [
      "More than 120 replicas of landmarks from every Thai kingdom",
      "About 35 minutes from Suvarnabhumi Airport, useful before a late flight",
      "Canals, lotus ponds and golf-cart routes that suit families",
    ],
    faq: [
      {
        q: "How far is the Ancient City from Suvarnabhumi Airport (BKK)?",
        a: "About 30 to 35 minutes by car via Bang Na–Trat Road or the outer ring road.",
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
    tagline: "Botanical gardens, Dinosaur Valley and Thai cultural shows near Jomtien.",
    description:
      "Nong Nooch Tropical Garden lies about 20 minutes south of Jomtien on Sukhumvit Road, toward Sattahip, U-Tapao Airport, Rayong and the Koh Chang piers. Families come for the covered skywalk through palms and cycads, the life-size Dinosaur Valley, the French-style gardens and the indoor Thai cultural show.",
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
      "Take the covered Skywalk to the French Garden and Dinosaur Valley; it keeps children out of the midday sun and gives wide views over the gardens.",
      "For the 45-minute Thai dance and Muay Thai show, check the 10:30, 13:30 and 15:30 times when you plan your departure.",
      "The hop-on sightseeing bus inside the park saves a lot of walking with toddlers or grandparents.",
    ],
    highlights: [
      "Large collections of palms, orchids and bonsai",
      "Life-size Dinosaur Valley, popular with children",
      "On the southern road from Pattaya to Rayong and the Trat piers",
    ],
    faq: [
      {
        q: "Is 2 hours enough for Nong Nooch?",
        a: "Yes. Two to 2.5 hours lets you ride the park bus to the French Garden, the Skywalk, the Cactus Garden and Dinosaur Valley without rushing.",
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
    tagline: "Andaman Sea views from Phuket's 45-metre white marble hilltop Buddha.",
    description:
      "Phuket's Big Buddha sits on the Nakkerd Hills, about 400 metres up between Chalong, Kata and Karon, with views over Chalong Bay, Kata Beach and towards Promthep Cape. A stop on your ride between Phuket Airport (HKT) and the southern beaches gives you the view without a separate taxi trip.",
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
      "Before 10:30 you usually get the clearest views across Chalong Bay and Koh Lone, before afternoon clouds build.",
      "Do not carry food bags or open snacks near the car park; macaques live along the hill road and grab plastic bags.",
      "If an upper terrace is closed for maintenance, your driver can include nearby Wat Chalong and Karon Viewpoint within the same stop time.",
    ],
    highlights: [
      "Views over Kata, Karon and Chalong Bay from the hilltop",
      "45-metre white Burmese marble Buddha and brass wind bells",
      "A short detour on HKT rides to Kata, Karon, Chalong or Rawai",
    ],
    faq: [
      {
        q: "Can a sedan or minivan drive up the Nakkerd Hill road?",
        a: "Yes. Waydidi uses local Phuket drivers who know the steep paved road, in sedans, SUVs and minivans.",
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
    tagline: "Home of Moo Deng the pygmy hippo, 15 minutes off Motorway 7.",
    description:
      "Khao Kheow Open Zoo covers forested foothills near Si Racha, about 15 minutes off the Bangkok to Pattaya motorway (Route 7). Its open habitats hold thousands of animals, including the pygmy hippo Moo Deng, elephants, a lemur island and giraffes you can feed. It is a popular family stop between Bangkok or BKK and Pattaya.",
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
      "Go to the hippo zone between 08:30 and 10:00; the pygmy hippos are fed in the morning and rest in the midday heat.",
      "A 4- or 6-seat golf cart is the easiest way between the Green Zone (hippos, giraffes, penguins) and the Pink Zone (elephant show at 11:00 and 14:30).",
      "Weekday mornings have far shorter queues than Saturday and Sunday afternoons.",
    ],
    highlights: [
      "See Moo Deng and the pygmy hippos at morning feeding",
      "Feed giraffes, visit Lemur Island and watch the elephants swim",
      "About 15 minutes off Motorway 7 between Suvarnabhumi and Pattaya",
    ],
    faq: [
      {
        q: "Can our driver take us around inside the zoo?",
        a: "Your driver drops you at the main ticket plaza and waits with your luggage in the car park. Inside, rent a zoo golf cart or take the open-air tram for the closest views.",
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
