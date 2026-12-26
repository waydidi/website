import { VEHICLES, type VehicleId } from "@/lib/vehicles";
import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

export interface FleetClassSpec {
  id: VehicleId;
  title: string;
  tier: string;
  models: string;
  image: string;
  passengers: number;
  largeSuitcases28: number;
  carryOns: number;
  strollers: number;
  golfBags: number;
  startingFareThb: number;
  tagline: string;
  highlights: readonly string[];
  bestForRoutes: readonly string[];
  categories: readonly ("couple" | "family" | "business" | "golf" | "group" | "vip")[];
  bookHref: string;
}

export const FLEET_CLASSES: readonly FleetClassSpec[] = [
  {
    id: "economy_sedan",
    title: "Economy Sedan",
    tier: "Smart Value",
    models: "Toyota Corolla Altis, Honda Civic or similar",
    image: "/vehicle-economy-sedan.webp",
    passengers: VEHICLES.economy_sedan.passengers,
    largeSuitcases28: VEHICLES.economy_sedan.bags,
    carryOns: 2,
    strollers: 1,
    golfBags: 0,
    startingFareThb: VEHICLES.economy_sedan.total,
    tagline: "Air-conditioned private sedan for solo travelers and couples with up to 2 large suitcases.",
    highlights: [
      "Private door-to-door ride at a fixed THB fare",
      "Clean cabin with chilled A/C and phone charging",
      "Fits 2× 28\" checked suitcases plus 2 cabin bags",
    ],
    bestForRoutes: ["BKK → Bangkok Sukhumvit", "DMK → Silom / Riverside", "CNX → Old City"],
    categories: ["couple"],
    bookHref: "/?vehicle=economy_sedan",
  },
  {
    id: "comfort_sedan",
    title: "Comfort Sedan",
    tier: "Executive Midsize",
    models: "Toyota Camry, Honda Accord or similar",
    image: "/vehicle-comfort-sedan.webp",
    passengers: VEHICLES.comfort_sedan.passengers,
    largeSuitcases28: VEHICLES.comfort_sedan.bags,
    carryOns: 2,
    strollers: 1,
    golfBags: 1,
    startingFareThb: VEHICLES.comfort_sedan.total,
    tagline: "Longer wheelbase legroom and quieter suspension for 2–3 hour highway journeys.",
    highlights: [
      "Generous rear legroom and quiet cabin insulation",
      "Deep trunk fits 2× 28\" suitcases or 1 golf travel bag",
      "Ideal for Pattaya, Ayutthaya, and Hua Hin runs",
    ],
    bestForRoutes: ["BKK → Pattaya", "Bangkok → Ayutthaya", "BKK → Hua Hin"],
    categories: ["couple", "business"],
    bookHref: "/?vehicle=comfort_sedan",
  },
  {
    id: "comfort_bmw",
    title: "Comfort BMW",
    tier: "Business Class",
    models: "BMW 3 Series, Mercedes-Benz C-Class or similar",
    image: "/vehicle-comfort-bmw.webp",
    passengers: VEHICLES.comfort_bmw.passengers,
    largeSuitcases28: VEHICLES.comfort_bmw.bags,
    carryOns: 2,
    strollers: 1,
    golfBags: 1,
    startingFareThb: VEHICLES.comfort_bmw.total,
    tagline: "BMW 3 Series or similar for business trips and hotel arrivals, for up to 2 passengers.",
    highlights: [
      "Leather interior and a quiet cabin for longer highway runs",
      "Meet & Greet at arrivals with your name sign",
      "A-to-B transfers only (not offered for hourly bookings)",
    ],
    bestForRoutes: ["BKK → Mandarin Oriental / Capella", "Hourly Executive Chauffeur", "Sathorn Business District"],
    categories: ["couple", "business", "vip"],
    bookHref: "/?vehicle=comfort_bmw",
  },
  {
    id: "comfort_suv",
    title: "Comfort SUV",
    tier: "Family & Adventure",
    models: "Toyota Fortuner, Mitsubishi Pajero Sport or similar",
    image: "/vehicle-comfort-suv.webp",
    passengers: VEHICLES.comfort_suv.passengers,
    largeSuitcases28: VEHICLES.comfort_suv.bags,
    carryOns: 4,
    strollers: 2,
    golfBags: 2,
    startingFareThb: VEHICLES.comfort_suv.total,
    tagline: "High-clearance 7-seat body configured for 4 travelers with full luggage, strollers, or 2 golf bags.",
    highlights: [
      "Fold-flat 3rd row creates a deep family luggage bay",
      "Child seats available at 300 THB each",
      "High ground clearance for Phuket hills, Krabi and Khao Yai roads",
    ],
    bestForRoutes: ["HKT → Patong / Khao Lak", "BKK → Hua Hin", "KBV → Ao Nang / Koh Lanta"],
    categories: ["family", "golf"],
    bookHref: "/?vehicle=comfort_suv",
  },
  {
    id: "premium_minivan",
    title: "Premium Minivan (Toyota Commuter)",
    tier: "Group & Gear Workhorse",
    models: "Toyota Commuter VIP High-Roof (10-Seater)",
    image: "/vehicle-premium-minivan.webp",
    passengers: VEHICLES.premium_minivan.passengers,
    largeSuitcases28: VEHICLES.premium_minivan.bags,
    carryOns: 8,
    strollers: 3,
    golfBags: 6,
    startingFareThb: VEHICLES.premium_minivan.total,
    tagline: "High-roof Toyota Commuter for up to 10 passengers and 8 large suitcases, with reclining seats.",
    highlights: [
      "Seats up to 10 guests with 8× 28\" suitcases & carry-ons",
      "High roof lets passengers step in upright comfortably",
      "First choice for foursome golf groups & cruise excursions",
    ],
    bestForRoutes: ["Laem Chabang Cruise Port", "Golf Foursomes (4–8 pax)", "BKK → Koh Chang / Koh Kood Piers"],
    categories: ["family", "group", "golf"],
    bookHref: "/?vehicle=premium_minivan",
  },
  {
    id: "luxury_minivan",
    title: "Luxury Minivan (Toyota Alphard)",
    tier: "Executive VIP",
    models: "Toyota Alphard Executive Lounge or similar",
    image: "/vehicle-luxury-minivan.webp",
    passengers: VEHICLES.luxury_minivan.passengers,
    largeSuitcases28: VEHICLES.luxury_minivan.bags,
    carryOns: 4,
    strollers: 2,
    golfBags: 3,
    startingFareThb: VEHICLES.luxury_minivan.total,
    tagline: "Toyota Alphard with reclining captain chairs and sliding doors, for up to 4 passengers and 4 large bags.",
    highlights: [
      "Power-reclining leather captain chairs with leg rests",
      "Privacy glass, ambient cabin lighting & USB power",
      "Fits 4 VIP guests with 4× 28\" bags or 3 golf bags",
    ],
    bestForRoutes: ["BKK VIP Fast-Track Arrivals", "Bangkok → Hua Hin / Pattaya VIP", "Laem Chabang Luxury Shore Trips"],
    categories: ["family", "business", "vip", "golf"],
    bookHref: "/?vehicle=luxury_minivan",
  },
] as const;

