export type StagingTourGalleryPhoto = {
  url: string;
  caption: string;
};

export type StagingTourStop = {
  id: string;
  name: string;
  description: string;
  note?: string;
  area: string;
  lat: number;
  lng: number;
  photos: readonly string[];
};

export type StagingTourItem = {
  id: string;
  title: string;
  location: string;
  duration: string;
  priceThb: string;
  priceAmount: number;
  priceUnit: "per person" | "per boat";
  href: string;
  image: string;
  departingFrom: string;
  startTime: string;
  returnTime: string;
  durationHours: number;
  pickupCoords: { lat: number; lng: number };
  gallery: readonly StagingTourGalleryPhoto[];
  highlights: readonly string[];
  stops: readonly StagingTourStop[];
  included: readonly string[];
  excluded: readonly string[];
  packing: readonly string[];
  dressCode?: string;
};

export type StagingTourGroup = {
  id: string;
  title: string;
  subtitle: string;
  bannerImage: string;
  href: string;
  tours: readonly StagingTourItem[];
};

export const STAGING_TOUR_GROUPS: readonly StagingTourGroup[] = [
  {
    id: "day-trips-adventures",
    title: "Day Trips & Adventures",
    subtitle: "Explore more in a day",
    bannerImage: "/destinations/ayutthaya.webp",
    href: "/trips?category=day-trips-adventures",
    tours: [
      {
        id: "bangkok-elephant-experience",
        title: "Bangkok Elephant Experience at Bangkok Elephant Park",
        location: "Bangkok, Thailand",
        duration: "1 day",
        priceThb: "1,900",
        priceAmount: 1900,
        priceUnit: "per person",
        href: "/tours/bangkok-elephant-experience",
        image: "/destinations/bangkok.webp",
        departingFrom: "Bangkok hotels",
        startTime: "08:00",
        returnTime: "15:00",
        durationHours: 7,
        pickupCoords: { lat: 13.7465, lng: 100.5347 },
        gallery: [
          {
            url: "/destinations/bangkok.webp",
            caption: "Bangkok Elephant Park countryside sanctuary",
          },
          {
            url: "/destinations/kanchanaburi.webp",
            caption: "Ethical elephant feeding and jungle walk",
          },
          {
            url: "/destinations/khao-yai.webp",
            caption: "Shaded lakeside trails and herbal vitamin prep",
          },
        ],
        highlights: [
          "Meet rescued elephants up close in an ethical, no-riding sanctuary on the quiet eastern edge of Bangkok",
          "Prepare fresh fruit baskets and herbal vitamin balls alongside experienced mahouts",
          "Join a relaxed mud spa and riverside bathing session with time for photos",
          "Enjoy a freshly cooked Thai lunch and seasonal tropical fruit before your return transfer",
        ],
        stops: [
          {
            id: "bep-welcome",
            name: "Bangkok Elephant Park Welcome Pavilion",
            description:
              "Arrive at the leafy sanctuary, change into traditional mahout shirts, and hear each elephant's rescue story over iced tea.",
            note: "Briefing and safety orientation with English-speaking sanctuary guides.",
            area: "Nong Chok, Bangkok",
            lat: 13.8295,
            lng: 100.858,
            photos: ["/destinations/bangkok.webp"],
          },
          {
            id: "bep-feeding",
            name: "Fruit Preparation & Sanctuary Walk",
            description:
              "Chop sugarcane, bananas, and herbal supplements, then walk slowly alongside the herd along shaded parkland paths.",
            area: "Bangkok Elephant Park",
            lat: 13.8308,
            lng: 100.8594,
            photos: ["/destinations/khao-yai.webp", "/destinations/kanchanaburi.webp"],
          },
          {
            id: "bep-mud-bath",
            name: "Natural Mud Spa & River Bathing",
            description:
              "Help apply cooling clay to protect the elephants' skin before rinsing off together in the shallow sanctuary pond.",
            note: "Fresh showers, towels, and changing rooms are provided on site.",
            area: "Sanctuary Lagoon, Nong Chok",
            lat: 13.8316,
            lng: 100.8602,
            photos: ["/destinations/kanchanaburi.webp"],
          },
          {
            id: "bep-lunch",
            name: "Thai Countryside Lunch Pavilion",
            description:
              "Sit down to a home-style Thai buffet with vegetarian options, fresh coconut water, and seasonal mango or pineapple.",
            area: "Nong Chok, Bangkok",
            lat: 13.8291,
            lng: 100.8576,
            photos: ["/destinations/ayutthaya.webp"],
          },
        ],
        included: [
          "Round-trip air-conditioned hotel transfer from central Bangkok",
          "Ethical sanctuary admission and elephant food baskets",
          "English-speaking local guide and mahout team",
          "Thai lunch, drinking water, seasonal fruit, and shower towels",
        ],
        excluded: [
          "Personal expenses and optional gratuities for guides and drivers",
          "Hotel pickup outside central Bangkok zones (quoted on request)",
        ],
        packing: [
          "Swimwear and a change of dry clothes for the river bath",
          "Comfortable sandals or water shoes that can get muddy",
          "Sunscreen, hat, and insect repellent",
        ],
      },
      {
        id: "living-green-elephant-chonburi",
        title:
          "Living Green Elephant Sanctuary Chonburi Experience from Bangkok or Pattaya",
        location: "Bangkok, Thailand",
        duration: "1 day",
        priceThb: "1,800",
        priceAmount: 1800,
        priceUnit: "per person",
        href: "/tours/living-green-elephant-chonburi",
        image: "/destinations/chonburi.webp",
        departingFrom: "Bangkok or Pattaya hotels",
        startTime: "07:30",
        returnTime: "16:00",
        durationHours: 8,
        pickupCoords: { lat: 13.7465, lng: 100.5347 },
        gallery: [
          {
            url: "/destinations/chonburi.webp",
            caption: "Living Green Elephant Sanctuary hillside grounds",
          },
          {
            url: "/destinations/pattaya.webp",
            caption: "Scenic drive toward Chonburi's green foothills",
          },
          {
            url: "/destinations/rayong.webp",
            caption: "Natural forest stream and feeding area",
          },
        ],
        highlights: [
          "Convenient door-to-door pickup available from either Bangkok or Pattaya hotels",
          "Hands-on, cruelty-free elephant care with strictly no riding, hooks, or shows",
          "Walk through lush Chonburi foothills and watch the herd forage naturally",
          "Includes a hearty Thai lunch and refreshing showers before the drive back",
        ],
        stops: [
          {
            id: "lge-arrival",
            name: "Living Green Sanctuary Orientation",
            description:
              "Check in at the eco-lodge nestled near Khao Kheow hills, slip into sanctuary attire, and learn about gentle elephant communication.",
            area: "Si Racha, Chonburi",
            lat: 13.2145,
            lng: 101.0558,
            photos: ["/destinations/chonburi.webp"],
          },
          {
            id: "lge-forage",
            name: "Hand-Feeding & Forest Stroll",
            description:
              "Offer bunches of organic bananas and Napier grass before walking calmly with the elephants through forested trails.",
            area: "Khao Kheow Foothills, Chonburi",
            lat: 13.2162,
            lng: 101.0573,
            photos: ["/destinations/rayong.webp"],
          },
          {
            id: "lge-river",
            name: "Hillside Pond Bathing & Thai Lunch",
            description:
              "Cool down with the elephants in the natural spring-fed pool, then enjoy freshly cooked Thai dishes overlooking the valley.",
            note: "Vegetarian and halal-friendly meal options available on advance request.",
            area: "Living Green Valley, Chonburi",
            lat: 13.2138,
            lng: 101.0549,
            photos: ["/destinations/pattaya.webp"],
          },
        ],
        included: [
          "Round-trip hotel transfer from Bangkok or Pattaya",
          "Sanctuary entry, elephant feed, and traditional Karen clothing to borrow",
          "English-speaking eco-guide and freshly prepared Thai lunch",
          "Bottled water, tea, coffee, and accident insurance",
        ],
        excluded: [
          "Personal souvenirs and optional tips",
          "Private vehicle upgrade (available via Ask for a change)",
        ],
        packing: [
          "Extra set of light clothes and swimwear",
          "Flip-flops or quick-dry outdoor shoes",
          "Biodegradable sunscreen and camera pouch",
        ],
      },
      {
        id: "bangkok-floating-market-food-bus",
        title: "Bangkok: Floating Market & Railway Ride By Food Bus",
        location: "Bangkok, Thailand",
        duration: "1 day",
        priceThb: "1,990",
        priceAmount: 1990,
        priceUnit: "per person",
        href: "/tours/bangkok-floating-market-food-bus",
        image: "/destinations/ayutthaya.webp",
        departingFrom: "Bangkok hotels",
        startTime: "07:30",
        returnTime: "16:30",
        durationHours: 9,
        pickupCoords: { lat: 13.7303, lng: 100.5137 },
        gallery: [
          {
            url: "/destinations/ayutthaya.webp",
            caption: "Classic canal wooden boats and market life",
          },
          {
            url: "/destinations/bangkok.webp",
            caption: "Panoramic food bus ride out of Bangkok",
          },
          {
            url: "/destinations/hua-hin.webp",
            caption: "Samut Songkhram railway tracks and coconut groves",
          },
        ],
        highlights: [
          "Watch the iconic Maeklong train glide inches past folding market awnings",
          "Cruise through Damnoen Saduak's lively wooden-boat canals",
          "Sample curated Thai street bites and drinks served right aboard the panoramic Food Bus",
          "Hassle-free round-trip transport with an English-speaking host throughout",
        ],
        stops: [
          {
            id: "fm-bus-boarding",
            name: "Bangkok Food Bus Boarding & Morning Bites",
            description:
              "Settle into the air-conditioned double-decker Food Bus for welcome Thai snacks and chilled herbal tea on the way west.",
            area: "River City, Bangkok",
            lat: 13.7303,
            lng: 100.5137,
            photos: ["/destinations/bangkok.webp"],
          },
          {
            id: "fm-maeklong",
            name: "Maeklong Railway Market (Talad Rom Hub)",
            description:
              "Stroll along active train tracks lined with seafood and tropical fruit stalls, then watch vendors retract umbrellas in seconds as the train rolls through.",
            note: "Timed specifically for the scheduled morning train arrival.",
            area: "Samut Songkhram",
            lat: 13.4076,
            lng: 99.9989,
            photos: ["/destinations/hua-hin.webp"],
          },
          {
            id: "fm-damnoen",
            name: "Damnoen Saduak Floating Market Canal Ride",
            description:
              "Glide by longtail boat past coconut-sugar kitchens and paddling vendors serving mango sticky rice, boat noodles, and coconut ice cream.",
            area: "Damnoen Saduak, Ratchaburi",
            lat: 13.5194,
            lng: 99.9592,
            photos: ["/destinations/ayutthaya.webp"],
          },
          {
            id: "fm-coconut",
            name: "Traditional Coconut Sugar Farm",
            description:
              "Stop at a shaded palm orchard to see how fresh nectar is simmered into fragrant golden palm sugar before heading back to Bangkok.",
            area: "Samut Songkhram",
            lat: 13.4382,
            lng: 99.9744,
            photos: ["/destinations/saraburi.webp"],
          },
        ],
        included: [
          "Panoramic Food Bus transport with onboard Thai tasting menu",
          "Guided visit to Maeklong Railway Market",
          "Canal boat ride at Damnoen Saduak Floating Market",
          "English-speaking host, bottled water, and cooling towels",
        ],
        excluded: [
          "Additional market snacks, souvenirs, and personal shopping",
          "Optional private hotel drop-off outside central Bangkok",
        ],
        packing: [
          "Small Thai baht cash for canal-side treats and souvenirs",
          "Sunglasses, sun hat, and breathable daytime clothing",
          "Phone power bank for photos at the railway crossing",
        ],
      },
      {
        id: "bangkok-highlights-grand-palace-river-cruise",
        title:
          "One Day Trip: Bangkok Highlights Tour: Grand Palace, Wat Arun, Big Buddha & River Cruise With Lunch & Shared Transfer",
        location: "Bangkok, Thailand",
        duration: "1 day",
        priceThb: "2,199",
        priceAmount: 2199,
        priceUnit: "per person",
        href: "/tours/bangkok-highlights-grand-palace-river-cruise",
        image: "/destinations/kanchanaburi.webp",
        departingFrom: "Bangkok hotels",
        startTime: "08:00",
        returnTime: "16:30",
        durationHours: 8,
        pickupCoords: { lat: 13.7465, lng: 100.5347 },
        gallery: [
          {
            url: "/destinations/kanchanaburi.webp",
            caption: "Historic royal architecture and riverside temples",
          },
          {
            url: "/destinations/bangkok.webp",
            caption: "Chao Phraya riverfront and golden spires",
          },
          {
            url: "/destinations/ayutthaya.webp",
            caption: "Intricate temple stupas and classical murals",
          },
        ],
        highlights: [
          "Explore the dazzling Grand Palace and Temple of the Emerald Buddha with a licensed guide",
          "Cross the Chao Phraya River to admire Wat Arun's porcelain-inlaid riverside spires",
          "Visit Wat Paknam's towering 69-metre Golden Big Buddha and emerald glass stupa",
          "Relax over a scenic Thai riverside lunch and longtail cruise past historic canal homes",
        ],
        stops: [
          {
            id: "bkk-grand-palace",
            name: "The Grand Palace & Wat Phra Kaew",
            description:
              "Walk through Thailand's former royal residence and see the sacred Emerald Buddha framed by gilded pavilions and Ramakien murals.",
            note: "Strict temple dress code applies (covered shoulders and ankles).",
            area: "Phra Nakhon, Bangkok",
            lat: 13.75,
            lng: 100.4913,
            photos: ["/destinations/bangkok.webp", "/destinations/ayutthaya.webp"],
          },
          {
            id: "bkk-wat-arun",
            name: "Wat Arun (Temple of Dawn)",
            description:
              "Take the short river ferry to the iconic Khmer-style prang decorated with colourful floral porcelain right on the Chao Phraya riverbank.",
            area: "Bangkok Yai, Bangkok",
            lat: 13.7437,
            lng: 100.4889,
            photos: ["/destinations/kanchanaburi.webp"],
          },
          {
            id: "bkk-riverside-lunch",
            name: "Chao Phraya River Cruise & Thai Lunch",
            description:
              "Dine on classic Thai favourites overlooking the water before gliding along the river and quiet Thonburi canals.",
            area: "Chao Phraya Riverfront",
            lat: 13.7267,
            lng: 100.5105,
            photos: ["/destinations/bangkok.webp"],
          },
          {
            id: "bkk-big-buddha",
            name: "Wat Paknam Phasi Charoen (Big Buddha)",
            description:
              "Look up at Bangkok's giant bronze Buddha and step inside the luminous emerald-glass stupa on the top floor of the chedi.",
            area: "Phasi Charoen, Bangkok",
            lat: 13.7219,
            lng: 100.4703,
            photos: ["/destinations/ayutthaya.webp"],
          },
        ],
        included: [
          "Shared air-conditioned pickup from central Bangkok hotels",
          "Licensed English-speaking cultural guide",
          "Chao Phraya river boat crossing and scenic canal cruise",
          "Riverside Thai set lunch and chilled bottled water",
        ],
        excluded: [
          "Grand Palace & temple admission tickets if choosing ticket-on-site option",
          "Personal drinks, shopping, and optional tips",
        ],
        packing: [
          "Lightweight scarf or modest cover-up for royal temple halls",
          "Slip-on shoes that are easy to remove at temple entrances",
          "Compact umbrella for sun or brief tropical showers",
        ],
        dressCode:
          "Shoulders and knees must be fully covered at the Grand Palace and Wat Arun (no sleeveless tops, shorts, ripped jeans, or sheer fabrics).",
      },
    ],
  },
  {
    id: "boat-island-experiences",
    title: "Boat & Island Experiences",
    subtitle: "Discover Thailand by Sea",
    bannerImage: "/destinations/krabi.webp",
    href: "/trips?category=boat-island-experiences",
    tours: [
      {
        id: "neptune-private-luxury-longtail-krabi",
        title: "Neptune Private Luxury Longtail Boat Tour",
        location: "Krabi, Thailand",
        duration: "1 day",
        priceThb: "7,500",
        priceAmount: 7500,
        priceUnit: "per boat",
        href: "/tours/neptune-private-luxury-longtail-krabi",
        image: "/destinations/krabi.webp",
        departingFrom: "Krabi / Ao Nang hotels",
        startTime: "08:30",
        returnTime: "15:30",
        durationHours: 7,
        pickupCoords: { lat: 8.0428, lng: 98.8104 },
        gallery: [
          {
            url: "/destinations/krabi.webp",
            caption: "Private teak-deck luxury longtail boat in Krabi",
          },
          {
            url: "/destinations/phang-nga.webp",
            caption: "Towering limestone karsts and emerald lagoons",
          },
          {
            url: "/destinations/koh-kood.webp",
            caption: "Powder-white sandbars and crystal swimming coves",
          },
        ],
        highlights: [
          "Private charter price per boat for up to 6 guests with cushioned bow lounge and sun canopy",
          "Custom-paced island hopping around Railay, Phra Nang Cave Beach, Koh Poda, and Chicken Island",
          "Styled beach picnic setup with fresh tropical fruit, chilled coconuts, and Bluetooth speaker",
          "Snorkelling gear, paddleboard, and attentive local captain included for the full day",
        ],
        stops: [
          {
            id: "nep-pier",
            name: "Ao Nang / Nopparat Thara Pier Boarding",
            description:
              "Meet your private captain and crew after hotel pickup, step aboard the styled wooden longtail, and set course across calm Andaman waters.",
            area: "Ao Nang, Krabi",
            lat: 8.0428,
            lng: 98.8104,
            photos: ["/destinations/krabi.webp"],
          },
          {
            id: "nep-phranang",
            name: "Phra Nang Cave Beach & Railay Cliffs",
            description:
              "Drop anchor beneath dramatic limestone overhangs to swim in emerald water and stroll past the storied Princess Cave shrine.",
            area: "Railay Peninsula, Krabi",
            lat: 8.0056,
            lng: 98.8396,
            photos: ["/destinations/phang-nga.webp"],
          },
          {
            id: "nep-poda",
            name: "Koh Poda Beach Picnic & Sandbar",
            description:
              "Unwind on soft white sand with a curated beach-picnic lunch, chilled drinks, and panoramic views of the iconic offshore sea stack.",
            note: "Your captain times stops to avoid peak midday tour-boat crowds.",
            area: "Koh Poda, Krabi",
            lat: 7.9718,
            lng: 98.809,
            photos: ["/destinations/koh-kood.webp", "/destinations/krabi.webp"],
          },
          {
            id: "nep-chicken",
            name: "Chicken Island & Tub Island Coral Reef",
            description:
              "Snorkel over lively coral gardens teeming with sergeant-major fish and walk the tidal sandbar linking Tub and Mor islands.",
            area: "4 Islands Marine Park, Krabi",
            lat: 7.9547,
            lng: 98.8077,
            photos: ["/destinations/phuket.webp"],
          },
        ],
        included: [
          "Private luxury longtail boat charter with captain and boat assistant",
          "Round-trip hotel transfer in Ao Nang and Krabi Town",
          "Curated beach picnic lunch, tropical fruit platter, coconuts, and soft drinks",
          "Snorkelling masks, life jackets, beach towels, and stand-up paddleboard",
        ],
        excluded: [
          "National Marine Park admission fee (paid directly in cash at the island)",
          "Alcoholic drinks and sunset-extension hours (available on request)",
        ],
        packing: [
          "Swimwear, reef-safe sunscreen, and polarised sunglasses",
          "Waterproof phone case for swimming off the bow",
          "Cash for the Hat Noppharat Thara National Park fee",
        ],
      },
      {
        id: "phuket-similan-islands-speedboat",
        title: "Phuket: Similan Islands Premium Speedboat Day Tour",
        location: "Phuket, Thailand",
        duration: "1 day",
        priceThb: "2,700",
        priceAmount: 2700,
        priceUnit: "per person",
        href: "/tours/phuket-similan-islands-speedboat",
        image: "/destinations/phang-nga.webp",
        departingFrom: "Phuket hotels",
        startTime: "06:30",
        returnTime: "18:00",
        durationHours: 11,
        pickupCoords: { lat: 7.8965, lng: 98.3025 },
        gallery: [
          {
            url: "/destinations/phang-nga.webp",
            caption: "Similan turquoise bays and granite boulders",
          },
          {
            url: "/destinations/phuket.webp",
            caption: "High-speed Andaman crossing from Thap Lamu Pier",
          },
          {
            url: "/destinations/koh-chang.webp",
            caption: "Coral reefs and white-powder island coves",
          },
        ],
        highlights: [
          "Climb to the iconic Sailing Rock viewpoint on Island No. 8 overlooking Donald Duck Bay",
          "Two guided snorkelling stops at crystal-clear reefs where sea turtles are frequently spotted",
          "Includes light pier breakfast, Thai beach lunch box, afternoon snacks, and all snorkelling gear",
          "Comfortable premium speedboat with experienced crew and marine-park briefing",
        ],
        stops: [
          {
            id: "sim-pier",
            name: "Thap Lamu Private Pier Lounge",
            description:
              "Enjoy freshly brewed coffee, pastries, and a route briefing before boarding the twin-engine speedboat to the Andaman Sea.",
            area: "Thai Mueang, Phang Nga",
            lat: 8.573,
            lng: 98.2255,
            photos: ["/destinations/phuket.webp"],
          },
          {
            id: "sim-no8",
            name: "Koh Similan (Island No. 8) & Sailing Rock",
            description:
              "Step onto dazzling white sand at Donald Duck Bay and hike the short granite trail up to Sailing Rock for sweeping turquoise views.",
            area: "Mu Ko Similan National Park",
            lat: 8.6621,
            lng: 97.6416,
            photos: ["/destinations/phang-nga.webp"],
          },
          {
            id: "sim-no9",
            name: "Koh Ba Ngu (Island No. 9) Reef Snorkelling",
            description:
              "Slip into crystalline waters at Christmas Point to float above branching corals, parrotfish, and schools of bluefin trevally.",
            area: "Similan Island No. 9",
            lat: 8.6805,
            lng: 97.6419,
            photos: ["/destinations/koh-chang.webp"],
          },
          {
            id: "sim-no4",
            name: "Koh Miang (Island No. 4) Beach Lunch & Swim",
            description:
              "Relax under casuarina shade at Princess Bay with a freshly prepared Thai lunch and free time to swim before the smooth return crossing.",
            note: "Similan National Park operates seasonally (mid-October to mid-May).",
            area: "Similan Island No. 4",
            lat: 8.5673,
            lng: 97.6383,
            photos: ["/destinations/koh-kood.webp"],
          },
        ],
        included: [
          "Round-trip Phuket hotel transfer and pier lounge breakfast",
          "Premium speedboat crossing with life jackets and snorkelling gear",
          "Similan National Park entrance fees and licensed marine guide",
          "Thai lunch on Island No. 4, soft drinks, fruit, and afternoon snacks",
        ],
        excluded: [
          "Fins rental if desired (masks, snorkels, and beach mats are included)",
          "Personal expenses and optional crew gratuities",
        ],
        packing: [
          "Swimwear, quick-dry towel, and reef-safe sunscreen",
          "Dry bag for phones and cameras",
          "Light windbreaker for the morning boat breeze",
        ],
      },
      {
        id: "krabi-phi-phi-4-islands-sunset-speedboat",
        title: "Krabi: Phi Phi & 4 Islands Sunset Speedboat Tour",
        location: "Krabi, Thailand",
        duration: "1 day",
        priceThb: "2,990",
        priceAmount: 2990,
        priceUnit: "per person",
        href: "/tours/krabi-phi-phi-4-islands-sunset-speedboat",
        image: "/destinations/koh-kood.webp",
        departingFrom: "Krabi / Ao Nang hotels",
        startTime: "09:30",
        returnTime: "19:30",
        durationHours: 10,
        pickupCoords: { lat: 8.0428, lng: 98.8104 },
        gallery: [
          {
            url: "/destinations/koh-kood.webp",
            caption: "Emerald waters of Phi Phi and Krabi islands",
          },
          {
            url: "/destinations/krabi.webp",
            caption: "Dramatic sea cliffs and golden-hour anchorage",
          },
          {
            url: "/destinations/phang-nga.webp",
            caption: "Pileh Lagoon swimming and coral snorkelling",
          },
        ],
        highlights: [
          "Combine the famous Phi Phi archipelago and Krabi's 4 Islands in one unforgettable golden-hour route",
          "Swim in the emerald natural pool of Pileh Lagoon and admire Maya Bay's sheltered cove",
          "Watch the Andaman sunset from Poda Island with a beachside BBQ dinner",
          "Finish with a magical twilight swim among glowing bioluminescent plankton",
        ],
        stops: [
          {
            id: "kpp-maya",
            name: "Maya Bay & Viking Cave",
            description:
              "Walk the wooden boardwalk onto Maya Bay's famous white crescent framed by 100-metre limestone cliffs, then cruise past Viking Cave.",
            area: "Koh Phi Phi Leh",
            lat: 7.678,
            lng: 98.7659,
            photos: ["/destinations/koh-kood.webp"],
          },
          {
            id: "kpp-pileh",
            name: "Pileh Lagoon & Phi Phi Don",
            description:
              "Jump straight from the speedboat into calm jade water surrounded by sheer cliffs, followed by a relaxed Thai lunch on Phi Phi Don.",
            area: "Phi Phi Islands, Krabi",
            lat: 7.6848,
            lng: 98.7695,
            photos: ["/destinations/phang-nga.webp"],
          },
          {
            id: "kpp-bamboo",
            name: "Bamboo Island Coral Garden",
            description:
              "Snorkel over bright coral heads and relax on Bamboo Island's wide coral-sand shoreline as afternoon crowds thin out.",
            area: "Koh Mai Phai, Krabi",
            lat: 7.8168,
            lng: 98.7947,
            photos: ["/destinations/krabi.webp"],
          },
          {
            id: "kpp-sunset",
            name: "Koh Poda Sunset BBQ & Night Plankton",
            description:
              "Enjoy grilled seafood and chicken skewers as the sky turns amber over Krabi, then dip into sheltered waters to spot shimmering bioluminescence.",
            note: "Plankton visibility varies naturally with moon phase and sea conditions.",
            area: "4 Islands, Krabi",
            lat: 7.9718,
            lng: 98.809,
            photos: ["/destinations/phuket.webp"],
          },
        ],
        included: [
          "Hotel pickup and drop-off in Ao Nang, Klong Muang, and Krabi Town",
          "Speedboat cruise, English-speaking guide, and snorkelling masks",
          "Thai lunch on Phi Phi Don plus sunset beach BBQ dinner",
          "Drinking water, chilled soft drinks, and seasonal tropical fruit",
        ],
        excluded: [
          "Phi Phi National Park fee (400 THB per adult, payable at the pier)",
          "Personal snacks, beach chairs, and optional tips",
        ],
        packing: [
          "Swimwear, towel, and light cover-up for the evening breeze",
          "Reef-safe sunscreen and sunglasses",
          "Waterproof pouch for phone and park-fee cash",
        ],
      },
      {
        id: "phuket-phi-phi-maya-koh-khai-catamaran",
        title: "Phuket: Phi Phi, Maya, Koh Khai Day Tour by Speed Catamaran",
        location: "Phuket, Thailand",
        duration: "1 day",
        priceThb: "3,800",
        priceAmount: 3800,
        priceUnit: "per person",
        href: "/tours/phuket-phi-phi-maya-koh-khai-catamaran",
        image: "/destinations/phuket.webp",
        departingFrom: "Phuket hotels",
        startTime: "07:30",
        returnTime: "17:30",
        durationHours: 10,
        pickupCoords: { lat: 7.9595, lng: 98.3965 },
        gallery: [
          {
            url: "/destinations/phuket.webp",
            caption: "Twin-hull speed catamaran departing Phuket",
          },
          {
            url: "/destinations/koh-kood.webp",
            caption: "Maya Bay and turquoise Andaman lagoons",
          },
          {
            url: "/destinations/surat-thani.webp",
            caption: "Sunny shallow reefs at Koh Khai Nok",
          },
        ],
        highlights: [
          "Smoother, roomier crossing aboard a modern speed catamaran with shaded lounge seating",
          "Visit Maya Bay, Pileh Lagoon, Monkey Beach, and Koh Khai Nok in a single seamless day",
          "Includes marina lounge breakfast, beachfront buffet lunch on Phi Phi Don, and snorkelling gear",
          "Family-friendly shallow-water reef stop at Koh Khai Nok ideal for relaxed swimming",
        ],
        stops: [
          {
            id: "cat-marina",
            name: "Phuket Marina Lounge & Catamaran Departure",
            description:
              "Start with light pastries and espresso at the marina lounge before boarding the high-stability speed catamaran.",
            area: "East Coast Marina, Phuket",
            lat: 7.9595,
            lng: 98.3965,
            photos: ["/destinations/phuket.webp"],
          },
          {
            id: "cat-maya",
            name: "Maya Bay & Pileh Lagoon",
            description:
              "Stroll Maya Bay's pristine crescent and swim straight off the catamaran's stern ladder inside tranquil Pileh Lagoon.",
            area: "Koh Phi Phi Leh",
            lat: 7.678,
            lng: 98.7659,
            photos: ["/destinations/koh-kood.webp"],
          },
          {
            id: "cat-phiphidon",
            name: "Phi Phi Don Beachfront Lunch & Monkey Beach",
            description:
              "Pause at Monkey Beach for photos from the boat, then enjoy an international and Thai seaside buffet on Phi Phi Don.",
            area: "Koh Phi Phi Don",
            lat: 7.743,
            lng: 98.7684,
            photos: ["/destinations/krabi.webp"],
          },
          {
            id: "cat-khai",
            name: "Koh Khai Nok Reef Swim & Beach Chill",
            description:
              "Spend the late afternoon swimming among friendly reef fish in waist-deep water before the swift hop back to Phuket.",
            area: "Koh Khai Nok, Phang Nga Bay",
            lat: 7.8935,
            lng: 98.5112,
            photos: ["/destinations/surat-thani.webp"],
          },
        ],
        included: [
          "Round-trip Phuket hotel transfer and marina breakfast",
          "Modern speed catamaran passage with crew and English-speaking guide",
          "Beachfront buffet lunch, chilled drinks, fruit, and snorkelling set",
          "National park fees and marine travel insurance",
        ],
        excluded: [
          "Optional longtail boat photo loop inside Pileh Lagoon",
          "Beach-chair rentals on Koh Khai and optional crew tips",
        ],
        packing: [
          "Swimsuit, beach towel, and high-SPF reef-safe sunscreen",
          "Sunglasses, sun hat, and light flip-flops",
          "Small cash for island coconuts or optional longtail ride",
        ],
      },
    ],
  },
  {
    id: "culture-food-local-experience",
    title: "Culture, Food & Local Experience",
    subtitle: "Experience the local side",
    bannerImage: "/destinations/chiang-mai.webp",
    href: "/trips?category=culture-food-local-experience",
    tours: [
      {
        id: "phuket-naidee-thai-cooking-class",
        title: "Phuket: Naidee Thai Cooking Class with Chef Ern",
        location: "Phuket, Thailand",
        duration: "1 day",
        priceThb: "1,800",
        priceAmount: 1800,
        priceUnit: "per person",
        href: "/tours/phuket-naidee-thai-cooking-class",
        image: "/destinations/phuket.webp",
        departingFrom: "Phuket hotels",
        startTime: "09:00",
        returnTime: "13:30",
        durationHours: 4,
        pickupCoords: { lat: 7.8965, lng: 98.3025 },
        gallery: [
          {
            url: "/destinations/phuket.webp",
            caption: "Open-air Phuket kitchen and fresh market herbs",
          },
          {
            url: "/destinations/chiang-mai.webp",
            caption: "Hand-pounded curry paste and wok cooking",
          },
          {
            url: "/destinations/surat-thani.webp",
            caption: "Southern Thai flavours and tropical ingredients",
          },
        ],
        highlights: [
          "Tour a bustling local Phuket market with Chef Ern to smell and taste regional herbs and spices",
          "Cook 4 authentic Thai dishes from scratch at your own personal wok station",
          "Pound fresh curry paste by hand using a traditional granite mortar and pestle",
          "Take home a printed recipe booklet so you can recreate every dish back home",
        ],
        stops: [
          {
            id: "naidee-market",
            name: "Local Phuket Fresh Market Walk",
            description:
              "Explore stalls stacked with galangal, kaffir lime leaves, holy basil, and coconut cream while Chef Ern explains how locals shop for freshness.",
            area: "Kathu / Patong, Phuket",
            lat: 7.8919,
            lng: 98.3016,
            photos: ["/destinations/phuket.webp"],
          },
          {
            id: "naidee-prep",
            name: "Naidee Garden Kitchen & Curry Paste Prep",
            description:
              "Sip chilled lemongrass tea in the breezy garden pavilion, then grind aromatic chillies, shallots, and lemongrass into fresh curry paste.",
            area: "Kathu, Phuket",
            lat: 7.9082,
            lng: 98.334,
            photos: ["/destinations/chiang-mai.webp"],
          },
          {
            id: "naidee-feast",
            name: "Hands-On Wok Cooking & Tasting Table",
            description:
              "Master classic dishes such as Pad Thai, Tom Yum, Green Curry, and Mango Sticky Rice, then sit down together to feast on your creations.",
            note: "Vegetarian, vegan, and gluten-free ingredient swaps happily prepared.",
            area: "Naidee Cooking Studio, Phuket",
            lat: 7.9086,
            lng: 98.3344,
            photos: ["/destinations/surat-thani.webp"],
          },
        ],
        included: [
          "Round-trip hotel transfer from Patong, Kata, Karon, and Phuket Town",
          "Guided local fresh-market tour with Chef Ern",
          "All fresh ingredients, personal cooking station, and apron",
          "4-course self-cooked Thai meal, welcome drink, and printed recipe book",
        ],
        excluded: [
          "Surcharge for remote northern Phuket resorts (quoted in advance)",
          "Additional beverages and personal market purchases",
        ],
        packing: [
          "Arrive hungry — portions are generous",
          "Comfortable breathable clothing and closed-toe shoes or sandals",
          "Note any allergies or dietary preferences when booking",
        ],
      },
      {
        id: "thai-bus-food-bangkok-highlights",
        title: "Thai Bus Food Bangkok Highlights Tour",
        location: "Bangkok, Thailand",
        duration: "1 day",
        priceThb: "1,490",
        priceAmount: 1490,
        priceUnit: "per person",
        href: "/tours/thai-bus-food-bangkok-highlights",
        image: "/destinations/bangkok.webp",
        departingFrom: "Bangkok hotels",
        startTime: "11:30",
        returnTime: "13:30",
        durationHours: 2,
        pickupCoords: { lat: 13.7303, lng: 100.5137 },
        gallery: [
          {
            url: "/destinations/bangkok.webp",
            caption: "Sightseeing dining bus past Bangkok landmarks",
          },
          {
            url: "/destinations/ayutthaya.webp",
            caption: "Historic Rattanakosin temples and avenues",
          },
          {
            url: "/destinations/chiang-rai.webp",
            caption: "Curated multi-course Thai tasting menu",
          },
        ],
        highlights: [
          "Dine on Michelin-recognised Bangkok classics while cruising past over 20 illuminated landmarks",
          "Panoramic upper-deck tables with air-conditioned comfort and live English cultural commentary",
          "Glide smoothly past Chinatown, Hua Lamphong, Democracy Monument, the Giant Swing, and the Grand Palace",
          "Choice of lunch, afternoon tea, or evening sightseeing departures available on request",
        ],
        stops: [
          {
            id: "tbf-rivercity",
            name: "River City Bangkok Departure",
            description:
              "Check in at River City pier and take your panoramic upper-deck seat as your welcome appetizer and Thai iced tea are served.",
            area: "Si Phraya, Bangkok",
            lat: 13.7303,
            lng: 100.5137,
            photos: ["/destinations/bangkok.webp"],
          },
          {
            id: "tbf-chinatown",
            name: "Wat Traimit & Yaowarat Chinatown Loop",
            description:
              "Roll past the Golden Buddha temple and historic shophouses of Yaowarat while enjoying aromatic Pad Thai and crispy local starters.",
            area: "Samphanthawong, Bangkok",
            lat: 13.7412,
            lng: 100.5082,
            photos: ["/destinations/ayutthaya.webp"],
          },
          {
            id: "tbf-rattanakosin",
            name: "Rattanakosin Royal Avenue & Grand Palace Views",
            description:
              "Admire the Giant Swing, Democracy Monument, and gleaming palace walls from elevated windows as mango sticky rice arrives for dessert.",
            area: "Phra Nakhon, Bangkok",
            lat: 13.7567,
            lng: 100.5018,
            photos: ["/destinations/chiang-rai.webp"],
          },
        ],
        included: [
          "2-hour panoramic double-decker Thai Bus Food sightseeing loop",
          "Curated multi-course Thai tasting menu including dessert and soft drink",
          "Live English-speaking host sharing Bangkok food and temple stories",
          "Reserved window-view table and onboard Wi-Fi",
        ],
        excluded: [
          "Hotel-to-River City private transfer (can be added via Waydidi)",
          "Alcoholic drinks and additional à la carte beverages",
        ],
        packing: [
          "Smart-casual comfortable clothes (the cabin is air-conditioned)",
          "Phone or camera ready for elevated city views",
          "Let us know any food allergies or vegetarian needs in advance",
        ],
      },
      {
        id: "krabi-kayaking-klong-root-viewpoint",
        title: "Krabi Kayaking Klong Root Viewpoint",
        location: "Krabi, Thailand",
        duration: "1 day",
        priceThb: "480",
        priceAmount: 480,
        priceUnit: "per person",
        href: "/tours/krabi-kayaking-klong-root-viewpoint",
        image: "/destinations/krabi.webp",
        departingFrom: "Krabi / Ao Nang hotels",
        startTime: "08:30",
        returnTime: "12:00",
        durationHours: 3,
        pickupCoords: { lat: 8.0428, lng: 98.8104 },
        gallery: [
          {
            url: "/destinations/krabi.webp",
            caption: "Crystal-clear freshwater canal paddling in Krabi",
          },
          {
            url: "/destinations/khao-yai.webp",
            caption: "Submerged tree roots and shaded tropical jungle",
          },
          {
            url: "/destinations/phang-nga.webp",
            caption: "Limestone peak reflections at Nong Thale",
          },
        ],
        highlights: [
          "Paddle effortlessly through crystal-clear spring water over mossy submerged jungle roots",
          "Spot kingfishers, colourful dragonflies, and glassy limestone reflections along calm waterways",
          "Swim in a cool natural freshwater spring surrounded by lush forest canopy",
          "Beginner-friendly route with stable sit-on-top kayaks and attentive local guides",
        ],
        stops: [
          {
            id: "kr-pier",
            name: "Klong Root Canal Launch & Safety Briefing",
            description:
              "Collect your kayak, dry bag, and life jacket, and get quick paddling tips before gliding onto the glassy green waterway.",
            area: "Nong Thale, Krabi",
            lat: 8.0819,
            lng: 98.8136,
            photos: ["/destinations/krabi.webp"],
          },
          {
            id: "kr-spring",
            name: "Clear Water Canal & Natural Spring Lagoon",
            description:
              "Drift through overhanging bamboo tunnels where crystal spring water reveals sandy beds and ancient roots below, with time to jump in for a swim.",
            area: "Klong Nam Sai, Krabi",
            lat: 8.0846,
            lng: 98.8169,
            photos: ["/destinations/khao-yai.webp"],
          },
          {
            id: "kr-viewpoint",
            name: "Nong Thale Limestone Viewpoint & Fruit Break",
            description:
              "Pause at the tranquil lake overlook framed by jagged karst towers for chilled watermelon, pineapple, and photos before returning to your hotel.",
            area: "Nong Thale, Krabi",
            lat: 8.0766,
            lng: 98.8045,
            photos: ["/destinations/phang-nga.webp"],
          },
        ],
        included: [
          "Sit-on-top kayak, paddle, life jacket, and waterproof dry bag",
          "Local English-speaking kayaking guide",
          "Fresh tropical fruit, chilled drinking water, and Klong Root canal entry",
          "Basic travel accident insurance",
        ],
        excluded: [
          "Hotel pickup from Klong Muang or Krabi Town (available on request)",
          "Personal towels and optional guide tips",
        ],
        packing: [
          "Swimwear or quick-dry shorts and T-shirt",
          "Water shoes or strapped sandals",
          "Sunscreen, sunglasses strap, and a light towel",
        ],
      },
      {
        id: "thai-charm-cooking-class-krabi",
        title: "Thai Charm Cooking Class in Krabi",
        location: "Krabi, Thailand",
        duration: "1 day",
        priceThb: "1,350",
        priceAmount: 1350,
        priceUnit: "per person",
        href: "/tours/thai-charm-cooking-class-krabi",
        image: "/destinations/hua-hin.webp",
        departingFrom: "Krabi / Ao Nang hotels",
        startTime: "09:00",
        returnTime: "13:30",
        durationHours: 4,
        pickupCoords: { lat: 8.0428, lng: 98.8104 },
        gallery: [
          {
            url: "/destinations/hua-hin.webp",
            caption: "Authentic home-style Thai kitchen in Ao Nang",
          },
          {
            url: "/destinations/krabi.webp",
            caption: "Fresh Krabi market herbs and coastal spices",
          },
          {
            url: "/destinations/lamphun.webp",
            caption: "Traditional mortar-pounded curries and stir-fries",
          },
        ],
        highlights: [
          "Hand-pick your own 5-dish menu from classic curries, stir-fries, soups, and Thai desserts",
          "Visit a local Krabi herb garden and fresh market to learn authentic Southern Thai ingredients",
          "Cook individually at a shaded open-air teak kitchen with friendly step-by-step guidance",
          "Leave full and inspired with a digital and printed recipe guide for every dish",
        ],
        stops: [
          {
            id: "tc-market",
            name: "Krabi Local Market & Herb Garden Intro",
            description:
              "Stroll past fragrant bundles of Thai basil, tamarind, and freshly grated coconut while your instructor shares everyday kitchen secrets.",
            area: "Ao Nang / Krabi Town",
            lat: 8.0626,
            lng: 98.9163,
            photos: ["/destinations/krabi.webp"],
          },
          {
            id: "tc-kitchen",
            name: "Thai Charm Open-Air Kitchen Session",
            description:
              "Prepare your chosen curry paste from scratch and master wok heat control across soups, stir-fries, and crispy spring rolls.",
            area: "Ao Nang, Krabi",
            lat: 8.0434,
            lng: 98.8261,
            photos: ["/destinations/hua-hin.webp"],
          },
          {
            id: "tc-dining",
            name: "Garden Dining Pavilion & Mango Sticky Rice",
            description:
              "Finish by steaming sweet coconut sticky rice with ripe Krabi mango, then enjoy your full home-cooked feast in the garden.",
            note: "Halal, vegetarian, and vegan menus available on request.",
            area: "Ao Nang, Krabi",
            lat: 8.0439,
            lng: 98.8266,
            photos: ["/destinations/lamphun.webp"],
          },
        ],
        included: [
          "Round-trip hotel transfer in Ao Nang and Krabi Town",
          "All fresh produce, herbs, and individual wok station",
          "5 self-cooked Thai dishes plus herbal welcome drink and water",
          "Take-home Thai Charm recipe booklet and certificate",
        ],
        excluded: [
          "Transfer surcharge for Tubkaek or Railay pier areas",
          "Additional soft drinks or alcoholic beverages",
        ],
        packing: [
          "Light, comfortable clothes for open-air cooking",
          "Small appetite-free breakfast so you can enjoy all 5 dishes",
          "Dietary notes shared in advance when booking",
        ],
      },
    ],
  },
];

export function getAllStagingTours(): readonly StagingTourItem[] {
  return STAGING_TOUR_GROUPS.flatMap((group) => group.tours);
}

export function getStagingTourBySlug(slug: string): StagingTourItem | undefined {
  return getAllStagingTours().find((tour) => tour.id === slug);
}
