// Waydidi travel guides. Written for Waydidi (not copied from other sites);
// covers are brand graphics, optionally over one of our own photos.
import { FULL_REFUND_HOURS, PARTIAL_REFUND_HOURS, PARTIAL_REFUND_PERCENT } from "@/lib/refund-policy";

export type BlogCategory = "getting-there" | "airport-tips" | "day-trips" | "itineraries" | "travel-tips";

export const BLOG_CATEGORIES: Record<BlogCategory, string> = {
  "getting-there": "Getting there",
  "airport-tips": "Airport tips",
  "day-trips": "Day trips",
  itineraries: "Itineraries",
  "travel-tips": "Travel tips",
};

export type BlogSection = { heading: string; paragraphs: string[]; tip?: string; list?: string[] };

// Content blocks, WordPress-style. Posts written in Admin → Blog are stored as blocks.
export type BlogBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; items: string[] }
  | { type: "tip"; text: string }
  | { type: "quote"; text: string; attribution?: string }
  | { type: "image"; src: string; alt: string; caption?: string }
  | { type: "faq"; items: { q: string; a: string }[] }
  | { type: "booking" };

export const COVER_TONES = ["orange", "navy", "green", "plum"] as const;
export type CoverTone = (typeof COVER_TONES)[number];

/** Category keys from the starter set map to labels; admin categories are stored as labels. */
export const categoryLabel = (c: string) => (BLOG_CATEGORIES as Record<string, string>)[c] ?? c;

export type BlogPost = {
  slug: string;
  title: string;
  excerpt: string;
  date: string; // ISO date
  categories: string[];
  featured?: boolean;
  popular?: number; // rank in "Popular articles"
  cover: { headline: string; photo?: string; tone: CoverTone };
  // Pre-fills the booking form from the article's booking card.
  route?: { pickup: string; dropoff: string; label: string; service?: "transfer" | "hourly" };
  /** Last edit (YYYY-MM-DD); shown when later than the publish date. */
  updated?: string;
  sections?: BlogSection[];
  faq?: { q: string; a: string }[];
  /** Editor-only: phrase the guide should rank for (stored with the cover settings). */
  focusKeyword?: string;
  blocks?: BlogBlock[];
  seoTitle?: string | null;
  seoDescription?: string | null;
  author?: string;
};