export const FLEET_FAQ: readonly { q: string; a: string }[] = [
  {
    q: "How does Waydidi measure suitcase capacity for each vehicle class?",
    a: "Every capacity rating in our matrix is based on full-size 28-inch (70–75 cm) checked suitcases—not tiny cabin rollers—so your luggage fits cleanly inside the closed trunk or rear cargo bay with zero bags on passenger laps.",
  },
  {
    q: "Should 4 travelers with 4 large suitcases book a Comfort SUV or Toyota Commuter?",
    a: "A Comfort SUV (Toyota Fortuner) fits 4 passengers with 4 large 28\" suitcases when the 3rd row is folded flat. If you also carry strollers, golf bags or extra boxes, a Toyota Commuter (10 passengers, 8 large suitcases) gives you spare room.",
  },
  {
    q: "Are child seats and booster seats available across the fleet?",
    a: "Yes. Infant seats and toddler boosters can be added during booking for 300 THB each on sedan, Comfort SUV, Toyota Commuter and Toyota Alphard bookings. Each child seat uses one passenger seat.",
  },
  {
    q: "What is the difference between the Toyota Commuter and Toyota Alphard?",
    a: "The Toyota Commuter is a 10-seat high-roof van for larger families, cruise groups and golf groups (up to 8 large suitcases or 6 golf bags). The Toyota Alphard is a 4-passenger executive minivan with reclining captain chairs, for up to 4 large suitcases or 3 golf bags. Pick the Commuter for space and the Alphard for comfort.",
  },
];

export interface TransportComparisonRow {
  mode: string;
  typicalCost: string;
  waitTime: string;
  luggageNote: string;
  verdict: string;
  highlight?: boolean;
}

export interface AirportPopularRoute {
  destination: string;
  duration: string;
  distance: string;
  idealFor: string;
  href: string;
}

export interface AirportGuideSpec {
  slug: "bkk" | "dmk" | "hkt" | "cnx" | "kbv" | "usm" | "utp";
  iata: "BKK" | "DMK" | "HKT" | "CNX" | "KBV" | "USM" | "UTP";
  name: string;
  thaiName: string;
  city: string;
  region: string;
  image: string;
  terminalSummary: string;
  meetingGateBadge: string;
  meetingGateDetail: string;
  meetingSteps: readonly string[];
  flightDelayPolicy: string;
  startingFareNote: string;
  comparisonIntro: string;
  comparisonRows: readonly TransportComparisonRow[];
  popularRoutes: readonly AirportPopularRoute[];
  faq: readonly { q: string; a: string }[];
  bookHref: string;
}

