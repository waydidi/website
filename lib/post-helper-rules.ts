// Rules for the Telegram post helper (/post): which web sources may support which kind of fact, how old they may be,
// when saved knowledge needs refreshing, and how a draft is shown. Pure (no database, network or runtime imports),
// so every rule is unit tested (tests/post-helper-rules.test.mjs). The web is untrusted: the model proposes facts
// with sources, and only the checks here decide what reaches the team.

import { FULL_REFUND_HOURS } from "./refund-policy";

export type Tier = 1 | 2 | 3;
export type Category = "visa" | "fees" | "safety" | "health" | "money" | "hours" | "schedule" | "tip" | "general";
const CATEGORIES: Category[] = ["visa", "fees", "safety", "health", "money", "hours", "schedule", "tip", "general"];
const RISKY = new Set<Category>(["visa", "fees", "safety", "health", "money", "hours", "schedule"]);
export const isRisky = (c: Category) => RISKY.has(c);

/** Official: government, airports, tourism authority, railway. Trusted for rules and facts. */
export const TIER1_DOMAINS = ["go.th", "tourismthailand.org", "tat.or.th", "airportthai.co.th", "railway.co.th", "thaievisa.go.th", "caat.or.th"];
/** Established news. Trusted for facts when recent. */
export const TIER2_DOMAINS = ["bangkokpost.com", "nationthailand.com", "thaipbsworld.com", "khaosodenglish.com", "thethaiger.com", "reuters.com", "apnews.com", "bbc.com", "channelnewsasia.com"];
/** Never used: social posts, forums and Q&A sites (anyone can write anything). */
export const BLOCKED_DOMAINS = ["facebook.com", "fb.com", "instagram.com", "tiktok.com", "reddit.com", "quora.com", "pinterest.com", "pantip.com", "x.com", "twitter.com", "youtube.com", "tripadvisor.com", "wikitravel.org"];

export const BLOG_MAX_DAYS = 180, NEWS_RISKY_MAX_DAYS = 90, NEWS_MAX_DAYS = 180;
export const REPEATS_TO_SAVE = 3, REPEAT_WINDOW_DAYS = 30, STALE_WARNING_DAYS = 30, TIME_SENSITIVE_REFRESH_DAYS = 30, DRAFT_KEEP_DAYS = 7;

/** Each person may draft this many comments a month (Thailand calendar month); the owner can change it in Admin. */
export const DEFAULT_USER_LIMIT = 500;
export const MAX_USER_LIMIT = 100_000;
export const monthKey = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString().slice(0, 7);
/** "1 November" for the month after `d` (when a person's count starts again). */
export const nextMonthStart = (d: Date) => { const b = new Date(d.getTime() + 7 * 3_600_000); return new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + 1, 1)).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }); };

export const hostOf = (url: string) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; } };
const inList = (host: string, list: string[]) => list.some((d) => host === d || host.endsWith(`.${d}`));

/** 0 = blocked, 1 = official, 2 = news, 3 = blog / other recent site. */
export function classifySource(url: string, blocked: string[] = BLOCKED_DOMAINS): { host: string; tier: 0 | Tier } {
  const host = hostOf(url);
  if (!host || !/^https?:\/\//i.test(url)) return { host, tier: 0 };
  if (inList(host, blocked)) return { host, tier: 0 };
  if (inList(host, TIER1_DOMAINS)) return { host, tier: 1 };
  if (inList(host, TIER2_DOMAINS)) return { host, tier: 2 };
  return { host, tier: 3 };
}

/** Days old from a search result's page_age ("March 3, 2026", "2026-03-03", "2 months ago"); null when unknown. */
export function pageAgeDays(pageAge: string | null | undefined, now: Date): number | null {
  const s = (pageAge ?? "").trim();
  if (!s) return null;
  const rel = /^(\d+)\s*(day|week|month|year)s?\s+ago$/i.exec(s);
  if (rel) return Math.round(Number(rel[1]) * { day: 1, week: 7, month: 30, year: 365 }[rel[2].toLowerCase() as "day"]);
  if (/^(today|just now)$/i.test(s)) return 0;
  if (/^yesterday$/i.test(s)) return 1;
  const t = Date.parse(s);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now.getTime() - t) / 86_400_000)) : null;
}

/** May this source support a fact of this kind? Blogs only support tips; risky facts need official or recent news. */
export function sourceUsable(tier: 0 | Tier, ageDays: number | null, risky: boolean): boolean {
  if (tier === 0) return false;
  if (tier === 1) return true;
  if (tier === 2) return risky ? ageDays !== null && ageDays <= NEWS_RISKY_MAX_DAYS : ageDays === null || ageDays <= NEWS_MAX_DAYS;
  return !risky && ageDays !== null && ageDays <= BLOG_MAX_DAYS;
}

export type FoundSource = { url: string; title?: string; pageAge?: string | null };
export type ProposedFact = { claim: string; category: Category; sources: string[] };
export type CheckedSource = { url: string; host: string; tier: Tier; dateLabel: string };
export type KeptFact = { claim: string; category: Category; sources: CheckedSource[]; label: "official" | "news" | "blog"; risky: boolean };
export type DroppedFact = { claim: string; reason: string };

export const formatDate = (d: Date | string) => { const t = typeof d === "string" ? new Date(d) : d; const b = new Date(t.getTime() + 7 * 3_600_000); return `${String(b.getUTCDate()).padStart(2, "0")}/${String(b.getUTCMonth() + 1).padStart(2, "0")}/${b.getUTCFullYear()}`; };

/**
 * Keeps the facts the sources really support. A fact must cite pages the search actually returned; risky facts
 * (visa, fees, safety, health, money, opening hours, schedules) need an official page, or two different recent news sites.
 */
export function verifyFacts(facts: ProposedFact[], found: FoundSource[], now: Date, blocked: string[] = BLOCKED_DOMAINS): { kept: KeptFact[]; dropped: DroppedFact[] } {
  const byUrl = new Map(found.map((s) => [s.url, s]));
  const kept: KeptFact[] = [], dropped: DroppedFact[] = [];
  for (const fact of facts) {
    const risky = isRisky(fact.category);
    const used: CheckedSource[] = [];
    for (const url of fact.sources) {
      const hit = byUrl.get(url);
      if (!hit) continue;
      const { host, tier } = classifySource(url, blocked);
      const age = pageAgeDays(hit.pageAge, now);
      if (tier === 0 || !sourceUsable(tier, age, risky)) continue;
      used.push({ url, host, tier, dateLabel: hit.pageAge ? (age !== null ? formatDate(new Date(now.getTime() - age * 86_400_000)) : hit.pageAge) : "date not shown" });
    }
    const official = used.some((s) => s.tier === 1), newsHosts = new Set(used.filter((s) => s.tier === 2).map((s) => s.host));
    const enough = risky ? official || newsHosts.size >= 2 : used.length > 0;
    if (!fact.claim.trim()) continue;
    if (!enough) { dropped.push({ claim: fact.claim, reason: !fact.sources.some((u) => byUrl.has(u)) ? "no source found for it" : risky ? "needs an official source or two recent news sources" : "sources too old or not allowed" }); continue; }
    const best = Math.min(...used.map((s) => s.tier));
    kept.push({ claim: fact.claim.trim(), category: fact.category, sources: used, label: best === 1 ? "official" : best === 2 ? "news" : "blog", risky });
  }
  return { kept, dropped };
}

/** `/c <post>` (also `/c@BotName`). Only this command: `/comment`, `/p` and `/post` are not accepted: the pasted text, "" when only the command was sent, null when it is not this command. */
export function parsePostCommand(message: string): string | null {
  const m = /^\/c(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(message.trim());
  return m ? (m[1] ?? "").trim() : null;
}

/**
 * Where /c runs. With a separate Comment group (TELEGRAM_COMMENT_CHAT_ID) it runs only there and the Admin
 * group is pointed to it; without one it runs in the Admin group, so the feature works before the group is set up.
 */
export function postCommandRoute(chatId: string, adminChatId: string, commentChatId: string, message: string): "run" | "redirect" | "ignore" {
  if (parsePostCommand(message) === null) return "ignore";
  if (commentChatId) return chatId === commentChatId ? "run" : chatId === adminChatId ? "redirect" : "ignore";
  return chatId === adminChatId ? "run" : "ignore";
}
/** May the draft's buttons be used from this chat? */
export const postCallbackAllowed = (chatId: string, adminChatId: string, commentChatId: string) => Boolean(chatId) && (commentChatId ? chatId === commentChatId : chatId === adminChatId);

export const topicKey = (raw: string) => String(raw ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/** The latest 10 January / 10 July (Thailand date) on or before now: saved knowledge older than this is due a refresh. */
export function lastRefreshDate(now: Date): string {
  const b = new Date(now.getTime() + 7 * 3_600_000), y = b.getUTCFullYear(), md = (b.getUTCMonth() + 1) * 100 + b.getUTCDate();
  return md >= 710 ? `${y}-07-10` : md >= 110 ? `${y}-01-10` : `${y - 1}-07-10`;
}
export const ageDays = (iso: string, now: Date) => Math.floor((now.getTime() - Date.parse(iso)) / 86_400_000);
export const refreshDue = (refreshedAt: string, now: Date, timeSensitive = false) =>
  (timeSensitive && ageDays(refreshedAt, now) >= TIME_SENSITIVE_REFRESH_DAYS) ||
  new Date(refreshedAt).getTime() < Date.parse(`${lastRefreshDate(now)}T00:00:00+07:00`);
export const staleWarning = (e: { timeSensitive: boolean; collectedAt: string }, now: Date) => e.timeSensitive && ageDays(e.collectedAt, now) > STALE_WARNING_DAYS;

/** Escapes raw unescaped control chars (0x00–0x1F) inside JSON string literals only. */
function escapeControlCharsInJsonStrings(src: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === "\\") {
        out += ch;
        escaped = true;
      } else if (ch === "\"") {
        out += ch;
        inString = false;
      } else {
        const code = ch.charCodeAt(0);
        if (code <= 0x1f) {
          if (ch === "\n") out += "\\n";
          else if (ch === "\r") out += "\\r";
          else if (ch === "\t") out += "\\t";
          else out += `\\u${code.toString(16).padStart(4, "0")}`;
        } else {
          out += ch;
        }
      }
    } else {
      if (ch === "\"") inString = true;
      out += ch;
    }
  }
  return out;
}

