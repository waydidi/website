export type StagingTourItem = {
  id: string;
  title: string;
  location: string;
  duration: string;
  priceThb: string;
  href: string;
  image: string;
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
    href: "/destinations",
    tours: [
      {
        id: "bangkok-elephant-experience",
        title: "Bangkok Elephant Experience at Bangkok Elephant Park",
        location: "Bangkok, Thailand",
        duration: "1 day",
        priceThb: "1,900",
        href: "/destinations/bangkok",
        image: "/destinations/bangkok.webp",
      },
      {
        id: "living-green-elephant-chonburi",
        title:
          "Living Green Elephant Sanctuary Chonburi Experience from Bangkok or Pattaya",
        location: "Bangkok, Thailand",
        duration: "1 day",
        priceThb: "1,800",
        href: "/destinations/pattaya",
        image: "/destinations/chonburi.webp",
      },
      {
        id: "bangkok-floating-market-food-bus",
        title: "Bangkok: Floating Market & Railway Ride By Food Bus",
        location: "Bangkok, Thailand",
        duration: "1 day",
        priceThb: "1,990",
        href: "/destinations/bangkok",
        image: "/destinations/ayutthaya.webp",
      },
      {
        id: "bangkok-highlights-grand-palace-river-cruise",
        title:
          "One Day Trip: Bangkok Highlights Tour: Grand Palace, Wat Arun, Big Buddha & River Cruise With Lunch & Shared Transfer",
        location: "Bangkok, Thailand",
        duration: "1 day",
        priceThb: "2,199",
        href: "/destinations/bangkok",
        image: "/destinations/kanchanaburi.webp",
      },
    ],
  },
  {
    id: "boat-island-experiences",
    title: "Boat & Island Experiences",
    subtitle: "Discover Thailand by Sea",
    bannerImage: "/destinations/krabi.webp",
    href: "/destinations/krabi",
    tours: [
      {
        id: "neptune-private-luxury-longtail-krabi",
        title: "Neptune Private Luxury Longtail Boat Tour",
        location: "Krabi, Thailand",
        duration: "1 day",
        priceThb: "7,500",
        href: "/destinations/krabi",
        image: "/destinations/krabi.webp",
      },
      {
        id: "phuket-similan-islands-speedboat",
        title: "Phuket: Similan Islands Premium Speedboat Day Tour",
        location: "Phuket, Thailand",
        duration: "1 day",
        priceThb: "2,700",
        href: "/destinations/phuket",
        image: "/destinations/phang-nga.webp",
      },
      {
        id: "krabi-phi-phi-4-islands-sunset-speedboat",
        title: "Krabi: Phi Phi & 4 Islands Sunset Speedboat Tour",
        location: "Krabi, Thailand",
        duration: "1 day",
        priceThb: "2,990",
        href: "/destinations/krabi",
        image: "/destinations/koh-kood.webp",
      },
      {
        id: "phuket-phi-phi-maya-koh-khai-catamaran",
        title: "Phuket: Phi Phi, Maya, Koh Khai Day Tour by Speed Catamaran",
        location: "Phuket, Thailand",
        duration: "1 day",
        priceThb: "3,800",
        href: "/destinations/phuket",
        image: "/destinations/phuket.webp",
      },
    ],
  },
  {
    id: "culture-food-local-experience",
    title: "Culture, Food & Local Experience",
    subtitle: "Experience the local side",
    bannerImage: "/destinations/chiang-mai.webp",
    href: "/destinations",
    tours: [
      {
        id: "phuket-naidee-thai-cooking-class",
        title: "Phuket: Naidee Thai Cooking Class with Chef Ern",
        location: "Phuket, Thailand",
        duration: "1 day",
        priceThb: "1,800",
        href: "/destinations/phuket",
        image: "/destinations/phuket.webp",
      },
      {
        id: "thai-bus-food-bangkok-highlights",
        title: "Thai Bus Food Bangkok Highlights Tour",
        location: "Bangkok, Thailand",
        duration: "1 day",
        priceThb: "1,490",
        href: "/destinations/bangkok",
        image: "/destinations/bangkok.webp",
      },
      {
        id: "krabi-kayaking-klong-root-viewpoint",
        title: "Krabi Kayaking Klong Root Viewpoint",
        location: "Krabi, Thailand",
        duration: "1 day",
        priceThb: "480",
        href: "/destinations/krabi",
        image: "/destinations/krabi.webp",
      },
      {
        id: "thai-charm-cooking-class-krabi",
        title: "Thai Charm Cooking Class in Krabi",
        location: "Krabi, Thailand",
        duration: "1 day",
        priceThb: "1,350",
        href: "/destinations/krabi",
        image: "/destinations/hua-hin.webp",
      },
    ],
  },
];