export const AIRPORT_GUIDES: readonly AirportGuideSpec[] = [
  {
    slug: "bkk",
    iata: "BKK",
    name: "Suvarnabhumi Airport",
    thaiName: "ท่าอากาศยานสุวรรณภูมิ",
    city: "Bangkok",
    region: "Central Thailand & Eastern Seaboard",
    image: "/destinations/bangkok.webp",
    terminalSummary: "Thailand's primary international gateway — single main terminal with Level 2 Arrivals Hall.",
    meetingGateBadge: "Level 2 · Gate 3 (Inside Arrivals)",
    meetingGateDetail:
      "After clearing immigration and customs on Level 2, turn right inside the air-conditioned Arrivals Hall and walk to Gate 3 (between Gate 3 and Gate 4 near the ATTA desk). Your Waydidi driver holds your printed name sign right at the rail.",
    meetingSteps: [
      "Clear immigration & collect checked bags on Level 2",
      "Exit Customs (Channels B or C) into the Arrivals Hall",
      "Stay on Level 2 — do not go down to the Level 1 taxi rank",
      "Meet your Waydidi driver holding your name sign at Gate 3",
    ],
    flightDelayPolicy: `${AIRPORT_FREE_WAIT_MINUTES} minutes free waiting calculated from your flight's actual touchdown time. We monitor live flight feeds automatically for early arrivals and late-night delays.`,
    startingFareNote: "Fixed fares from ฿700 to central Bangkok · ฿1,200 to Pattaya with tolls included",
    comparisonIntro:
      "Suvarnabhumi offers multiple onward options. Here is how they compare honestly on total cost, waiting time, and luggage space:",
    comparisonRows: [
      {
        mode: "Public Metered Taxi (Level 1)",
        typicalCost: "฿400–฿650 + ฿50 surcharge + tolls",
        waitTime: "15–45 min queue at peak arrivals",
        luggageNote: "LPG tank in trunk often limits space to 1–2 medium bags",
        verdict: "Cheapest for 1–2 light travelers; unpredictable queue & car size.",
      },
      {
        mode: "Grab / Bolt Ride-Hailing",
        typicalCost: "฿550–฿1,100 (surge pricing applies)",
        waitTime: "10–25 min walk to Level 1 pickup zone",
        luggageNote: "Must specify GrabSUV/XL; cancellations common at 2 AM",
        verdict: "Convenient app booking, but outdoor wait & peak surge pricing.",
      },
      {
        mode: "Airport Rail Link (Basement B1)",
        typicalCost: "฿45 per person to Phaya Thai",
        waitTime: "10–15 min train interval (05:30–00:00)",
        luggageNote: "No luggage racks; crowded during rush hour + BTS/taxi transfer",
        verdict: "Fast solo budget option into Phaya Thai; tiring with big suitcases.",
      },
      {
        mode: "Waydidi Private Transfer",
        typicalCost: "From ฿700 to central Bangkok · from ฿1,200 to Pattaya (motorway tolls included)",
        waitTime: "No queue · 60 min free waiting from actual landing",
        luggageNote: "Sedan, SUV, Toyota Commuter (10 seats) or Alphard matched to your bags",
        verdict: "Best for families, late arrivals and Pattaya or Hua Hin trips.",
        highlight: true,
      },
    ],
    popularRoutes: [
      { destination: "Bangkok City (Sukhumvit / Silom / Riverside)", duration: "40–65 min", distance: "32 km", idealFor: "Direct hotel drop-off via expressway", href: "/destinations/bangkok" },
      { destination: "Pattaya & Jomtien", duration: "1h 45m", distance: "122 km", idealFor: "Direct motorway transfer, zero Bangkok detour", href: "/destinations/pattaya" },
      { destination: "Hua Hin & Cha-Am", duration: "2h 55m", distance: "215 km", idealFor: "Comfortable SUV or Alphard coastal ride", href: "/destinations/hua-hin" },
      { destination: "Ayutthaya", duration: "1h 25m", distance: "90 km", idealFor: "Direct heritage transfer or stopover", href: "/destinations/ayutthaya" },
    ],
    faq: [
      {
        q: "Where exactly do I meet my Waydidi driver at Suvarnabhumi (BKK)?",
        a: "Inside the Level 2 Arrivals Hall at Gate 3 (between Gate 3 and Gate 4, near the ATTA desk). Stay on Level 2 after customs; your driver meets you indoors with a name sign.",
      },
      {
        q: "Are tolls included in the BKK transfer price?",
        a: "It depends on the route. BKK to Pattaya fares include motorway tolls. On BKK to central Bangkok transfers, expressway tolls are not part of the fixed fare: they are paid at cost for the tollgates your driver actually uses, and your quote lists them under Excluded.",
      },
      {
        q: "How much is a private transfer from BKK to central Bangkok?",
        a: "From ฿700 in an Economy Sedan to hotels east of the Chao Phraya river (Sukhumvit, Silom, Siam, Riverside) and from ฿800 to the Thonburi side, per car.",
      },
      {
        q: "What if immigration at BKK takes more than 60 minutes?",
        a: "Message Waydidi on WhatsApp as soon as you land or while you are in the queue. We keep your driver informed and do not leave without coordinating with you first.",
      },
    ],
    bookHref: "/airport-transfer",
  },
  {
    slug: "dmk",
    iata: "DMK",
    name: "Don Mueang International Airport",
    thaiName: "ท่าอากาศยานดอนเมือง",
    city: "Bangkok",
    region: "Northern Bangkok & Low-Cost Carrier Hub",
    image: "/destinations/bangkok.webp",
    terminalSummary: "Two connected terminals: Terminal 1 (International) and Terminal 2 (Domestic).",
    meetingGateBadge: "T1 Gate 5 (Intl) · T2 Gate 11 (Domestic)",
    meetingGateDetail:
      "International arrivals exit Terminal 1 Level 1 Customs and walk straight to Gate 5. Domestic arrivals exit Terminal 2 Level 1 Baggage Claim and meet at Gate 11 inside the terminal.",
    meetingSteps: [
      "Check whether your flight arrives in Terminal 1 (Intl) or Terminal 2 (Domestic)",
      "Collect luggage and exit into Level 1 Arrivals Hall",
      "Walk indoors to Gate 5 (Terminal 1) or Gate 11 (Terminal 2)",
      "Spot your Waydidi name sign and head directly to the curb",
    ],
    flightDelayPolicy: `${AIRPORT_FREE_WAIT_MINUTES} minutes complimentary waiting from actual landing time at both Terminal 1 and Terminal 2, including late-night AirAsia, Nok Air, and Thai Lion Air arrivals.`,
    startingFareNote: "Fixed fares from ฿700 to central Bangkok · ฿1,400 to Pattaya with tolls included",
    comparisonIntro:
      "Don Mueang sits north of central Bangkok along Vibhavadi Rangsit Road, where traffic and terminal queues swing sharply by hour:",
    comparisonRows: [
      {
        mode: "Public Metered Taxi (T1 Gate 8 / T2)",
        typicalCost: "฿320–฿500 + ฿50 surcharge + Don Mueang Tollway",
        waitTime: "20–40 min queue during regional flight banks",
        luggageNote: "Compact sedans struggle with 3+ bags; cash required for tolls",
        verdict: "Budget option if traveling solo with light carry-on.",
      },
      {
        mode: "Grab / Bolt Pickup Zone",
        typicalCost: "฿480–฿900 (heavy rush-hour surge)",
        waitTime: "10–20 min wait at crowded curbside bay",
        luggageNote: "Outdoor humid curbside wait; luggage fit not guaranteed",
        verdict: "Good app alternative for short city hops off-peak.",
      },
      {
        mode: "SRT Dark Red Line Train",
        typicalCost: "฿33 to Krung Thep Aphiwat + MRT transfer",
        waitTime: "15–20 min headway + 10 min skywalk",
        luggageNote: "Requires transferring to MRT/BTS to reach Sukhumvit or Silom",
        verdict: "Avoids highway traffic for light backpackers heading to Bang Sue.",
      },
      {
        mode: "Waydidi Private Transfer",
        typicalCost: "From ฿700 to central Bangkok · from ฿1,400 to Pattaya (motorway tolls included)",
        waitTime: "No queue · indoor gate Meet & Greet · 60 min free waiting",
        luggageNote: "Pre-confirmed Sedan, SUV or Toyota Commuter with luggage help",
        verdict: "Fastest door-to-door ride into Bangkok, to BKK airport or to Ayutthaya.",
        highlight: true,
      },
    ],
    popularRoutes: [
      { destination: "Central Bangkok (Sukhumvit / Siam / Khaosan)", duration: "35–55 min", distance: "25 km", idealFor: "Direct tollway ride (tolls paid at cost)", href: "/destinations/bangkok" },
      { destination: "Suvarnabhumi Airport (BKK) Connection", duration: "45–70 min", distance: "45 km", idealFor: "Reliable inter-airport luggage transfer", href: "/airport-transfer" },
      { destination: "Ayutthaya", duration: "55 min", distance: "58 km", idealFor: "Quickest airport to Thailand's ancient capital", href: "/destinations/ayutthaya" },
      { destination: "Pattaya & Chonburi", duration: "2h 05m", distance: "155 km", idealFor: "Direct door-to-resort ride", href: "/destinations/pattaya" },
    ],
    faq: [
      {
        q: "How do I know whether to meet at Gate 5 or Gate 11 at DMK?",
        a: "International flights land in Terminal 1 (meet at Gate 5, Level 1). Domestic Thailand flights land in Terminal 2 (meet at Gate 11, Level 1). Both meeting points are indoors.",
      },
      {
        q: "Is the Don Mueang Tollway included in my DMK transfer?",
        a: "Not on rides into central Bangkok: expressway and tollway fees there are paid at cost for the tollgates actually used, and your quote lists them under Excluded. DMK to Pattaya fares (from ฿1,400) include motorway tolls.",
      },
      {
        q: "How long should I leave for a DMK to BKK airport transfer?",
        a: "Allow at least 3.5 to 4 hours between flights. The drive takes 45–70 minutes depending on Bangkok traffic, plus baggage claim and the check-in cut-off at BKK.",
      },
    ],
    bookHref: "/airport-transfer",
  },
  {
    slug: "hkt",
    iata: "HKT",
    name: "Phuket International Airport",
    thaiName: "ท่าอากาศยานภูเก็ต",
    city: "Phuket",
    region: "Andaman Coast & Southern Thailand",
    image: "/destinations/phuket.webp",
    terminalSummary: "Separate International Terminal (Exit 3) and Domestic Terminal (Exit 1), 3 minutes apart on foot.",
    meetingGateBadge: "Intl Arrivals Exit 3 · Domestic Exit 1",
    meetingGateDetail:
      "At the International Terminal, exit Customs to the outdoor covered meeting veranda at Exit 3 (just right of the main doors). For Domestic flights, walk out Exit 1 to the driver name-sign row.",
    meetingSteps: [
      "Clear immigration & baggage claim in International or Domestic Terminal",
      "Walk past the indoor taxi and SIM counters without stopping for street touts",
      "Exit through Gate 3 (International) or Gate 1 (Domestic)",
      "Spot your Waydidi name sign at the covered pickup veranda",
    ],
    flightDelayPolicy: `${AIRPORT_FREE_WAIT_MINUTES} minutes free waiting from actual landing time—essential during peak European and Australian wide-body arrival waves at HKT.`,
    startingFareNote: "Fixed fares from ฿800 to Phuket beaches · ฿2,000 to Khao Lak",
    comparisonIntro:
      "Phuket airport sits in the far north of the island (40–75 minutes from Patong, Kata, and Karon), making transfer choice critical:",
    comparisonRows: [
      {
        mode: "Phuket Airport Metered / Counter Taxi",
        typicalCost: "฿800–฿1,200+ (plus ฿100 airport fee)",
        waitTime: "15–35 min queue during afternoon waves",
        luggageNote: "Standard compact cars; steep surcharges for SUVs or late night",
        verdict: "Widely available but expensive per km and inconsistent vehicle quality.",
      },
      {
        mode: "Grab / InDrive at HKT",
        typicalCost: "฿750–฿1,350 (high seasonal surge)",
        waitTime: "10–25 min walk to designated Grab pickup point",
        luggageNote: "Drivers may decline hill routes (Patong/Kata) with heavy bags",
        verdict: "Works for solo travelers; unpredictable in rainy season or high season.",
      },
      {
        mode: "Phuket Smart Bus",
        typicalCost: "฿100 flat fare along west coast",
        waitTime: "Every 60 min (08:15–23:30) + walk to hotel",
        luggageNote: "Limited luggage bay; stops only on main beach roads",
        verdict: "Great budget option for solo backpackers with no rush.",
      },
      {
        mode: "Waydidi Private Transfer",
        typicalCost: "Fixed upfront fare · Free cancellation",
        waitTime: "0 min wait · driver waiting at Exit 3 / Exit 1",
        luggageNote: "Guaranteed Fortuner SUV, Commuter Van, or Alphard for hills & surf/golf bags",
        verdict: "Direct ride to Phuket resorts, Khao Lak and Krabi with no taxi queue.",
        highlight: true,
      },
    ],
    popularRoutes: [
      { destination: "Patong Beach & Kalim", duration: "55–70 min", distance: "40 km", idealFor: "Direct hotel drop-off over Patong Hill", href: "/destinations/phuket" },
      { destination: "Kata, Karon & Rawai", duration: "1h 10m", distance: "48 km", idealFor: "Family SUVs; child seats 300 THB each", href: "/destinations/phuket" },
      { destination: "Bang Tao, Laguna & Kamala", duration: "30–40 min", distance: "24 km", idealFor: "Resort & golf villa transfers", href: "/destinations/phuket" },
      { destination: "Khao Lak & Phang Nga", duration: "1h 20m", distance: "78 km", idealFor: "Direct coastal drive north of Sarasin Bridge", href: "/transfers/phuket-airport-to-khao-lak" },
    ],
    faq: [
      {
        q: "Where is the Waydidi pickup point at Phuket International Airport (HKT)?",
        a: "For international arrivals, step out of Exit 3 to the covered meeting point where drivers hold name signs. For domestic arrivals, meet outside Exit 1.",
      },
      {
        q: "Can you transfer directly from Phuket Airport (HKT) to Khao Lak or Krabi?",
        a: "Yes. We run fixed-price private SUVs and minivans directly from HKT to Khao Lak (~1h 20m), Rassada Pier for Phi Phi boats (~55m), and Ao Nang / Krabi (~2h 40m).",
      },
    ],
    bookHref: "/destinations/phuket",
  },
  {
    slug: "cnx",
    iata: "CNX",
    name: "Chiang Mai International Airport",
    thaiName: "ท่าอากาศยานเชียงใหม่",
    city: "Chiang Mai",
    region: "Northern Thailand",
    image: "/destinations/chiang-mai.webp",
    terminalSummary: "Compact single-building terminal just 15 minutes from Old City & Nimman.",
    meetingGateBadge: "Ground Floor · Gate 1 (Domestic) & Gate 8 (Intl)",
    meetingGateDetail:
      "After baggage claim, exit into the Ground Floor Arrivals Concourse at Gate 1 (Domestic) or Gate 8 (International). Your driver greets you directly inside the terminal.",
    meetingSteps: [
      "Collect luggage at Domestic or International reclaim",
      "Walk through arrival doors into Ground Floor hall",
      "Meet your Waydidi driver at Gate 1 (Domestic) or Gate 8 (International)",
      "Step straight into your A/C car — 15 minutes to Old City or Nimman",
    ],
    flightDelayPolicy: `${AIRPORT_FREE_WAIT_MINUTES} minutes free waiting after landing, including late-evening flights from Bangkok, Singapore, and East Asia.`,
    startingFareNote: "Fixed fares from ฿550 to the Old City · ฿2,800 to Chiang Rai",
    comparisonIntro:
      "Chiang Mai Airport is unusually close to downtown, while mountain resorts (Mae Rim, Hang Dong) and Chiang Rai require reliable highway vehicles:",
    comparisonRows: [
      {
        mode: "Airport Flat-Rate Taxi Counter",
        typicalCost: "฿150–฿250 city / ฿600+ Mae Rim",
        waitTime: "10–25 min ticket desk & bay wait",
        luggageNote: "Compact sedans; larger vans require separate counter negotiation",
        verdict: "Easy for Old City hops; less transparent for outer resorts.",
      },
      {
        mode: "Grab Ride-Hailing",
        typicalCost: "฿150–฿320 city (surge in evening)",
        waitTime: "8–15 min wait at Gate 1–2 curb",
        luggageNote: "Good for city; hard to book reliable long trips to Chiang Rai",
        verdict: "Convenient downtown; limited availability for Chiang Rai / Pai.",
      },
      {
        mode: "Red Songthaew Truck",
        typicalCost: "฿60–฿100 per person (negotiated)",
        waitTime: "Variable; waits until truck fills up",
        luggageNote: "Open-air bench seating; no A/C or trunk for suitcases",
        verdict: "Local experience only; unsuitable with luggage or kids.",
      },
      {
        mode: "Waydidi Private Transfer",
        typicalCost: "Fixed upfront fare (city & intercity)",
        waitTime: "0 min queue · indoor terminal Meet & Greet",
        luggageNote: "Modern SUVs & VIP Commuter vans ideal for mountain resorts & Chiang Rai",
        verdict: "Best for families, Mae Rim luxury resorts, and Chiang Rai day transfers.",
        highlight: true,
      },
    ],
    popularRoutes: [
      { destination: "Chiang Mai Old City & Nimmanhaemin", duration: "15–20 min", distance: "6 km", idealFor: "Instant door-to-boutique hotel arrival", href: "/destinations/chiang-mai" },
      { destination: "Mae Rim & Four Seasons / Mountain Resorts", duration: "35–45 min", distance: "24 km", idealFor: "Smooth hill climb in SUV or Alphard", href: "/destinations/chiang-mai" },
      { destination: "Chiang Rai & White Temple (Wat Rong Khun)", duration: "3h 15m", distance: "190 km", idealFor: "Scenic private highway transfer with optional stops", href: "/transfers/chiang-mai-airport-to-chiang-rai" },
      { destination: "Lamphun & Doi Inthanon", duration: "40–90 min", distance: "35–85 km", idealFor: "Comfortable private day charter", href: "/hourly-driver" },
    ],
    faq: [
      {
        q: "Can I book a private transfer straight from Chiang Mai Airport (CNX) to Chiang Rai?",
        a: "Yes. Our drivers meet you at CNX and take you directly to Chiang Rai (~3h 15m) with an optional stop at Mae Kachan Hot Springs or the White Temple along Route 118.",
      },
      {
        q: "Are child seats available for Chiang Mai family transfers?",
        a: "Yes. Request infant or booster seats when booking (300 THB each) and your driver brings them fitted. Each seat uses one passenger place.",
      },
    ],
    bookHref: "/destinations/chiang-mai",
  },
  {
    slug: "kbv",
    iata: "KBV",
    name: "Krabi International Airport",
    thaiName: "ท่าอากาศยานนานาชาติกระบี่",
    city: "Krabi",
    region: "Andaman Coast, Ao Nang & Koh Lanta",
    image: "/destinations/krabi.webp",
    terminalSummary: "Modernized International & Domestic terminals connected by covered walkway.",
    meetingGateBadge: "Ground Floor Arrivals · Exit Gate 2",
    meetingGateDetail:
      "Walk past the baggage belts into the Ground Floor Arrivals Hall and look for your Waydidi name sign right inside Exit Gate 2.",
    meetingSteps: [
      "Collect checked bags at Ground Floor arrivals",
      "Exit the customs/baggage doors into the public hall",
      "Meet your Waydidi driver at Exit Gate 2 with your name sign",
      "Depart directly to Ao Nang, Railay pier, or Koh Lanta car ferry",
    ],
    flightDelayPolicy: `${AIRPORT_FREE_WAIT_MINUTES} minutes free waiting from actual landing time, plus ferry-timing coordination for Koh Lanta and Phi Phi departures.`,
    startingFareNote: "Fixed fares from ฿600 to Krabi Town · ฿700 to Ao Nang",
    comparisonIntro:
      "Krabi Airport serves Ao Nang, Railay piers, and Koh Lanta (which requires a car-ferry crossing). Here is how transfer options compare:",
    comparisonRows: [
      {
        mode: "Airport Coupon Taxi Desk",
        typicalCost: "฿600 Ao Nang / ฿2,500+ Koh Lanta",
        waitTime: "10–20 min desk ticket + vehicle dispatch",
        luggageNote: "Fixed sedans; minivan upgrades cost extra on the spot",
        verdict: "Straightforward for Ao Nang; pricier for Koh Lanta minivans.",
      },
      {
        mode: "Shared Shuttle Bus / Minibus",
        typicalCost: "฿150–฿400 per person",
        waitTime: "20–45 min wait to fill every seat + hotel loop",
        luggageNote: "Cramped luggage space; adds 45–90 min extra travel time",
        verdict: "Budget solo option if you do not mind multi-hotel stops.",
      },
      {
        mode: "Grab Ride-Hailing",
        typicalCost: "฿550–฿950 Ao Nang (limited outside town)",
        waitTime: "10–25 min; scarce for Koh Lanta routes",
        luggageNote: "Rarely accepts cross-ferry Koh Lanta trips",
        verdict: "Fine for Krabi Town; unreliable for Koh Lanta or groups.",
      },
      {
        mode: "Waydidi Private Transfer",
        typicalCost: "Fixed upfront fare · Island ferry timing synced",
        waitTime: "0 min wait · direct private car or VIP van",
        luggageNote: "Direct van drives onto the Koh Lanta ferry straight to your resort",
        verdict: "Fastest & most comfortable choice for Ao Nang, Tubkaek, and Koh Lanta.",
        highlight: true,
      },
    ],
    popularRoutes: [
      { destination: "Ao Nang & Nopparat Thara Beach", duration: "35–40 min", distance: "27 km", idealFor: "Direct coastal drop-off", href: "/destinations/krabi" },
      { destination: "Ao Nam Mao Pier (for Railay Beach)", duration: "30 min", distance: "24 km", idealFor: "Timed drop-off for longtail boats to Railay", href: "/destinations/krabi" },
      { destination: "Koh Lanta (via Hua Hin Car Ferry)", duration: "2h 00m", distance: "75 km", idealFor: "Stay in your private vehicle across the ferry", href: "/island-ferry-transfers" },
      { destination: "Klong Muang & Tubkaek Luxury Resorts", duration: "45–50 min", distance: "38 km", idealFor: "Direct SUV or Alphard transfer", href: "/destinations/krabi" },
    ],
    faq: [
      {
        q: "Does my Waydidi private transfer cross onto Koh Lanta?",
        a: "Yes. On KBV → Koh Lanta bookings, your private SUV or minivan drives onto the Ban Hua Hin car ferry and takes you straight to your Koh Lanta hotel lobby—no unloading bags at the pier.",
      },
      {
        q: "Which pier do I need from Krabi Airport for Railay Beach?",
        a: "Most travelers use Ao Nam Mao Pier (~30 min from KBV) for longtail boats to Railay East, or Ao Nang Beach pier for Railay West. Tell us your Railay hotel and we drop you at the exact pier.",
      },
    ],
    bookHref: "/destinations/krabi",
  },
  {
    slug: "usm",
    iata: "USM",
    name: "Samui International Airport",
    thaiName: "ท่าอากาศยานสมุย",
    city: "Koh Samui",
    region: "Gulf of Thailand Islands",
    image: "/destinations/surat-thani.webp",
    terminalSummary: "Boutique open-air garden airport — single Arrivals Pavilion with short walk from baggage claim.",
    meetingGateBadge: "Arrivals Pavilion · Main Exit Walkway",
    meetingGateDetail:
      "After collecting luggage at the open-air baggage carousel, follow the garden walkway past the transport counters to the Main Arrivals Exit Pavilion where your driver holds your Waydidi sign.",
    meetingSteps: [
      "Board the open-air airport tram from your aircraft to Baggage Claim",
      "Collect checked luggage at the garden arrivals belt",
      "Walk past the shared-van counter to the Main Arrivals Exit Pavilion",
      "Meet your Waydidi chauffeur and relax in cold A/C straight to your villa",
    ],
    flightDelayPolicy: `${AIRPORT_FREE_WAIT_MINUTES} minutes free waiting from actual landing time on Bangkok Airways, Scoot, and all connecting flights.`,
    startingFareNote: "Fixed island fares quoted for your exact hotel",
    comparisonIntro:
      "Koh Samui has limited metered taxis and steep hillside villa roads. Here is an honest look at getting from USM to your resort:",
    comparisonRows: [
      {
        mode: "Airport Official Fixed Taxi",
        typicalCost: "฿500–฿1,200+ depending on beach zone",
        waitTime: "10–20 min ticket booth queue",
        luggageNote: "Standard cars may charge extra for steep villa driveways",
        verdict: "Convenient on arrival, though higher local island pricing.",
      },
      {
        mode: "Shared Airport Minibus",
        typicalCost: "฿150–฿300 per person",
        waitTime: "20–40 min wait + multiple beach drop-offs",
        luggageNote: "Slow loop around Chaweng/Bophut; tight space with luggage",
        verdict: "Cheapest solo option if staying on the main ring road.",
      },
      {
        mode: "Grab / Local Apps",
        typicalCost: "฿500–฿1,100 (limited drivers near airport)",
        waitTime: "10–25 min; pickup outside airport gate required",
        luggageNote: "Cannot pick up directly inside the terminal driveway",
        verdict: "Works around town; inconvenient with heavy bags at USM.",
      },
      {
        mode: "Waydidi Private Transfer",
        typicalCost: "Fixed upfront fare to hotel or hillside villa",
        waitTime: "0 min wait · direct pavilion Meet & Greet",
        luggageNote: "High-torque SUVs & VIP Vans built for steep Samui villa hills",
        verdict: "Best for luxury villas, families, and Bangrak/Pralarn Koh Phangan pier connections.",
        highlight: true,
      },
    ],
    popularRoutes: [
      { destination: "Chaweng & Choeng Mon Beaches", duration: "15–20 min", distance: "6 km", idealFor: "Fast A/C arrival to beachfront resorts", href: "/destinations/surat-thani" },
      { destination: "Bophut (Fisherman's Village) & Maenam", duration: "20–25 min", distance: "9 km", idealFor: "Family resorts & sunset dining district", href: "/destinations/surat-thani" },
      { destination: "Lamai & Taling Ngam Luxury Villas", duration: "30–50 min", distance: "18–32 km", idealFor: "Private SUV or Alphard for south-coast villas", href: "/destinations/surat-thani" },
      { destination: "Bangrak / Pralarn Piers (for Koh Phangan & Koh Tao)", duration: "15–25 min", distance: "5–12 km", idealFor: "Timed boat connection drop-off", href: "/island-ferry-transfers" },
    ],
    faq: [
      {
        q: "Can your vehicles climb steep Koh Samui hillside villa roads?",
        a: "Yes. If you are staying in a hillside villa in Chaweng Noi, Bophut Hills or Plai Laem, a Comfort SUV (Toyota Fortuner) gives the extra ground clearance those driveways need.",
      },
      {
        q: "Can you drop us directly at the pier for Koh Phangan or Koh Tao?",
        a: "Yes — we connect USM flights directly to Bangrak Pier (Seatran Discovery), Pralarn Pier (Lomprayah), and Nathon Pier with timed buffers.",
      },
    ],
    bookHref: "/island-ferry-transfers",
  },
  {
    slug: "utp",
    iata: "UTP",
    name: "U-Tapao Rayong–Pattaya Airport",
    thaiName: "ท่าอากาศยานนานาชาติอู่ตะเภา",
    city: "Pattaya & Rayong",
    region: "Eastern Seaboard",
    image: "/destinations/pattaya.webp",
    terminalSummary: "Quick-exit Eastern Seaboard airport just 40 minutes south of Pattaya and 35 minutes from Ban Phe Pier.",
    meetingGateBadge: "Terminal 2 Arrivals · Exit Gate 1",
    meetingGateDetail:
      "After clearing baggage claim in the Passenger Terminal, step into the Arrivals Concourse at Exit Gate 1 where your Waydidi chauffeur meets you with your name sign.",
    meetingSteps: [
      "Collect luggage at the single-level Arrivals Hall",
      "Walk straight through Exit Gate 1 into the greeting zone",
      "Meet your Waydidi driver holding your printed name sign",
      "Reach Pattaya, Jomtien, or Ban Phe (Koh Samet) in 35–45 minutes",
    ],
    flightDelayPolicy: `${AIRPORT_FREE_WAIT_MINUTES} minutes free waiting from actual touchdown time across all domestic (Phuket/Samui/Chiang Mai) and international flights.`,
    startingFareNote: "Fixed fares from ฿800 to Pattaya · ฿1,200 to Ban Phe Pier",
    comparisonIntro:
      "U-Tapao sits between Sattahip and Rayong with limited on-demand app cars compared to Bangkok:",
    comparisonRows: [
      {
        mode: "Airport Counter Taxi",
        typicalCost: "฿1,000–฿1,300 to Pattaya / Ban Phe",
        waitTime: "10–25 min desk queue after flight landings",
        luggageNote: "Limited SUVs/minivans during busy flights",
        verdict: "Available on site, but steep fixed counter rates for small cars.",
      },
      {
        mode: "Shared Minibus to Pattaya",
        typicalCost: "฿250–฿300 per person",
        waitTime: "30–50 min waiting until van fills + multiple stops",
        luggageNote: "Very tight luggage space; no service to Ban Phe or private villas",
        verdict: "Cheap solo option to central Pattaya only.",
      },
      {
        mode: "Grab / Bolt",
        typicalCost: "฿700–฿1,100 (sparse rural supply)",
        waitTime: "15–35 min wait; frequent no-driver availability",
        luggageNote: "Unreliable for early-morning or late-night UTP arrivals",
        verdict: "Too unpredictable at UTP—especially for Koh Samet boat schedules.",
      },
      {
        mode: "Waydidi Private Transfer",
        typicalCost: "Fixed upfront fare · Guaranteed vehicle",
        waitTime: "0 min wait · driver waiting at Exit Gate 1",
        luggageNote: "Confirmed Sedan, SUV, or Commuter Van with golf bag & family room",
        verdict: "Most reliable way from UTP to Pattaya, Ban Phe Pier, or Bangkok.",
        highlight: true,
      },
    ],
    popularRoutes: [
      { destination: "Pattaya & Jomtien Beach", duration: "40–50 min", distance: "42 km", idealFor: "Direct coastal drive via Highway 3 / Motorway 7", href: "/destinations/pattaya" },
      { destination: "Ban Phe Pier (for Koh Samet)", duration: "35–45 min", distance: "40 km", idealFor: "Fastest airport transfer to Koh Samet boats", href: "/island-ferry-transfers" },
      { destination: "Siam Country Club & Pattaya Golf Resorts", duration: "40 min", distance: "45 km", idealFor: "SUV or Commuter van for golf bags", href: "/golf-transfers" },
      { destination: "Bangkok City / Suvarnabhumi (BKK)", duration: "2h 05m", distance: "155 km", idealFor: "Direct motorway ride", href: "/destinations/bangkok" },
    ],
    faq: [
      {
        q: "How far is U-Tapao Airport (UTP) from Pattaya and Koh Samet pier?",
        a: "UTP is only 40–50 minutes from Pattaya/Jomtien and 35–45 minutes from Ban Phe Pier for Koh Samet speedboats—much closer than flying into Bangkok.",
      },
      {
        q: "Is Grab reliable at U-Tapao Airport?",
        a: "Driver supply around Sattahip and U-Tapao is thin compared to Bangkok, especially for SUVs, minivans, or evening landings. Pre-booking guarantees a confirmed driver waiting at Gate 1.",
      },
    ],
    bookHref: "/destinations/pattaya",
  },
] as const;