function tryParseJsonObject(candidate: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(candidate);
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* retry with escaped string control chars */ }
  try {
    const v = JSON.parse(escapeControlCharsInJsonStrings(candidate));
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* unreadable */ }
  return null;
}

/** Reads a JSON object out of the model's reply (handles markdown fences, trailing braces, and raw control chars inside strings). */
export function jsonObject(raw: string): Record<string, unknown> | null {
  if (typeof raw !== "string" || !raw) return null;
  let attempts = 0;
  for (let i = 0; i < raw.length && attempts < 32; i++) {
    if (raw[i] !== "{") continue;
    attempts++;
    let depth = 1;
    let inString = false;
    let escaped = false;
    for (let j = i + 1; j < raw.length; j++) {
      const ch = raw[j];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === "\"") inString = false;
      } else if (ch === "\"") {
        inString = true;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          const parsed = tryParseJsonObject(raw.slice(i, j + 1));
          if (parsed) return parsed;
          break;
        }
      }
    }
  }
  return null;
}
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Keeps line breaks (a post template has lines), trims each line and collapses blank runs. */
const multiline = (v: unknown, max: number) => (typeof v === "string" ? v.split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "");

export type Route = { pickup: string; dropoff: string; passengers: number; bags: number };
/** The playbook's reply types: sales (asks to hire), adjacent (a transport problem Waydidi could solve), info, social. */
export type ReplyType = "sales" | "adjacent" | "info" | "social";
/**
 * What kind of post it is, for the Facebook leads flow (only "request" becomes a lead; /c ignores it): a real request,
 * an advert or self-promotion, a news repost, a giveaway, engagement bait, a meme, spam, or chat.
 */
export const POST_TYPES = ["request", "advert", "news", "giveaway", "bait", "meme", "spam", "chat"] as const;
export type PostType = typeof POST_TYPES[number];
/** The poster's mood, read by the AI sorter, so a booking enquiry's closing line fits it. "none" when not clear. */
export const MOODS = ["excited", "stressed", "family", "price", "unsure"] as const;
export type Mood = typeof MOODS[number];
export const MOOD_LABEL: Record<Mood | "none", string> = { excited: "Excited", stressed: "Stressed", family: "Family", price: "Price-minded", unsure: "Unsure", none: "No clear mood" };
/**
 * `advert` = postType "advert" (kept for older code); `inThailand`: whether the question is about Thailand. `mood` is
 * missing on posts sorted before moods existed: read it as "none".
 */
export type Routed = { language: "en" | "th" | "zh" | "other"; kind: "transport" | "travel" | "other"; replyType: ReplyType; topic: string; question: string; timeSensitive: boolean; route: Route | null; advert: boolean; postType: PostType; inThailand: "yes" | "no" | "unclear"; area: string | null; mood?: Mood | "none" };
/** The sorter's post type and place. A missing or unknown answer keeps the post (request, place unclear). */
/**
 * The place the post is about (the place it names, or the place in the Facebook group's name). A place-dependent
 * answer must never be reused for another place, so the area is put at the front of the saved-knowledge key.
 */
export function withAreaTopic(routed: Routed): Routed {
  if (!routed.area) return routed;
  const slug = topicKey(routed.area);
  return slug && !routed.topic.includes(slug) ? { ...routed, topic: topicKey(`${slug}-${routed.topic}`) } : routed;
}
/**
 * Why the AI sorter says a post is not a Facebook lead ("" = it is one): its post type when not a real request, a
 * question clearly about another country, chat, or a non-travel topic (kind === "other"). Used when a post arrives
 * and again before drafting.
 */
export function leadSkipReason(routed: Pick<Routed, "postType" | "inThailand" | "replyType"> & { kind?: Routed["kind"] }): string {
  if (routed.postType !== "request") return routed.postType;
  if (routed.inThailand === "no") return "not_thailand";
  if (routed.replyType === "social") return "chat";
  if (routed.kind === "other") return "not_travel";
  return "";
}
function sortPost(o: Record<string, unknown>): Pick<Routed, "advert" | "postType" | "inThailand" | "area"> {
  const postType: PostType = POST_TYPES.includes(o.postType as PostType) ? o.postType as PostType : o.advert === true ? "advert" : "request";
  const inThailand = o.inThailand === "yes" || o.inThailand === "no" ? o.inThailand : "unclear";
  const area = text(o.area, 80);
  return { advert: postType === "advert", postType, inThailand, area: area && !/^(?:null|none|thailand|unknown)$/i.test(area) ? area : null };
}
export function parseRouted(raw: string): Routed | null {
  const o = jsonObject(raw);
  if (!o) return null;
  const topic = topicKey(text(o.topic, 80)), question = text(o.question, 200);
  if (!topic || !question) return null;
  const r = o.route && typeof o.route === "object" ? o.route as Record<string, unknown> : null;
  const n = (v: unknown, d: number, max: number) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.min(max, Math.max(0, x)) : d; };
  const route = r && text(r.pickup, 120) && text(r.dropoff, 120) ? { pickup: text(r.pickup, 120), dropoff: text(r.dropoff, 120), passengers: Math.max(1, n(r.passengers, 2, 30)), bags: n(r.bags, 2, 40) } : null;
  const replyType: ReplyType = o.replyType === "sales" || o.replyType === "adjacent" || o.replyType === "social" ? o.replyType : "info";
  const kind: Routed["kind"] = o.kind === "transport" || o.kind === "travel" || o.kind === "other"
    ? o.kind
    : replyType === "sales" || replyType === "adjacent"
      ? "transport"
      : replyType === "social"
        ? "other"
        : "travel";
  return { language: o.language === "th" || o.language === "zh" || o.language === "en" ? o.language : "other", kind, replyType, topic, question, timeSensitive: o.timeSensitive === true, route, ...sortPost(o), mood: MOODS.includes(o.mood as Mood) ? o.mood as Mood : "none" };
}
export function parseFacts(raw: string): ProposedFact[] {
  const o = jsonObject(raw);
  const list = Array.isArray(o?.facts) ? o!.facts as unknown[] : [];
  const out: ProposedFact[] = [];
  for (const item of list.slice(0, 12)) {
    if (!item || typeof item !== "object") continue;
    const f = item as Record<string, unknown>;
    const claim = text(f.claim, 400), category = CATEGORIES.includes(f.category as Category) ? f.category as Category : "general";
    const sources = (Array.isArray(f.sources) ? f.sources : []).filter((u): u is string => typeof u === "string").slice(0, 4);
    if (claim) out.push({ claim, category: isRisky(category) || category === "tip" ? category : "general", sources });
  }
  return out;
}
function unescapeJsonString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== "\\" || i + 1 >= raw.length) {
      out += ch;
      continue;
    }
    const next = raw[++i];
    if (next === "\"" || next === "\\" || next === "/") out += next;
    else if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "u" && i + 4 < raw.length && /^[0-9a-fA-F]{4}$/.test(raw.slice(i + 1, i + 5))) {
      out += String.fromCharCode(parseInt(raw.slice(i + 1, i + 5), 16));
      i += 4;
    } else {
      out += `\\${next}`;
    }
  }
  return out;
}