/** A post's content as blocks (starter posts are written as sections). */
export function postBlocks(post: BlogPost): BlogBlock[] {
  if (post.blocks) return post.blocks;
  const blocks: BlogBlock[] = [];
  (post.sections ?? []).forEach((s, i) => {
    blocks.push({ type: "heading", text: s.heading });
    s.paragraphs.forEach((text) => blocks.push({ type: "paragraph", text }));
    if (s.list) blocks.push({ type: "list", items: s.list });
    if (s.tip) blocks.push({ type: "tip", text: s.tip });
    if (i === Math.min(1, (post.sections ?? []).length - 1) && post.route) blocks.push({ type: "booking" });
  });
  if (post.faq?.length) blocks.push({ type: "faq", items: post.faq });
  return blocks;
}

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "suvarnabhumi-airport-to-pattaya",
    title: "Suvarnabhumi Airport to Pattaya: taxi, bus or private transfer?",
    focusKeyword: "suvarnabhumi airport to pattaya",
    seoTitle: "Suvarnabhumi Airport to Pattaya: Taxi, Bus or Car",
    seoDescription: "Suvarnabhumi Airport to Pattaya by private car from 1,200 THB per car, motorway tolls included, about 1h 50m. Compare bus, taxi and transfer for groups.",
    excerpt: "Bus, taxi or private car from Suvarnabhumi Airport to Pattaya: live fares from 1,200 THB per car, drive times, the Gate 3 meeting point and group cost per person.",
    date: "2026-09-20",
    updated: "2026-12-27",
    categories: ["getting-there", "airport-tips"],
    featured: true,
    popular: 1,
    cover: { headline: "BKK → Pattaya\nthe easy way", photo: "/hero-driver-customer.webp", tone: "orange" },
    route: { pickup: "Suvarnabhumi Airport (BKK)", dropoff: "Pattaya", label: "Suvarnabhumi Airport → Pattaya" },
    blocks: [
      { type: "paragraph", text: "A private transfer from **Suvarnabhumi Airport to Pattaya** with Waydidi costs from **1,200 THB per car** in an Economy Sedan, with motorway tolls included, and the 125 km drive usually takes about **1 hour 50 minutes**. The airport bus is cheaper per seat for solo travellers, but for two or more people, late arrivals or big suitcases a fixed-price car is usually the simpler choice." },
      { type: "paragraph", text: "This guide compares the three main options, lists Waydidi's live fares for every vehicle class, and explains where to meet your driver at BKK." },
      { type: "heading", text: "Waydidi fares from Suvarnabhumi to Pattaya" },
      { type: "paragraph", text: "Fares are per car, not per person, and come from Waydidi's live price list. Each fare covers everyone in the vehicle up to its seat and luggage limit, plus the Motorway 7 tolls." },
      { type: "list", items: ["**Economy Sedan:** 1,200 THB (up to 3 passengers, 2 large suitcases)", "**Comfort Sedan:** 1,400 THB (up to 3 passengers, 2 large suitcases)", "**Comfort SUV:** 1,500 THB (up to 4 passengers, 4 large suitcases)", "**Toyota Commuter minivan:** 2,200 THB (up to 10 passengers, 8 large suitcases)", "**Toyota Alphard:** 4,300 THB (up to 4 passengers, 4 large suitcases)"] },
      { type: "paragraph", text: "The full route page for [Suvarnabhumi Airport to Pattaya transfers](/transfers/bkk-airport-to-pattaya) shows the same fares and the return trip." },
      { type: "booking" },
      { type: "heading", text: "Option 1: airport bus" },
      { type: "paragraph", text: "Buses to Pattaya leave from Level 1 of the terminal, near Gate 8. Typical fares are roughly 170 to 270 THB per seat depending on the operator (a typical estimate; check the operator's own website before you travel). The trade-offs: you wait for the next departure, load your own bags, and most buses stop at a terminal in North Pattaya or Jomtien, so you still need a local taxi or ride-hailing car to reach your hotel. Late-evening departures are limited, so the bus does not suit flights landing close to midnight." },
      { type: "tip", text: "The bus works well for a solo traveller with one bag in daytime. With children, two or more suitcases or a late landing, the second ride at the Pattaya end adds time and cost." },
      { type: "heading", text: "Option 2: public taxi or ride-hailing" },
      { type: "paragraph", text: "Metered taxis queue on Level 1, and ride-hailing apps such as Grab also pick up at the airport. For a long trip like Pattaya, many taxi drivers quote a flat price instead of using the meter, and tolls and the airport surcharge are usually added on top. Ride-hailing prices move with demand, so the fare at 11 p.m. on a Friday can be very different from the one at noon on a Tuesday. Standard taxis are often small sedans: two large suitcases plus carry-ons can fill the boot." },
      { type: "heading", text: "Option 3: private transfer" },
      { type: "paragraph", text: "A private transfer is booked before you fly. The price is fixed in Thai baht when you book, your driver waits inside the terminal with a name sign, and the car is chosen for your group and luggage." },
      { type: "list", items: ["**Meeting point:** Level 2 Arrivals Hall, Gate 3, between Gates 3 and 4. Stay on Level 2 after customs; full directions are in the [Suvarnabhumi Airport guide](/airports/bkk).", "**Free waiting:** 60 minutes from your flight's actual landing time. Add your flight number and the driver follows any delay.", "**Tolls:** motorway tolls on the Pattaya route are included in the fare.", "**Child seats:** 300 THB each, added when you book. Each seat uses one passenger place.", "**Payment:** Wise, Revolut, Thai bank transfer / PromptPay, or cash to the driver where cash is offered at checkout.", `**Cancellation:** full refund more than ${FULL_REFUND_HOURS} hours before pickup, ${PARTIAL_REFUND_PERCENT}% refund at ${PARTIAL_REFUND_HOURS} to ${FULL_REFUND_HOURS} hours, no refund under ${PARTIAL_REFUND_HOURS} hours or for a no-show.`] },
      { type: "heading", text: "Cost per person for groups" },
      { type: "paragraph", text: "Because the fare is per car, the cost per person falls quickly as your group grows. These are simple divisions of the live fares above, not discounts:" },
      { type: "list", items: ["2 people in an Economy Sedan: 600 THB each", "3 people in an Economy Sedan: 400 THB each", "4 people in a Comfort SUV: 375 THB each", "8 people in a Toyota Commuter: 275 THB each", "10 people in a Toyota Commuter: 220 THB each"] },
      { type: "paragraph", text: "The bus stays the cheapest option on paper. For a family of four, the gap to a Comfort SUV is usually a few hundred baht once you add a local taxi at the Pattaya end (based on the typical bus estimates above), and in return you get a door-to-door ride with no bus station change." },
      { type: "heading", text: "Which option should you choose?" },
      { type: "list", items: ["**Solo, daytime, one bag:** the airport bus.", "**Two people:** ride-hailing off-peak, or an Economy Sedan for a price that does not change with demand.", "**Family with children:** a Comfort SUV or Toyota Commuter with child seats booked in advance.", "**Late-night landing:** a private transfer, so you are not chasing the last bus or negotiating at the taxi rank.", "**Groups of 5 to 10:** one Toyota Commuter keeps everyone and the luggage together."] },
      { type: "paragraph", text: "Staying in Pattaya for a while? The [Pattaya destination guide](/destinations/pattaya) covers local areas, day trips and hourly drivers from 300 THB per hour." },
      { type: "faq", items: [{ q: "How long is the drive from Suvarnabhumi Airport to Pattaya?", a: "About 1 hour 50 minutes for the 125 km, longer on Friday evenings and holiday weekends when traffic leaves Bangkok." }, { q: "Is the price per car or per person?", a: "Per car. The fixed fare covers everyone in the vehicle up to its seat and luggage limit, and motorway tolls are included on this route." }, { q: "What if my flight is delayed?", a: "Add your flight number when you book. Your driver tracks the arrival, and the first 60 minutes of waiting after actual landing are free." }, { q: "Where do I meet my driver at Suvarnabhumi?", a: "On Level 2 in the Arrivals Hall at Gate 3, between Gates 3 and 4. Do not go down to the Level 1 taxi rank." }, { q: "How do I pay for the transfer?", a: "By Wise, Revolut, Thai bank transfer / PromptPay, or cash to the driver where cash is offered at checkout. Every booking is charged in Thai baht." }] },
    ],
  },
  {
    slug: "arriving-at-suvarnabhumi-airport",
    title: "Arriving at Suvarnabhumi Airport: what to do after you land",
    focusKeyword: "arriving at suvarnabhumi airport",
    seoTitle: "Arriving at Suvarnabhumi Airport: First Hour Guide",
    seoDescription: "Arriving at Suvarnabhumi Airport? Immigration, SIM, cash, the Level 2 Gate 3 meeting point and private cars to Bangkok from 700 THB with 60 min free wait.",
    excerpt: "Immigration, baggage, SIM cards, cash and finding your driver at Level 2 Gate 3: a step-by-step for your first hour in Bangkok, with live transfer fares.",
    date: "2026-09-16",
    updated: "2026-12-27",
    categories: ["airport-tips", "travel-tips"],
    featured: true,
    popular: 2,
    cover: { headline: "Just landed\nat BKK?", photo: "/hero-suvarnabhumi-airport.webp", tone: "navy" },
    route: { pickup: "Suvarnabhumi Airport (BKK)", dropoff: "Bangkok", label: "Suvarnabhumi Airport → Bangkok" },
    blocks: [
      { type: "paragraph", text: "**Arriving at Suvarnabhumi Airport** (BKK) means immigration, baggage claim and customs before you reach the Level 2 Arrivals Hall, where Waydidi drivers meet passengers at **Gate 3**. A private car to central Bangkok starts from **700 THB per car**, and the first 60 minutes of waiting after actual landing are free, so a long immigration queue does not cost extra." },
      { type: "paragraph", text: "Here is the order of things after you land, what to sort out at the airport, and what can wait until you reach the city." },
      { type: "heading", text: "Step 1: Immigration" },
      { type: "paragraph", text: "Follow the signs for Arrivals and passport control. Queue times vary a lot with the time of day and how many long-haul flights land together, and they can be long at peak times. Have your passport, onward or return ticket details and your first hotel address ready. Thailand's entry rules change from time to time, so check the current requirements for your passport before you fly." },
      { type: "tip", text: "Keep your phone on and connected to the airport Wi-Fi in the queue. If you booked a transfer, you can message Waydidi on WhatsApp while you wait." },
      { type: "heading", text: "Step 2: Baggage claim and customs" },
      { type: "paragraph", text: "Check the screens for your belt number after immigration. Trolleys are free to use. Then walk through customs: the green channel if you have nothing to declare, the red channel if you do. You come out on Level 2, the arrivals level." },
      { type: "heading", text: "Step 3: SIM card, cash and currency exchange" },
      { type: "paragraph", text: "Mobile network counters and currency exchange booths are in the arrivals area. Airport exchange rates are often less favourable than in the city, so many travellers change only enough for the first day at the airport." },
      { type: "list", items: ["**eSIM or SIM:** buy one at the arrival counters, or set up an eSIM before you fly so you are online as soon as you land.", "**Cash:** enough Thai baht for snacks and small purchases; street food, markets and local taxis prefer cash.", "**ATMs:** Thai bank ATMs add a fixed fee per withdrawal on foreign cards, so fewer, larger withdrawals keep the fees down.", "**Currency exchange stop:** with a Waydidi ride you can add a currency exchange stop on the way for 300 THB."] },
      { type: "heading", text: "Step 4: Meet your driver at Gate 3" },
      { type: "paragraph", text: "After customs, stay on Level 2. Turn into the Arrivals Hall and walk to Gate 3, between Gates 3 and 4 near the ATTA desk. Your driver stands at the rail holding a sign with the Meet & Greet name you entered at booking, then helps with your luggage to the car. Do not take the escalator down to the Level 1 taxi rank: that is where public taxis queue, not where Waydidi drivers wait." },
      { type: "paragraph", text: "Before you get in, match the name on the sign and the driver or car details in your confirmation. If you cannot see your driver, stay at Gate 3 and contact Waydidi rather than leaving with anyone who approaches you. The [Suvarnabhumi Airport guide](/airports/bkk) has terminal maps, taxi comparisons and popular routes." },
      { type: "booking" },
      { type: "heading", text: "Getting from Suvarnabhumi into Bangkok" },
      { type: "paragraph", text: "The drive to central Bangkok is about 32 km and usually takes around 45 minutes, more in rush hour. Waydidi fares are fixed per car:" },
      { type: "list", items: ["**East of the Chao Phraya (Sukhumvit, Silom, Siam, Riverside):** from 700 THB Economy Sedan, 800 THB Comfort Sedan, 900 THB Comfort SUV, 1,300 THB Toyota Commuter", "**Thonburi side (west bank):** from 800 THB Economy Sedan, 900 THB Comfort Sedan, 1,000 THB Comfort SUV, 1,400 THB Toyota Commuter", "**Comfort BMW (2 passengers, 2 suitcases):** 1,300 THB east side, 1,400 THB Thonburi side", "**Toyota Alphard (4 passengers, 4 suitcases):** 2,600 THB east side, 2,700 THB Thonburi side"] },
      { type: "paragraph", text: "On airport to city transfers, expressway tolls are not part of the fixed fare. They are paid at cost for the tollgates your driver actually uses, and your quote lists them under Excluded. Details for this route are on the [Suvarnabhumi Airport to Bangkok transfer](/transfers/bkk-airport-to-bangkok) page." },
      { type: "heading", text: "Heading straight to the coast instead?" },
      { type: "paragraph", text: "Many travellers skip Bangkok on day one. From Suvarnabhumi, Waydidi's fixed fares start at 1,200 THB to Pattaya (about 1 hour 50 minutes, motorway tolls included) and 2,000 THB to Hua Hin (about 3 hours 30 minutes). See [Suvarnabhumi Airport to Pattaya transfers](/transfers/bkk-airport-to-pattaya) for every vehicle class." },
      { type: "heading", text: "A short checklist before you fly" },
      { type: "list", items: ["Add your flight number to the booking so the driver tracks delays.", "Note the Meet & Greet name exactly as you want it on the sign.", "Count large suitcases and pick a car that fits: sedans take 2, the Comfort SUV takes 4, the Toyota Commuter takes 8.", "Add child seats at 300 THB each if you need them; each one uses a passenger place.", "Save Waydidi's WhatsApp contact from your confirmation."] },
      { type: "faq", items: [{ q: "Where do I meet my Waydidi driver at Suvarnabhumi Airport?", a: "In the Level 2 Arrivals Hall at Gate 3, between Gates 3 and 4 near the ATTA desk. Stay on Level 2 after customs." }, { q: "What if immigration takes longer than 60 minutes?", a: "Message Waydidi on WhatsApp as soon as you can. Your driver is kept informed and does not leave without coordinating with you first." }, { q: "How much is a private car from Suvarnabhumi to central Bangkok?", a: "From 700 THB per car in an Economy Sedan to the east side of the river and from 800 THB to the Thonburi side. Expressway tolls are paid at cost on top." }, { q: "Should I change money at the airport?", a: "Change a small amount for the first day. City rates are often better, and you can add a currency exchange stop to a Waydidi ride for 300 THB." }, { q: "Can I go straight from Suvarnabhumi to Pattaya or Hua Hin?", a: "Yes. Pattaya starts from 1,200 THB per car with motorway tolls included, and Hua Hin from 2,000 THB." }] },
    ],
  },
  {
    slug: "ayutthaya-day-trip-private-driver",
    title: "Ayutthaya day trip from Bangkok with a private driver",
    focusKeyword: "ayutthaya day trip",
    seoTitle: "Ayutthaya Day Trip from Bangkok with a Driver",
    seoDescription: "Ayutthaya day trip from Bangkok with a private driver from 1,800 THB for 6 hours, tolls included. One-way cars from 1,400 THB, plus a relaxed temple plan.",
    excerpt: "Plan an Ayutthaya day trip with your own driver: live prices from 1,800 THB for 6 hours, a one-day temple plan, etiquette tips and one-way transfer fares.",
    date: "2026-09-12",
    updated: "2026-12-27",
    categories: ["day-trips", "itineraries"],
    featured: true,
    popular: 3,
    cover: { headline: "Ayutthaya\nin one day", photo: "/destinations/ayutthaya.webp", tone: "plum" },
    route: { pickup: "Bangkok", dropoff: "Ayutthaya", label: "Hourly private driver from Bangkok", service: "hourly" },
    blocks: [
      { type: "paragraph", text: "An **Ayutthaya day trip** from Bangkok with a private driver costs from **1,800 THB for 6 hours** in an Economy Sedan (Bangkok's hourly rate of 300 THB times the 6-hour minimum for city-to-city trips), with tolls included. If you only need a one-way ride, a fixed transfer from central Bangkok or Don Mueang to Ayutthaya starts at **1,400 THB per car**." },
      { type: "paragraph", text: "Ayutthaya, the capital of Siam from the 14th to the 18th century, is about 80 km north of central Bangkok, roughly 90 minutes by road. Its temple ruins are spread across a wide river island, so having the same car and driver all day saves a lot of time in the heat." },
      { type: "heading", text: "Hourly driver or one-way transfer?" },
      { type: "paragraph", text: "There are two ways to book, and they suit different plans:" },
      { type: "list", items: ["**Hourly day trip (round trip):** the driver stays with you all day. Bangkok to Ayutthaya is one of Waydidi's approved city-to-city hourly routes, with a 6-hour minimum at Bangkok rates, a 10-hour maximum, tolls included and no distance counting. More on how it works is on the [hourly driver](/hourly-driver) page.", "**One-way transfer:** a fixed fare from Bangkok to your Ayutthaya hotel, useful if you stay overnight or continue north. See [Bangkok to Ayutthaya transfers](/transfers/bangkok-to-ayutthaya)."] },
      { type: "paragraph", text: "Inside Bangkok, an hourly booking needs at least 4 hours. For a trip out to Ayutthaya the 6-hour minimum applies, because the drive there and back takes about three hours on its own." },
      { type: "heading", text: "Live day trip prices by vehicle" },
      { type: "paragraph", text: "Hourly prices are the Bangkok rate per hour multiplied by the hours you book. These are 6-hour totals:" },
      { type: "list", items: ["**Economy Sedan:** 300 THB per hour, 1,800 THB for 6 hours (up to 3 passengers, 2 large suitcases)", "**Comfort Sedan:** 350 THB per hour, 2,100 THB for 6 hours (up to 3 passengers)", "**Comfort SUV:** 400 THB per hour, 2,400 THB for 6 hours (up to 4 passengers)", "**Toyota Commuter minivan:** 450 THB per hour, 2,700 THB for 6 hours (up to 10 passengers)", "**Toyota Alphard:** 900 THB per hour, 5,400 THB for 6 hours (up to 4 passengers)"] },
      { type: "paragraph", text: "An 8-hour day in an Economy Sedan is 2,400 THB, which leaves about five hours on the ground in Ayutthaya. If you run over, overtime is charged at the same hourly rate after a 15-minute grace period. The Comfort BMW is offered for transfers only, not hourly bookings." },
      { type: "paragraph", text: "For one-way transfers, fares from central Bangkok (east of the river), Suvarnabhumi or Don Mueang start at 1,400 THB Economy Sedan, 1,600 THB Comfort Sedan, 1,700 THB Comfort SUV, 2,400 THB Toyota Commuter and 4,500 THB Toyota Alphard. From the Thonburi side they start at 1,500 THB." },
      { type: "booking" },
      { type: "heading", text: "A relaxed one-day plan" },
      { type: "list", items: ["**07:30:** pickup at your Bangkok hotel. Leaving early beats the midday heat and the tour coaches.", "**09:00:** Wat Mahathat and the Buddha head in the banyan roots, then Wat Ratchaburana across the street, about a 3-minute walk.", "**10:30:** Wat Phra Si Sanphet and its three chedis, next to the old royal palace grounds.", "**12:00:** lunch by the river. Ask your driver about grilled river prawns (goong mae nam).", "**13:30:** one more site, such as Wat Chaiwatthanaram on the west bank or the reclining Buddha at Wat Lokayasutharam.", "**15:00:** head back to Bangkok, arriving around 16:30 depending on traffic."] },
      { type: "paragraph", text: "That plan fits an 8 or 9-hour booking. With 6 hours, choose two sites and lunch." },
      { type: "heading", text: "Temple etiquette and practical tips" },
      { type: "list", items: ["Cover shoulders and knees at temples; a light scarf or sarong in the car is handy.", "When photographing the Buddha head at Wat Mahathat, crouch or kneel so your head stays lower than the statue.", "Temple parks charge their own entry fees, paid on the spot; they are not part of the driver's price.", "Bring water and a hat. Your driver keeps the car cool between stops.", "Coming from Don Mueang? Ayutthaya is only about an hour away, so a [Don Mueang Airport to Ayutthaya transfer](/transfers/dmk-airport-to-ayutthaya) works well on arrival day."] },
      { type: "tip", text: "Staying overnight? The [Ayutthaya destination guide](/destinations/ayutthaya) covers areas to stay and local hourly drivers from 350 THB per hour." },
      { type: "heading", text: "Who this trip suits" },
      { type: "paragraph", text: "Families and small groups get the most from a private driver: the cost is per car, so four people in a Comfort SUV for 6 hours pay 600 THB each. Couples who want to set their own pace, photographers who want early light, and older travellers who prefer short walks between air-conditioned rides also do well with this setup." },
      { type: "faq", items: [{ q: "How much is an Ayutthaya day trip with a private driver from Bangkok?", a: "From 1,800 THB for 6 hours in an Economy Sedan, 2,400 THB in a Comfort SUV and 2,700 THB in a Toyota Commuter minivan for up to 10 people. Tolls are included." }, { q: "How many hours should I book?", a: "Six hours covers the drive plus two sites and lunch. Book 8 to 9 hours for four or five sites at an easy pace. The maximum is 10 hours." }, { q: "How long is the drive from Bangkok to Ayutthaya?", a: "About 90 minutes for the 80 km from central Bangkok, and about an hour from Don Mueang Airport." }, { q: "Are temple entry fees included?", a: "No. Entry fees are paid at each temple park. The price covers the car, the driver and tolls." }, { q: "Can I book a one-way ride to Ayutthaya instead?", a: "Yes. Fixed transfers from central Bangkok, Suvarnabhumi or Don Mueang start at 1,400 THB per car." }] },
    ],
  },
  {
    slug: "don-mueang-to-pattaya",
    title: "Don Mueang Airport (DMK) to Pattaya: how to get there",
    focusKeyword: "don mueang to pattaya",
    seoTitle: "Don Mueang to Pattaya by Private Car (DMK Guide)",
    seoDescription: "Don Mueang to Pattaya by private car from 1,400 THB, motorway tolls included, about 2h 30m. Meet at T1 Gate 5 or T2 Gate 11. Compare with arriving at BKK.",
    excerpt: "Flying a budget airline into Don Mueang? Live fares from 1,400 THB per car to Pattaya, the T1 Gate 5 and T2 Gate 11 meeting points, and how DMK compares with BKK.",
    date: "2026-09-08",
    updated: "2026-12-27",
    categories: ["getting-there"],
    popular: 4,
    cover: { headline: "DMK → Pattaya", photo: "/destinations/pattaya.webp", tone: "green" },
    route: { pickup: "Don Mueang Airport (DMK)", dropoff: "Pattaya", label: "Don Mueang Airport → Pattaya" },
    blocks: [
      { type: "paragraph", text: "A private transfer from **Don Mueang to Pattaya** with Waydidi costs from **1,400 THB per car** in an Economy Sedan, with motorway tolls included, and the 165 km drive usually takes about **2 hours 30 minutes**. Your driver meets you inside Terminal 1 at Gate 5 for international flights or Terminal 2 at Gate 11 for domestic flights, with 60 minutes of free waiting after landing." },
      { type: "paragraph", text: "Don Mueang (DMK) is Bangkok's older airport and the base for many budget airlines. It sits on the north side of the city, so the trip to Pattaya is longer than from Suvarnabhumi and crosses Bangkok on the way." },
      { type: "heading", text: "Don Mueang to Pattaya fares by vehicle" },
      { type: "paragraph", text: "Live Waydidi fares, per car, with motorway tolls on the Pattaya route included:" },
      { type: "list", items: ["**Economy Sedan:** 1,400 THB (up to 3 passengers, 2 large suitcases)", "**Comfort Sedan:** 1,600 THB (up to 3 passengers, 2 large suitcases)", "**Comfort SUV:** 1,700 THB (up to 4 passengers, 4 large suitcases)", "**Toyota Commuter minivan:** 2,400 THB (up to 10 passengers, 8 large suitcases)", "**Toyota Alphard:** 4,500 THB (up to 4 passengers, 4 large suitcases)"] },
      { type: "paragraph", text: "All classes and the return trip are on the [Don Mueang Airport to Pattaya transfer](/transfers/dmk-airport-to-pattaya) page." },
      { type: "booking" },
      { type: "heading", text: "Where to meet your driver at DMK" },
      { type: "list", items: ["**International arrivals (Terminal 1):** after customs, exit into the Level 1 Arrivals Hall and walk to Gate 5.", "**Domestic arrivals (Terminal 2):** after baggage claim, exit on Level 1 and meet at Gate 11 inside the terminal.", "**Sign:** your driver holds a sign with the Meet & Greet name from your booking.", "**Waiting:** the first 60 minutes after your flight's actual landing are free, and the driver tracks your flight number."] },
      { type: "paragraph", text: "Public taxis use separate ranks (Terminal 1 Gate 8 for international arrivals), so do not head there to look for your Waydidi driver. Step-by-step directions and taxi comparisons are in the [Don Mueang Airport guide](/airports/dmk)." },
      { type: "heading", text: "Don Mueang vs Suvarnabhumi for Pattaya" },
      { type: "paragraph", text: "If you can choose your arrival airport, Suvarnabhumi is closer to Pattaya. Here is how the two compare on Waydidi's live fares and route data:" },
      { type: "list", items: ["**Suvarnabhumi (BKK) to Pattaya:** 125 km, about 1 hour 50 minutes, from 1,200 THB per car", "**Don Mueang (DMK) to Pattaya:** 165 km, about 2 hours 30 minutes, from 1,400 THB per car", "**Both routes:** motorway tolls included, 60 minutes of free waiting, the same five vehicle classes"] },
      { type: "paragraph", text: "The extra 40 minutes from DMK comes from crossing Bangkok, and weekday rush hours can add more, so a mid-morning or late-evening landing is often the quickest. Landing at BKK instead? See [Suvarnabhumi Airport to Pattaya transfers](/transfers/bkk-airport-to-pattaya)." },
      { type: "heading", text: "Other ways to get from Don Mueang to Pattaya" },
      { type: "paragraph", text: "There is no direct train from Don Mueang to Pattaya. The usual public option is to reach a Bangkok bus terminal first (Mo Chit or Ekkamai), take a Pattaya bus from there, and then a local ride to your hotel at the other end. It is the cheapest route on paper, but it means two or three changes with your luggage." },
      { type: "paragraph", text: "Taxis and ride-hailing apps can do the whole trip. For a long distance, drivers often quote a flat price, tolls may be added on top, and standard sedans fill up quickly with two large suitcases." },
      { type: "heading", text: "Cost per person for groups" },
      { type: "paragraph", text: "Because Waydidi fares are per car, sharing brings the cost down fast. These are simple divisions of the live fares above: two people in an Economy Sedan pay 700 THB each, four people in a Comfort SUV pay 425 THB each, and ten people in a Toyota Commuter pay 240 THB each, with motorway tolls already included. For a group with luggage, it also removes the changes at Bangkok bus terminals and the second ride at the Pattaya end." },
      { type: "heading", text: "Tips for a smooth DMK arrival" },
      { type: "list", items: ["Budget airlines often have strict bag limits, so count your checked bags before choosing a car: sedans take 2 large suitcases, the Comfort SUV 4, the Toyota Commuter 8.", "Domestic flights arrive at Terminal 2; check your boarding pass so you head to the right gate.", "Add child seats at 300 THB each when you book; each seat uses one passenger place.", "Pay by Wise, Revolut, Thai bank transfer / PromptPay, or cash to the driver where cash is offered at checkout.", `Cancellation: full refund more than ${FULL_REFUND_HOURS} hours before pickup, ${PARTIAL_REFUND_PERCENT}% refund at ${PARTIAL_REFUND_HOURS} to ${FULL_REFUND_HOURS} hours, no refund under ${PARTIAL_REFUND_HOURS} hours or for a no-show.`] },
      { type: "tip", text: "Pattaya's Beach Road and Second Road run one way, so reaching a hotel can take a few extra minutes in the evening. Give your driver the exact hotel name and soi number." },
      { type: "faq", items: [{ q: "How much is a private transfer from Don Mueang to Pattaya?", a: "From 1,400 THB per car in an Economy Sedan, 1,700 THB in a Comfort SUV and 2,400 THB in a Toyota Commuter minivan for up to 10 people, with motorway tolls included." }, { q: "How long does Don Mueang to Pattaya take?", a: "About 2 hours 30 minutes for the 165 km, longer at Bangkok rush hours." }, { q: "Where do I meet my driver at Don Mueang?", a: "Terminal 1, Level 1, Gate 5 for international flights; Terminal 2, Level 1, Gate 11 for domestic flights." }, { q: "Is it cheaper to fly into Suvarnabhumi for Pattaya?", a: "The transfer is shorter and starts lower, from 1,200 THB, but compare flight prices too; a cheaper DMK flight can easily cover the 200 THB difference." }, { q: "What if my budget flight is late?", a: "Add your flight number when you book. The driver follows the real arrival time, and the first 60 minutes after landing are free." }] },
    ],
  },
  {
    slug: "choosing-the-right-car",
    title: "Sedan, SUV or minivan? Choosing the right car for your group",
    focusKeyword: "choosing the right car",
    seoTitle: "Choosing the Right Car: Sedan, SUV or Minivan",
    seoDescription: "Choosing the right car in Thailand: exact seats and suitcase limits for all 6 Waydidi classes, from the 2-seat Comfort BMW to the 10-seat Toyota Commuter.",
    excerpt: "Exact passenger and suitcase limits for all six Waydidi vehicle classes, quick picks by group size, child seat rules and what each class costs on a real route.",
    date: "2026-09-04",
    updated: "2026-12-27",
    categories: ["travel-tips"],
    popular: 5,
    cover: { headline: "Which car\nfits your trip?", photo: "/vehicle-comfort-suv.webp", tone: "orange" },
    route: { pickup: "Suvarnabhumi Airport (BKK)", dropoff: "Pattaya", label: "Suvarnabhumi Airport → Pattaya" },
    blocks: [
      { type: "paragraph", text: "**Choosing the right car** for a Thailand transfer comes down to two numbers, passengers and large suitcases, and Waydidi's six classes range from a 2-seat Comfort BMW to a 10-seat Toyota Commuter that takes 8 large suitcases. Pick the smallest car that fits both numbers, because the fare is per vehicle and a bigger class costs more." },
      { type: "paragraph", text: "The limits below are the exact ones in Waydidi's booking system. Checkout enforces them, so a group that is over the limit for a car cannot book it." },
      { type: "heading", text: "The six Waydidi vehicle classes" },
      { type: "list", items: ["**Economy Sedan:** up to 3 passengers and 2 large suitcases. Toyota Corolla Altis, Honda Civic or similar.", "**Comfort Sedan:** up to 3 passengers and 2 large suitcases, in a larger sedan such as a Toyota Camry or Honda Accord.", "**Comfort BMW:** up to 2 passengers and 2 large suitcases. BMW 3 Series, Mercedes-Benz C-Class or similar. Offered on transfers only, not hourly bookings.", "**Comfort SUV:** up to 4 passengers and 4 large suitcases. Toyota Fortuner, Mitsubishi Pajero Sport or similar.", "**Toyota Commuter minivan:** up to 10 passengers and 8 large suitcases. The group and family workhorse.", "**Toyota Alphard:** up to 4 passengers and 4 large suitcases, with captain chairs. Chosen for comfort, not capacity."] },
      { type: "paragraph", text: "A large suitcase means one checked bag, and each passenger can also bring a carry-on. Golf bags, surfboards, bikes and big strollers count as oversized items, so mention them in your booking notes. The [luggage policy](/luggage-policy) explains what counts as what, and the [fleet page](/fleet) shows each class." },
      { type: "heading", text: "Quick picks by group size" },
      { type: "list", items: ["**1 to 2 people, light bags:** Economy Sedan, or the Comfort BMW for a business trip in Bangkok.", "**3 people with 3 or more large suitcases:** Comfort SUV, not a sedan.", "**Family of 4 with 4 suitcases:** Comfort SUV.", "**Family of 4 with child seats and 5 or more suitcases:** Toyota Commuter. Each child seat uses one passenger place.", "**5 to 10 people:** Toyota Commuter, with room for up to 8 large suitcases.", "**Golf group with clubs:** a Comfort SUV fits 2 golf bags; a Toyota Commuter fits up to 6.", "**Up to 4 people who want more space on a long drive:** Toyota Alphard.", "**More than 10 people or more than 8 large suitcases:** book two cars."] },
      { type: "heading", text: "What each class costs on a real route" },
      { type: "paragraph", text: "Fares depend on the route. As an example, these are Waydidi's live fares from [Suvarnabhumi Airport to Pattaya](/transfers/bkk-airport-to-pattaya), motorway tolls included:" },
      { type: "list", items: ["**Economy Sedan:** 1,200 THB", "**Comfort Sedan:** 1,400 THB", "**Comfort SUV:** 1,500 THB", "**Toyota Commuter minivan:** 2,200 THB", "**Toyota Alphard:** 4,300 THB"] },
      { type: "paragraph", text: "On short city routes the gaps are smaller. From Suvarnabhumi to central Bangkok, an Economy Sedan starts at 700 THB, a Comfort SUV at 900 THB, and both the Comfort BMW and the Toyota Commuter at 1,300 THB. Compare every route on the [transfers page](/transfers)." },
      { type: "booking" },
      { type: "heading", text: "Travelling with children" },
      { type: "paragraph", text: "Add child seats with the + button next to Continue after choosing your car. They cost 300 THB each; tell us how many you need and the driver arrives with them fitted. Each child seat uses one passenger place, so two adults and two children in seats fill a Comfort SUV's 4 seats. With 5 or more suitcases, step up to the Toyota Commuter." },
      { type: "heading", text: "When an upgrade makes sense" },
      { type: "list", items: ["**Long drives of 3 hours or more** (Hua Hin, Koh Chang): a Comfort SUV or Toyota Alphard gives more legroom for not much more per person.", "**Hilly island roads** such as Koh Chang's west coast: an SUV handles the steep sections with a full load.", "**Late-night arrivals with tired children:** the Toyota Commuter lets everyone spread out and keeps all the bags inside.", "**Business trips in Bangkok:** the Comfort BMW for one or two people."] },
      { type: "tip", text: "If you are between two classes, choose the bigger one. A driver cannot take more passengers or bags than the car's limit, and checkout will not let you book a car that is too small." },
      { type: "heading", text: "Per-person cost by class" },
      { type: "paragraph", text: "Because fares are per car, a fuller car is cheaper per head. On the Suvarnabhumi to Pattaya example, three people in an Economy Sedan pay 400 THB each, four in a Comfort SUV pay 375 THB each, and ten in a Toyota Commuter pay 220 THB each. The Alphard works out at 1,075 THB each for four people, which is why it suits special trips rather than budget ones." },
      { type: "paragraph", text: "A folded stroller usually fits alongside the suitcases, but count a large one as a suitcase when you choose the car. The same goes for boxed bikes, dive gear bags and surfboards: list them in your booking notes so the right car is sent and nothing has to be left behind at the kerb." },
      { type: "faq", items: [{ q: "How many suitcases fit in a sedan?", a: "Two large suitcases plus carry-ons, in both the Economy Sedan and the Comfort Sedan." }, { q: "Which car fits a family of five?", a: "The Toyota Commuter minivan: up to 10 passengers and 8 large suitcases. The Comfort SUV and the Toyota Alphard both seat 4." }, { q: "How many people fit in the Toyota Alphard?", a: "Up to 4 passengers and 4 large suitcases. It is chosen for comfort, not capacity." }, { q: "Can I book the Comfort BMW by the hour?", a: "No. The Comfort BMW is offered on private transfers only." }, { q: "Do child seats count as passengers?", a: "Yes. Each child seat uses one passenger place and costs 300 THB." }] },
    ],
  },
  {
    slug: "bangkok-to-hua-hin",
    title: "Bangkok to Hua Hin by private car: fares, drive times and stops",
    focusKeyword: "bangkok to hua hin",
    seoTitle: "Bangkok to Hua Hin by Private Car: Fares & Times",
    seoDescription: "Bangkok to Hua Hin by private car from 2,000 THB, about 3 hours. Same fare from BKK and DMK, Cha-am and Pranburi included. Add Maeklong for 600 THB.",
    excerpt: "Door to door from your Bangkok hotel or airport to Hua Hin: live fares from 2,000 THB per car, drive times, fixed-fee market stops and how it compares with bus or train.",
    date: "2026-08-30",
    updated: "2026-12-27",
    categories: ["getting-there", "itineraries"],
    popular: 6,
    cover: { headline: "Bangkok →\nHua Hin", photo: "/destinations/hua-hin.webp", tone: "navy" },
    route: { pickup: "Bangkok", dropoff: "Hua Hin", label: "Bangkok → Hua Hin" },
    blocks: [
      { type: "paragraph", text: "A private car from **Bangkok to Hua Hin** with Waydidi costs from **2,000 THB per car** in an Economy Sedan, and the 200 km drive usually takes a little over **3 hours**. The same fare zone covers pickups at Suvarnabhumi and Don Mueang airports and drop-offs in Cha-am and Pranburi." },
      { type: "paragraph", text: "Hua Hin sits on the western shore of the Gulf of Thailand, south-west of Bangkok. A private car takes you from your hotel or the airport straight to your resort, with optional stops on the way." },
      { type: "heading", text: "Bangkok to Hua Hin fares by vehicle" },
      { type: "list", items: ["**Economy Sedan:** 2,000 THB (up to 3 passengers, 2 large suitcases)", "**Comfort Sedan:** 2,300 THB (up to 3 passengers, 2 large suitcases)", "**Comfort SUV:** 2,400 THB (up to 4 passengers, 4 large suitcases)", "**Toyota Commuter minivan:** 3,000 THB (up to 10 passengers, 8 large suitcases)", "**Toyota Alphard:** 5,500 THB (up to 4 passengers, 4 large suitcases)"] },
      { type: "paragraph", text: "Fares are per car. Tolls on this route are not part of the fixed fare: any tollgates used are paid at cost and listed under Excluded in your quote. Route details are on the [Bangkok to Hua Hin transfer](/transfers/bangkok-to-hua-hin) page." },
      { type: "booking" },
      { type: "heading", text: "How long the drive takes" },
      { type: "list", items: ["**Central Bangkok to Hua Hin:** about 200 km, around 3 hours 10 minutes", "**Suvarnabhumi (BKK) to Hua Hin:** about 230 km, around 3 hours 30 minutes", "**Don Mueang (DMK) to Hua Hin:** about 225 km, around 3 hours 30 minutes", "**Pattaya to Hua Hin:** about 345 km around the top of the Gulf, around 5 hours, from 3,300 THB per car"] },
      { type: "paragraph", text: "Friday afternoons leaving Bangkok and Sunday afternoons heading back are the slowest times on the road south. An early-morning start usually avoids the worst of it." },
      { type: "paragraph", text: "Landing at Suvarnabhumi? Book the [Suvarnabhumi Airport to Hua Hin transfer](/transfers/bkk-airport-to-hua-hin) and go straight to the beach without a night in Bangkok. Your driver meets you at Level 2, Gate 3, with 60 minutes of free waiting after landing." },
      { type: "heading", text: "Stops worth adding on the way" },
      { type: "paragraph", text: "Waydidi offers fixed-fee sightseeing stops on this route, priced per car:" },
      { type: "list", items: ["**Maeklong Railway Market (600 THB):** the market where stallholders fold their awnings back as the train passes through. Trains run several times a day and delays of 5 to 15 minutes are normal, so arrive 20 to 30 minutes early.", "**Damnoen Saduak Floating Market (900 THB):** a boat ride along the canal market, about 20 minutes from Maeklong. Leave Bangkok before 07:30 to combine both."] },
      { type: "paragraph", text: "A short comfort break on the way is included with every transfer." },
      { type: "heading", text: "Private car vs bus, train or minivan" },
      { type: "paragraph", text: "Buses and minivans to Hua Hin leave from Bangkok terminals, and trains run from Bangkok to Hua Hin's historic station. They cost less per seat, but you need to get to the terminal or station first and take another ride at the Hua Hin end. With luggage, children or a group, a private car is usually the simpler option, and the cost per person drops quickly: four people in a Comfort SUV pay 600 THB each, and ten people in a Toyota Commuter pay 300 THB each." },
      { type: "heading", text: "Getting around once you arrive" },
      { type: "paragraph", text: "Hua Hin is spread out along the coast, from Khao Takiab south of town to Cha-am about 30 minutes north and Pranburi about 30 minutes south. An hourly driver in Hua Hin starts from 300 THB per hour with a 4-hour minimum, which suits a day of beaches, night markets or golf. The [Hua Hin destination guide](/destinations/hua-hin) has more on areas and day trips." },
      { type: "tip", text: "Golfers: a Comfort SUV fits 2 golf bags and a Toyota Commuter up to 6. Mention them in your booking notes so the right car is sent." },
      { type: "heading", text: "Planning the return trip" },
      { type: "paragraph", text: "Hua Hin, Cha-am and Pranburi back to Bangkok or either airport is booked the same way. For a flight from Suvarnabhumi, count the 3 hours 30 minute drive, a buffer for Sunday afternoon traffic and the airline's check-in time when you choose your pickup time. Two people sharing an Economy Sedan pay 1,000 THB each on the way down." },
      { type: "paragraph", text: `Plans can change: full refund more than ${FULL_REFUND_HOURS} hours before pickup, ${PARTIAL_REFUND_PERCENT}% refund at ${PARTIAL_REFUND_HOURS} to ${FULL_REFUND_HOURS} hours, no refund under ${PARTIAL_REFUND_HOURS} hours or for a no-show. Pay by Wise, Revolut, Thai bank transfer / PromptPay, or cash to the driver where cash is offered at checkout.` },
      { type: "faq", items: [{ q: "How much is a private car from Bangkok to Hua Hin?", a: "From 2,000 THB in an Economy Sedan for up to 3 passengers and 2 large suitcases, 2,400 THB in a Comfort SUV and 3,000 THB in a Toyota Commuter minivan for up to 10." }, { q: "How long is the drive from Bangkok to Hua Hin?", a: "About 3 hours 10 minutes from central Bangkok and about 3 hours 30 minutes from either airport, longer on Friday and Sunday afternoons." }, { q: "Are tolls included on the Hua Hin route?", a: "No. Tolls are paid at cost for the tollgates actually used and shown under Excluded in your quote." }, { q: "Can I stop at Maeklong or Damnoen Saduak on the way?", a: "Yes. Maeklong Railway Market is 600 THB per car and Damnoen Saduak Floating Market is 900 THB per car as fixed-fee stops." }, { q: "Do you go to Cha-am and Pranburi?", a: "Yes. Hua Hin, Cha-am and Pranburi share the same fare zone from Bangkok and the airports, from 2,000 THB." }] },
    ],
  },
  {
    slug: "koh-chang-from-bangkok",
    title: "Getting to Koh Chang from Bangkok, ferry included",
    focusKeyword: "koh chang from bangkok",
    seoTitle: "Koh Chang from Bangkok: Car + Ferry in One Fare",
    seoDescription: "Koh Chang from Bangkok by private car from 3,800 THB per car, with motorway tolls and the car ferry ticket included. About 5 hours plus the ferry.",
    excerpt: "Road and car ferry in one booking: live fares from 3,800 THB per car, what the fare includes, when to leave Bangkok, and how it compares with bus and minivan.",
    date: "2026-08-24",
    updated: "2026-12-27",
    categories: ["getting-there"],
    cover: { headline: "Koh Chang\nferry included", photo: "/destinations/koh-chang.webp", tone: "green" },
    route: { pickup: "Bangkok", dropoff: "Koh Chang", label: "Bangkok → Koh Chang" },
    blocks: [
      { type: "paragraph", text: "Getting to **Koh Chang from Bangkok** by private car costs from **3,800 THB per car** with Waydidi, and the fare includes motorway tolls and the car ferry ticket when your drop-off is a Koh Chang hotel. Expect about 5 hours by road to the Trat coast, then 30 to 45 minutes on the car ferry, with the car crossing with you to your hotel." },
      { type: "paragraph", text: "Koh Chang lies off the coast of Trat province in the eastern Gulf of Thailand. Doing the whole trip in one car means no bus station, no carrying bags onto the ferry and no hunting for a ride at the island pier." },
      { type: "heading", text: "Bangkok to Koh Chang fares by vehicle" },
      { type: "list", items: ["**Economy Sedan:** 3,800 THB (up to 3 passengers, 2 large suitcases)", "**Comfort Sedan:** 4,000 THB (up to 3 passengers, 2 large suitcases)", "**Comfort SUV:** 4,000 THB (up to 4 passengers, 4 large suitcases)", "**Toyota Commuter minivan:** 4,500 THB (up to 10 passengers, 8 large suitcases)", "**Toyota Alphard:** 8,500 THB (up to 4 passengers, 4 large suitcases)"] },
      { type: "paragraph", text: "The same fares apply from Suvarnabhumi and Don Mueang airports. Pickups in Pattaya or Jomtien start from 3,400 THB, and from Rayong or Ban Phe Pier from 3,000 THB." },
      { type: "booking" },
      { type: "heading", text: "What the fare includes" },
      { type: "list", items: ["**Motorway tolls:** included on Bangkok routes to Trat and the islands.", "**Car ferry ticket:** included on any route to or from Koh Chang.", "**Door to door:** the car drives onto the ferry, so you stay with your luggage and carry on to your beach on the island.", "**Free waiting:** 60 minutes from actual landing on airport pickups, 15 minutes at hotels and other addresses.", "**Child seats:** 300 THB each, added when you book."] },
      { type: "paragraph", text: "If you would rather cross as foot passengers, you can book to the mainland pier instead; that ride ends at Ao Thammachat. See [Bangkok to Koh Chang ferry pier transfers](/transfers/bangkok-to-koh-chang-ferry-pier)." },
      { type: "heading", text: "Timing your trip" },
      { type: "list", items: ["Leave Bangkok or Suvarnabhumi by about 12:30 to reach the pier before the last early-evening sailings. Earlier is better.", "A morning landing at Suvarnabhumi usually gets you to the island the same day.", "If you land in the evening, stay a night near the airport or in Bangkok and leave the next morning.", "Weekend and Thai public holiday traffic leaving Bangkok can add time, so allow a buffer."] },
      { type: "paragraph", text: "From Suvarnabhumi the drive to the pier is about 310 km, roughly 4 hours 30 minutes; from central Bangkok it is about 330 km, roughly 4 hours 50 minutes. The [Suvarnabhumi Airport to Koh Chang ferry pier](/transfers/bkk-airport-to-koh-chang-ferry-pier) page covers the airport route." },
      { type: "heading", text: "Bus, minivan or private car?" },
      { type: "paragraph", text: "Buses run from Bangkok's Ekkamai and Mo Chit terminals to Trat, and some shared minivans go to the pier. They cost less per seat, but you change at least once, carry your bags onto the ferry, and need a songthaew (a shared pickup-truck taxi) from the island pier to your beach. With a private car, four people in a Comfort SUV pay 1,000 THB each and ten people in a Toyota Commuter pay 450 THB each, ferry and tolls included." },
      { type: "heading", text: "Tips for the island" },
      { type: "list", items: ["The car ferry from Ao Thammachat or Centrepoint pier takes about 30 to 45 minutes.", "The west-coast road between White Sand Beach and Klong Prao climbs steep hills; a Comfort SUV handles 4 people and 4 large suitcases with room to spare.", "Ask for a short shop or ATM stop before the pier; island prices are higher than on the mainland.", "Heading on to Koh Kood or Koh Mak? Those rides end at Laem Sok pier in Trat, with a ferry and island hotel transfer add-on at 600 THB per passenger."] },
      { type: "heading", text: "Koh Chang or Koh Kood?" },
      { type: "paragraph", text: "Both islands share the same Bangkok fare zone, from 3,800 THB per car with motorway tolls included. The difference is the crossing. For Koh Chang the car goes on the ferry with you. For Koh Kood the road transfer ends at Laem Sok pier, about 5 hours 15 minutes from central Bangkok, and most boats leave by early afternoon, so a pickup between 06:00 and 07:30 is usual. Two people in an Economy Sedan pay 1,900 THB each for either trip." },
      { type: "tip", text: "Beaches, areas and onward trips are covered in the [Koh Chang destination guide](/destinations/koh-chang)." },
      { type: "paragraph", text: `Booking terms: pay by Wise, Revolut, Thai bank transfer / PromptPay, or cash to the driver where cash is offered at checkout; full refund more than ${FULL_REFUND_HOURS} hours before pickup, ${PARTIAL_REFUND_PERCENT}% refund at ${PARTIAL_REFUND_HOURS} to ${FULL_REFUND_HOURS} hours, no refund under ${PARTIAL_REFUND_HOURS} hours or for a no-show.` },
      { type: "faq", items: [{ q: "Does the Bangkok to Koh Chang price include the ferry?", a: "Yes, when your drop-off is on Koh Chang. The car ferry ticket and motorway tolls are included, and the car crosses with you to your hotel." }, { q: "How much is a private transfer from Bangkok to Koh Chang?", a: "From 3,800 THB in an Economy Sedan, 4,000 THB in a Comfort SUV and 4,500 THB in a Toyota Commuter minivan for up to 10 passengers." }, { q: "How long does Bangkok to Koh Chang take?", a: "About 5 hours by road to the pier, plus 30 to 45 minutes on the car ferry and the drive to your beach." }, { q: "What time should I leave Bangkok for Koh Chang?", a: "By about 12:30 at the latest, to reach the pier before the last early-evening sailings." }, { q: "Can I be picked up at Suvarnabhumi Airport?", a: "Yes. Suvarnabhumi and Don Mueang share the Bangkok fare, from 3,800 THB, with 60 minutes of free waiting after landing." }] },
    ],
  },
  {
    slug: "cash-or-card-in-thailand",
    title: "Cash or card in Thailand? Paying for rides and more",
    focusKeyword: "cash or card in thailand",
    seoTitle: "Cash or Card in Thailand? How to Pay for Rides",
    seoDescription: "Cash or card in Thailand? Where each works, how to pay Waydidi by Wise, Revolut, Thai bank transfer / PromptPay or cash, and tips for ATMs and exchange.",
    excerpt: "How to pay for your Waydidi transfer by Wise, Revolut, Thai bank transfer / PromptPay or cash, what currency you pay in, and when cash is still handy in Thailand.",
    date: "2026-08-18",
    updated: "2026-12-27",
    categories: ["travel-tips"],
    cover: { headline: "Cash or card?", photo: "/hero-driver-customer.webp", tone: "plum" },
    route: { pickup: "Suvarnabhumi Airport (BKK)", dropoff: "Bangkok", label: "Suvarnabhumi Airport → Bangkok" },
    blocks: [
      { type: "paragraph", text: "**Cash or card in Thailand** depends on where you spend: larger hotels, malls and chain restaurants take cards, while street food, markets, local taxis and small shops mostly want cash in Thai baht. For Waydidi rides, you pay by Wise, Revolut, Thai bank transfer / PromptPay, or in cash to the driver where cash is offered at checkout, and every booking is charged in Thai baht (THB)." },
      { type: "paragraph", text: "Here is how each payment option works for your transfer, plus practical tips for money on the ground." },
      { type: "heading", text: "How to pay for a Waydidi ride" },
      { type: "list", items: ["**Wise:** an international transfer in Thai baht to Waydidi's Thai bank account, using the bank details in your booking.", "**Revolut:** the same, sent as an international THB transfer from the Revolut app.", "**Thai bank transfer / PromptPay:** for anyone with a Thai bank account or Thai banking app; PromptPay is Thailand's instant transfer system.", "**Pay in cash:** pay the driver in Thai baht on the day, where cash is offered for your booking at checkout."] },
      { type: "paragraph", text: "After paying by transfer, upload the confirmation screenshot or slip when asked, so the payment can be matched to your booking. Prices can be shown in your own currency to help you compare, but the amount you pay is the Thai baht fare on your booking." },
      { type: "booking" },
      { type: "heading", text: "Why Wise or Revolut works well for travellers" },
      { type: "paragraph", text: "Both apps let you send Thai baht at a rate shown before you confirm, so you know the exact THB amount that arrives. That matters because the fare is fixed in baht: if a bank converts at a poor rate or takes fees out of the amount sent, the payment can arrive short." },
      { type: "list", items: ["Send the exact THB amount on your booking, not the equivalent in your own currency.", "Use your booking reference as the payment reference.", "Keep the confirmation screen until your ride is complete.", "Check that the recipient name and account number match the bank details in your booking before you confirm."] },
      { type: "heading", text: "When cash is still the best option in Thailand" },
      { type: "paragraph", text: "Even in Bangkok, a lot of daily spending is cash only. Keep small notes (20, 50 and 100 THB) for:" },
      { type: "list", items: ["Street food stalls and night markets", "Tuk-tuks, songthaews and motorbike taxis", "Entry fees and donations at smaller temples", "Tips for drivers, guides and hotel staff", "Island shops and beach vendors on Koh Chang, Koh Kood and similar islands"] },
      { type: "paragraph", text: "Carry larger notes (500 and 1,000 THB) separately from your daily cash, and check that a small vendor can give change before handing over a 1,000 THB note. Paying a Waydidi driver in cash? Have the fare ready in baht so drop-off at a busy hotel entrance is quick." },
      { type: "paragraph", text: "Larger hotels, shopping malls, chain restaurants and airlines generally accept international cards. Thai QR payments (PromptPay) are everywhere, but most of them need a Thai bank app." },
      { type: "heading", text: "Getting cash: ATMs and exchange" },
      { type: "list", items: ["**ATMs:** Thai bank ATMs add a fixed fee per withdrawal on foreign cards, on top of your own bank's charges, so fewer, larger withdrawals cost less.", "**Exchange booths:** rates at the airport are often weaker than in the city. Change a little on arrival and the rest later.", "**Exchange stop on your ride:** add a currency exchange stop to your Waydidi transfer for 300 THB.", "**Breaking big notes:** convenience stores such as 7-Eleven are an easy place to turn a 1,000 THB note into smaller change.", "**Choose THB:** if an ATM or card terminal offers to charge you in your home currency, pick THB; the machine's own conversion rate is usually worse."] },
      { type: "paragraph", text: "Just landed? The [Suvarnabhumi arrival guide](/blog/arriving-at-suvarnabhumi-airport) walks through SIM cards, cash and meeting your driver at Level 2, Gate 3." },
      { type: "heading", text: "Tipping and fares in practice" },
      { type: "paragraph", text: "Tipping in Thailand is common but optional. For a private driver, rounding up or giving 50 to 100 THB after a long drive or help with heavy luggage is a usual gesture, and cash is the easiest way to do it." },
      { type: "paragraph", text: "Typical Waydidi fares for planning: [Suvarnabhumi Airport to Bangkok](/transfers/bkk-airport-to-bangkok) from 700 THB per car (expressway tolls paid at cost for the tollgates used), and [Suvarnabhumi Airport to Pattaya](/transfers/bkk-airport-to-pattaya) from 1,200 THB per car with motorway tolls included. Destinations and more fares are on the [Bangkok destination guide](/destinations/bangkok)." },
      { type: "tip", text: `Plans change? Cancel more than ${FULL_REFUND_HOURS} hours before pickup for a full refund; between ${PARTIAL_REFUND_HOURS} and ${FULL_REFUND_HOURS} hours you get ${PARTIAL_REFUND_PERCENT}% back, and under ${PARTIAL_REFUND_HOURS} hours or a no-show is non-refundable.` },
      { type: "faq", items: [{ q: "What payment methods does Waydidi accept?", a: "Wise, Revolut, Thai bank transfer / PromptPay, and cash to the driver where cash is offered at checkout." }, { q: "What currency is my booking charged in?", a: "Thai baht (THB). Prices can be shown in your currency for comparison, but the amount to pay is the THB fare on your booking." }, { q: "Can I pay the driver in cash?", a: "Yes, where cash is offered for your booking at checkout. Pay in Thai baht, ideally with smaller notes." }, { q: "Is it better to bring cash or use cards in Thailand?", a: "Use a mix: cards at larger hotels and malls, cash for street food, markets, small shops and local transport. Bring some baht for the first day." }, { q: "Do I need a Thai bank account to pay by bank transfer?", a: "No. Wise and Revolut send THB transfers to Waydidi's Thai bank account from abroad. PromptPay is for travellers with a Thai bank app." }] },
    ],
  },
];

