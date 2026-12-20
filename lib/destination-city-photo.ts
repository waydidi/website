export const DEFAULT_DESTINATION_PHOTO = "/destinations/bangkok.webp";

type CityPhotoRule = {
  slug: string;
  patterns: readonly RegExp[];
};

// Ordered from specific coastal/island/airport keywords to broad provinces so
// e.g. "Ao Nang" resolves to Krabi, "Patong" to Phuket, and "Suvarnabhumi" to Bangkok.
const CITY_PHOTO_RULES: readonly CityPhotoRule[] = [
  {
    slug: "krabi",
    patterns: [
      /\bkrabi\b/i,
      /\bao\s*nang\b/i,
      /\brailay\b/i,
      /\bphi\s*phi\b/i,
      /\bko(?:h)?\s*lanta\b/i,
      /\bklong\s*muang\b/i,
      /\btubkaek\b/i,
      /กระบี่/,
    ],
  },
  {
    slug: "phuket",
    patterns: [
      /\bphuket\b/i,
      /\bpatong\b/i,
      /\bkata\b/i,
      /\bkaron\b/i,
      /\bkamala\b/i,
      /\brawai\b/i,
      /\bbang\s*tao\b/i,
      /\bsurin\s*beach\b/i,
      /\bmai\s*khao\b/i,
      /\bchalong\b/i,
      /\bhkt\b/i,
      /ภูเก็ต/,
    ],
  },
  {
    slug: "pattaya",
    patterns: [
      /\bpattaya\b/i,
      /\bjomtien\b/i,
      /\bnaklua\b/i,
      /\bu-?tapao\b/i,
      /\bsattahip\b/i,
      /\bko(?:h)?\s*larn\b/i,
      /พัทยา/,
    ],
  },
  {
    slug: "hua-hin",
    patterns: [
      /\bhua[\s-]*hin\b/i,
      /\bcha[\s-]*am\b/i,
      /\bpranburi\b/i,
      /หัวหิน/,
    ],
  },
  {
    slug: "phang-nga",
    patterns: [
      /\bphang[\s-]*nga\b/i,
      /\bkhao\s*lak\b/i,
      /\bsimilan\b/i,
      /\bko(?:h)?\s*yao\b/i,
      /พังงา/,
    ],
  },
  {
    slug: "chiang-mai",
    patterns: [
      /\bchiang[\s-]*mai\b/i,
      /\bnimman\b/i,
      /\bmae\s*rim\b/i,
      /\bdoi\s*suthep\b/i,
      /\bcnx\b/i,
      /เชียงใหม่/,
    ],
  },
  {
    slug: "chiang-rai",
    patterns: [
      /\bchiang[\s-]*rai\b/i,
      /\bmae\s*sai\b/i,
      /\bgolden\s*triangle\b/i,
      /เชียงราย/,
    ],
  },
  {
    slug: "ayutthaya",
    patterns: [/\bayutthaya\b/i, /\bphra\s*nakhon\s*si\s*ayutthaya\b/i, /อยุธยา/],
  },
  {
    slug: "kanchanaburi",
    patterns: [/\bkanchanaburi\b/i, /\berawan\b/i, /\briver\s*kwai\b/i, /กาญจนบุรี/],
  },
  {
    slug: "khao-yai",
    patterns: [/\bkhao[\s-]*yai\b/i, /\bpak\s*chong\b/i, /เขาใหญ่/],
  },
  {
    slug: "koh-chang",
    patterns: [/\bko(?:h)?[\s-]*chang\b/i, /เกาะช้าง/],
  },
  {
    slug: "koh-kood",
    patterns: [/\bko(?:h)?[\s-]*(?:kood|kut)\b/i, /เกาะกูด/],
  },
  {
    slug: "surat-thani",
    patterns: [
      /\bsurat[\s-]*thani\b/i,
      /\bko(?:h)?[\s-]*samui\b/i,
      /\bko(?:h)?[\s-]*phangan\b/i,
      /\bko(?:h)?[\s-]*tao\b/i,
      /\bdon\s*sak\b/i,
      /สุราษฎร์ธานี/,
    ],
  },
  {
    slug: "rayong",
    patterns: [/\brayong\b/i, /\bko(?:h)?[\s-]*samet\b/i, /\bban\s*phe\b/i, /ระยอง/],
  },
  {
    slug: "chonburi",
    patterns: [
      /\bchon\s*buri\b/i,
      /\bchonburi\b/i,
      /\bbang\s*saen\b/i,
      /\bsi\s*racha\b/i,
      /\bsriracha\b/i,
      /\blaem\s*chabang\b/i,
      /ชลบุรี/,
    ],
  },
  {
    slug: "trat",
    patterns: [/\btrat\b/i, /ตราด/],
  },
  {
    slug: "lamphun",
    patterns: [/\blamphun\b/i, /ลำพูน/],
  },
  {
    slug: "saraburi",
    patterns: [/\bsaraburi\b/i, /สระบุรี/],
  },
  {
    slug: "bangkok",
    patterns: [
      /\bbangkok\b/i,
      /\bsuvarnabhumi\b/i,
      /\bdon\s*mueang\b/i,
      /\bsukhumvit\b/i,
      /\bsilom\b/i,
      /\bsiam\b/i,
      /\bsathorn\b/i,
      /\basok(?:e)?\b/i,
      /\bratchada\b/i,
      /\bpratunam\b/i,
      /\bthonburi\b/i,
      /\bbkk\b/i,
      /\bdmk\b/i,
      /กรุงเทพ/,
      /สุวรรณภูมิ/,
      /ดอนเมือง/,
    ],
  },
];

export function destinationCityPhoto(placeText: string | null | undefined): string {
  const input = (placeText ?? "").trim();
  if (!input) return DEFAULT_DESTINATION_PHOTO;
  for (const rule of CITY_PHOTO_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(input))) {
      return `/destinations/${rule.slug}.webp`;
    }
  }
  return DEFAULT_DESTINATION_PHOTO;
}

export function shortDestinationPlace(value: string): string {
  return value.split(",")[0]?.trim() || value.trim();
}

export function formatAccountGateDestination({
  serviceType,
  pickup,
  dropoff,
  bookedHours,
}: {
  serviceType: "transfer" | "hourly";
  pickup: string;
  dropoff: string;
  bookedHours: number;
}): string {
  const origin = shortDestinationPlace(pickup);
  const destination = shortDestinationPlace(dropoff);
  if (serviceType === "hourly") {
    if (origin && destination) return `${origin} to ${destination} (${bookedHours} hours)`;
    return origin ? `${origin} (${bookedHours} hours)` : `${bookedHours} hours private driver`;
  }
  if (origin && destination) return `${origin} to ${destination}`;
  return destination || origin || "Thailand";
}
