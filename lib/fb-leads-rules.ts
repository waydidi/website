// Rules for Facebook group leads: posts a collector sends in (email forward or browser extension) become drafted
// comments in the Telegram Comment group, with Posted / Skip buttons. Pure (no database, network or runtime imports),
// so every rule is unit tested (tests/fb-leads-rules.test.mjs). Collector input is untrusted and read here, once.

export const MAX_POSTS_PER_REQUEST = 25;
export const MAX_TEXT = 4000;
export const MAX_GROUP_NAME = 120;
/** Post text and comments are kept this long (PDPA: only what is needed); the link and status stay for the counts. */
export const LEAD_KEEP_DAYS = 90;
export const DEFAULT_DAILY_LIMIT = 80;
export const MAX_DAILY_LIMIT = 1000;
export const MAX_ATTEMPTS = 3;
/** A draft that has not finished in this time is treated as failed and tried again. */
export const DRAFTING_TIMEOUT_MIN = 10;

/** On only when the owner sets FB_LEADS_ENABLED=true, the ingest token is long enough and a Comment group is set up. */
export function leadsEnabled(vars: { FB_LEADS_ENABLED?: string; FB_LEADS_INGEST_TOKEN?: string; TELEGRAM_COMMENT_CHAT_ID?: string }) {
  return String(vars.FB_LEADS_ENABLED ?? "").trim().toLowerCase() === "true"
    && String(vars.FB_LEADS_INGEST_TOKEN ?? "").length >= 32
    && Boolean(String(vars.TELEGRAM_COMMENT_CHAT_ID ?? "").trim());
}

export function dailyLimit(raw: string | undefined) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= MAX_DAILY_LIMIT ? n : DEFAULT_DAILY_LIMIT;
}

/** The start of the Thailand day that `now` falls in, as an ISO time (the daily limit counts from here). */
export function thaiDayStart(now: Date) {
  const shifted = new Date(now.getTime() + 7 * 3_600_000);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - 7 * 3_600_000).toISOString();
}

const FB_HOSTS = new Set(["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "mbasic.facebook.com"]);
const GROUP = /^[A-Za-z0-9._-]{1,100}$/;
const POST = /^(?:\d{5,25}|pfbid[A-Za-z0-9]{10,100})$/;

export type PostRef = { groupKey: string; postKey: string; url: string };

/**
 * A Facebook group post link → its group and post, and one clean link (tracking parameters such as __cft__ dropped).
 * Accepts /groups/<g>/posts/<p>, /groups/<g>/permalink/<p> and /groups/<g>/?multi_permalinks=<p>.
 */
export function parsePostUrl(raw: unknown): PostRef | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:" || !FB_HOSTS.has(u.hostname.toLowerCase()) || u.username || u.password) return null;
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts[0] !== "groups" || !parts[1] || !GROUP.test(parts[1])) return null;
  const groupKey = parts[1];
  let postKey = "";
  if ((parts[2] === "posts" || parts[2] === "permalink") && parts[3]) postKey = parts[3];
  else if (parts.length === 2) postKey = (u.searchParams.get("multi_permalinks") ?? "").split(",")[0];
  if (!POST.test(postKey)) return null;
  return { groupKey, postKey, url: `https://www.facebook.com/groups/${groupKey}/posts/${postKey}/` };
}

const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();

/** What the extension saw on the page itself: comments turned off, Waydidi already commented/reacted, group admin, lifestyle story, or too few comments. */
export type PageSkip = "commenting_disabled" | "already_engaged" | "group_admin" | "lifestyle_story" | "few_comments";
export type IncomingPost = PostRef & { groupName: string; text: string; skip?: PageSkip };
export type Rejected = { index: number; reason: string };

/** The collector's body → posts to queue, and the ones refused with a reason (never the post text). */
export function readIngest(body: unknown): { posts: IncomingPost[]; rejected: Rejected[] } | { error: string } {
  if (!body || typeof body !== "object" || !Array.isArray((body as { posts?: unknown }).posts)) return { error: "Send {\"posts\":[{\"url\",\"text\",\"groupName\"}]}." };
  const list = (body as { posts: unknown[] }).posts;
  if (list.length === 0) return { error: "No posts." };
  if (list.length > MAX_POSTS_PER_REQUEST) return { error: `At most ${MAX_POSTS_PER_REQUEST} posts per request.` };
  const posts: IncomingPost[] = [], rejected: Rejected[] = [], seen = new Set<string>();
  list.forEach((item, index) => {
    const p = item && typeof item === "object" ? item as Record<string, unknown> : {};
    const ref = parsePostUrl(p.url);
    if (!ref) return rejected.push({ index, reason: "Not a Facebook group post link." });
    const text = typeof p.text === "string" ? clean(p.text).slice(0, MAX_TEXT) : "";
    if (text.length < 3) return rejected.push({ index, reason: "The post text is empty." });
    const name = typeof p.groupName === "string" ? clean(p.groupName).replace(/\s+/g, " ").slice(0, MAX_GROUP_NAME) : "";
    const key = `${ref.groupKey}/${ref.postKey}`;
    if (seen.has(key)) return rejected.push({ index, reason: "The same post twice in one request." });
    seen.add(key);
    const skip = p.skip === "commenting_disabled" || p.skip === "already_engaged" || p.skip === "group_admin" || p.skip === "lifestyle_story" || p.skip === "few_comments" ? p.skip : undefined; // anything else is ignored
    posts.push({ ...ref, groupName: name || ref.groupKey, text, ...(skip ? { skip } : {}) });
  });
  return { posts, rejected };
}

// A browser extension sees every post in a busy group (photos, chat, adverts). This cheap check keeps those out of the
// AI queue, so the daily limit goes to posts where someone asks or needs something. It is deliberately broad: a question
// mark, or a word about asking, transport, tours, food, nightlife or plans in English, Thai, Chinese, Russian or Korean.
// The AI still decides what a lead is.
const REQUEST_WORDS = /recommend|looking for|look for|anyone|anybody|any ideas|suggest|how to|how do|how much|how can|how far|how many days|where|which|what is|what's|best way|best time|can i|can we|should i|need|advice|tips|help|driver|transfer|taxi|grab|bolt|\btour|\bvan\b|rent|ferry|airport|visa|itinerary|\bplan(?:ning)?\b|island hopping|nightlife|night ?life|restaurant|where to eat|food|bar\b|แนะนำ|ช่วย|รบกวน|ใครรู้|ไหม|มั้ย|หรือไม่|ที่ไหน|ยังไง|อย่างไร|เท่าไหร่|เท่าไร|อะไร|หา|ต้องการ|รถ|คนขับ|เหมา|ทัวร์|เที่ยว|ร้านอาหาร|เที่ยวกลางคืน|แพลน|กี่วัน|ร้าน|推荐|请问|求|有没有|怎么|多少钱|包车|接机|送机|司机|哪里|哪个|攻略|需要|餐厅|夜生活|行程|подскаж|посовету|где\b|как добраться|сколько стоит|трансфер|такси|экскурси|водител|помогите|кто знает|ищу|нужен|нужна|추천|어디|어떻게|얼마|택시|투어|기사님|공항|픽업|맛집|알려주세요|있나요|가능한가요/i;
export const looksLikeRequest = (text: string) => /[?？]/.test(text) || REQUEST_WORDS.test(text);

// Posts Waydidi should not answer even when they look like requests: other businesses' adverts and promotions, and
// people looking for a long stay (a month or more) in a room, condo or house. Word lists, so they are tuned here (one
// place, no extension reload). They are rules of thumb: a seeker's own words ("looking for", "anyone", "recommend")
// always win over a promo word, and a stay post that also mentions a driver, transfer or tour is kept.
const PROMO_WORDS = /for rent|for sale|rental (?:rates?|price)|(?:private )?viewings?\b|ให้เช่า|ปล่อยเช่า|ทักแชท|ทักไลน์|สนใจทัก|นัดหมายเข้าชม|สอบถามรายละเอียดเพิ่มเติม|สอบถามราคา|出租|出售|book now|special (?:price|offer|deal)|promotion|promo\b|discount|\d\s?% ?off|contact us|message us|dm us|inbox us|call us|whatsapp us|we (?:offer|provide)|our (?:tours?|services?|team|drivers?|cars?|vans?|villas?|hotel|resort|rooms?)\b|ราคาพิเศษ|โปรโมชั่น|โปรโมชัน|ติดต่อสอบถาม|สอบถามได้|รับจอง|ให้บริการ|ลดราคา|ลดพิเศษ|สนใจติดต่อ|จองได้เลย|优惠|促销|欢迎咨询|欢迎联系|特价/i;
const SEEKER_WORDS = /looking for|look for|anyone|anybody|recommend|suggest|need a|need an|does anyone|can anyone|can someone|any ideas|ใครมี|ใครรู้|ใครเคย|แนะนำ|有没有|请问|求|推荐|ищу|кто знает|подскаж|посовету|추천|알려주세요/i;
// Contact details for people to reach the poster: a phone number (Thai or international), a LINE ID, a WhatsApp number
// or a wa.me link. The owner's rule: a post that gives these is an advert.
const CONTACT = /(?:\+\s?66|\b0)[\s-]?\d[\d\s-]{7,}|\+\d{1,3}[\s-]?\d[\d\s-]{6,}|line\s*(?:id)?\s*[:：@]|ไลน์\s*(?:ไอดี)?\s*[:：@]|ไอดีไลน์|whatsapp\s*[:：]?\s*\+?\d|wa\.me/i;
/**
 * An advert or promotion: advert words, unless the poster is plainly asking; or contact details, unless the poster is
 * plainly asking and uses no advert words (a traveller who adds their own WhatsApp while asking for a driver is a lead).
 */