/** Targeted fallback when JSON.parse failed (e.g., an unescaped `"` inside `"comment": "..."`). Matches only an explicit `{"comment":"..."}` wrapper. */
function fallbackComposedComment(raw: string): string {
  const open = /\{\s*"comment"\s*:\s*"/.exec(raw);
  if (!open) return "";
  const start = open.index + open[0].length;
  const fenceClose = raw.indexOf("```", start);
  const tail = fenceClose >= 0 ? raw.slice(start, fenceClose) : raw.slice(start);
  let closeIdx = -1;
  for (let i = 0; i < tail.length; i++) {
    if (tail[i] !== "\"") continue;
    let slashes = 0;
    for (let k = i - 1; k >= 0 && tail[k] === "\\"; k--) slashes++;
    if (slashes % 2 === 1) continue;
    let p = i + 1;
    while (p < tail.length && (tail[p] === " " || tail[p] === "\t" || tail[p] === "\n" || tail[p] === "\r")) p++;
    if (tail[p] === "}") {
      closeIdx = i;
      break;
    }
  }
  if (closeIdx < 0) return "";
  return multiline(unescapeJsonString(tail.slice(0, closeIdx)), 1500);
}

export function parseComposed(raw: string): { comment: string } | null {
  const o = jsonObject(raw);
  if (o) {
    const comment = multiline(o.comment, 1500);
    return comment ? { comment } : null;
  }
  const recovered = fallbackComposedComment(raw);
  return recovered ? { comment: recovered } : null;
}

// Closings follow the owner's playbook: a booking enquiry gets one crisp 1-sentence low-friction micro-commitment CTA
// (12–24 words), an information reply gets no promotional signoff and no number, a social comment gets nothing.
// Every sales line keeps "WhatsApp" and "{n}": the extension attaches the QR picture only to a comment that has both
// (isSalesComment in extensions/fb-leads/replier.js).
export const SALES_CLOSINGS: Record<Mood, string[]> = {
  excited: [
    "Drop your rough dates here or message WhatsApp {n} and we'll line up a flexible private car.",
    "Reply with your dates or ping WhatsApp {n} and we'll sort the airport runs and sightseeing days.",
    "Share your route here or on WhatsApp {n} if you want a local driver ready for spontaneous stops.",
    "Message WhatsApp {n} with your rough dates anytime and we'll keep the between-city drives completely effortless.",
    "Drop your dates here or on WhatsApp {n} whenever you're ready and we'll build the rides around your plan.",
  ],
  stressed: [
    "Send your flight number and hotel on WhatsApp {n} and we'll lock in a private car fast.",
    "Drop your pickup time here or message WhatsApp {n} and we'll confirm a driver right away.",
    "Message WhatsApp {n} with your landing time and hotel so your driver is waiting when you walk out.",
    "Reply with your route and bag count or ping WhatsApp {n} for a fast, confirmed pickup.",
    "Share your arrival details on WhatsApp {n} before you board and we'll take the pickup off your plate.",
  ],
  family: [
    "Reply with your headcount and suitcase count or WhatsApp {n} and we'll match the right family vehicle.",
    "Drop your dates and hotel here or message WhatsApp {n} to sort a spacious, cold-AC van.",
    "Share how many are travelling on WhatsApp {n} and we'll make sure everyone and every bag fits comfortably.",
    "Message WhatsApp {n} with your dates and kids' ages and we'll pace the drives around your family.",
    "Drop your group size here or on WhatsApp {n} and we'll pull together easy, private door-to-door options.",
  ],
  price: [
    "Drop your arrival date here or message WhatsApp {n} and we'll confirm the exact all-in fare.",
    "Reply with your route and group size or WhatsApp {n} for one straight upfront quote, zero pressure.",
    "Share your pickup, drop-off, and bag count on WhatsApp {n} and we'll send the real all-in figure.",
    "Message WhatsApp {n} with your route and dates to get a clean all-in number to compare.",
    "Drop your legs and dates here or on WhatsApp {n} and we'll shoot back one straightforward price.",
  ],
  unsure: [
    "Reply with your dates here or message WhatsApp {n} if you'd like to talk routes through, zero pressure.",
    "Share your rough dates on WhatsApp {n} and we'll help trim the legs into an easy plan.",
    "Drop how many days you have here or on WhatsApp {n}, happy to sense-check your route with no booking needed.",
    "Message WhatsApp {n} with your wishlist anytime and we'll walk through a couple of clean local options.",
    "Ask away here or on WhatsApp {n} with your rough dates and we'll help map what actually fits.",
  ],
};
export const WEB_BOOKING_URL = "https://waydidi.com";
export const WEB_BOOKING_CTA_GROUPS = new Set(["travelthailandgroup"]);
const WEB_BOOKING_FALLBACK_LINE = `You can also check fixed private-transfer rates and book online at ${WEB_BOOKING_URL}.`;

export type WebBookingCtaInput = {
  groupKey?: string | null;
  routed: Pick<Routed, "kind" | "replyType" | "route"> & Partial<Pick<Routed, "question">>;
  postText?: string | null;
};

const WEB_BOOKING_TRANSFER_EN_RE = /(?<!\b(?:bank|money|wire|wise|fund|funds)\s)\b(?:private\s+)?(?:airport\s+)?transfers?\b|\bchauffeurs?\b|\b(?:private|personal|reliable|trusted|english[- ]speaking|good)\s+(?:drivers?|cars?|vans?|minivans?|suvs?|taxis?|cabs?)\b|\b(?:hire|hiring|book|booking|need|looking\s+for|find|want|arrange|recommend(?:ing)?)\s+(?:a\s+|an\s+|some\s+)?(?:private\s+)?(?:local\s+)?(?:drivers?|cars?\s+with\s+(?:a\s+)?driver|vans?\s+with\s+(?:a\s+)?driver|minivans?|vans?|taxis?|cabs?|suvs?|airport\s+pick[- ]?ups?|transfers?)\b|\bdrivers?\s+(?:for|from|to|in|recommendation|recommendations|service|services|contact|contacts|hire|needed)\b|\b(?:car|van|minivan|suv)\s+(?:and|with)\s+(?:a\s+)?driver\b|\bairport\s+(?:pick[- ]?up|pickup|drop[- ]?off|dropoff)\b|\b(?:pick[- ]?up|pickup)\s*(?:and|[&/])\s*(?:drop[- ]?off|dropoff)\b|\b(?:pick[- ]?up|pickup|drop[- ]?off|dropoff)\s+(?:from|at|to)\s+(?:the\s+)?(?:bkk|dmk|hkt|cnx|usm|kbv|utp|suvarnabhumi|don\s+mueang|airport|pier|port|station)\b|\b(?:taxi|cab|minivan|van|shuttle|private\s+car)\s+(?:from|to|price|cost|fare|rate|quote|service|driver)\b|\b(?:how\s+much|price|cost|fare|rate|quote)\s+(?:for\s+|is\s+)?(?:a\s+)?(?:taxi|cab|private\s+car|private\s+van|van|minivan|driver|transfer)\b|\b(?:point[- ]to[- ]point|door[- ]to[- ]door)\b/i;
const WEB_BOOKING_A_TO_B_EN_RE = /\b(?:how\s+to\s+get|best\s+way\s+(?:to\s+get|to\s+go)|getting|get|ride|drive|driving|transfer(?:ring)?|taxi|cab|van|minivan|shuttle|private\s+car)\s+from\s+(?!(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}\b))[a-z0-9][a-z0-9\s.'-]{1,36}\s+to\s+(?!(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}\b))[a-z]/i;
const WEB_BOOKING_AIRPORT_ROUTE_EN_RE = /\b(?:from\s+)?(?:the\s+)?(?:bkk|dmk|hkt|cnx|usm|kbv|utp|suvarnabhumi|don\s+mueang|airport|pier|port)\s*(?:->|→|\s[-–]\s|\bto\b)\s*(?!(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2}\b))[a-z]/i;
const WEB_BOOKING_TRANSFER_INTL_RE = /(?:รถรับส่ง|รับส่งสนามบิน|รถพร้อมคนขับ|เช่ารถพร้อมคนขับ|เหมารถ|รถตู้พร้อมคนขับ|หาคนขับรถ|จ้างคนขับ|แท็กซี่เหมา|รถส่วนตัว|รับจาก.{1,30}ไป|จากสนามบิน.{0,20}ไป|เดินทางจาก.{1,30}ไป|包车|包車|接机|接機|送机|送機|接送机|接送機|专车|專車|私人司机|私人司機|中文司机|中文司機|找司机|找司機|点对点|點對點|从.{1,20}到.{1,20}(?:怎么去|怎麼去|打车|打車|包车|包車|车费|車費|接送|交通)|трансфер|частн\p{L}*\s+водител|водител\p{L}*\s+(?:из|в|на|для|по)|такси\s+(?:из|до|в|аэропорт)|машин\p{L}*\s+с\s+водител|минивэн\p{L}*\s+с\s+водител|из\s+аэропорта\s+в|встреч\p{L}*\s+в\s+аэропорту|프라이빗\s*(?:차량|기사|밴|택시|트랜스퍼|픽업)|공항\s*(?:픽업|샌딩|트랜스퍼)|픽업\s*(?:샌딩|드랍|서비스)|기사\s*(?:포함|님\s*추천|구해|예약)|전용\s*차량|단독\s*차량|택시\s*(?:추천|요금|예약|비용))/iu;

