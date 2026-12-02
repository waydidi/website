import { env } from "cloudflare:workers";
import { and, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { openPii, PII_COLUMNS } from "@/lib/pii";
import { maskAccount } from "@/lib/driver-bank-rules";
import { getDb } from "@/db";
import { bookingAssignments, bookingCosts, bookingFreeAddons, bookingMemberDiscounts, bookings, drivers, journeyCosts, memberBoxes, promoRedemptions } from "@/db/schema";
import { journeysFor } from "@/lib/journey-legs";
import { CHILD_SEAT_THB, EXCHANGE_STOP_THB } from "./addons";
import { TIERS } from "./member-tier-rules";
import { COMMITTED_BOOKING_STATUSES } from "@/lib/booking-status";

// Revenue counts trips that went ahead; cancelled/refunded/failed ones are left out.
const EARNING: string[] = [...COMMITTED_BOOKING_STATUSES];
const CHUNK = 90; // D1 allows at most 100 bound values per query

async function inChunks<T>(values: string[], run: (part: string[]) => Promise<T[]>) {
  const out: T[] = [];
  for (let i = 0; i < values.length; i += CHUNK) out.push(...(await run(values.slice(i, i + CHUNK))));
  return out;
}

export type ReportRange = { from: string; to: string }; // YYYY-MM-DD, by pickup (trip) date, inclusive

/** Trips in the range with their money: fare, discounts and driver cost. */
async function tripsInRange({ from, to }: ReportRange) {
  const rows = await getDb().select({
    reference: bookings.reference, returnDate: bookings.returnDate, pickupDate: bookings.pickupDate, pickup: bookings.pickup, dropoff: bookings.dropoff,
    vehicle: bookings.vehicle, paymentMethod: bookings.paymentMethod, total: bookings.total, status: bookings.status, serviceType: bookings.serviceType,
  }).from(bookings)
    .where(and(gte(bookings.pickupDate, from), lte(bookings.pickupDate, to), inArray(bookings.status, EARNING), isNull(bookings.binnedAt)));
  const refs = rows.map((r) => r.reference);
  const [promos, members, costs, splitCosts] = await Promise.all([
    inChunks(refs, (part) => getDb().select({ ref: promoRedemptions.bookingReference, discount: promoRedemptions.discount, code: promoRedemptions.code }).from(promoRedemptions).where(inArray(promoRedemptions.bookingReference, part))),
    inChunks(refs, (part) => getDb().select({ ref: bookingMemberDiscounts.bookingReference, discount: bookingMemberDiscounts.discount }).from(bookingMemberDiscounts).where(inArray(bookingMemberDiscounts.bookingReference, part))).catch(() => []),
    inChunks(refs, (part) => getDb().select({ ref: bookingCosts.bookingReference, cost: bookingCosts.totalDriverCost }).from(bookingCosts).where(inArray(bookingCosts.bookingReference, part))),
    inChunks(refs,(part)=>getDb().select().from(journeyCosts).where(inArray(journeyCosts.bookingReference,part))),
  ]);
  const promoBy = new Map(promos.map((p) => [p.ref, p.discount]));
  const memberBy = new Map(members.map((m) => [m.ref, m.discount]));
  const costBy = new Map(costs.map((c) => [c.ref, c.cost]));
  return rows.map((r) => ({
    ...r,
    promoDiscount: promoBy.get(r.reference) ?? 0,
    memberDiscount: memberBy.get(r.reference) ?? 0,
    driverCost: splitCosts.some(c=>c.bookingReference===r.reference) ? splitCosts.filter(c=>c.bookingReference===r.reference).length === (r.returnDate?2:1) ? splitCosts.filter(c=>c.bookingReference===r.reference).reduce((sum,c)=>sum+c.costMinor/100,0) : null : costBy.has(r.reference) ? costBy.get(r.reference)! : null,
  }));
}
export type ReportTrip = Awaited<ReturnType<typeof tripsInRange>>[number];

type Totals = { trips: number; revenue: number; discounts: number; driverCost: number; margin: number; costMissing: number };
const empty = (): Totals => ({ trips: 0, revenue: 0, discounts: 0, driverCost: 0, margin: 0, costMissing: 0 });
function add(t: Totals, trip: ReportTrip) {
  t.trips += 1;
  t.revenue += trip.total;
  t.discounts += trip.promoDiscount + trip.memberDiscount;
  if (trip.driverCost == null) t.costMissing += 1; else t.driverCost += trip.driverCost;
  t.margin = t.revenue - t.driverCost;
}

function group(trips: ReportTrip[], key: (t: ReportTrip) => string) {
  const map = new Map<string, Totals>();
  for (const trip of trips) { const k = key(trip); if (!map.has(k)) map.set(k, empty()); add(map.get(k)!, trip); }
  return map;
}

export async function revenueReport(range: ReportRange, by: "day" | "month") {
  const trips = await tripsInRange(range);
  const total = empty();
  trips.forEach((t) => add(total, t));
  const periods = [...group(trips, (t) => (by === "month" ? t.pickupDate.slice(0, 7) : t.pickupDate))].sort(([a], [b]) => a.localeCompare(b));
  const payment = [...group(trips, (t) => (t.paymentMethod === "cash" ? "Cash" : t.paymentMethod === "transfer" ? "Bank transfer" : "Card"))];
  const vehicles = [...group(trips, (t) => t.vehicle)].sort(([, a], [, b]) => b.revenue - a.revenue);
  const routes = [...group(trips, (t) => (t.serviceType === "hourly" ? `${t.pickup.split(",")[0]} (hourly)` : `${t.pickup.split(",")[0]} → ${t.dropoff.split(",")[0]}`))]
    .sort(([, a], [, b]) => b.revenue - a.revenue).slice(0, 10);
  return { trips, total, periods, payment, vehicles, routes };
}

/** Monday (YYYY-MM-DD) of the week a date falls in. */
export function weekStart(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  const shift = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - shift * 86_400_000).toISOString().slice(0, 10);
}