export const blogPost = (slug: string) => BLOG_POSTS.find((post) => post.slug === slug) ?? null;

/**
 * Strictly allows same-origin relative paths (`/path`, never `//`) with no whitespace/control
 * characters or valid `https://` URLs. Rejects `javascript:`, `data:`, `vbscript:`, `http://`, etc.
 */
export function isSafeBlogImageUrl(src: string | null | undefined): src is string {
  if (typeof src !== "string" || !src || /[\u0000-\u001f\u007f\s\\]/.test(src)) return false;
  if (src.startsWith("/")) return !src.startsWith("//");
  try {
    const parsed = new URL(src);
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

const JSON_LD_ESCAPE: Record<string, string> = {
  "<": "\\u003c",
  ">": "\\u003e",
  "&": "\\u0026",
  "\u2028": "\\u2028",
  "\u2029": "\\u2029",
};

/** Serializes JSON-LD safely for inline `<script type="application/ld+json">` embedding. */
export function safeJsonLd(data: unknown): string {
  return (JSON.stringify(data) ?? "null").replace(/[<>&\u2028\u2029]/g, (ch) => JSON_LD_ESCAPE[ch]!);
}

export const readingMinutes = (post: BlogPost) =>
  Math.max(
    2,
    Math.round(
      postBlocks(post)
        .map((b) =>
          b.type === "faq"
            ? b.items.map((f) => `${f.q} ${f.a}`).join(" ")
            : b.type === "quote"
              ? [b.text, b.attribution ?? ""].join(" ")
              : "text" in b
                ? b.text
                : "items" in b
                  ? b.items.join(" ")
                  : "",
        )
        .join(" ")
        .split(/\s+/)
        .filter(Boolean).length / 200,
    ),
  );

/** Link to the homepage search, pre-filled with an article's route. */
export function routeHref(route: NonNullable<BlogPost["route"]>, ref?: string) {
  const params = new URLSearchParams({ rebook: "again", service: route.service ?? "transfer", pickup: route.pickup, passengers: "2", luggage: "2", vehicle: "economy_sedan" });
  if ((route.service ?? "transfer") === "transfer") params.set("dropoff", route.dropoff);
  if (ref) params.set("ref", `blog:${ref}`);
  return `/?${params.toString()}#booking-search`;
}

// Places shown as numbered chips under "Explore more on Waydidi".
export const POPULAR_PLACES = [
  { label: "Pattaya", href: "/destinations/pattaya" },
  { label: "Suvarnabhumi Airport", href: "/airport-transfer" },
  { label: "Hua Hin", href: "/destinations/hua-hin" },
  { label: "Ayutthaya", href: "/destinations/ayutthaya" },
  { label: "Phuket", href: "/destinations/phuket" },
  { label: "Krabi", href: "/destinations/krabi" },
  { label: "Koh Chang", href: "/destinations/koh-chang" },
  { label: "Kanchanaburi", href: "/destinations/kanchanaburi" },
];

const toSlug = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "");

/** URL part of a category page, e.g. "Getting there" → "getting-there". */
export const categorySlug = (c: string) => toSlug(categoryLabel(c)) || encodeURIComponent(c);

/** Headings of a post with unique anchor ids, for the table of contents. */
export function postHeadings(blocks: BlogBlock[]) {
  const used = new Map<string, number>();
  return blocks.flatMap((b, index) => {
    if (b.type !== "heading" || !b.text.trim()) return [];
    const base = toSlug(b.text) || "section";
    const n = used.get(base) ?? 0;
    used.set(base, n + 1);
    return [{ index, text: b.text, id: n ? `${base}-${n + 1}` : base }];
  });
}

/**
 * Picks up to `count` related posts excluding `post.slug`, preferring posts that share
 * at least one category (newest first), then topping up from remaining newest posts.
 */
export function selectRelatedPosts(post: BlogPost, allPosts: BlogPost[], count = 3): BlogPost[] {
  if (count <= 0) return [];
  const targetCategories = new Set(post.categories.map((c) => categorySlug(c)));
  const seen = new Set<string>([post.slug]);
  const matching: BlogPost[] = [];
  const remaining: BlogPost[] = [];

  for (const candidate of allPosts) {
    if (!candidate.slug || seen.has(candidate.slug)) continue;
    seen.add(candidate.slug);
    const sharesCategory =
      targetCategories.size > 0 &&
      candidate.categories.some((c) => targetCategories.has(categorySlug(c)));
    if (sharesCategory) matching.push(candidate);
    else remaining.push(candidate);
  }

  const byNewest = (a: BlogPost, b: BlogPost) => b.date.localeCompare(a.date);
  matching.sort(byNewest);
  remaining.sort(byNewest);
  return [...matching, ...remaining].slice(0, count);
}