export const AIRPORT_SLUGS = AIRPORT_GUIDES.map((a) => a.slug);

export function getAirportBySlug(slug: string): AirportGuideSpec | null {
  const clean = slug.trim().toLowerCase();
  return AIRPORT_GUIDES.find((a) => a.slug === clean) ?? null;
}

export interface CruiseRouteSpec {
  id: string;
  destination: string;
  duration: string;
  distance: string;
  type: "One-way transfer" | "Private shore excursion" | "Airport transfer";
  highlights: string;
  image: string;
  href: string;
}

export const CRUISE_PORT_ROUTES: readonly CruiseRouteSpec[] = [
  {
    id: "bangkok-hotels",
    destination: "Laem Chabang Port → Bangkok Hotels",
    duration: "1h 50m – 2h 15m",
    distance: "130 km",
    type: "One-way transfer",
    highlights: "Direct motorway ride to Sukhumvit, Silom, Sathorn, or Chao Phraya riverside luxury hotels with luggage assistance right from the port gate.",
    image: "/destinations/bangkok.webp",
    href: "/destinations/bangkok",
  },
  {
    id: "pattaya-shore",
    destination: "Laem Chabang Port → Pattaya & Sanctuary of Truth",
    duration: "35 – 45 min",
    distance: "32 km",
    type: "Private shore excursion",
    highlights: "Quick half-day or full-day escape to Sanctuary of Truth, Nong Nooch Garden, or beachfront lunch—back at the ship hours before all-aboard.",
    image: "/destinations/pattaya.webp",
    href: "/destinations/pattaya",
  },
  {
    id: "ayutthaya-shore",
    destination: "Laem Chabang Port → Ayutthaya UNESCO Heritage",
    duration: "2h 25m each way",
    distance: "185 km",
    type: "Private shore excursion",
    highlights: "Private full-day excursion for overnight port calls visiting Wat Mahathat, Wat Chaiwatthanaram, and riverside Thai dining in a VIP Commuter or Alphard.",
    image: "/destinations/ayutthaya.webp",
    href: "/destinations/ayutthaya",
  },
  {
    id: "bkk-airport",
    destination: "Laem Chabang Port → Suvarnabhumi Airport (BKK)",
    duration: "1h 30m",
    distance: "105 km",
    type: "Airport transfer",
    highlights: "Direct post-cruise disembarkation transfer via Motorway 7 straight to BKK Departures Level 4—ideal for afternoon or evening international flights.",
    image: "/service-ride-airport.webp",
    href: "/airport-transfer",
  },
] as const;

