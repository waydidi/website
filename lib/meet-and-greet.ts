import { AIRPORT_FREE_WAIT_MINUTES } from "@/lib/waiting-policy";

// Single source of truth for Waydidi Airport Meet & Greet meeting points (BKK & DMK).
// Kept pure (no DB/Worker imports) so unit tests verify every gate, terminal, and URL directly.

export type AirportCode = "BKK" | "DMK";

export type AirportMeetingPoint = {
  id: string;
  terminalLabel: string;
  flightType: string;
  floor: string;
  gate: string;
  landmark: string;
  summary: string;
  /** Short step sequence inside the terminal schematic. */
  flowSteps: readonly string[];
  copyText: string;
};

export type AirportMeetGuide = {
  code: AirportCode;
  slug: "bkk" | "dmk";
  name: string;
  thaiName: string;
  badge: string;
  tagline: string;
  freeWaitMinutes: number;
  mapsUrl: string;
  meetingPoints: readonly AirportMeetingPoint[];
  arrivalSteps: readonly { title: string; detail: string }[];
  helpfulTips: readonly string[];
};

export const MEET_AND_GREET_AIRPORTS: readonly AirportMeetGuide[] = [
  {
    code: "BKK",
    slug: "bkk",
    name: "Suvarnabhumi Airport",
    thaiName: "ท่าอากาศยานสุวรรณภูมิ",
    badge: "BKK · Main International Hub",
    tagline: "Meet your Waydidi driver inside the air-conditioned Arrivals Hall on Level 2 at Gate 3.",
    freeWaitMinutes: AIRPORT_FREE_WAIT_MINUTES,
    mapsUrl: "https://www.google.com/maps/search/?api=1&query=Suvarnabhumi+Airport+Arrivals+Gate+3+Bangkok",
    meetingPoints: [
      {
        id: "bkk-level2-gate3",
        terminalLabel: "Main Passenger Terminal (International & Domestic)",
        flightType: "All arrivals",
        floor: "Level 2 · Arrivals Hall",
        gate: "Gate 3",
        landmark: "Inside the Arrivals Hall between Gate 3 and Gate 4, near the ATTA / Tourism Information area",
        summary:
          "After customs and baggage claim, stay inside Level 2 and walk toward Gate 3. Your driver or airport representative waits inside the terminal holding a Waydidi name sign.",
        flowSteps: [
          "Immigration & Baggage",
          "Customs Exit (Level 2)",
          "Walk inside to Gate 3",
          "Meet Waydidi Name Sign",
        ],
        copyText:
          "Waydidi Meet & Greet — Suvarnabhumi Airport (BKK): Level 2 Arrivals Hall, Gate 3 (inside the terminal between Gate 3 and Gate 4, near the ATTA desk). Look for your driver holding your Waydidi name sign.",
      },
    ],
    arrivalSteps: [
      {
        title: "Clear immigration and collect your bags",
        detail: `No need to rush — every BKK pickup includes ${AIRPORT_FREE_WAIT_MINUTES} minutes of free waiting starting from your flight's actual landing time.`,
      },
      {
        title: "Connect your phone after landing",
        detail:
          "Turn on mobile data or free AOT Airport Wi-Fi and check your Waydidi booking confirmation or WhatsApp messages for any live driver update.",
      },
      {
        title: "Walk inside Level 2 to Gate 3",
        detail:
          "Exit customs into the main Level 2 Arrivals Hall and follow the overhead gate signs toward Gate 3 (do not go downstairs to the public taxi queue on Level 1).",
      },
      {
        title: "Spot your name sign & confirm your driver",
        detail:
          "Look for your confirmed Meet & Greet sign name (or lead passenger's name). Confirm your booking reference with the driver before walking together to the car.",
      },
    ],
    helpfulTips: [
      "Stay on Level 2 (Arrivals) — the public taxi stand is on Level 1, while private Meet & Greet pickups meet inside Level 2 at Gate 3.",
      "Always check your Waydidi confirmation message in case operations confirm an alternate gate for your specific flight.",
      "Do not follow unverified solicitors offering rides inside the hall; Waydidi drivers always confirm your booking name and reference.",
    ],
  },
  {
    code: "DMK",
    slug: "dmk",
    name: "Don Mueang International Airport",
    thaiName: "ท่าอากาศยานดอนเมือง",
    badge: "DMK · Terminal 1 & Terminal 2",
    tagline:
      "Meet your Waydidi driver inside the Level 1 Arrivals Hall — Gate 5 for International (Terminal 1) or Gate 11 for Domestic (Terminal 2).",
    freeWaitMinutes: AIRPORT_FREE_WAIT_MINUTES,
    mapsUrl: "https://www.google.com/maps/search/?api=1&query=Don+Mueang+International+Airport+Terminal+1+Gate+5",
    meetingPoints: [
      {
        id: "dmk-t1-gate5",
        terminalLabel: "Terminal 1 · International Arrivals",
        flightType: "International flights",
        floor: "Level 1 · Arrivals Hall",
        gate: "Gate 5",
        landmark: "Inside Terminal 1 Arrivals Hall at Gate 5, right after exiting International Customs",
        summary:
          "Exit International Customs on Level 1 into the public Arrivals Hall and walk toward Gate 5. Your driver waits inside the terminal with your Waydidi name sign.",
        flowSteps: [
          "International Immigration",
          "Baggage & Customs (L1)",
          "Terminal 1 · Gate 5",
          "Meet Waydidi Name Sign",
        ],
        copyText:
          "Waydidi Meet & Greet — Don Mueang Airport (DMK) Terminal 1 (International): Level 1 Arrivals Hall, Gate 5. Look for your driver holding your Waydidi name sign.",
      },
      {
        id: "dmk-t2-gate11",
        terminalLabel: "Terminal 2 · Domestic Arrivals",
        flightType: "Domestic flights",
        floor: "Level 1 · Arrivals Hall",
        gate: "Gate 11",
        landmark: "Inside Terminal 2 Arrivals Hall at Gate 11, after exiting Domestic Baggage Claim",
        summary:
          "Collect your luggage at Domestic Baggage Claim, exit into the Level 1 Arrivals Hall, and head to Gate 11 where your driver waits with your name sign.",
        flowSteps: [
          "Domestic Arrival",
          "Baggage Claim (Level 1)",
          "Terminal 2 · Gate 11",
          "Meet Waydidi Name Sign",
        ],
        copyText:
          "Waydidi Meet & Greet — Don Mueang Airport (DMK) Terminal 2 (Domestic): Level 1 Arrivals Hall, Gate 11. Look for your driver holding your Waydidi name sign.",
      },
    ],
    arrivalSteps: [
      {
        title: "Check whether you land at Terminal 1 or Terminal 2",
        detail:
          "International flights arrive at Terminal 1 (Gate 5) and domestic Thailand flights arrive at Terminal 2 (Gate 11). Both terminals are connected indoors on Level 1.",
      },
      {
        title: "Collect your luggage and switch on your phone",
        detail: `Your DMK transfer includes ${AIRPORT_FREE_WAIT_MINUTES} minutes of free waiting from actual flight landing time. Connect to free airport Wi-Fi or roaming to receive driver updates.`,
      },
      {
        title: "Head to Gate 5 (T1) or Gate 11 (T2) on Level 1",
        detail:
          "Exit baggage claim into the Level 1 Arrivals Hall and follow the numbered gate signs above the glass exits to Gate 5 (International) or Gate 11 (Domestic).",
      },
      {
        title: "Spot your name sign and head to your car",
        detail:
          "Look for your Waydidi Meet & Greet sign name, verify your booking reference with your driver, and let them help with your luggage to the pickup bay.",
      },
    ],
    helpfulTips: [
      "Terminal 1 (International) and Terminal 2 (Domestic) are linked by an indoor walkway — check your airline and flight number before walking to the gate.",
      "Always double-check your booking confirmation or WhatsApp message in case operations assign a different meeting gate on the day.",
      "Stay near Gate 5 or Gate 11 if you cannot spot your driver right away and message Waydidi support with your booking reference.",
    ],
  },
] as const;