export type PayoutTrip = { reference: string; pickupDate: string; route: string; fare: number; cost: number | null; status: string; leg: string; costSource: "journey" | "booking" };
export type PayoutGroup = {
  driverId: string; driverName: string; phone: string;
  /** account: masked ("xxxxxx4521") unless fullAccounts was asked for (owner/finance export); "" if none; "unreadable" if the key is missing. */
  bank: { code: string; account: string; name: string };
  week: string; trips: PayoutTrip[]; owed: number; paid: number; unpaid: number; costMissing: number; state: "paid" | "unpaid" | "partly_paid";
};

/** Driver earnings per driver per week, from trips with a driver assigned. */
export async function driverPayouts({ from, to }: ReportRange, options: { fullAccounts?: boolean } = {}): Promise<PayoutGroup[]> {
  // D1 caps result columns at 100; select bookings separately from drivers.
  const [parents,driverRows] = await Promise.all([
    getDb().select().from(bookings).where(and(inArray(bookings.status,[...EARNING,"no_show"]),isNull(bookings.binnedAt),or(and(gte(bookings.pickupDate,from),lte(bookings.pickupDate,to)),and(gte(bookings.returnDate,from),lte(bookings.returnDate,to))))),
    getDb().select().from(drivers),
  ]);
  const parentMap = new Map(parents.map(b=>[b.reference,b]));
  const driverMap = new Map(driverRows.map(d=>[d.id,d]));
  // Account numbers are encrypted at rest once PII_ENCRYPTION_KEY is set; shown masked unless asked for in full.
  const accounts = new Map(await Promise.all(driverRows.map(async (d) => {
    const plain = await openPii(d.bankAccountNumber, PII_COLUMNS.driverAccount).catch(() => null);
    return [d.id, plain === null ? "unreadable" : !plain ? "" : options.fullAccounts ? plain : maskAccount(plain)] as const;
  })));
  const assignments = await inChunks(parents.map(b=>b.reference),part=>getDb().select().from(bookingAssignments).where(and(inArray(bookingAssignments.bookingReference,part),isNull(bookingAssignments.revokedAt))));
  const joined = assignments.flatMap(a=>{const booking=parentMap.get(a.bookingReference);const driver=driverMap.get(a.driverId);return booking&&driver ? [{booking,leg:a.leg,driverId:driver.id,driverName:driver.fullName,phone:driver.phone,bankCode:driver.bankCode,bankAccount:accounts.get(driver.id) ?? "",bankName:driver.bankAccountName}] : [];});
  const journeys = await journeysFor(joined.map(r=>r.booking));
  const journeyMap = new Map(journeys.map(j=>[j.journeyId,j]));
  const rows = joined.flatMap(r=>{const j=journeyMap.get(`${r.booking.reference}:${r.leg}`);return j && j.pickupDate>=from && j.pickupDate<=to ? [{...r,...j}] : [];});
  const refs = rows.map(r=>r.reference);
  const [costs,splitCosts] = await Promise.all([
    inChunks(refs,(part)=>getDb().select({ref:bookingCosts.bookingReference,cost:bookingCosts.totalDriverCost,status:bookingCosts.paymentStatus}).from(bookingCosts).where(inArray(bookingCosts.bookingReference,part))),
    inChunks(refs,(part)=>getDb().select().from(journeyCosts).where(inArray(journeyCosts.bookingReference,part))),
  ]);
  const costBy = new Map(costs.map(c=>[c.ref,c]));
  const splitBy = new Map(splitCosts.map(c=>[c.id,c]));
  const splitReferences = new Set(splitCosts.map(c=>c.bookingReference));
  const groups = new Map<string, PayoutGroup>();
  for (const r of rows) {
    const week = weekStart(r.pickupDate);
    const key = `${r.driverId}|${week}`;
    if (!groups.has(key)) groups.set(key, { driverId: r.driverId, driverName: r.driverName, phone: r.phone, bank: { code: r.bankCode, account: r.bankAccount, name: r.bankName }, week, trips: [], owed: 0, paid: 0, unpaid: 0, costMissing: 0, state: "unpaid" });
    const g = groups.get(key)!;
    const splitCost = splitBy.get(r.journeyId);
    const cost = splitCost ? {cost:splitCost.costMinor/100,status:splitCost.paymentStatus} : !splitReferences.has(r.reference) && r.leg === "outbound" ? costBy.get(r.reference) : undefined;
    g.trips.push({ reference: r.reference, leg:r.leg,costSource:splitCost?"journey":"booking", pickupDate: r.pickupDate, route: `${r.leg === "return" ? "Return · " : ""}${r.pickup.split(",")[0]} → ${r.dropoff.split(",")[0]}`, fare: r.total, cost: cost ? cost.cost : null, status: cost?.status ?? "unpaid" });
    if (!cost) { g.costMissing += 1; continue; }
    g.owed += cost.cost;
    if (cost.status === "paid") g.paid += cost.cost; else g.unpaid += cost.cost;
  }
  for (const g of groups.values()) {
    g.trips.sort((a, b) => a.pickupDate.localeCompare(b.pickupDate));
    g.state = g.unpaid === 0 && g.costMissing === 0 && g.paid > 0 ? "paid" : g.paid > 0 ? "partly_paid" : "unpaid";
  }
  return [...groups.values()].sort((a, b) => b.week.localeCompare(a.week) || a.driverName.localeCompare(b.driverName));
}