/**
 * Whether a drafted comment should include the Waydidi online-booking URL paired with WhatsApp:
 * strictly limited to allow-listed Facebook groups (case-insensitive) AND private transfer / private driver / A-to-B
 * point-to-point transport requests (never manual /c, other groups, info/social, or pure sightseeing/itinerary asks).
 */
export function shouldIncludeWebBookingCta({ groupKey, routed, postText }: WebBookingCtaInput): boolean {
  const normalizedGroup = typeof groupKey === "string" ? groupKey.trim().toLowerCase() : "";
  if (!normalizedGroup || !WEB_BOOKING_CTA_GROUPS.has(normalizedGroup)) return false;
  if (routed.kind !== "transport") return false;
  if (routed.replyType !== "sales" && routed.replyType !== "adjacent") return false;
  if (Boolean(routed.route?.pickup?.trim() && routed.route?.dropoff?.trim())) return true;
  const combined = [postText ?? "", routed.question ?? ""].join("\n");
  return WEB_BOOKING_TRANSFER_EN_RE.test(combined)
    || WEB_BOOKING_A_TO_B_EN_RE.test(combined)
    || WEB_BOOKING_AIRPORT_ROUTE_EN_RE.test(combined)
    || WEB_BOOKING_TRANSFER_INTL_RE.test(combined);
}

/**
 * Online-booking paired closings for allow-listed groups (Option A): every line includes both https://waydidi.com
 * and "WhatsApp {n}" so the Chrome extension's isSalesComment() QR check continues to trigger, with zero em dashes
 * and zero Markdown.
 */
export const WEB_BOOKING_CLOSINGS: Record<Mood, string[]> = {
  excited: [
    `You can check fixed private-transfer rates and book online at ${WEB_BOOKING_URL}, or message WhatsApp {n} if you'd like to tailor stops along the way.`,
    `Check instant private-car rates and book directly at ${WEB_BOOKING_URL}, or ping WhatsApp {n} to line up flexible stops for your trip.`,
    `You can browse fixed point-to-point fares and book online at ${WEB_BOOKING_URL}, or reach us on WhatsApp {n} with your rough dates.`,
    `See fixed private-transfer prices and reserve online at ${WEB_BOOKING_URL}, or drop your route on WhatsApp {n} whenever you're ready.`,
  ],
  stressed: [
    `You can lock in a confirmed private transfer online at ${WEB_BOOKING_URL}, or send your flight number on WhatsApp {n} for fast pickup confirmation.`,
    `Book a confirmed airport pickup directly at ${WEB_BOOKING_URL}, or message WhatsApp {n} with your landing time so your driver is waiting.`,
    `Check availability and book a fixed-price driver online at ${WEB_BOOKING_URL}, or ping WhatsApp {n} and we'll confirm your car right away.`,
    `You can book a door-to-door pickup right away at ${WEB_BOOKING_URL}, or share your flight and hotel on WhatsApp {n} to get sorted fast.`,
  ],
  family: [
    `You can compare spacious private cars and vans and book online at ${WEB_BOOKING_URL}, or message WhatsApp {n} with your headcount and bag count.`,
    `Check fixed family-van rates and book online at ${WEB_BOOKING_URL}, or ping WhatsApp {n} if you need child seats or extra luggage space confirmed.`,
    `You can view fixed private-vehicle prices and book at ${WEB_BOOKING_URL}, or share your group size on WhatsApp {n} so we match the right van.`,
    `Browse door-to-door private SUV and van rates at ${WEB_BOOKING_URL}, or message WhatsApp {n} with your dates and suitcases to confirm the fit.`,
  ],
  price: [
    `You can check fixed private-transfer rates and book online at ${WEB_BOOKING_URL}, or message WhatsApp {n} if you'd like us to confirm details.`,
    `See exact all-in private-transfer prices and book online at ${WEB_BOOKING_URL}, or ping WhatsApp {n} for a straight quote on your route.`,
    `You can compare fixed per-car fares and book directly at ${WEB_BOOKING_URL}, or drop your route and bag count on WhatsApp {n} to double-check.`,
    `Check upfront all-in transfer rates and book online at ${WEB_BOOKING_URL}, or message WhatsApp {n} with your pickup and drop-off for one clear price.`,
  ],
  unsure: [
    `You can check fixed private-transfer rates and book online at ${WEB_BOOKING_URL}, or message WhatsApp {n} if you'd like to talk your route through first.`,
    `Browse upfront private-transfer prices at ${WEB_BOOKING_URL}, or ping WhatsApp {n} with your rough dates if you'd like a quick sense-check first.`,
    `You can preview fixed door-to-door fares and book at ${WEB_BOOKING_URL}, or ask away on WhatsApp {n} with zero pressure to book today.`,
    `Take a look at fixed private-car rates at ${WEB_BOOKING_URL}, or message WhatsApp {n} anytime if you want help confirming the easiest transfer option.`,
  ],
};
/** A post with no clear mood gets a line that suits anyone: the price and unsure sets. */
const NEUTRAL_CLOSINGS = [...SALES_CLOSINGS.price, ...SALES_CLOSINGS.unsure];
const NEUTRAL_WEB_BOOKING_CLOSINGS = [...WEB_BOOKING_CLOSINGS.price, ...WEB_BOOKING_CLOSINGS.unsure];
export const closingsFor = (mood: Mood | "none" | undefined, includeWebBooking = false) =>
  includeWebBooking
    ? (mood && mood !== "none" && WEB_BOOKING_CLOSINGS[mood]) || NEUTRAL_WEB_BOOKING_CLOSINGS
    : (mood && mood !== "none" && SALES_CLOSINGS[mood]) || NEUTRAL_CLOSINGS;

/**
 * The closing a group has seen least lately: one it has not seen in its recent comments (newest first), else the one
 * used longest ago, so a group sees every line of a mood before one comes back. The seed breaks ties.
 */
export function pickClosing(mood: Mood | "none" | undefined, whatsapp: string, recent: readonly string[], seed: number, includeWebBooking = false): string {
  const lines = closingsFor(mood, includeWebBooking).map((l) => l.replace("{n}", whatsapp));
  const lastUse = (line: string) => { const i = recent.findIndex((c) => c.includes(line)); return i < 0 ? Infinity : i; };
  const oldest = Math.max(...lines.map(lastUse));
  return pick(lines.filter((l) => lastUse(l) === oldest), seed);
}
export { WHATSAPP as DEFAULT_WHATSAPP } from "./contact";
export const pick = <T,>(list: T[], seed: number) => list[Math.abs(Math.floor(seed)) % list.length];

const PROMO_SIGNOFF_CTA_GUARD_RE = /whats\s?app|waydidi\.com|\+66\b|\+?\d[\d\s-]{7,}\d/i;
const PROMO_SIGNOFF_BRAND_RE = /\bwaydidi(?:\s+travel)?\b/i;
const PROMO_SIGNOFF_PHRASE_RE = /\b(?:for\s+more\b[\s\S]{0,120}\b(?:tips?|notes?|ideas?|shortcuts?|advice|guides?|insights?)|more\s+(?:honest|real|local|thailand|travel|route)\b[\s\S]{0,120}\b(?:tips?|notes?|ideas?|shortcuts?|advice|guides?|insights?)|always\s+happy\s+to\s+share\b|(?:check\s+out|over\s+at|visit|follow|head\s+over\s+to|find\s+us\s+(?:at|on))\s+waydidi\b|(?:tips?|notes?|ideas?|shortcuts?|advice|guides?|insights?)\b[\s\S]{0,80}\b(?:at|on|over\s+at|from|with)\s+waydidi\b)/i;
const PROMO_SIGNOFF_ENDING_BRAND_RE = /\b(?:at|over\s+at|from|by)\s+waydidi\s+travel$/i;

function isPromotionalSignoff(segment: string): boolean {
  const trimmed = segment.trim();
  if (!trimmed || trimmed.length > 260) return false;
  if (PROMO_SIGNOFF_CTA_GUARD_RE.test(trimmed)) return false;
  if (!PROMO_SIGNOFF_BRAND_RE.test(trimmed)) return false;
  if (PROMO_SIGNOFF_PHRASE_RE.test(trimmed)) return true;
  const strippedEnd = trimmed.replace(/[^\p{L}\p{N}]+$/u, "");
  return PROMO_SIGNOFF_ENDING_BRAND_RE.test(strippedEnd);
}

/**
 * Strips trailing promotional Waydidi Travel info signoffs (legacy templates and similar LLM-generated brand taglines)
 * from the end of a comment without ever touching real sales CTAs (WhatsApp, phone numbers, or waydidi.com) or
 * leaving an empty string.
 */