export const isPromo = (text: string) => {
  const seeker = SEEKER_WORDS.test(text), promo = PROMO_WORDS.test(text), contact = CONTACT.test(text);
  return (promo && !seeker) || (contact && (!seeker || promo));
};

const STAY_TERM = /\b(?:[1-9]\d?|one|two|three|four|five|six|a)\s*\+?\s*months?\b|monthly|per month|\/\s*month|long[- ]?term|yearly|annual(?:ly)?|per year|\/\s*year|รายปี|年租|包年|[1-9]\d?\s*เดือน|รายเดือน|เช่าระยะยาว|ระยะยาว|长租|月租|长期|[一二三四五六七八九十\d]+个月/i;
const STAY_PLACE = /rent|rental|room|apartment|condo|house|villa|accommodation|accomodation|\bstay|hostel|studio|bungalow|ห้อง|คอนโด|บ้าน|หอพัก|ที่พัก|อพาร์ทเมนท์|公寓|租房|住宿/i;
const TRANSPORT_WORDS = /driver|transfer|taxi|\btours?\b|\bvan\b|\bcar\b|minibus|pick ?up|รถ|คนขับ|ทัวร์|รับส่ง|包车|接机|司机/i;
export const isLongStay = (text: string) => STAY_TERM.test(text) && STAY_PLACE.test(text) && !TRANSPORT_WORDS.test(text);