/**
 * Marks one driver's unpaid trips in one week as paid. The trips are worked out here
 * (not sent by the browser), and only trips with a driver cost set are changed.
 */
export async function markWeekPaid(driverId: string, week: string, paymentReference: string, adminEmail: string) {
  const end = new Date(new Date(`${week}T00:00:00Z`).getTime() + 6 * 86_400_000).toISOString().slice(0, 10);
  const group = (await driverPayouts({ from: week, to: end })).find((g) => g.driverId === driverId && g.week === week);
  const trips = group ? group.trips.filter(t=>t.cost!=null && t.status!=="paid") : [];
  if (!trips.length) return 0;
  const now = new Date().toISOString();
  const ref = paymentReference || null;
  // Atomic single D1 batch so partial weekly payout updates can never occur.
  const statements = trips.map((trip) =>
    trip.costSource === "journey"
      ? env.DB.prepare("UPDATE journey_costs SET payment_status='paid',updated_by=?,updated_at=? WHERE id=? AND payment_status<>'paid'").bind(adminEmail, now, `${trip.reference}:${trip.leg}`)
      : env.DB.prepare("UPDATE booking_costs SET payment_status='paid',paid_at=?,payment_reference=?,updated_by=?,updated_at=? WHERE booking_reference=? AND payment_status<>'paid'").bind(now, ref, adminEmail, now, trip.reference)
  );
  const results = (await env.DB.batch(statements)) as Array<{ meta?: { changes?: number } }>;
  return results.reduce((sum: number, r) => sum + (r.meta?.changes ?? 0), 0);
}