export function stripPromotionalSignoff(s: string): string {
  let out = String(s ?? "").trim();
  if (!out) return "";
  for (let guard = 0; guard < 6; guard++) {
    const nlMatch = /\n+([^\n]+)$/.exec(out);
    if (nlMatch) {
      const tail = nlMatch[1].trim();
      const head = out.slice(0, nlMatch.index).trim();
      if (head && !/[.!?]\s+[\p{L}\p{N}]/u.test(tail) && isPromotionalSignoff(tail)) {
        out = head;
        continue;
      }
    }
    const sentMatch = /^([\s\S]*[.!?])\s+([^.!?\n]*[\p{L}\p{N}][^.!?\n]*(?:[.!?]+[^\p{L}\p{N}\n]*)?)$/u.exec(out);
    if (sentMatch) {
      const tail = sentMatch[2].trim();
      const head = sentMatch[1].trim();
      if (head && isPromotionalSignoff(tail)) {
        out = head;
        continue;
      }
    }
    break;
  }
  return out;
}

/**
 * Strips Markdown formatting (**bold**, *italic*, __underline__, "* " bullets, "# " headings, `code`, stray **),
 * em dashes, and trailing promotional Waydidi Travel info signoffs for plain-text Facebook comments while preserving
 * paragraph breaks, phone numbers, sales CTAs, and spaced arithmetic (e.g. "2 * 3").
 */