export const CRUISE_PORT_FAQ: readonly { q: string; a: string }[] = [
  {
    q: "Which Laem Chabang terminals do Waydidi drivers serve?",
    a: "We serve both Laem Chabang cruise berths—Terminal A1 (the primary passenger terminal) and Terminal C0 (frequently used by larger ships). Share your ship name when booking so we confirm your exact berth.",
  },
  {
    q: "What happens if our cruise ship docks late or disembarkation is delayed?",
    a: "Share your ship name and scheduled arrival when you book. Operations checks the port schedule on the day, and your pickup follows the actual disembarkation time; WhatsApp support stays in touch if the ship is late.",
  },
  {
    q: "Do we meet inside the port fence or outside the terminal gate?",
    a: "It depends on port security on the day. Where private vehicles may stage at Terminal A1 or C0, your driver meets you there; on busy multi-ship days, we confirm the exact exit gate and your driver waits with your name sign.",
  },
  {
    q: "Can a group of 6–10 cruise passengers with full cruise trunks fit in one vehicle?",
    a: "Yes. A Toyota Commuter seats up to 10 passengers with 8 large 28\" suitcases. For 4 guests with 4 large cases who want more comfort, choose the Toyota Alphard. Laem Chabang to Bangkok starts from ฿2,000 per car.",
  },
];