export const MEET_AND_GREET_FAQ: readonly { q: string; a: string }[] = [
  {
    q: "Is Meet & Greet with a name sign included in my transfer price?",
    a: "Yes. Standard airport Meet & Greet with a name sign is included at no extra charge with every Waydidi airport transfer from Suvarnabhumi (BKK) and Don Mueang (DMK).",
  },
  {
    q: "Where exactly do I meet my driver at Suvarnabhumi Airport (BKK)?",
    a: "Walk inside the Level 2 Arrivals Hall to Gate 3 (between Gate 3 and Gate 4, near the ATTA counter). Your driver holds a sign with your Meet & Greet name. Always check your confirmation in case operations send an alternate gate for your flight.",
  },
  {
    q: "Where do I meet my driver at Don Mueang Airport (DMK)?",
    a: "For international flights arriving at Terminal 1, meet inside the Level 1 Arrivals Hall at Gate 5. For domestic flights arriving at Terminal 2, meet inside the Level 1 Arrivals Hall at Gate 11.",
  },
  {
    q: "Can I customize the name written on the Meet & Greet sign?",
    a: "Yes. When entering passenger details during booking, open Special requests and type your preferred Meet & Greet sign name (such as a company name or guest nickname). Leave it blank and we will display the lead passenger's name.",
  },
  {
    q: "What if my flight is delayed or immigration takes longer than expected?",
    a: `Airport pickups include ${AIRPORT_FREE_WAIT_MINUTES} minutes of free waiting from the time your flight actually lands, so flight delays never cost extra. If immigration or baggage claim takes longer, message Waydidi on WhatsApp so we keep your driver updated.`,
  },
  {
    q: "What should I do if I cannot find my driver at the gate?",
    a: "Stay at the designated meeting gate (Gate 3 at BKK; Gate 5 or Gate 11 at DMK), avoid leaving with unverified taxi touts, and contact Waydidi on WhatsApp with your booking reference and the nearest gate number.",
  },
];

export function resolveAirportCode(value: string | null | undefined): AirportCode {
  const normalized = (value ?? "").trim().toUpperCase();
  return normalized === "DMK" ? "DMK" : "BKK";
}