// More posts Waydidi does not answer (owner's targeting rules, November 2026). Word lists in English, Thai, Chinese,
// Russian and Korean; the AI sorter catches what they miss.
const GIVEAWAY = /giveaway|give ?away|chance to win|win (?:a|free)\b|free tickets?|lucky draw|แจกฟรี|แจก|ลุ้นรับ|ลุ้นรางวัล|抽奖|赠送|розыгрыш|경품|당첨/i;
const BAIT = /comment\s*["“']?(?:yes|amen|1)\b|type\s*["“']?(?:yes|amen|1)\b|like if|share if|tag (?:a|your) (?:friend|buddy|mate|someone)|who agrees|say yes if|ใครเห็นด้วย|พิมพ์\s*(?:ใช่|yes|1)|แท็กเพื่อน|กดไลค์ถ้า|点赞|转发|ставь лайк|좋아요 누르/i;
const SPAM = /bit\.ly|tinyurl|t\.me\/|crypto|bitcoin|forex|usdt|investment (?:plan|opportunity)|passive income|work from home|earn \$?\d+|per day income|หารายได้|รายได้เสริม|งานออนไลน์|สินเชื่อ|เงินกู้|กู้เงิน|loan offer|赚钱|兼职|заработ|부업/i;
const SOLVED = /update\s*[:\-–]\s*(?:booked|solved|found|sorted|done|all good|got it)|\b(?:solved|sorted now|no longer needed|not needed any ?more|found one,? thanks|thanks all,? found)\b|ได้แล้ว(?:ค่ะ|ครับ|นะ|ขอบคุณ)|เจอแล้ว|จองแล้ว|已解决|已找到|уже нашли|해결/i;
const ADMIN_POST = /^\s*(?:📌\s*)?(?:group )?rules?\b|group rules|admin(?:istrator)? (?:note|notice|announcement|here)|announcement from (?:the )?admin|pinned post|กฎของกลุ่ม|กฎกลุ่ม|ประกาศจากแอดมิน|แอดมินขอ|แอดมินแจ้ง|群规|管理员公告|правила группы|공지사항/i;
const NOT_SERVED = /we are hiring|\bhiring\b|job (?:vacancy|opening|offer)|looking for (?:a )?job|รับสมัครงาน|หางาน|ตำแหน่งงาน|招聘|找工作|вакансия|구인|flatmate|roommate|housemate|รูมเมท|เพื่อนร่วมห้อง|室友|合租|\blost (?:my )?(?:phone|wallet|bag|passport|keys?|dog|cat)|\bfound (?:a |this )?(?:phone|wallet|bag|passport|keys?|dog|cat)|ของหาย|เก็บได้|丢失|捡到|selling my|second ?hand|มือสอง|二手|\b(?:puppy|puppies|kitten)s?\b|adopt (?:a )?(?:dog|cat|pet)|หาบ้านให้(?:น้อง|หมา|แมว)|รับเลี้ยง|宠物/i;
// Unmistakable non-travel local/resident/expat requests (music/academic lessons, weekly classes, tutors, schools,
// childcare, household trades/repairs, domestic cleaners, vets/pet care). Kept conservative so tourist activities
// (Thai cooking class, Muay Thai, scuba/PADI/freediving, snorkeling, surfing, kitesurfing, SUP, yoga) still queue.
// Guarded by !TRANSPORT_WORDS in screenPost so transport asks (e.g. "driver to drumming class") still queue.
const NOT_TRAVEL = /\b(?:drum(?:ming|s)?|guitar|piano|violin|ukulele|cello|sax(?:ophone)?|flute|singing|vocal|music|math(?:s|ematics)?|physics|chemistry|biology|coding|programming|english|french|german|spanish|japanese|chinese|mandarin|homeschool(?:ing)?)\s+(?:class(?:es)?|lessons?|teachers?|tutors?|instructors?|tuition)\b|\b(?:\d+(?:\s*[-–to]+\s*\d+)?\s+)?weekly\s+(?:lessons?|class(?:es)?|tutoring)\b|\btutors?\b|\btutoring\b|\b(?:international\s+schools?|kindergarten|preschool|pre-school|daycare|day\s+care|nursery\s+school)\b|\b(?:babysitter|baby[- ]?sitter|nanny|nannies|au\s+pair)\b|\b(?:plumber|plumbing|electrician|handyman|carpenter|locksmith|pest\s+control|termite\s+(?:control|treatment))\b|\b(?:a\/?c|air[- ]?con(?:dition(?:er|ing))?|fridge|refrigerator|washing\s+machine|washer|dryer|dishwasher|appliance)\s+(?:repair|technician|service|cleaning|fix|install(?:ation)?|mechanic)\b|\b(?:house\s+cleaner|housekeeping\s+service|maid\s+service|cleaning\s+lady|domestic\s+helper|pool\s+cleaner)\b|\b(?:vets?|veterinarian|veterinary|pet\s+groom(?:ing|er)|(?:cat|dog|pet)\s+(?:sitter|sitting|walker|boarding))\b|เรียนตีกลอง|ครูสอนกลอง|เรียนกีตาร์|ครูสอนกีตาร์|เรียนเปียโน|ครูสอนเปียโน|เรียนร้องเพลง|ครูสอนดนตรี|เรียนดนตรี|ติวเตอร์|เรียนพิเศษ|พี่เลี้ยงเด็ก|ช่างประปา|ช่างไฟ(?:ฟ้า)?|ช่างแอร์|ซ่อมแอร์|ล้างแอร์|ซ่อมเครื่องซักผ้า|ซ่อมตู้เย็น|ช่างไม้|กำจัดปลวก|แม่บ้าน(?:รายวัน|ประจำ)|สัตวแพทย์|คลินิกสัตว์|อาบน้ำตัดขน/i;
const EMERGENCY = /\b(?:emergency|ambulance|police|accident|lawyer|legal advice|arrested|got scammed)\b|ฉุกเฉิน|อุบัติเหตุ|ตำรวจ|ทนาย|急救|警察|律师|полиция|경찰/i;
// A missing person, not a lost item: never a lead, whatever it also asks. Requires a person word, not just "missing"
// alone (which can mean many other things), and excludes common lost-item phrasing already covered by NOT_SERVED.
const MISSING_PERSON = /missing (?:person|tourist|traveler|traveller|hiker|backpacker|child|kid|son|daughter|husband|wife|boyfriend|girlfriend|friend|relative|father|mother|teenager|teen|man|woman|boy|girl)\b|has (?:anyone|anybody) seen (?:my|this|a)(?! wallet| phone| bag| passport| keys?| dog| cat)|went missing|missing since (?:yesterday|last|this|\d)|last seen (?:wearing|near|at|on|heading)|please help (?:us )?(?:find|locate) (?:him|her|them|my)|help (?:us )?find (?:him|her|them|my)|search(?:ing)? for (?:a |my )?missing|missing persons? (?:report|alert|case)|คนหาย\b|ตามหาคน(?:หาย)?|สูญหายตั้งแต่|หายตัวไป|失踪(?:了|人口|人员)?|寻人启事|寻找失踪|пропал(?:а|и)?\s*без вести|без вести пропал|실종자|실종\s*(?:신고|됐)/i;
// "No agents, please": still a lead, but the comment is help only, with no Waydidi offer (a sales reply would be reported).
const NO_AGENTS = /no agents?\b|no sellers?\b|no tour (?:agents?|companies)|no (?:dms?|pms?)\b|no business(?:es)?\b|private (?:people|persons?) only|ไม่รับนายหน้า|ไม่เอานายหน้า|ไม่รับเอเจนซี่|ไม่รับคนขาย|不要中介|中介勿扰|без посредников|업체 사절/i;
export const noSalesPitch = (text: string) => NO_AGENTS.test(text);

// Seen on the owner's first real run (7 Nov 2026), caught by the AI before; now free:
// a shop or venue promoting itself (even with "recommend", which otherwise marks someone asking) …
const SHOP_AD = /we(?:'|’)?d (?:like|love) to (?:recommend|invite|introduce)|(?:visit|try|come to|join us at) our (?:shop|restaurant|bar|cafe|café|place|resort|spa|kitchen)|\bour (?:shop|restaurant|bar|cafe|café|kitchen|menu|spa|massage)\b|we(?:'re| are) open\b|we open (?:at|from|daily|tonight)|open (?:daily|every day) from|ร้านเปิด|ร้านปิด|เปิดให้บริการ|แวะมาได้|ร้านเรา|欢迎光临/i;
// … invitations that sell company or massage …
const INVITATION = /wanna feel|feel something different|(?:have|having) a good time with (?:us|me)|(?:dm|pm|inbox) me for|happy ending|outcall|massage (?:service|at your)|นวดนอกสถานที่|เอ็นเตอร์เทน/i;
// … lost and found for any item …
// (losing something somewhere, or "anyone found…"; "I lost my booking, how do I get the ferry?" is still a question)
const LOST_FOUND = /\blost (?:my|our|her|his) [^.?!\n]{1,40}? (?:at|around|near|in|on|from) |anyone (?:found|seen) (?:a|an|my|our|them|it)\b|found (?:a|an|this) [^.?!\n]{1,30}? (?:on|at|near|around) |ของหาย|ทำ\S{0,12}หาย|ใครเก็บได้|捡到|丢了/i;
// … and new members saying hello (a new member who also asks something is still a lead).
const INTRO = /\bnew (?:member|here|to (?:the|this) group)\b|just (?:want(?:ed)? to )?say (?:hello|hi)\b|\bmy name is\b|สมาชิกใหม่|ฝากเนื้อฝากตัว|新成员|新人报到/i;

// Personal life-update, travel-diary, family-adventure, vlog, trip-recap, photo-dump, and storytelling posts
// (English, Thai, Chinese, Russian, Korean), even with a casual engagement sign-off ("Who's been?", "What should we
// add to our bucket list?"). Guarded strictly so any explicit transport, driver, transfer, ferry, tour, or concrete
// practical booking/cost/stay logistics ask is NEVER skipped. Kept in lockstep with extensions/fb-leads/extractor.js.
const STORY_PRACTICAL_GUARD = new RegExp(
  [
    "\\b(?:driver|chauffeur|transfer|transfers|taxi|taxis|grab|bolt|minivan|minibus|shuttle|pick[- ]?up|drop[- ]?off|ferry|ferries|speedboat|speed\\s+boat|longtail|private\\s+(?:van|car|driver|tour|boat|transfer|trip)|day\\s*trips?|guided\\s+tours?|island\\s+tours?|boat\\s+tours?|tour\\s+(?:company|operator|guide|agency)|car\\s+rental|scooter\\s+rental|motorbike\\s+rental|rent\\s+(?:a\\s+)?(?:car|van|scooter|motorbike|bike|boat))\\b",
    "\\b(?:need|needing|looking\\s+for|book(?:ing)?|hire|hiring|want(?:ing)?|recommend|suggest|find(?:ing)?)\\b[^.!?\\n]{0,45}\\b(?:van|car|driver|taxi|tour|tours|transfer|ferry|boat|transport|ride|hotel|resort|villa|bungalow|accommodation|accomodation|stay|guide|operator|agency|company|airport|pier|ticket|tickets)\\b",
    "\\b(?:how\\s+(?:do|can|should|to)\\s+(?:(?:we|i|you)\\s+)?(?:get|go|travel|reach|book|arrange|transfer)|best\\s+way\\s+to\\s+(?:get|go|travel|reach)|(?:from|to)\\s+(?:[a-z]+\\s+){0,2}(?:airport|pier|port|station)|how\\s+far\\s+is|how\\s+long\\s+(?:does|is)\\s+(?:the\\s+)?(?:drive|ride|trip|ferry|boat|transfer)|how\\s+much\\b(?:\\s*(?:\\?|is|are|does|do|would|should|for|to|per|baht|thb|\\$|usd|eur|gbp)|(?=[\\s,.;!?]*$))|what(?:'|’)?s\\s+the\\s+(?:cost|price|rate|fare)|what\\s+is\\s+the\\s+(?:cost|price|rate|fare)|quote\\s+for|where\\s+(?:is\\s+the\\s+best|should\\s+(?:we|i)|can\\s+(?:we|i)|to)\\s+(?:stay|book|rent|exchange|get\\s+a\\s+(?:sim|taxi|ferry|ticket|visa))|best\\s+(?:family\\s+)?(?:area|beach|hotel|resort|place)\\s+to\\s+stay|itinerary\\s+(?:help|advice|check|feedback|review)|help\\s+(?:us\\s+)?(?:plan|with\\s+our\\s+itinerary|book)|visa\\s+(?:rules?|extension|run|on\\s+arrival|exempt))\\b",
    "คนขับ|รถตู้|รถรับส่ง|รับส่งสนามบิน|เหมารถ|เหมาวัน|เช่ารถ|แท็กซี่|หา(?:รถ|คนขับ|ทัวร์|ที่พัก|โรงแรม|เรือ)|จอง(?:รถ|ทัวร์|เรือ|ที่พัก|โรงแรม)|ไปยังไง|เดินทางยังไง|เดินทางอย่างไร|จากสนามบิน|ไปสนามบิน|จากท่าเรือ|ไปท่าเรือ|ราคาเท่าไหร่|ราคาเท่าไร|กี่บาท|พักแถวไหนดี|แนะนำ(?:ที่พัก|โรงแรม|คนขับ|รถ|ทัวร์|เรือ)|(?:ขอ|ใครมี|หา)\\s*รีวิว",
    "包车|接机|送机|拼车|租车|司机|一日游|船票|怎么去|怎么坐车|多少钱|求推荐(?:司机|包车|酒店|住宿|一日游|行程)|住哪里",
    "трансфер|такси|водител|экскурси|аренда\\s+авто|паром|как\\s+добраться|сколько\\s+стоит|где\\s+лучше\\s+остановиться",
    "기사님|택시|픽업|샌딩|투어|렌트카|페리|어떻게\\s*가|얼마|어디서\\s*묵",
  ].join("|"),
  "i"
);

const STORY_STRONG = new RegExp(
  [
    "\\b(?:round\\s+the\\s+world|around\\s+the\\s+world)\\s+(?:adventure|trip|journey|travels?|travell?ing)\\b",
    "\\b(?:the|our|my)\\s+(?:(?:round|around)\\s+the\\s+world\\s+)?(?:family\\s+)?(?:adventure|journey)\\s+continues\\b",
    "\\bfamily\\s+adventure\\s+(?:around|round)\\s+the\\s+world\\b",
    "\\b(?:life\\s+update|travel\\s+(?:diary|vlog|blog|journal)|trip\\s+recap|(?:weekly|monthly|yearly)\\s+recap|photo\\s+dump|picture\\s+dump|camera\\s+roll\\s+dump|living\\s+(?:our|my)\\s+best\\s+life)\\b",
    "\\b(?:new\\s+(?:vlog|youtube\\s+video|blog\\s+post)|vlog\\s+(?:is\\s+(?:up|live|out)|episode)|follow\\s+(?:our|my)\\s+(?:journey|adventure|travels?|story)|come\\s+along\\s+(?:with\\s+us|on\\s+(?:our|my)\\s+(?:journey|adventure)))\\b",
    "\\bjust\\s+sharing\\s+(?:our|my)\\s+(?:trip|photos?|pictures?|pics?|story|journey|adventure|memories|experience|update)\\b",
    "\\b(?:day|week|month|chapter)\\s+\\d{1,3}\\s+of\\s+(?:our|my)\\s+(?:trip|adventure|journey|travels?|(?:round|around)\\s+the\\s+world|thailand\\s+(?:trip|adventure|journey))\\b",
    "\\bmemories\\s+(?:we(?:'|’)?ll|i(?:'|’)?ll)\\s+never\\s+forget\\b",
    "บันทึกการเดินทาง|เล่าสู่กันฟัง|แชร์ประสบการณ์(?:เที่ยว|ท่องเที่ยว|ทริป)?|อัปเดตชีวิต|อัพเดตชีวิต|รีวิวทริป|รวมภาพทริป|เก็บภาพความทรงจำ|ความทรงจำดีๆ|ไดอารี่(?:การเดินทาง|ท่องเที่ยว)|บล็อกท่องเที่ยว|ติดตามการเดินทางของ(?:เรา|ผม|ฉัน)",
    "旅行日记|旅游日记|游记分享|分享一下我们的(?:旅程|旅行|行程|故事|照片)|记录一下(?:我们|我)的(?:旅程|旅行|生活)|生活更新|旅居日记|环游世界|旅行vlog|照片合集",
    "дневник\\s+путешестви|наше\\s+путешествие\\s+продолжается|кругосветн(?:ое|ого)\\s+путешестви|делюсь\\s+(?:нашим|своим)\\s+(?:путешествием|опытом|фото|впечатлениями)|итоги\\s+(?:поездки|путешествия)|фотоотч[её]т|тревел[- ]?влог",
    "여행\\s*일기|여행\\s*브이로그|세계\\s*일주|가족\\s*여행\\s*(?:기록|이야기|일기)|여행\\s*기록\\s*공유|근황\\s*공유|사진\\s*방출|잊지\\s*못할\\s*추억",
  ].join("|"),
  "i"
);

const STORY_HASHTAGS_STRONG = /#(?:roundtheworld|travell?ingtheworld|aroundtheworld|familyadventure|travelvlog|travelblog(?:ger)?|traveldiary|traveljournal|photodump|lifeupdate|nomadlife|digitalnomad|worldschooling|fulltimetravel|livingourbestlife|followourjourney|triprecap)\b/i;

const STORY_NARRATIVE = [
  /\b(?:(?:adventure|journey)\s+continues|(?:off\s+to|heading\s+to|on\s+to)\s+(?:our|my)\s+next\s+(?:destination|stop|adventure|chapter)|pack(?:ing)?\s+up\s+and\s+head(?:ing)?\s+to\s+(?:our|my)\s+next)\b/i,
  /\b(?:memories\s+for\s+a\s+lifetime|making\s+(?:so\s+many\s+)?memories|new\s+places,?\s+new\s+experiences|unforgettable\s+memories)\b/i,
  /\b(?:(?:we(?:'|’)?re|i(?:'|’)?m)\s+loving\s+(?:exploring|every\s+(?:minute|moment|second)|life\s+in)|can(?:'|’)?t\s+wait\s+to\s+see\s+what\s+[^.!?\n]{1,40}\s+has\s+in\s+store|so\s+grateful\s+for\s+this\s+(?:trip|journey|adventure|life))\b/i,
  /\b(?:(?:we(?:'|’)?re|i(?:'|’)?m)\s+on\s+(?:our|my)\s+way\s*!|here\s+we\s+come\s*!|next\s+stop\s*[:.…\-–])/i,
  /\b(?:our\s+family\s+adventure|travell?ing\s+the\s+world|around\s+the\s+world|round\s+the\s+world|after\s+exploring\s+(?:the\s+)?(?:beautiful|amazing|stunning|gorgeous|lovely)|what\s+a\s+(?:trip|journey|adventure)\s*!|until\s+next\s+time)\b/i,
];

const STORY_CASUAL_ASK = /\b(?:who(?:'|’)?s\s+been\s*\?|has\s+anyone\s+been\s*\?|what\s+should\s+(?:we|i)\s+add\s+to\s+(?:our|my)\s+bucket\s+list|any\s+favou?rites\s*\?|where\s+are\s+you\s+heading\s+next|drop\s+your\s+(?:pics?|photos?|favou?rites))\b/i;
const STORY_HASHTAG_RE = /#[\p{L}\p{N}_]{2,}/gu;

/** True for personal life-update, travel-diary, family-adventure, vlog, trip-recap, or photo-dump storytelling posts. */
export function isLifestyleStoryPost(text: string): boolean {
  if (typeof text !== "string" || !text.trim()) return false;
  if (STORY_PRACTICAL_GUARD.test(text)) return false;
  if (STORY_STRONG.test(text) || STORY_HASHTAGS_STRONG.test(text)) return true;
  let hits = 0;
  for (const re of STORY_NARRATIVE) {
    if (re.test(text)) hits++;
  }
  if (hits >= 2) return true;
  if (hits >= 1) {
    const tags = text.match(STORY_HASHTAG_RE);
    if ((tags && tags.length >= 3) || STORY_CASUAL_ASK.test(text)) return true;
  }
  return false;
}

export type SkipReason = "promo" | "long_stay" | "giveaway" | "bait" | "spam" | "solved" | "admin_post" | "intro" | "not_served" | "not_travel" | "missing_person" | "lifestyle_story" | "no_request";

/** Whether a post goes to the AI queue, and if not, why (stored as skip_reason, so the rules can be tuned from real posts). */
export function screenPost(text: string): { queue: true } | { queue: false; reason: SkipReason } {
  // Checked first, above everything else: a missing person is never a lead, whatever else the post also says.
  if (MISSING_PERSON.test(text)) return { queue: false, reason: "missing_person" };
  if (SPAM.test(text)) return { queue: false, reason: "spam" };
  if (GIVEAWAY.test(text)) return { queue: false, reason: "giveaway" };
  if (BAIT.test(text)) return { queue: false, reason: "bait" };
  if (ADMIN_POST.test(text)) return { queue: false, reason: "admin_post" };
  if (isPromo(text) || SHOP_AD.test(text) || INVITATION.test(text)) return { queue: false, reason: "promo" };
  if (isLongStay(text)) return { queue: false, reason: "long_stay" };
  if (SOLVED.test(text)) return { queue: false, reason: "solved" };
  // Emergencies are not Waydidi's to answer, unless the person asks for transport (a driver to a hospital is a lead).
  if (NOT_SERVED.test(text) || LOST_FOUND.test(text) || (EMERGENCY.test(text) && !TRANSPORT_WORDS.test(text))) return { queue: false, reason: "not_served" };
  // Non-travel local/resident/expat requests are skipped unless the poster asks for transport.
  if (NOT_TRAVEL.test(text) && !TRANSPORT_WORDS.test(text)) return { queue: false, reason: "not_travel" };
  if (INTRO.test(text) && !SEEKER_WORDS.test(text) && !/[?？]/.test(text)) return { queue: false, reason: "intro" };
  if (isLifestyleStoryPost(text)) return { queue: false, reason: "lifestyle_story" };
  if (!looksLikeRequest(text)) return { queue: false, reason: "no_request" };
  return { queue: true };
}

/**
 * Strong leads are drafted first (the order changes, not whether a post is collected): travel dates +2, a clear
 * from–to route +2, a number of people +1, a transport or tour word +1. 0 to 6.
 */
const DATES = /\b(?:\d{1,2}(?:st|nd|rd|th)?\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*\d{1,2})\b|\b\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?\b|\b(?:today|tomorrow|tonight|next (?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|this (?:weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b|วันนี้|พรุ่งนี้|มะรืน|วันที่\s*\d|\d{1,2}\s*(?:ม\.ค|ก\.พ|มี\.ค|เม\.ย|พ\.ค|มิ\.ย|ก\.ค|ส\.ค|ก\.ย|ต\.ค|พ\.ย|ธ\.ค)|今天|明天|后天|\d{1,2}月\d{1,2}[日号]|сегодня|завтра|오늘|내일|\d{1,2}월\s*\d{1,2}일/i;
const URGENT = /\b(?:today|tonight|tomorrow|urgent(?:ly)?|asap|last[- ]?minute|right now|this (?:morning|afternoon|evening)|(?:landing|arriving)\s+(?:today|tomorrow|soon|in \d))\b|วันนี้|คืนนี้|พรุ่งนี้|ด่วน|เร่งด่วน|ตอนนี้|今天|今晚|明天|紧急|急需|马上|сегодня|завтра|срочно|오늘|내일|급하게|긴급/i;
const AIRPORT = /\b(?:bkk|dmk|hkt|cnx|usm|kbv|utp|tdx|suvarnabhumi|don\s*mueang|airport)\b|สนามบิน|สุวรรณภูมิ|ดอนเมือง|机场|接机|送机|аэропорт|공항|픽업|샌딩/i;
const MULTI_DAY = /\b(?:[2-9]|1\d)\s*days?\b|multi[- ]?day|full[- ]?day|several days|whole day|[2-9]\s*วัน|หลายวัน|เหมา(?:วัน|ทั้งวัน|รถ)|包车|多日|전일|일일투어/i;
const VAN_VEHICLE = /\b(?:private\s+van|minivan|minibus|commuter|alphard|majesty|hiace|van)\b|รถตู้|商务车|保姆车|минивэн|밴|승합차/i;
const ROUTE = /\bfrom\s+\S.{1,40}?\s+to\s+\S|→|->|จาก\S.{0,30}?ไป\S|从.{1,15}?到|из\s+\S.{1,30}?\s+в\s+\S|에서\s*\S{1,15}\s*까지/i;
const PEOPLE = /\b\d{1,2}\s*(?:people|pax|persons?|adults?|kids?|children|of us|guests?|travell?ers)\b|family of \d|\d{1,2}\s*คน|\d{1,2}\s*(?:位|人)|\d{1,2}\s*человек|\d{1,2}\s*명/i;
export const HOT_LEAD_PRIORITY = 5;

export function leadPriority(text: string): number {
  const hasTransport = TRANSPORT_WORDS.test(text);
  const hasRoute = ROUTE.test(text);
  const raw =
    (DATES.test(text) ? 2 : 0) +
    (hasTransport && URGENT.test(text) ? 2 : 0) +
    (hasRoute ? 2 : hasTransport && AIRPORT.test(text) ? 1 : 0) +
    (PEOPLE.test(text) ? 1 : 0) +
    (hasTransport ? 1 : 0) +
    (hasTransport && MULTI_DAY.test(text) ? 2 : 0) +
    (hasTransport && VAN_VEHICLE.test(text) ? 1 : 0);
  return Math.min(6, raw);
}

export function isHotLead(lead: {
  priority?: number | null;
  replyType?: string | null;
  postText?: string | null;
  skipReason?: string | null;
}): boolean {
  if ((lead.priority ?? 0) < HOT_LEAD_PRIORITY) return false;
  if (lead.replyType !== "sales" && lead.replyType !== "adjacent") return false;
  if (lead.skipReason) return false;
  if (lead.postText && noSalesPitch(lead.postText)) return false;
  return true;
}

export function hotLeadTag(text: string): "Urgent transfer" | "Multi-day / Van" | "High-intent booking" {
  const hasTransport = TRANSPORT_WORDS.test(text);
  if (hasTransport && URGENT.test(text)) return "Urgent transfer";
  if (hasTransport && (MULTI_DAY.test(text) || VAN_VEHICLE.test(text))) return "Multi-day / Van";
  return "High-intent booking";
}

/** Same post text in another group (people copy one question into several groups): normalised for comparison. */
export const normalisedText = (text: string) => text.toLowerCase().replace(/\s+/g, " ").replace(/[^\p{L}\p{N} ]/gu, "").trim();

/** Posts a comment can help with. Social chat (introductions, "anyone here this week") is not a lead. */
export const isLead = (replyType: string) => replyType === "sales" || replyType === "adjacent" || replyType === "info";

/**
 * Ready to post only when no unverified THB price was flagged, at least one fact passed the source checks, and saved
 * knowledge is not out of date. Otherwise the draft is still sent, marked "Needs your check" with the reason.
 */
export function reliability(d: {
  factCount: number;
  stale: boolean;
  replyType?: string;
  searched?: boolean;
  timeSensitive?: boolean;
  priceGuardTriggered?: boolean;
  unverifiedPrices?: readonly number[];
}): { reliable: true } | { reliable: false; reason: string } {
  if (d.priceGuardTriggered || (d.unverifiedPrices && d.unverifiedPrices.length > 0)) {
    return { reliable: false, reason: "comment contained an unverified THB price (blocked by price guard)" };
  }
  if (d.stale) return { reliable: false, reason: "the saved facts are time-sensitive and over 30 days old" };
  if (d.timeSensitive && d.factCount < 1) {
    return { reliable: false, reason: "time-sensitive question has no verified web facts" };
  }
  // A non-time-sensitive booking request is answered with the Waydidi offer and one question, without a web search:
  // it has no web facts to check, so it is ready to post. (The price, if any, comes from Waydidi's own price table.)
  if (d.replyType === "sales" && d.searched === false && d.factCount < 1) return { reliable: true };
  if (d.factCount < 1) return { reliable: false, reason: "no fact passed the source checks" };
  return { reliable: true };
}

export type LeadAction = "posted" | "skipped";
export type LeadCallbackAction = LeadAction | "approve" | "pre_approve" | "unapprove" | "angle";
/** A Posted / Skip button (`fl_posted:<id>`, `fl_skip:<id>`), Post to Facebook (`fl_go:<id>`, approve), batch pre-approve / unapprove (`fl_pre:<id>`, `fl_unpre:<id>`), or angle reroll (`fl_angle:<id>`). */
export function parseLeadCallback(data: string): { action: LeadCallbackAction; id: string } | null {
  const m = /^fl_(posted|skip|go|pre|unpre|angle):([a-f0-9]{16})$/.exec(data);
  if (!m) return null;
  const action: LeadCallbackAction =
    m[1] === "posted" ? "posted"
    : m[1] === "go" ? "approve"
    : m[1] === "pre" ? "pre_approve"
    : m[1] === "unpre" ? "unapprove"
    : m[1] === "angle" ? "angle"
    : "skipped";
  return { action, id: m[2] };
}

/** "06/11/2026 14:05" in Thailand time. */
export function thaiStamp(d: Date) {
  const b = new Date(d.getTime() + 7 * 3_600_000), two = (n: number) => String(n).padStart(2, "0");
  return `${two(b.getUTCDate())}/${two(b.getUTCMonth() + 1)}/${b.getUTCFullYear()} ${two(b.getUTCHours())}:${two(b.getUTCMinutes())}`;
}

// Reply queue: the browser extension opens drafted leads one at a time, puts the comment in Facebook's comment box,
// and a person reads it and presses Facebook's own Post button. The extension never presses Post. Off until the owner
// sets FB_LEADS_REPLY_QUEUE_ENABLED=true (on top of FB_LEADS_ENABLED).
export const DEFAULT_REPLY_DAILY_CAP = 60;
export const MAX_REPLY_DAILY_CAP = 100;
export const DEFAULT_REPLY_GAP_MIN = 3;
export const DEFAULT_REPLY_CROSS_GAP_SEC = 60;
export const MIN_REPLY_CROSS_GAP_SEC = 30;
export const MAX_REPLY_CROSS_GAP_SEC = 600;
/** A lead opened in a tab and not marked within this time goes back to the queue (the tab was left or the browser closed). */
export const REPLY_CLAIM_MIN = 15;

export function replyQueueEnabled(vars: { FB_LEADS_ENABLED?: string; FB_LEADS_INGEST_TOKEN?: string; TELEGRAM_COMMENT_CHAT_ID?: string; FB_LEADS_REPLY_QUEUE_ENABLED?: string }) {
  return leadsEnabled(vars) && String(vars.FB_LEADS_REPLY_QUEUE_ENABLED ?? "").trim().toLowerCase() === "true";
}

/** Comments posted through the queue per Thailand day (FB_LEADS_REPLY_DAILY_CAP, 1 to 100, default 60). */
export function replyDailyCap(raw: string | undefined) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= MAX_REPLY_DAILY_CAP ? n : DEFAULT_REPLY_DAILY_CAP;
}

/** Minutes between two comments posted in the same group through the queue (FB_LEADS_REPLY_GAP_MIN, 1 to 60, default 3). */
export function replyGapMin(raw: string | undefined) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 60 ? n : DEFAULT_REPLY_GAP_MIN;
}

/** Seconds between two comments posted in different groups through the queue (FB_LEADS_REPLY_CROSS_GAP_SEC, 30 to 600, default 60). */
export function replyCrossGapSec(raw: string | undefined) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= MIN_REPLY_CROSS_GAP_SEC && n <= MAX_REPLY_CROSS_GAP_SEC ? n : DEFAULT_REPLY_CROSS_GAP_SEC;
}

/**
 * Send from Telegram: the reply queue puts the comment in Chrome's comment box, the team gets a message under the lead
 * with "ส่ง Comment", and after a team member taps it the extension presses send itself. Off until
 * FB_LEADS_AUTO_POST_ENABLED=true, on top of the reply queue; the same daily cap and gap apply.
 */
export function autoPostEnabled(vars: Parameters<typeof replyQueueEnabled>[0] & { FB_LEADS_AUTO_POST_ENABLED?: string }) {
  return replyQueueEnabled(vars) && String(vars.FB_LEADS_AUTO_POST_ENABLED ?? "").trim().toLowerCase() === "true";
}

/** Mute Telegram notifications for normal (non-hot) lead link messages when FB_LEADS_SILENT_NORMAL=true. */
export function silentNormalLeads(vars: { FB_LEADS_SILENT_NORMAL?: string }) {
  return String(vars.FB_LEADS_SILENT_NORMAL ?? "").trim().toLowerCase() === "true";
}

/** Follow-up monitor (v2.0): on by default once reply queue is on; off switch via FB_LEADS_FOLLOWUP_ENABLED=false. */
export function followupMonitorEnabled(vars: Parameters<typeof replyQueueEnabled>[0] & { FB_LEADS_FOLLOWUP_ENABLED?: string }) {
  return replyQueueEnabled(vars) && String(vars.FB_LEADS_FOLLOWUP_ENABLED ?? "true").trim().toLowerCase() !== "false";
}

export const FOLLOWUP_WINDOW_DAYS = 7;
export const FOLLOWUP_ACCEPT_DAYS = 14;
export const MAX_FOLLOWUP_LIST = 25;
export const DEFAULT_FOLLOWUP_LIST = 15;
export const MIN_FOLLOWUP_SNIPPET = 2;
export const MAX_FOLLOWUP_SNIPPET = 400;
export const MAX_FOLLOWUPS_PER_LEAD = 10;

export type FollowupLead = {
  id: string;
  url: string;
  groupName: string;
  postedAt: string;
  commentPrefix: string;
};

const FB_URL_RE = /https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/\S+/gi;
function stripControlChars(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if ((c >= 32 && c !== 127) || c === 9 || c === 10 || c === 13) out += s[i];
  }
  return out;
}

/** Clean a traveler reply snippet: strip control chars & Facebook URLs, collapse whitespace, cap at 400 chars. */
export function sanitizeFollowupSnippet(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return stripControlChars(raw).replace(FB_URL_RE, " ").replace(/\s+/g, " ").trim().slice(0, MAX_FOLLOWUP_SNIPPET).trim();
}

export type ReplyAction = "next" | "groups" | "ready" | "status" | "posted" | "skipped" | "release" | "auto_failed" | "needs_hand" | "followups" | "followup_hit";
/** Why Chrome cannot send a comment by itself and a person must finish it: the QR picture could not be added. */
export type HandReason = "qr";
export type ReplyRequest =
  | { action: "next"; id?: string; groups?: string[] }
  | { action: "groups" }
  | { action: "followups"; limit: number }
  | { action: "followup_hit"; id: string; snippet: string }
  | { action: "needs_hand"; id: string; reason: HandReason }
  | { action: Exclude<ReplyAction, "next" | "groups" | "needs_hand" | "followups" | "followup_hit">; id: string };
const LEAD_ID = /^[a-f0-9]{16}$/;
const MAX_GROUP_KEYS = 10;

/**
 * The extension's request to the reply queue: {"action":"next"} (optionally with "id", or with "groups": the addresses
 * of one Facebook group, for its next lead; "group" with one address is read the same way), {"action":"groups"} (the
 * groups with comments waiting), {"action":"followups","limit":15}, {"action":"followup_hit","id":"...","snippet":"..."},
 * or a lead id with ready / status (send from Telegram) or posted / skipped / release / auto_failed.
 */
export function readReplyRequest(body: unknown): ReplyRequest | { error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Expected a JSON object." };
  const { action, id, group, groups } = body as { action?: unknown; id?: unknown; group?: unknown; groups?: unknown };
  if (id !== undefined && (typeof id !== "string" || !LEAD_ID.test(id))) return { error: "Unknown lead id." };
  const asked = group !== undefined ? [group] : groups;
  if (asked !== undefined) {
    const bad = group !== undefined && groups !== undefined;
    if (bad || action !== "next" || id !== undefined || !Array.isArray(asked) || !asked.length || asked.length > MAX_GROUP_KEYS || !asked.every((g) => typeof g === "string" && GROUP.test(g))) return { error: "Unknown group." };
  }
  if (action === "groups") return { action };
  if (action === "followups") {
    const rawLimit = (body as { limit?: unknown }).limit;
    if (rawLimit === undefined) return { action, limit: DEFAULT_FOLLOWUP_LIST };
    if (typeof rawLimit !== "number" || !Number.isInteger(rawLimit)) return { error: "Invalid limit." };
    return { action, limit: Math.min(MAX_FOLLOWUP_LIST, Math.max(1, rawLimit)) };
  }
  if (action === "followup_hit") {
    if (!id) return { error: "A lead id is needed." };
    const snippet = sanitizeFollowupSnippet((body as { snippet?: unknown }).snippet);
    if (snippet.length < MIN_FOLLOWUP_SNIPPET) return { error: "Reply snippet is too short." };
    return { action, id, snippet };
  }
  if (action === "next") return id ? { action, id } : asked ? { action, groups: [...new Set(asked as string[])] } : { action };
  if (action === "needs_hand") {
    const reason = (body as { reason?: unknown }).reason;
    if (!id) return { error: "A lead id is needed." };
    return reason === "qr" ? { action, id, reason } : { error: "Unknown reason." };
  }
  if (action === "ready" || action === "status" || action === "posted" || action === "skipped" || action === "release" || action === "auto_failed") return id ? { action, id } : { error: "A lead id is needed." };
  return { error: "Unknown action." };
}

/**
 * Facebook gives a group two addresses, its name (groups/khaolakcommunity) and its number (groups/984508081894004), and
 * posts arrive under either. For the popup's list, addresses with the same group name are one group: their counts are
 * added and all its addresses are kept, so the queue takes posts from each. The word address is the group's key (it
 * is stable); a group known only by number keeps its number. Busiest first.
 */
export type ReplyGroup = { key: string; name: string; waiting: number; hot: number; keys: string[] };
export function mergeReplyGroups(rows: readonly { key: string; name: string | null; waiting: number; hot?: number }[]): ReplyGroup[] {
  const byName = new Map<string, ReplyGroup>();
  for (const r of rows) {
    const name = (r.name || r.key).replace(/\s+/g, " ").trim(), id = name.toLowerCase();
    const g = byName.get(id);
    if (!g) { byName.set(id, { key: r.key, name, waiting: Number(r.waiting) || 0, hot: Number(r.hot) || 0, keys: [r.key] }); continue; }
    g.waiting += Number(r.waiting) || 0;
    g.hot += Number(r.hot) || 0;
    if (!g.keys.includes(r.key)) g.keys.push(r.key);
  }
  const numeric = (k: string) => /^\d+$/.test(k);
  return [...byName.values()].map((g) => {
    const keys = [...g.keys].sort((a, b) => Number(numeric(a)) - Number(numeric(b)) || a.localeCompare(b));
    return { ...g, key: keys[0], keys };
  }).sort((a, b) => b.waiting - a.waiting || a.name.localeCompare(b.name));
}

/** The link the Telegram "Open in Chrome" button and the extension open: the post, marked with the lead it answers. */
export const replyTabUrl = (postUrl: string, id: string) => `${postUrl.split("#")[0]}#waydidi-reply=${id}`;

// ---- Telegram remote control for the Chrome extension (pure, unit tested in tests/fb-leads-remote-commands.test.mjs) ----

export const REMOTE_CMD_PENDING_TTL_MIN = 10;
export const REMOTE_CMD_REPLY_STALE_MIN = 2;
export const REMOTE_CMD_COLLECT_STALE_MIN = 5;
export const COLLECT_TARGET_MIN = 5;
export const COLLECT_TARGET_MAX = 100;
export const COLLECT_TARGET_DEFAULT = 50;
export const MAX_COLLECT_RUNS_PER_DAY = 4;
export const REMOTE_CMD_COLLECT_MAX_MIN = 120;
export const REMOTE_CMD_RETENTION_DAYS = 30;
export const REMOTE_CMD_SPAM_MAX = 10;
export const REMOTE_CMD_SPAM_WINDOW_MIN = 10;
export const REMOTE_ONLINE_WINDOW_SEC = 90;
export const REMOTE_CMD_BODY_MAX = 4_096;
export const REMOTE_RESULT_JSON_MAX = 1024;

const REMOTE_FB_HOSTS = new Set(["www.facebook.com", "web.facebook.com"]);
const RESERVED_GROUP_SLUGS = /^(?:feed|discover|joins|search|create|notifications|requests|settings|about)$/i;
const REMOTE_CLIENT_ID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const REMOTE_CMD_ID_RE = /^[a-f0-9]{16}$/;

export const REMOTE_CLIENT_STATES = ["idle", "collecting", "replying", "followup", "paused"] as const;
export type RemoteClientState = (typeof REMOTE_CLIENT_STATES)[number];
export type RemoteCommandKind = "collect_next" | "collect_group" | "reply_start" | "reply_stop";
export type RemoteCallbackAction = "start" | "stop" | "status";

export const REMOTE_FAIL_REASONS = [
  "paused",
  "busy",
  "no_groups",
  "daily_limit",
  "login_required",
  "unreadable",
  "tab_closed",
  "invalid_group",
  "reply_off",
  "timeout",
  "error",
] as const;
export type RemoteFailReason = (typeof REMOTE_FAIL_REASONS)[number];

export const REMOTE_COMPLETE_REASONS = [
  "enough",
  "end",
  "looked",
  "touched",
  "hidden",
  "left",
  "stopped",
  "steps",
  "time",
  "started",
  "already_active",
  "done",
  "empty",
  "limit",
  "gap",
  "rotation_done",
  "unreadable",
  "login_required",
  "tab_closed",
  "timeout",
  "error",
] as const;
export type RemoteCompleteReason = (typeof REMOTE_COMPLETE_REASONS)[number];

const REMOTE_STATE_SET = new Set<string>(REMOTE_CLIENT_STATES);
const REMOTE_FAIL_REASON_SET = new Set<string>(REMOTE_FAIL_REASONS);
const REMOTE_COMPLETE_REASON_SET = new Set<string>(REMOTE_COMPLETE_REASONS);

/** Strict Facebook group key validation matching WaydidiCollectPlan.validGroupKey. */
export function validRemoteGroupKey(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const key = raw.trim();
  if (!GROUP.test(key)) return "";
  if (key === "." || key === ".." || key.includes("..")) return "";
  if (RESERVED_GROUP_SLUGS.test(key)) return "";
  return key;
}

export type CollectCommandParse =
  | { kind: "collect_next" }
  | { kind: "collect_group"; groupKey: string }
  | { error: string };

/**
 * Parses /collect and /collect <fb-group-link> (with optional @BotName).
 * Returns null if the message is not a /collect command.
 * Accepts ONLY https://www.facebook.com/groups/<validGroupKey> or https://web.facebook.com/groups/<validGroupKey>.
 */
export function parseCollectCommand(text: string): CollectCommandParse | null {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  const m = /^\/collect(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(trimmed);
  if (!m) return null;
  const arg = (m[1] ?? "").trim();
  if (!arg) return { kind: "collect_next" };
  if (arg.length > 2000 || /\s/.test(arg)) {
    return { error: "Send one Facebook group link only, e.g. https://www.facebook.com/groups/yourgroup/" };
  }
  let u: URL;
  try {
    u = new URL(arg);
  } catch {
    return { error: "Not a valid Facebook group URL. Use https://www.facebook.com/groups/<group>/" };
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port || /^https:\/\/[^/?#]*:\d+/i.test(arg)) {
    return { error: "Use an https://www.facebook.com/groups/<group>/ link without credentials or port." };
  }
  if (!REMOTE_FB_HOSTS.has(u.hostname.toLowerCase())) {
    return { error: "Only www.facebook.com or web.facebook.com group links are allowed." };
  }
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts.length !== 2 || parts[0] !== "groups") {
    return { error: "Link must point to a Facebook group root (/groups/<group>/), not a post or subpage." };
  }
  const groupKey = validRemoteGroupKey(parts[1]);
  if (!groupKey) {
    return { error: "Invalid or reserved Facebook group key." };
  }
  return { kind: "collect_group", groupKey };
}

export type CollectSwitchCommandParse =
  | { action: "show" }
  | { action: "set"; autoSwitch: boolean; target?: number }
  | { error: string };

const COLLECT_SWITCH_USAGE =
  "Usage: /collect_switch [5-100 | on | off]\nExample: /collect_switch 50 (switches to the next group after 50 lead posts).";

/**
 * Parses /collect_switch [5-100 | on | off] (with optional @BotName).
 * Returns null if the message is not a /collect_switch command.
 */
export function parseCollectSwitchCommand(text: string): CollectSwitchCommandParse | null {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  const m = /^\/collect_switch(?:@\w+)?(?:\s+([\s\S]*))?$/i.exec(trimmed);
  if (!m) return null;
  const arg = (m[1] ?? "").trim();
  if (!arg) return { action: "show" };
  if (arg.length > 32 || /\s/.test(arg)) return { error: COLLECT_SWITCH_USAGE };
  if (/^on$/i.test(arg)) return { action: "set", autoSwitch: true };
  if (/^(?:off|0)$/i.test(arg)) return { action: "set", autoSwitch: false };
  if (/^\d+$/.test(arg)) {
    const n = Number.parseInt(arg, 10);
    if (n >= COLLECT_TARGET_MIN && n <= COLLECT_TARGET_MAX) {
      return { action: "set", autoSwitch: true, target: n };
    }
    return { error: "Use a whole number from 5 to 100 (e.g. /collect_switch 50), or on / off." };
  }
  return { error: COLLECT_SWITCH_USAGE };
}

/** True when text is /reply_queue (with optional @BotName). */
export function parseReplyQueueCommand(text: string): boolean {
  return typeof text === "string" && /^\/reply_queue(?:@\w+)?$/i.test(text.trim());
}

/** Strict callback_data parser for Telegram remote control buttons (<= 64 bytes). */
export function parseRemoteCallback(data: string): RemoteCallbackAction | null {
  if (typeof data !== "string") return null;
  const m = /^fbrc_(start|stop|status)$/.exec(data);
  return m ? (m[1] as RemoteCallbackAction) : null;
}

export type RemoteCompleteGroup = {
  groupKey: string;
  groupName?: string;
  posts: number;
  leads: number;
  reason?: RemoteCompleteReason;
};

export type RemoteCompleteResult = {
  groupKey?: string;
  groupName?: string;
  posts?: number;
  leads?: number;
  reason?: RemoteCompleteReason;
  replyActive?: boolean;
  postedToday?: number;
  dailyCap?: number;
  message?: string;
  groupsVisited?: number;
  groups?: RemoteCompleteGroup[];
};

export type RemoteCommandRequest =
  | {
      action: "poll";
      clientId: string;
      state: RemoteClientState;
      activeCommandId: string | null;
      runsToday: number;
      groupsEnabled: number;
      replyActive: boolean;
      replyMode: "telegram" | "direct";
      collectAutoSwitch?: boolean;
      collectTarget?: number;
      settingsRevision?: number;
    }
  | {
      action: "progress";
      clientId: string;
      id: string;
      groupKey: string;
      groupName?: string;
      posts: number;
      leads: number;
      reason: RemoteCompleteReason;
      groupIndex: number;
      nextGroupName?: string;
    }
  | {
      action: "complete";
      clientId: string;
      id: string;
      result: RemoteCompleteResult;
    }
  | {
      action: "fail";
      clientId: string;
      id: string;
      reason: RemoteFailReason;
      message?: string;
    };

const POLL_KEYS = new Set([
  "action",
  "clientId",
  "state",
  "activeCommandId",
  "runsToday",
  "groupsEnabled",
  "replyActive",
  "replyMode",
  "collectAutoSwitch",
  "collectTarget",
  "settingsRevision",
]);
const PROGRESS_KEYS = new Set([
  "action",
  "clientId",
  "id",
  "groupKey",
  "groupName",
  "posts",
  "leads",
  "reason",
  "groupIndex",
  "nextGroupName",
]);
const COMPLETE_KEYS = new Set(["action", "clientId", "id", "result"]);
const COMPLETE_RESULT_KEYS = new Set([
  "groupKey",
  "groupName",
  "posts",
  "leads",
  "reason",
  "replyActive",
  "postedToday",
  "dailyCap",
  "message",
  "groupsVisited",
  "groups",
]);
const COMPLETE_GROUP_KEYS = new Set(["groupKey", "groupName", "posts", "leads", "reason"]);
const FAIL_KEYS = new Set(["action", "clientId", "id", "reason", "message"]);

function hasUnknownKeys(obj: Record<string, unknown>, allowed: ReadonlySet<string>): boolean {
  return Object.keys(obj).some((k) => !allowed.has(k));
}

function readBoundedInt(raw: unknown, max: number, label: string): { value?: number } | { error: string } {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > max) return { error: `Invalid ${label}.` };
  return { value: raw };
}

/** Strict validator for POST /api/integrations/fb-leads/commands (poll, complete, fail). */
export function readRemoteCommandRequest(body: unknown): RemoteCommandRequest | { error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Send a JSON object." };
  const rec = body as Record<string, unknown>;
  const action = rec.action;
  const clientId = typeof rec.clientId === "string" ? rec.clientId.trim() : "";
  if (!REMOTE_CLIENT_ID_RE.test(clientId)) return { error: "Invalid clientId." };

  if (action === "poll") {
    if (hasUnknownKeys(rec, POLL_KEYS)) return { error: "Unknown field in poll request." };
    const state = typeof rec.state === "string" ? rec.state : "";
    if (!REMOTE_STATE_SET.has(state)) return { error: "Invalid state." };
    let activeCommandId: string | null = null;
    if (rec.activeCommandId !== undefined && rec.activeCommandId !== null && rec.activeCommandId !== "") {
      if (typeof rec.activeCommandId !== "string" || !REMOTE_CMD_ID_RE.test(rec.activeCommandId)) {
        return { error: "Invalid activeCommandId." };
      }
      activeCommandId = rec.activeCommandId;
    }
    const runsToday = readBoundedInt(rec.runsToday, 1000, "runsToday");
    if ("error" in runsToday) return runsToday;
    const groupsEnabled = readBoundedInt(rec.groupsEnabled, 500, "groupsEnabled");
    if ("error" in groupsEnabled) return groupsEnabled;
    if (rec.replyActive !== undefined && typeof rec.replyActive !== "boolean") return { error: "Invalid replyActive." };
    let replyMode: "telegram" | "direct" = "telegram";
    if (rec.replyMode !== undefined) {
      if (rec.replyMode !== "telegram" && rec.replyMode !== "direct") return { error: "Invalid replyMode." };
      replyMode = rec.replyMode;
    }
    let collectAutoSwitch: boolean | undefined;
    if (rec.collectAutoSwitch !== undefined && rec.collectAutoSwitch !== null) {
      if (typeof rec.collectAutoSwitch !== "boolean") return { error: "Invalid collectAutoSwitch." };
      collectAutoSwitch = rec.collectAutoSwitch;
    }
    let collectTarget: number | undefined;
    if (rec.collectTarget !== undefined && rec.collectTarget !== null) {
      if (
        typeof rec.collectTarget !== "number"
        || !Number.isInteger(rec.collectTarget)
        || rec.collectTarget < COLLECT_TARGET_MIN
        || rec.collectTarget > COLLECT_TARGET_MAX
      ) {
        return { error: "Invalid collectTarget." };
      }
      collectTarget = rec.collectTarget;
    }
    const settingsRevision = readBoundedInt(rec.settingsRevision, 1_000_000, "settingsRevision");
    if ("error" in settingsRevision) return settingsRevision;
    return {
      action: "poll",
      clientId: clientId.toLowerCase(),
      state: state as RemoteClientState,
      activeCommandId,
      runsToday: runsToday.value ?? 0,
      groupsEnabled: groupsEnabled.value ?? 0,
      replyActive: Boolean(rec.replyActive),
      replyMode,
      ...(collectAutoSwitch !== undefined ? { collectAutoSwitch } : {}),
      ...(collectTarget !== undefined ? { collectTarget } : {}),
      ...(settingsRevision.value !== undefined ? { settingsRevision: settingsRevision.value } : {}),
    };
  }

  if (action === "progress") {
    if (hasUnknownKeys(rec, PROGRESS_KEYS)) return { error: "Unknown field in progress request." };
    const id = typeof rec.id === "string" ? rec.id : "";
    if (!REMOTE_CMD_ID_RE.test(id)) return { error: "Invalid command id." };
    const groupKey = validRemoteGroupKey(rec.groupKey);
    if (!groupKey) return { error: "Invalid groupKey." };
    let groupName: string | undefined;
    if (rec.groupName !== undefined && rec.groupName !== null) {
      if (typeof rec.groupName !== "string") return { error: "Invalid groupName." };
      const gn = clean(rec.groupName).slice(0, 60);
      if (gn) groupName = gn;
    }
    if (rec.posts === undefined || rec.posts === null) return { error: "Invalid posts." };
    const posts = readBoundedInt(rec.posts, 10_000, "posts");
    if ("error" in posts) return posts;
    if (rec.leads === undefined || rec.leads === null) return { error: "Invalid leads." };
    const leads = readBoundedInt(rec.leads, 10_000, "leads");
    if ("error" in leads) return leads;
    const reason = typeof rec.reason === "string" ? rec.reason : "";
    if (!REMOTE_COMPLETE_REASON_SET.has(reason)) return { error: "Invalid progress reason." };
    if (
      typeof rec.groupIndex !== "number"
      || !Number.isInteger(rec.groupIndex)
      || rec.groupIndex < 1
      || rec.groupIndex > MAX_COLLECT_RUNS_PER_DAY
    ) {
      return { error: "Invalid groupIndex." };
    }
    let nextGroupName: string | undefined;
    if (rec.nextGroupName !== undefined && rec.nextGroupName !== null) {
      if (typeof rec.nextGroupName !== "string") return { error: "Invalid nextGroupName." };
      const ng = clean(rec.nextGroupName).slice(0, 60);
      if (ng) nextGroupName = ng;
    }
    return {
      action: "progress",
      clientId: clientId.toLowerCase(),
      id,
      groupKey,
      ...(groupName ? { groupName } : {}),
      posts: posts.value ?? 0,
      leads: leads.value ?? 0,
      reason: reason as RemoteCompleteReason,
      groupIndex: rec.groupIndex,
      ...(nextGroupName ? { nextGroupName } : {}),
    };
  }

  if (action === "complete") {
    if (hasUnknownKeys(rec, COMPLETE_KEYS)) return { error: "Unknown field in complete request." };
    const id = typeof rec.id === "string" ? rec.id : "";
    if (!REMOTE_CMD_ID_RE.test(id)) return { error: "Invalid command id." };
    const rawResult = rec.result;
    if (!rawResult || typeof rawResult !== "object" || Array.isArray(rawResult)) return { error: "Missing result object." };
    const r = rawResult as Record<string, unknown>;
    if (hasUnknownKeys(r, COMPLETE_RESULT_KEYS)) return { error: "Unknown field in result." };
    const result: RemoteCompleteResult = {};
    if (r.groupKey !== undefined && r.groupKey !== null && r.groupKey !== "") {
      const gk = validRemoteGroupKey(r.groupKey);
      if (!gk) return { error: "Invalid groupKey." };
      result.groupKey = gk;
    }
    if (r.groupName !== undefined && r.groupName !== null) {
      if (typeof r.groupName !== "string") return { error: "Invalid groupName." };
      const gn = clean(r.groupName).slice(0, MAX_GROUP_NAME);
      if (gn) result.groupName = gn;
    }
    const posts = readBoundedInt(r.posts, 10_000, "posts");
    if ("error" in posts) return posts;
    if (posts.value !== undefined) result.posts = posts.value;
    const leads = readBoundedInt(r.leads, 10_000, "leads");
    if ("error" in leads) return leads;
    if (leads.value !== undefined) result.leads = leads.value;
    if (r.reason !== undefined && r.reason !== null && r.reason !== "") {
      if (typeof r.reason !== "string" || !REMOTE_COMPLETE_REASON_SET.has(r.reason)) return { error: "Invalid result reason." };
      result.reason = r.reason as RemoteCompleteReason;
    }
    if (r.replyActive !== undefined && r.replyActive !== null) {
      if (typeof r.replyActive !== "boolean") return { error: "Invalid replyActive." };
      result.replyActive = r.replyActive;
    }
    const postedToday = readBoundedInt(r.postedToday, 10_000, "postedToday");
    if ("error" in postedToday) return postedToday;
    if (postedToday.value !== undefined) result.postedToday = postedToday.value;
    const dailyCap = readBoundedInt(r.dailyCap, 10_000, "dailyCap");
    if ("error" in dailyCap) return dailyCap;
    if (dailyCap.value !== undefined) result.dailyCap = dailyCap.value;
    if (r.message !== undefined && r.message !== null) {
      if (typeof r.message !== "string") return { error: "Invalid message." };
      const msg = clean(r.message).slice(0, 200);
      if (msg) result.message = msg;
    }
    if (r.groupsVisited !== undefined && r.groupsVisited !== null) {
      if (
        typeof r.groupsVisited !== "number"
        || !Number.isInteger(r.groupsVisited)
        || r.groupsVisited < 1
        || r.groupsVisited > 10
      ) {
        return { error: "Invalid groupsVisited." };
      }
      result.groupsVisited = r.groupsVisited;
    }
    if (r.groups !== undefined && r.groups !== null) {
      if (!Array.isArray(r.groups) || r.groups.length > MAX_COLLECT_RUNS_PER_DAY) {
        return { error: "Invalid groups." };
      }
      const parsedGroups: RemoteCompleteGroup[] = [];
      for (const item of r.groups) {
        if (!item || typeof item !== "object" || Array.isArray(item)) return { error: "Invalid group entry." };
        const g = item as Record<string, unknown>;
        if (hasUnknownKeys(g, COMPLETE_GROUP_KEYS)) return { error: "Unknown field in group entry." };
        const gKey = validRemoteGroupKey(g.groupKey);
        if (!gKey) return { error: "Invalid group entry groupKey." };
        if (g.posts === undefined || g.posts === null) return { error: "Invalid group entry posts." };
        const gPosts = readBoundedInt(g.posts, 10_000, "group posts");
        if ("error" in gPosts) return gPosts;
        if (g.leads === undefined || g.leads === null) return { error: "Invalid group entry leads." };
        const gLeads = readBoundedInt(g.leads, 10_000, "group leads");
        if ("error" in gLeads) return gLeads;
        const entry: RemoteCompleteGroup = {
          groupKey: gKey,
          posts: gPosts.value ?? 0,
          leads: gLeads.value ?? 0,
        };
        if (g.groupName !== undefined && g.groupName !== null) {
          if (typeof g.groupName !== "string") return { error: "Invalid group entry groupName." };
          const gn = clean(g.groupName).slice(0, 60);
          if (gn) entry.groupName = gn;
        }
        if (g.reason !== undefined && g.reason !== null && g.reason !== "") {
          if (typeof g.reason !== "string" || !REMOTE_COMPLETE_REASON_SET.has(g.reason)) {
            return { error: "Invalid group entry reason." };
          }
          entry.reason = g.reason as RemoteCompleteReason;
        }
        parsedGroups.push(entry);
      }
      result.groups = parsedGroups;
    }
    if (new TextEncoder().encode(JSON.stringify(result)).byteLength > REMOTE_RESULT_JSON_MAX) {
      return { error: "Result payload too large." };
    }
    return { action: "complete", clientId: clientId.toLowerCase(), id, result };
  }

  if (action === "fail") {
    if (hasUnknownKeys(rec, FAIL_KEYS)) return { error: "Unknown field in fail request." };
    const id = typeof rec.id === "string" ? rec.id : "";
    if (!REMOTE_CMD_ID_RE.test(id)) return { error: "Invalid command id." };
    const reason = typeof rec.reason === "string" ? rec.reason : "";
    if (!REMOTE_FAIL_REASON_SET.has(reason)) return { error: "Invalid fail reason." };
    let message: string | undefined;
    if (rec.message !== undefined && rec.message !== null) {
      if (typeof rec.message !== "string") return { error: "Invalid message." };
      const cleaned = clean(rec.message).slice(0, 200);
      if (cleaned) message = cleaned;
    }
    return { action: "fail", clientId: clientId.toLowerCase(), id, reason: reason as RemoteFailReason, ...(message ? { message } : {}) };
  }

  return { error: "Unknown action." };
}

/** Which command kinds a Chrome client in `state` may claim during a poll. */
export function claimableRemoteKinds(state: RemoteClientState): RemoteCommandKind[] {
  if (state === "idle" || state === "paused") return ["reply_stop", "collect_next", "collect_group", "reply_start"];
  if (state === "replying") return ["reply_stop"];
  return [];
}

/** Human-readable failure text mapped strictly from the fail reason enum (never raw DOM or stack traces). */
export function remoteFailText(reason: RemoteFailReason): string {
  switch (reason) {
    case "paused": return "Chrome extension is paused. Unpause it in Chrome first.";
    case "busy": return "Chrome is already running another Facebook task. Wait for it to finish and try again.";
    case "no_groups": return "No enabled Facebook groups are in Chrome Collect rotation. Add one in the extension popup or pass a group link: /collect https://www.facebook.com/groups/...";
    case "daily_limit": return "Chrome has reached today's Collect limit (4 runs/day).";
    case "login_required": return "Facebook login or checkpoint is required in Chrome. Open Facebook in Chrome and sign in first.";
    case "unreadable": return "Chrome could not read posts on that Facebook group page. Check that the group is open and you have access.";
    case "tab_closed": return "The Facebook tab was closed before Collect finished.";
    case "invalid_group": return "That Facebook group link is invalid or not allowed.";
    case "reply_off": return "Reply Queue is switched off on the website (FB_LEADS_REPLY_QUEUE_ENABLED).";
    case "timeout": return "Timed out waiting for Facebook to load in Chrome. Check that Chrome is awake and connected.";
    case "error": return "Chrome hit an unexpected error running this command. Check the extension popup.";
  }
}