export interface IslandFerryPierSpec {
  id: string;
  island: string;
  pierName: string;
  province: string;
  image: string;
  driveFromBangkok: string;
  driveFromNearestHub: string;
  ferryDuration: string;
  lastBoatWarning: string;
  transferMode: "Mainland Pier Drop-Off" | "Direct Car-Ferry Crossing Available";
  timingAdvice: string;
  href: string;
}

export const ISLAND_FERRY_PIERS: readonly IslandFerryPierSpec[] = [
  {
    id: "koh-chang",
    island: "Koh Chang",
    pierName: "Ao Thammachat Pier & Centerpoint Pier",
    province: "Trat",
    image: "/destinations/koh-chang.webp",
    driveFromBangkok: "4h 30m – 5h 00m (320 km)",
    driveFromNearestHub: "3h 30m from Pattaya · 45 min from Trat Airport",
    ferryDuration: "30–45 min car ferry",
    lastBoatWarning: "Last car ferry departs ~18:30–19:00 daily",
    transferMode: "Direct Car-Ferry Crossing Available",
    timingAdvice:
      "Leave Bangkok or BKK by about 12:30 to reach the Ao Thammachat car ferry before the last early-evening sailings. When your drop-off is a Koh Chang hotel, the car ferry ticket is included and the car crosses with you.",
    href: "/destinations/koh-chang",
  },
  {
    id: "koh-kood",
    island: "Koh Kood",
    pierName: "Laem Sok Pier",
    province: "Trat",
    image: "/destinations/koh-kood.webp",
    driveFromBangkok: "4h 45m – 5h 15m (340 km)",
    driveFromNearestHub: "4h 15m from BKK · 40 min from Trat Town",
    ferryDuration: "60–75 min high-speed catamaran",
    lastBoatWarning: "Final speedboats usually depart 13:00–14:20!",
    transferMode: "Mainland Pier Drop-Off",
    timingAdvice:
      "Koh Kood has no late-afternoon boats. Book a 06:00–07:30 pickup from Bangkok (or stay near BKK if you land after 08:30) to reach Laem Sok Pier 45 minutes before boarding. Add the ferry and island hotel transfer for 600 THB per passenger.",
    href: "/destinations/koh-kood",
  },
  {
    id: "koh-samet",
    island: "Koh Samet",
    pierName: "Ban Phe Pier (Nuanthip, Sri Ban Phe & Ao Prao Resort Pier)",
    province: "Rayong",
    image: "/destinations/rayong.webp",
    driveFromBangkok: "2h 30m – 2h 50m (205 km)",
    driveFromNearestHub: "40 min from UTP Airport · 1h 15m from Pattaya",
    ferryDuration: "15 min speedboat / 35 min slow boat",
    lastBoatWarning: "Scheduled slow boats end ~17:00–18:00; private speedboats run later",
    transferMode: "Mainland Pier Drop-Off",
    timingAdvice:
      "Tell us your Koh Samet resort name—Paradee, Le Vimarn, and Ao Prao guests use Ao Prao Resort Pier, while Sai Kaew visitors use Nuanthip or Jadet Pier. We drop you directly at the right pier.",
    href: "/destinations/rayong",
  },
  {
    id: "koh-samui",
    island: "Koh Samui",
    pierName: "Donsak Pier (Seatran Ferry & Raja Ferry)",
    province: "Surat Thani",
    image: "/destinations/surat-thani.webp",
    driveFromBangkok: "Fly to URT + 1h 20m drive from Surat Thani Airport",
    driveFromNearestHub: "1h 20m from URT · 3h 30m from Phuket / Krabi",
    ferryDuration: "1h 30m roll-on car ferry",
    lastBoatWarning: "Last car ferry departs Donsak ~18:00–19:00",
    transferMode: "Mainland Pier Drop-Off",
    timingAdvice:
      "Specify Seatran Ferry Pier or Raja Ferry Pier (they are 10 minutes apart in Donsak). Plan to arrive 45 minutes before sailing; our drivers align Phuket/Krabi/URT pickups to your boat slot.",
    href: "/destinations/surat-thani",
  },
  {
    id: "koh-lanta",
    island: "Koh Lanta",
    pierName: "Ban Hua Hin Pier (Car Ferry Crossing to Koh Lanta Noi/Yai)",
    province: "Krabi",
    image: "/destinations/krabi.webp",
    driveFromBangkok: "Fly to KBV + 2h 00m direct door-to-resort",
    driveFromNearestHub: "2h 00m from Krabi Airport (KBV) · 4h 00m from Phuket (HKT)",
    ferryDuration: "15–20 min car ferry (plus Siri Lanta Bridge)",
    lastBoatWarning: "Car ferries run continuously 06:00–22:00",
    transferMode: "Direct Car-Ferry Crossing Available",
    timingAdvice:
      "Unlike Koh Kood or Koh Samet, Koh Lanta is reached by car ferry and bridge, so the car can take you to your resort without unloading at a pier. Ask for a quote for your exact hotel.",
    href: "/destinations/krabi",
  },
] as const;