export function cleanComment(s: string): string {
  const plain = String(s ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*\*[ \t]+/gm, "- ")
    .replace(/`+([^`\n]+?)`+/g, "$1")
    .replace(/\*\*\*([^\n]+?)\*\*\*/g, "$1")
    .replace(/\*\*([^\n]+?)\*\*/g, "$1")
    .replace(/\*{2,}/g, "")
    .replace(/(^|[^A-Za-z0-9_])__([^\s_\n](?:[^\n]*?[^\s_\n])?)__(?![A-Za-z0-9_])/g, "$1$2")
    .replace(/(^|[^*\w])\*([^\s*\n](?:[^*\n]*?[^\s*\n])?)\*(?![*\w])/g, "$1$2")
    .replace(/\s*—\s*/g, ", ")
    .replace(/ +,/g, ",")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return stripPromotionalSignoff(plain);
}

/** Counts words cleanly across spaces/newlines for word-budget checks and telemetry. */
export const countWords = (s: string) => {
  const trimmed = s.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
};

// Qualifying question cues that COMPOSE might append at the end of a sales/adjacent draft right before withClosing()
// adds SALES_CLOSINGS — stripping them eliminates the "Two-Voice Seam" double-CTA friction.
const QUALIFYING_QUESTION_RE = /\b(?:when\s+(?:do|are|will)\s+you|what\s+(?:date|dates|day|time|hotel|flight|airport|route|vibe|area)|which\s+(?:hotel|airport|pier|beach|date|dates)|how\s+many\s+(?:people|pax|adults?|kids?|children|bags?|suitcases?|days?|nights?|of\s+you)|where\s+(?:are\s+you|will\s+you)\s+(?:staying|landing|heading|going|flying|starting)|(?:would|do)\s+you\s+(?:want|like|need)\s+(?:us|me|a\s+quote|to\s+arrange|help)|want\s+(?:us|me)\s+to\s+(?:check|quote|arrange|sort|price)|need\s+a\s+(?:quote|driver|car|van|pickup)|travel\s+dates?|landing\s+time|pickup\s+(?:hotel|time|location)|bag\s+count|suitcase\s+count|group\s+size)\b/i;

/**
 * Strips a trailing dangling qualifying question sentence/paragraph before SALES_CLOSINGS is appended so a sales or
 * adjacent comment never ends with two competing CTAs ("Two-Voice Seam"). Keeps single-sentence bodies intact.
 */
export function stripTrailingQualifyingQuestion(body: string): string {
  const clean = body.trim();
  if (!/[?？]$/.test(clean)) return clean;

  // Case 1: trailing paragraph is purely a qualifying question.
  const paraBreak = clean.lastIndexOf("\n\n");
  if (paraBreak > 0) {
    const tailPara = clean.slice(paraBreak + 2).trim();
    const headPara = clean.slice(0, paraBreak).trim();
    if (tailPara.length <= 220 && QUALIFYING_QUESTION_RE.test(tailPara) && !/[.!]\s+\S/.test(tailPara) && countWords(headPara) >= 2) {
      return headPara;
    }
  }

  // Case 2: last sentence after '.', '!', '?', or '\n' is a qualifying question.
  const boundaryRe = /([.!?]\s+|\n+)([^.!?\n]+[?？])$/;
  const match = boundaryRe.exec(clean);
  if (match) {
    const tailSentence = match[2].trim();
    const head = clean.slice(0, match.index + (match[1].startsWith("\n") ? 0 : 1)).trim();
    if (tailSentence.length <= 220 && QUALIFYING_QUESTION_RE.test(tailSentence) && countWords(head) >= 2) {
      return head;
    }
  }
  return clean;
}

/** `closing`: the poster's mood, the group's recent comments, and whether to pair the web-booking CTA with WhatsApp. */
export function withClosing(type: ReplyType, comment: string, whatsapp: string, seed: number, closing: { mood?: Mood | "none"; recent?: readonly string[]; includeWebBooking?: boolean } = {}): string {
  const body = cleanComment(comment);
  if (type === "sales" || type === "adjacent") {
    const includeWebBooking = Boolean(closing.includeWebBooking);
    if (/whatsapp/i.test(body)) {
      if (includeWebBooking && !/waydidi\.com/i.test(body)) return stripPromotionalSignoff(`${body}\n\n${WEB_BOOKING_FALLBACK_LINE}`);
      return stripPromotionalSignoff(body);
    }
    const trimmed = stripPromotionalSignoff(stripTrailingQualifyingQuestion(body));
    return stripPromotionalSignoff(`${trimmed}\n\n${pickClosing(closing.mood, whatsapp, closing.recent ?? [], seed, includeWebBooking)}`);
  }
  if (type === "info") return stripPromotionalSignoff(body);
  return stripPromotionalSignoff(body);
}

// ---- P1: 4-Archetype Silhouette Rotator ----

export const COMMENT_ARCHETYPES = ["quick_punch", "insider_tip", "itinerary", "empathetic_relief"] as const;
export type CommentArchetype = typeof COMMENT_ARCHETYPES[number];

export type ArchetypeSpec = {
  archetype: CommentArchetype;
  label: string;
  minWords: number;
  maxWords: number;
  hardMaxWords: number;
  shape: string;
};

const ARCHETYPE_SPECS: Record<CommentArchetype, ArchetypeSpec> = {
  quick_punch: {
    archetype: "quick_punch",
    label: "Quick Punch",
    minWords: 35,
    maxWords: 65,
    hardMaxWords: 75,
    shape: "1 to 2 short punchy paragraphs (fast local dispatcher tone, direct answer first, zero fluff)",
  },
  insider_tip: {
    archetype: "insider_tip",
    label: "Insider Tip",
    minWords: 65,
    maxWords: 105,
    hardMaxWords: 115,
    shape: "2 to 3 short scannable paragraphs (practical logistics breakdown with a concrete local road, timing, or luggage detail)",
  },
  empathetic_relief: {
    archetype: "empathetic_relief",
    label: "Empathetic Relief",
    minWords: 60,
    maxWords: 95,
    hardMaxWords: 105,
    shape: "2 short calm paragraphs (reassuring practical verdict first, stress-free door-to-door path second)",
  },
  itinerary: {
    archetype: "itinerary",
    label: "Mini-Itinerary",
    minWords: 100,
    maxWords: 160,
    hardMaxWords: 180,
    shape: "1 to 2 sentence reaction plus a concise day-by-day list (Day 1: ...), no unverified times or prices",
  },
};

export function archetypeSpec(archetype: CommentArchetype, replyType?: ReplyType): ArchetypeSpec {
  const base = ARCHETYPE_SPECS[archetype];
  if (replyType === "info" || replyType === "social") {
    return {
      ...base,
      minWords: 40,
      maxWords: 80,
      hardMaxWords: 90,
      shape: "1 to 2 concise peer-tip paragraphs (pure helpful local answer, zero pitch)",
    };
  }
  return base;
}

const ITINERARY_INTENT_RE = /\b(?:itinerary|day[- ]?by[- ]?day|what\s+to\s+do|things\s+to\s+do|how\s+to\s+spend|suggestions?\s+(?:of|for)\s+what\s+to\s+do|plan(?:ning)?\s+(?:a|our|my)\s+(?:\d+[- ]?day|trip|week)|multi[- ]?day\s+(?:plan|trip|tour|itinerary))\b|แพลนเที่ยว|จัดทริป|เที่ยวไหนดี|行程|攻略/i;
const MULTI_DAY_STAY_RE = /\b(?:(?:[2-9]|1\d)\s*(?:days?|nights?|weeks?)\s+in\b|(?:two|three|four|five|six|seven|eight|nine|ten)\s*(?:days?|nights?|weeks?)\s+in\b)/i;
const DIRECT_TRANSFER_ASK_RE = /\b(?:how\s+much|price|cost|fare|rate|taxi|cab|transfer|driver|pickup|pick[- ]?up|shuttle|van)\b/i;

/**
 * Picks one of 4 distinct comment silhouettes based on post intent and mood while avoiding the last 2–3 archetypes
 * used in the same Facebook group (recentArchetypes, newest first).
 */
export function pickArchetype(
  routed: Pick<Routed, "replyType" | "mood" | "route">,
  postText: string,
  recentArchetypes: readonly string[],
  seed: number,
): CommentArchetype {
  const selling = routed.replyType === "sales" || routed.replyType === "adjacent";
  const explicitItinerary = ITINERARY_INTENT_RE.test(postText);
  const multiDayStay = MULTI_DAY_STAY_RE.test(postText) && !(routed.replyType === "sales" && routed.route && DIRECT_TRANSFER_ASK_RE.test(postText));
  if (selling && (explicitItinerary || multiDayStay)) {
    return "itinerary";
  }

  const mood = routed.mood && routed.mood !== "none" ? routed.mood : "none";
  let candidates: CommentArchetype[];
  if (mood === "stressed" || mood === "family") {
    candidates = ["empathetic_relief", "insider_tip", "quick_punch"];
  } else if (mood === "price" || (routed.replyType === "sales" && routed.route)) {
    candidates = ["quick_punch", "insider_tip", "empathetic_relief"];
  } else if (mood === "unsure" || mood === "excited") {
    candidates = ["insider_tip", "empathetic_relief", "quick_punch"];
  } else {
    candidates = ["insider_tip", "quick_punch", "empathetic_relief"];
  }

  const validRecent = recentArchetypes.filter((a): a is CommentArchetype =>
    (COMMENT_ARCHETYPES as readonly string[]).includes(a),
  );
  const last3 = new Set(validRecent.slice(0, 3));
  const fresh3 = candidates.filter((c) => !last3.has(c));
  if (fresh3.length > 0) return fresh3[0];

  const last2 = new Set(validRecent.slice(0, 2));
  const fresh2 = candidates.filter((c) => !last2.has(c));
  if (fresh2.length > 0) return fresh2[0];

  // All candidates appeared in the last 2–3 comments: pick the one seen longest ago, seed breaks ties.
  const lastUse = (a: CommentArchetype) => {
    const i = validRecent.indexOf(a);
    return i < 0 ? Infinity : i;
  };
  const oldest = Math.max(...candidates.map(lastUse));
  const oldestPool = candidates.filter((c) => lastUse(c) === oldest);
  return pick(oldestPool, seed);
}

// ---- P1: Mood-Specific Risk Reversal Injection ----

const RISK_REVERSALS: Record<Mood | "none", string> = {
  stressed: "We track your flight number and wait up to 120 mins free after landing.",
  family: "Spacious private vehicles with room for full-size suitcases and child seats on request.",
  price: "Fixed per-car price (not per person) with highway tolls included and no surprise fees.",
  unsure: `Free cancellation more than ${FULL_REFUND_HOURS} hours before pickup, with no pressure to lock dates in today.`,
  excited: "Private car running on your schedule with flexible food, coffee, or photo stops along the way.",
  none: `Fixed per-car all-in price with free cancellation more than ${FULL_REFUND_HOURS} hours before pickup.`,
};

/** Returns ONE factual Waydidi risk-reversal guarantee matching the poster's mood. */
export function riskReversalForMood(mood: Mood | "none" | undefined): string {
  return (mood && mood in RISK_REVERSALS ? RISK_REVERSALS[mood] : RISK_REVERSALS.none);
}

// ---- P0: Hallucination Price Guard ----

const THB_PREFIX_RE = /\b(?:THB|BHT)\s*(\d+(?:,\d{3})*(?:\.\d+)?k?)(?:\s*(?:-|–|to)\s*(?:(?:THB|BHT)\s*)?(\d+(?:,\d{3})*(?:\.\d+)?k?))?/gi;
const BAHT_SYMBOL_PREFIX_RE = /฿\s*(\d+(?:,\d{3})*(?:\.\d+)?k?)(?:\s*(?:-|–|to)\s*(?:฿\s*)?(\d+(?:,\d{3})*(?:\.\d+)?k?))?/gi;
const THB_SUFFIX_RE = /(\d+(?:,\d{3})*(?:\.\d+)?k?)(?:\s*(?:-|–|to)\s*(\d+(?:,\d{3})*(?:\.\d+)?k?))?\s*(?:THB|baht|bht|฿|บาท)(?=$|[\s.,;:!?)\]/'"-])/gi;

function parsePriceToken(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.endsWith("k")) {
    const n = Number(trimmed.slice(0, -1).replace(/,/g, ""));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : null;
  }
  const n = Number(trimmed.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** Extracts all THB / Baht / ฿ numeric price amounts mentioned in a text, in order of appearance. */
export function extractThbPrices(text: string): number[] {
  const found: number[] = [];
  const seen = new Set<number>();
  const add = (raw: string | undefined) => {
    const n = parsePriceToken(raw);
    if (n !== null && !seen.has(n)) {
      seen.add(n);
      found.push(n);
    }
  };
  for (const re of [THB_PREFIX_RE, BAHT_SYMBOL_PREFIX_RE, THB_SUFFIX_RE]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      add(m[1]);
      add(m[2]);
    }
  }
  return found;
}

function numberAppearsIn(sourceText: string, amount: number): boolean {
  if (!sourceText) return false;
  const plain = String(amount);
  const formatted = amount.toLocaleString("en-US");
  const escaped = plain === formatted ? plain : `(?:${formatted.replace(/,/g, ",?")})`;
  const exactRe = new RegExp(`(?<!\\d)${escaped}(?!\\d)`);
  if (exactRe.test(sourceText)) return true;
  // Also allow shorthand k notation in source text (e.g. "1.5k" -> 1500)
  if (amount >= 1000 && amount % 100 === 0) {
    const kVal = String(amount / 1000).replace(/\.0$/, "");
    if (new RegExp(`(?<!\\d)${kVal.replace(".", "\\.")}k(?![a-z0-9])`, "i").test(sourceText)) return true;
  }
  return false;
}

export type PriceAuditResult = {
  ok: boolean;
  foundPricesThb: number[];
  unverifiedPrices: number[];
};

/**
 * Pure Hallucination Price Guard: audits every THB / Baht / ฿ figure in a drafted comment.
 * Allows a figure ONLY if it matches:
 * - an approved Waydidi quote per-car price (exact; divided per-person splits are rejected),
 * - a number appearing verbatim in verifiedFacts, OR
 * - a number appearing verbatim in postText.
 */
export function auditCommentPrices(
  comment: string,
  allowedPricesThb: readonly number[],
  postText: string,
  verifiedFacts: readonly KeptFact[],
  options?: { passengers?: number },
): PriceAuditResult {
  void options;
  const foundPricesThb = extractThbPrices(comment);
  if (foundPricesThb.length === 0) {
    return { ok: true, foundPricesThb: [], unverifiedPrices: [] };
  }

  const validAllowed = allowedPricesThb.filter((n) => Number.isFinite(n) && n > 0).map((n) => Math.round(n));
  const factCorpus = verifiedFacts.map((f) => f.claim).join("\n");

  const unverifiedPrices: number[] = [];
  for (const amount of foundPricesThb) {
    const matchesCar = validAllowed.includes(amount);
    const matchesFact = !matchesCar && numberAppearsIn(factCorpus, amount);
    const matchesPost = !matchesCar && !matchesFact && numberAppearsIn(postText, amount);
    if (!matchesCar && !matchesFact && !matchesPost) {
      unverifiedPrices.push(amount);
    }
  }

  return {
    ok: unverifiedPrices.length === 0,
    foundPricesThb,
    unverifiedPrices,
  };
}

/**
 * Safely strips sentences or clauses carrying unverified THB price claims from a drafted comment body while leaving
 * valid advice intact. Run before `withClosing()` so the unified WhatsApp CTA stays intact.
 */
export function stripUnverifiedPriceClaims(comment: string, unverifiedPrices: readonly number[]): string {
  if (!unverifiedPrices.length) return comment;
  const badSet = new Set(unverifiedPrices.map((n) => Math.round(n)));
  const paragraphs = comment.split(/\n{2,}/);
  const keptParagraphs: string[] = [];

  for (const para of paragraphs) {
    const sentences = para.split(/(?<=[.!?])\s+/);
    const keptSentences = sentences.filter((sentence) => {
      const prices = extractThbPrices(sentence);
      return !prices.some((p) => badSet.has(p));
    });
    const rebuilt = keptSentences.join(" ").trim();
    if (rebuilt) keptParagraphs.push(rebuilt);
  }

  return cleanComment(keptParagraphs.join("\n\n"));
}

// ---- Phase 2 & 3: Multi-Theory Comment Psychology Engine (6 Theories + 2D Rotation + Bayesian Weighting) ----

export const PSYCHOLOGY_THEORIES = [
  "autonomy_contrast",
  "loss_aversion",
  "cognitive_ease",
  "sensory_future_pacing",
  "local_authority",
  "value_anchoring",
] as const;
export type PsychologyTheory = typeof PSYCHOLOGY_THEORIES[number];

export type PsychologyTheorySpec = {
  theory: PsychologyTheory;
  label: string;
  shortLabel: string;
  lever: string;
  instruction: string;
};

export const PSYCHOLOGY_THEORY_SPECS: Record<PsychologyTheory, PsychologyTheorySpec> = {
  autonomy_contrast: {
    theory: "autonomy_contrast",
    label: "Autonomy & Honest Contrast",
    shortLabel: "Autonomy Contrast",
    lever: "Reactance reduction",
    instruction: "Honestly note when public transit, ferry, or DIY genuinely works for solo or light travellers to disarm sales resistance, then contrast clearly why a fixed-price private car wins for groups, kids, late arrivals, or big luggage.",
  },
  loss_aversion: {
    theory: "loss_aversion",
    label: "Loss Aversion & Certainty",
    shortLabel: "Loss Aversion",
    lever: "Risk removal",
    instruction: "Lead with the concrete friction or risk they want to avoid (long airport taxi queues, missed pier connections, tired kids, surprise fees) and eliminate it with one factual Waydidi certainty guarantee.",
  },
  cognitive_ease: {
    theory: "cognitive_ease",
    label: "Cognitive Ease",
    shortLabel: "Cognitive Ease",
    lever: "Paradox-of-choice reduction",
    instruction: "Cut through choice overload by narrowing overwhelming options down to 1 or 2 crisp, clear local paths so deciding feels effortless.",
  },
  sensory_future_pacing: {
    theory: "sensory_future_pacing",
    label: "Sensory Future Pacing",
    shortLabel: "Future Pacing",
    lever: "Pain-to-pleasure contrast",
    instruction: "Paint one brief, vivid contrast of comfort versus friction (stepping into a cold-AC private car while kids rest versus hauling suitcases between transfers).",
  },
  local_authority: {
    theory: "local_authority",
    label: "Local Authority & Specificity",
    shortLabel: "Local Authority",
    lever: "Cialdini authority",
    instruction: "Lead with micro-specific local logistics (terminal exit timing, Friday rush-hour pinch points, pier schedules, trunk fit) with calm insider authority and zero pushiness.",
  },
  value_anchoring: {
    theory: "value_anchoring",
    label: "Per-Car Value Anchoring",
    shortLabel: "Value Anchoring",
    lever: "Price framing",
    instruction: "Anchor the live verified all-in per-car THB quote as one straightforward vehicle price (tolls and door-to-door convenience included) compared with juggling multiple separate rides or tickets. Use only the verified per-car quote given and NEVER divide or show a per-person split cost.",
  },
};

export function psychologyTheorySpec(theory: PsychologyTheory): PsychologyTheorySpec {
  return PSYCHOLOGY_THEORY_SPECS[theory];
}

export const isPsychologyTheory = (v: unknown): v is PsychologyTheory =>
  typeof v === "string" && (PSYCHOLOGY_THEORIES as readonly string[]).includes(v);

export type PsychologyConfig = {
  enabledTheories: PsychologyTheory[];
  moodPins: Partial<Record<Mood, PsychologyTheory | null>>;
  winnerWeighting: {
    enabled: boolean;
    minPostedPerGroup: number;
    minPostedGlobal: number;
    explorationRatePct: number;
  };
};

export const DEFAULT_PSYCHOLOGY_CONFIG: PsychologyConfig = {
  enabledTheories: [...PSYCHOLOGY_THEORIES],
  moodPins: {},
  winnerWeighting: {
    enabled: true,
    minPostedPerGroup: 20,
    minPostedGlobal: 100,
    explorationRatePct: 20,
  },
};

const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

export function sanitizePsychologyConfig(input: unknown): PsychologyConfig {
  const fallback: PsychologyConfig = {
    enabledTheories: [...DEFAULT_PSYCHOLOGY_CONFIG.enabledTheories],
    moodPins: {},
    winnerWeighting: { ...DEFAULT_PSYCHOLOGY_CONFIG.winnerWeighting },
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) return fallback;
  const o = input as Record<string, unknown>;

  let enabledTheories: PsychologyTheory[] = [...DEFAULT_PSYCHOLOGY_CONFIG.enabledTheories];
  if (Array.isArray(o.enabledTheories)) {
    const filtered = [...new Set(o.enabledTheories.filter(isPsychologyTheory))];
    if (filtered.length > 0) enabledTheories = filtered;
  }
  const enabledSet = new Set<PsychologyTheory>(enabledTheories);

  const moodPins: Partial<Record<Mood, PsychologyTheory | null>> = {};
  if (o.moodPins && typeof o.moodPins === "object" && !Array.isArray(o.moodPins)) {
    const pins = o.moodPins as Record<string, unknown>;
    for (const mood of MOODS) {
      const val = pins[mood];
      if (isPsychologyTheory(val) && enabledSet.has(val)) {
        moodPins[mood] = val;
      }
    }
  }

  const ww = o.winnerWeighting && typeof o.winnerWeighting === "object" && !Array.isArray(o.winnerWeighting)
    ? o.winnerWeighting as Record<string, unknown>
    : {};
  const winnerWeighting = {
    enabled: typeof ww.enabled === "boolean" ? ww.enabled : DEFAULT_PSYCHOLOGY_CONFIG.winnerWeighting.enabled,
    minPostedPerGroup: clampInt(ww.minPostedPerGroup, 5, 500, DEFAULT_PSYCHOLOGY_CONFIG.winnerWeighting.minPostedPerGroup),
    minPostedGlobal: clampInt(ww.minPostedGlobal, 10, 2000, DEFAULT_PSYCHOLOGY_CONFIG.winnerWeighting.minPostedGlobal),
    explorationRatePct: clampInt(ww.explorationRatePct, 10, 50, DEFAULT_PSYCHOLOGY_CONFIG.winnerWeighting.explorationRatePct),
  };

  return { enabledTheories, moodPins, winnerWeighting };
}

export type TheoryStatsMap = Partial<Record<PsychologyTheory, { posted: number; followups: number }>>;

export type TheoryWeightsResult = {
  weights: Record<PsychologyTheory, number>;
  topWinner: PsychologyTheory | null;
};

const smoothedReplyRate = (stat: { posted: number; followups: number } | undefined): number => {
  const posted = Math.max(0, Number(stat?.posted) || 0);
  const followups = Math.max(0, Number(stat?.followups) || 0);
  return (followups + 0.5) / (posted + 5);
};

/**
 * Computes normalized 0..100 theory weights using Smoothed Bayesian / Laplace reply-rate scoring
 * `(followups + 0.5) / (posted + 5)` blended with a uniform exploration reserve.
 */
export function computeTheoryWeights(
  eligible: readonly PsychologyTheory[],
  stats: TheoryStatsMap | null | undefined,
  config?: PsychologyConfig | null,
): TheoryWeightsResult {
  const weights: Record<PsychologyTheory, number> = {
    autonomy_contrast: 0,
    loss_aversion: 0,
    cognitive_ease: 0,
    sensory_future_pacing: 0,
    local_authority: 0,
    value_anchoring: 0,
  };
  const validEligible = [...new Set(eligible.filter(isPsychologyTheory))];
  if (validEligible.length === 0) return { weights, topWinner: null };

  const cfg = sanitizePsychologyConfig(config);
  const explorationRate = cfg.winnerWeighting.explorationRatePct / 100;
  const scores = validEligible.map((theory) => ({
    theory,
    score: smoothedReplyRate(stats?.[theory]),
    posted: Math.max(0, Number(stats?.[theory]?.posted) || 0),
    followups: Math.max(0, Number(stats?.[theory]?.followups) || 0),
  }));
  const scoreSum = scores.reduce((sum, s) => sum + s.score, 0);

  for (const s of scores) {
    const exploitShare = scoreSum > 0 ? s.score / scoreSum : 1 / validEligible.length;
    const blended = (1 - explorationRate) * exploitShare + explorationRate * (1 / validEligible.length);
    weights[s.theory] = Math.round(blended * 1000) / 10;
  }

  let topWinner: PsychologyTheory | null = null;
  let bestScore = -1;
  let bestPosted = -1;
  for (const s of scores) {
    if (s.posted >= 3 && s.followups > 0) {
      if (s.score > bestScore || (s.score === bestScore && s.posted > bestPosted)) {
        bestScore = s.score;
        bestPosted = s.posted;
        topWinner = s.theory;
      }
    }
  }

  return { weights, topWinner };
}

export type TheorySelectionMode = "mood_rotation" | "pinned" | "winner_weighted" | "exploration" | "reroll";
export type WeightSource = "group" | "global" | "none";

export type PickTheoryOptions = {
  hasLiveQuote?: boolean;
  passengers?: number;
  archetype?: CommentArchetype;
  recentTheories?: readonly string[];
  recentPairs?: readonly { theory: string | null; archetype: string | null }[];
  excludeTheories?: readonly string[];
  config?: PsychologyConfig | null;
  groupStats?: TheoryStatsMap | null;
  globalStats?: TheoryStatsMap | null;
  seed?: number;
  forceReroll?: boolean;
};

export type PickedPsychologyTheory = {
  theory: PsychologyTheory;
  mode: TheorySelectionMode;
  weightSource: WeightSource;
};

const INFO_PREFERRED_THEORIES: PsychologyTheory[] = ["local_authority", "cognitive_ease", "autonomy_contrast"];

const MOOD_THEORY_PREFS: Record<Mood | "none", PsychologyTheory[]> = {
  stressed: ["loss_aversion", "cognitive_ease", "local_authority", "autonomy_contrast", "sensory_future_pacing", "value_anchoring"],
  family: ["sensory_future_pacing", "loss_aversion", "value_anchoring", "cognitive_ease", "local_authority", "autonomy_contrast"],
  price: ["value_anchoring", "autonomy_contrast", "local_authority", "cognitive_ease", "loss_aversion", "sensory_future_pacing"],
  unsure: ["cognitive_ease", "autonomy_contrast", "local_authority", "loss_aversion", "sensory_future_pacing", "value_anchoring"],
  excited: ["sensory_future_pacing", "local_authority", "autonomy_contrast", "value_anchoring", "cognitive_ease", "loss_aversion"],
  none: ["autonomy_contrast", "local_authority", "cognitive_ease", "loss_aversion", "sensory_future_pacing", "value_anchoring"],
};

/** Deterministic uniform sample in [0, 1) from any numeric seed (SplitMix/Murmur3 integer mix). */
function deterministicUnit(seed: number): number {
  let x = (Math.floor(Math.abs(Number.isFinite(seed) ? seed : 0)) ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}

function totalPostedInStats(stats: TheoryStatsMap | null | undefined): number {
  if (!stats) return 0;
  let total = 0;
  for (const t of PSYCHOLOGY_THEORIES) {
    total += Math.max(0, Number(stats[t]?.posted) || 0);
  }
  return total;
}

/**
 * Selects the comment psychology theory using:
 * 1. Eligibility guards (`enabledTheories`, strict `value_anchoring` live-quote guard, `info`/`social` restriction).
 * 2. Owner mood pins (skipped during explicit reroll).
 * 3. 2D Anti-Repetition (avoids last 2-3 theories AND last 3 `(theory, archetype)` pairs in the same group).
 * 4. Phase 3 Data-Driven Winner Weighting (group -> global -> cold start) with deterministic exploration reserve.
 */
export function pickPsychologyTheory(
  routed: Pick<Routed, "replyType" | "mood" | "route">,
  postText: string,
  options: PickTheoryOptions = {},
): PickedPsychologyTheory {
  const cfg = sanitizePsychologyConfig(options.config);
  const selling = routed.replyType === "sales" || routed.replyType === "adjacent";
  const passengers = options.passengers ?? routed.route?.passengers ?? 2;
  const valueAnchoringEligible = Boolean(options.hasLiveQuote) && selling && passengers >= 2;

  // 1. Build eligible pool.
  let eligible = cfg.enabledTheories.filter((t) => t !== "value_anchoring" || valueAnchoringEligible);
  if (!selling) {
    const infoPreferred = INFO_PREFERRED_THEORIES.filter((t) => eligible.includes(t));
    if (infoPreferred.length > 0) eligible = infoPreferred;
  }
  if (eligible.length === 0) {
    // Only happens if owner enabled solely value_anchoring on a post without a live quote: fail safe to local_authority.
    eligible = ["local_authority"];
  }

  // 2. Apply reroll exclusions.
  const excludedList = (options.excludeTheories ?? []).filter(isPsychologyTheory);
  const excluded = new Set<PsychologyTheory>(excludedList);
  const isReroll = Boolean(options.forceReroll || excluded.size > 0);
  let pool = eligible.filter((t) => !excluded.has(t));
  if (pool.length === 0) {
    // All eligible theories were tried: fall back cleanly (avoiding the most recently excluded if possible).
    const lastExcluded = excludedList[excludedList.length - 1];
    const withoutLast = lastExcluded && eligible.length > 1 ? eligible.filter((t) => t !== lastExcluded) : eligible;
    pool = withoutLast.length > 0 ? withoutLast : eligible;
  }

  // 3. Mood preference order (prefer value_anchoring for larger groups >= 3 when live quote is present).
  const mood: Mood | "none" = routed.mood && routed.mood !== "none" ? routed.mood : "none";
  const basePref: PsychologyTheory[] = selling
    ? [...MOOD_THEORY_PREFS[mood]]
    : [...INFO_PREFERRED_THEORIES, "sensory_future_pacing", "loss_aversion"];
  if (selling && valueAnchoringEligible && passengers >= 3 && (mood === "price" || mood === "family" || mood === "none")) {
    const idx = basePref.indexOf("value_anchoring");
    if (idx > 0) {
      basePref.splice(idx, 1);
      basePref.unshift("value_anchoring");
    }
  }
  const orderedPool = [
    ...basePref.filter((t) => pool.includes(t)),
    ...pool.filter((t) => !basePref.includes(t)),
  ];

  // 4. Owner mood pin (honored when not rerolling and pinned theory is eligible).
  if (!isReroll && mood !== "none") {
    const pinned = cfg.moodPins[mood];
    if (pinned && orderedPool.includes(pinned)) {
      return { theory: pinned, mode: "pinned", weightSource: "none" };
    }
  }

  // 5. 2D Anti-Repetition: avoid last 2-3 recentTheories AND exact (theory, archetype) pairs in last 3 comments.
  const recentFromPairs = (options.recentPairs ?? []).map((p) => p.theory).filter(isPsychologyTheory);
  const validRecent = (options.recentTheories && options.recentTheories.length > 0 ? options.recentTheories : recentFromPairs).filter(isPsychologyTheory);
  const last3Theories = new Set(validRecent.slice(0, 3));
  const last2Theories = new Set(validRecent.slice(0, 2));
  const last1Theory = validRecent[0] ?? null;

  const recentPairSet = new Set<string>();
  for (const pair of (options.recentPairs ?? []).slice(0, 3)) {
    if (pair.theory && pair.archetype) recentPairSet.add(`${pair.theory}::${pair.archetype}`);
  }
  const pairUsed = (t: PsychologyTheory) => Boolean(options.archetype && recentPairSet.has(`${t}::${options.archetype}`));

  let candidates = orderedPool.filter((t) => !last3Theories.has(t) && !pairUsed(t));
  if (candidates.length === 0) candidates = orderedPool.filter((t) => !last2Theories.has(t) && !pairUsed(t));
  if (candidates.length === 0) candidates = orderedPool.filter((t) => !pairUsed(t));
  if (candidates.length === 0) candidates = orderedPool.filter((t) => !last2Theories.has(t));
  if (candidates.length === 0 && last1Theory) candidates = orderedPool.filter((t) => t !== last1Theory);
  if (candidates.length === 0) {
    // All candidates appeared recently: pick least-recently-used pool.
    const lastUse = (t: PsychologyTheory) => {
      const i = validRecent.indexOf(t);
      return i < 0 ? Infinity : i;
    };
    const oldest = Math.max(...orderedPool.map(lastUse));
    candidates = orderedPool.filter((t) => lastUse(t) === oldest);
  }

  const seed = options.seed ?? postText.length;

  // 6. Phase 3 Data-Driven Winner Weighting with exploration reserve (skipped during explicit reroll).
  if (!isReroll && cfg.winnerWeighting.enabled) {
    const groupPosted = totalPostedInStats(options.groupStats);
    const globalPosted = totalPostedInStats(options.globalStats);
    let weightSource: WeightSource = "none";
    let activeStats: TheoryStatsMap | null | undefined = null;

    if (groupPosted >= cfg.winnerWeighting.minPostedPerGroup) {
      weightSource = "group";
      activeStats = options.groupStats;
    } else if (globalPosted >= cfg.winnerWeighting.minPostedGlobal) {
      weightSource = "global";
      activeStats = options.globalStats;
    }

    if (weightSource !== "none") {
      const explorationRate = cfg.winnerWeighting.explorationRatePct / 100;
      const u = deterministicUnit(seed);
      if (u < explorationRate) {
        const uExp = u / explorationRate;
        const idx = Math.min(candidates.length - 1, Math.floor(uExp * candidates.length));
        return { theory: candidates[idx], mode: "exploration", weightSource };
      }
      const scores = candidates.map((t) => smoothedReplyRate(activeStats?.[t]));
      const scoreSum = scores.reduce((a, b) => a + b, 0);
      const uWeighted = (u - explorationRate) / (1 - explorationRate);
      let acc = 0;
      for (let i = 0; i < candidates.length; i++) {
        acc += scoreSum > 0 ? scores[i] / scoreSum : 1 / candidates.length;
        if (uWeighted < acc || i === candidates.length - 1) {
          return { theory: candidates[i], mode: "winner_weighted", weightSource };
        }
      }
    }
  }

  // 7. Mood rotation or reroll fallback.
  return {
    theory: candidates[0],
    mode: isReroll ? "reroll" : "mood_rotation",
    weightSource: "none",
  };
}