// ---- CSV ----
const cell = (v: string | number | null) => {
  const s = v == null ? "" : String(v);
  // Quote when needed; a leading =,+,-,@ is prefixed so spreadsheets don't run it as a formula.
  // Plain numbers and phone numbers (e.g. +66 81 234 5678) are left as they are.
  const safe = /^[=+\-@]/.test(s) && !/^[+-]?[\d ().-]+$/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
export const toCsv = (rows: (string | number | null)[][]) => rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";

// ---- Discount cost ----

export type DiscountLine = { key: string; label: string; group: "Promo codes" | "Member rewards" | "Free add-ons"; cost: number; bookings: number; revenue: number };

const BUILT_IN: Record<string, { label: string; group: DiscountLine["group"] }> = {
  LOYALTY: { label: "5th-ride reward (10% off)", group: "Member rewards" },
  SPIN: { label: "Spin-the-wheel prize", group: "Member rewards" },
  FREERIDE: { label: "Free airport transfer gift", group: "Member rewards" },
  REWARD: { label: "Mystery-box THB-off coupon", group: "Member rewards" },
};

/**
 * What discounts and free extras cost in the range (by trip date, confirmed and completed
 * trips), and how many bookings and how much revenue came with each.
 */
export async function discountReport(range: ReportRange) {
  const trips = await tripsInRange(range);
  const refs = trips.map((t) => t.reference);
  const [promos, members, freebies, tickets] = await Promise.all([
    inChunks(refs, (part) => getDb().select({ ref: promoRedemptions.bookingReference, code: promoRedemptions.code, discount: promoRedemptions.discount }).from(promoRedemptions).where(inArray(promoRedemptions.bookingReference, part))),
    inChunks(refs, (part) => getDb().select({ ref: bookingMemberDiscounts.bookingReference, tier: bookingMemberDiscounts.tier, discount: bookingMemberDiscounts.discount }).from(bookingMemberDiscounts).where(inArray(bookingMemberDiscounts.bookingReference, part))).catch(() => []),
    inChunks(refs, (part) => getDb().select().from(bookingFreeAddons).where(inArray(bookingFreeAddons.bookingReference, part))).catch(() => []),
    // Partner prizes (cruise, buffet) won in mystery boxes opened in the range.
    getDb().select({ prize: memberBoxes.prizeName, fulfilment: memberBoxes.fulfilment }).from(memberBoxes)
      .where(and(gte(memberBoxes.openedAt, `${range.from}T00:00:00`), lte(memberBoxes.openedAt, `${range.to}T23:59:59.999Z`))).catch(() => []),
  ]);
  const revenueBy = new Map(trips.map((t) => [t.reference, t.total]));
  const lines = new Map<string, DiscountLine>();
  const put = (key: string, label: string, group: DiscountLine["group"], ref: string, cost: number) => {
    if (cost <= 0) return;
    if (!lines.has(key)) lines.set(key, { key, label, group, cost: 0, bookings: 0, revenue: 0 });
    const l = lines.get(key)!;
    l.cost += cost; l.bookings += 1; l.revenue += revenueBy.get(ref) ?? 0;
  };
  for (const p of promos) {
    const built = BUILT_IN[p.code];
    put(`code:${p.code}`, built?.label ?? `Code ${p.code}`, built?.group ?? "Promo codes", p.ref, p.discount);
  }
  for (const m of members) {
    const tier = TIERS.find((t) => t.id === m.tier);
    put(`tier:${m.tier}`, `${tier?.name ?? m.tier} member discount (${tier?.percent ?? "?"}%)`, "Member rewards", m.ref, m.discount);
  }
  for (const f of freebies) {
    // Split what the badge gave for free from what a gift voucher covered.
    const [tierId] = f.tier.split("+");
    const tier = TIERS.find((t) => t.id === tierId);
    const tierSeats = Math.min(f.childSeats, tier?.freeChildSeats ?? 0);
    const tierExchange = Boolean(f.exchangeStop && tier?.freeExchangeStop);
    const name = tier?.name ?? "Member";
    put(`free-seat-tier:${tierId}`, `Free child seat (${name} badge)`, "Free add-ons", f.bookingReference, tierSeats * CHILD_SEAT_THB);
    put(`free-exchange-tier:${tierId}`, `Free exchange stop (${name} badge)`, "Free add-ons", f.bookingReference, tierExchange ? EXCHANGE_STOP_THB : 0);
    put("free-seat-gift", "Free child seat (gift voucher)", "Free add-ons", f.bookingReference, (f.childSeats - tierSeats) * CHILD_SEAT_THB);
    put("free-exchange-gift", "Free exchange stop (gift voucher)", "Free add-ons", f.bookingReference, f.exchangeStop && !tierExchange ? EXCHANGE_STOP_THB : 0);
  }
  const list = [...lines.values()].sort((a, b) => b.cost - a.cost);
  const discountedRefs = new Set([...promos.map((p) => p.ref), ...members.map((m) => m.ref), ...freebies.map((f) => f.bookingReference)]);
  const revenue = trips.reduce((n, t) => n + t.total, 0);
  const cost = list.reduce((n, l) => n + l.cost, 0);
  const ticketCounts = new Map<string, { won: number; arranged: number }>();
  for (const t of tickets) {
    if (!t.prize || t.fulfilment == null) continue; // only partner tickets carry a fulfilment status
    const c = ticketCounts.get(t.prize) ?? { won: 0, arranged: 0 };
    c.won += 1; if (t.fulfilment !== "to_arrange") c.arranged += 1;
    ticketCounts.set(t.prize, c);
  }
  return {
    lines: list, cost, revenue, trips: trips.length,
    discountedTrips: [...discountedRefs].filter((r) => revenueBy.has(r)).length,
    // Share of what the fares would have been without any discount.
    share: revenue + cost > 0 ? cost / (revenue + cost) : 0,
    byGroup: (["Promo codes", "Member rewards", "Free add-ons"] as const).map((g) => ({ group: g, cost: list.filter((l) => l.group === g).reduce((n, l) => n + l.cost, 0) })),
    partnerTickets: [...ticketCounts].map(([prize, c]) => ({ prize, ...c })),
  };
}