export const ISLAND_FERRY_FAQ: readonly { q: string; a: string }[] = [
  {
    q: "Does Waydidi include the ferry or speedboat ticket?",
    a: "On Koh Chang hotel drop-offs, the car ferry ticket is included. Koh Kood and Koh Mak rides end at Laem Sok pier, with a ferry and island hotel transfer add-on at 600 THB per passenger. Koh Samet rides end at Ban Phe pier, where you buy the boat ticket. Motorway tolls are included on Bangkok routes to Trat, Rayong and the islands and on any route to or from Pattaya.",
  },
  {
    q: "What if my flight into BKK is delayed and threatens my Koh Kood or Koh Chang boat?",
    a: "We track your flight live and advise you honestly before you book if a same-day boat connection is too tight. If a flight delay happens mid-journey, our WhatsApp ops team coordinates direct re-timing or overnight hotel transfer immediately.",
  },
  {
    q: "Can we stop at a supermarket or ATM on the way to the pier?",
    a: "Yes! Let your driver know or add a quick note in Special Requests for a 15-minute convenience stop before reaching Ao Thammachat, Laem Sok, or Ban Phe Pier.",
  },
];

export interface GolfRegionSpec {
  id: string;
  region: string;
  driveSummary: string;
  image: string;
  courses: readonly string[];
  tip: string;
  href: string;
}

export const GOLF_REGIONS: readonly GolfRegionSpec[] = [
  {
    id: "bangkok-golf",
    region: "Bangkok Championship Courses",
    driveSummary: "45–75 min from Sukhumvit & BKK",
    image: "/destinations/bangkok.webp",
    courses: ["Thai Country Club", "Alpine Golf Club", "Nikanti Golf Club", "Siam Country Club Bangkok"],
    tip: "A 05:30–06:30 pickup beats outbound Bangkok traffic and leaves time to warm up at the range.",
    href: "/destinations/bangkok",
  },
  {
    id: "pattaya-golf",
    region: "Pattaya & Siam Country Club Corridor",
    driveSummary: "1h 45m from BKK · 25 min from Pattaya",
    image: "/destinations/pattaya.webp",
    courses: ["Siam Country Club (Old, Plantation & Rolling Hills)", "Chee Chan Golf Resort", "Laem Chabang International CC"],
    tip: "Several courses here are about 25 minutes from Pattaya. Book a full-day Toyota Commuter by the hour so your group's bags stay locked in the van between the round, lunch and the clubhouse.",
    href: "/destinations/pattaya",
  },
  {
    id: "hua-hin-golf",
    region: "Hua Hin Royal Coast Golf",
    driveSummary: "2h 50m from BKK · 20 min from Hua Hin",
    image: "/destinations/hua-hin.webp",
    courses: ["Black Mountain Golf Club", "Pineapple Valley (formerly Banyan)", "Springfield Royal Country Club"],
    tip: "Choose a Toyota Alphard (2–3 golfers) or a Toyota Commuter (4–8 golfers) for the 3-hour drive from BKK, with room for every bag.",
    href: "/destinations/hua-hin",
  },
  {
    id: "phuket-golf",
    region: "Phuket Island Courses",
    driveSummary: "20–45 min from HKT, Patong & Laguna",
    image: "/destinations/phuket.webp",
    courses: ["Red Mountain Golf Club", "Blue Canyon Country Club", "Laguna Golf Phuket", "Aquella Golf (Phang Nga)"],
    tip: "Phuket's courses sit on steep hill roads. A Comfort SUV or Toyota Commuter carries hard-case golf bags without blocking seats.",
    href: "/destinations/phuket",
  },
] as const;

export const GOLF_FAQ: readonly { q: string; a: string }[] = [
  {
    q: "Do hard-shell golf flight travel cases really fit inside a regular sedan?",
    a: "Usually no for groups. A single hard golf case requires folding or angling across the trunk, leaving little room for 28\" suitcases. That is why we recommend an SUV for 1–2 golfers with luggage, an Alphard for 2–3 VIP golfers, and a Toyota Commuter VIP Van for foursomes (4–8 golfers).",
  },
  {
    q: "Can the driver wait at the golf course during our 18-hole round?",
    a: "Yes! Book either two point-to-point transfers (morning tee-off + afternoon pickup) or our By-the-Hour private chauffeur so your driver stays on standby at the clubhouse—ideal if you plan dinner after the round.",
  },
  {
    q: "Can we transfer directly from Suvarnabhumi (BKK) to Pattaya or Hua Hin with golf bags and suitcases?",
    a: "Yes. Enter your golfers, golf bags and suitcases in the Golf-Bag & Suitcase Recommender above and it suggests a vehicle where every hard case fits inside the cabin or cargo bay. BKK to Pattaya starts from ฿1,200 and Bangkok to Hua Hin from ฿2,000 per car.",
  },
];

export interface GolfRecommenderInput {
  golfers: number;
  golfBags: number;
  suitcases: number;
}

export interface GolfVehicleRecommendation {
  primaryVehicle: FleetClassSpec;
  vipUpgrade?: FleetClassSpec;
  needsTwoVehicles: boolean;
  headline: string;
  fitExplanation: string;
  cargoBreakdown: string;
  bookHref: string;
}

/**
 * Pure deterministic vehicle recommender for Thailand golf groups (1–8 golfers, 1–8 golf bags, 0–8 suitcases).
 * Accounts for real-world hard travel-cover golf bag length (~1.5x standard suitcase volume).
 */
export function recommendGolfVehicle(input: GolfRecommenderInput): GolfVehicleRecommendation {
  const golfers = Math.max(1, Math.min(8, Math.round(input.golfers)));
  const golfBags = Math.max(1, Math.min(8, Math.round(input.golfBags)));
  const suitcases = Math.max(0, Math.min(8, Math.round(input.suitcases)));

  const suv = FLEET_CLASSES.find((v) => v.id === "comfort_suv")!;
  const alphard = FLEET_CLASSES.find((v) => v.id === "luxury_minivan")!;
  const commuter = FLEET_CLASSES.find((v) => v.id === "premium_minivan")!;

  // Weighted cargo load: 1 hard golf bag ≈ 1.5 suitcase units
  const cargoUnits = golfBags * 1.5 + suitcases;

  // 1) Comfort SUV fits up to 3 golfers, max 2 golf bags, total cargo <= 5.5 units
  if (golfers <= 3 && golfBags <= 2 && suitcases <= 2 && cargoUnits <= 5.5) {
    return {
      primaryVehicle: suv,
      vipUpgrade: alphard,
      needsTwoVehicles: false,
      headline: "Comfort SUV (Toyota Fortuner)",
      fitExplanation: `With the 3rd row folded flat, the Fortuner easily holds ${golfers} ${golfers === 1 ? "golfer" : "golfers"}, ${golfBags} golf ${golfBags === 1 ? "bag" : "bags"}, and ${suitcases} ${suitcases === 1 ? "suitcase" : "suitcases"} with clear rear visibility.`,
      cargoBreakdown: `${golfers}/4 seats · ${golfBags}/2 golf bags · ${suitcases}/2 airport suitcases alongside bags`,
      bookHref: `/?vehicle=comfort_suv&passengers=${golfers}`,
    };
  }

  // 2) Luxury Alphard VIP fits up to 4 golfers with <= 3 golf bags and light/moderate suitcases (cargo <= 7.5)
  if (golfers <= 4 && golfBags <= 3 && suitcases <= 3 && cargoUnits <= 7.5) {
    return {
      primaryVehicle: alphard,
      needsTwoVehicles: false,
      headline: "Luxury Minivan (Toyota Alphard)",
      fitExplanation: `Executive comfort for ${golfers} golfers with ${golfBags} golf bags and ${suitcases} suitcases. Folding the rear bench keeps the captain chairs' legroom.`,
      cargoBreakdown: `${golfers}/4 VIP seats · ${golfBags}/3 golf bags · ${suitcases}/3 suitcases`,
      bookHref: `/?vehicle=luxury_minivan&passengers=${golfers}`,
    };
  }

  // 3) Single Toyota Commuter VIP High-Roof handles foursomes & up to 8 golfers when total cargo <= 15 units
  if (golfers <= 8 && golfBags <= 8 && cargoUnits <= 15) {
    const canAlsoFitAlphard = golfers <= 4 && golfBags <= 3 && suitcases <= 3;
    return {
      primaryVehicle: commuter,
      ...(canAlsoFitAlphard ? { vipUpgrade: alphard } : {}),
      needsTwoVehicles: false,
      headline: "Premium Minivan (Toyota Commuter VIP)",
      fitExplanation: `Our high-roof Toyota Commuter is built for golf groups: ${golfers} golfers sit comfortably in reclining rows while all ${golfBags} golf bags${suitcases > 0 ? ` and ${suitcases} suitcases` : ""} stack cleanly in the dedicated rear luggage bay.`,
      cargoBreakdown: `${golfers}/10 seats · ${golfBags} golf bags + ${suitcases} suitcases (${cargoUnits.toFixed(1)}/15 cargo load)`,
      bookHref: `/?vehicle=premium_minivan&passengers=${golfers}`,
    };
  }

  // 4) Heavy airport arrival with 6–8 golfers + 6–8 hard golf travel covers + 5–8 large suitcases -> 2× Commuter Vans
  return {
    primaryVehicle: commuter,
    needsTwoVehicles: true,
    headline: "2× Premium Minivans (or 1 Commuter + Luggage Support Van)",
    fitExplanation: `${golfers} golfers carrying ${golfBags} golf travel bags plus ${suitcases} large suitcases exceeds a single van's safe rear cargo bay. Booking 2 Toyota Commuters (or adding a dedicated luggage van) guarantees zero cramped aisles.`,
    cargoBreakdown: `${golfers} golfers · ${golfBags} golf bags + ${suitcases} suitcases (${cargoUnits.toFixed(1)} cargo units — split across 2 vans)`,
    bookHref: `/?vehicle=premium_minivan&passengers=${Math.ceil(golfers / 2)}`,
  };
}
