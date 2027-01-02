import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';
import { Miniflare } from 'miniflare';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
// Non (chat quote bot): the tool loop with a scripted model, and the rules for when Non speaks.
const root=fileURLToPath(new URL('..',import.meta.url));
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("test")}}',compatibilityDate:'2026-05-22',d1Databases:['DB']});
const db=await mf.getD1Database('DB');
await db.exec("CREATE TABLE attractions(id TEXT PRIMARY KEY,name TEXT,customer_name TEXT,area TEXT DEFAULT '',category TEXT DEFAULT 'sight',tags_json TEXT DEFAULT '[]',open_time TEXT,close_time TEXT,closed_days_json TEXT DEFAULT '[]',exceptions_json TEXT DEFAULT '[]',duration_min INTEGER DEFAULT 60,dress_code TEXT,description TEXT,status TEXT DEFAULT 'active');");
await db.exec("CREATE TABLE drivers(id TEXT PRIMARY KEY,full_name TEXT,phone TEXT);");
await db.exec('CREATE TABLE staff_accounts(id TEXT PRIMARY KEY,display_name TEXT,active INTEGER,role TEXT);');
await db.prepare("INSERT INTO staff_accounts VALUES('anna','Anna',1,'support')").run();
for(const file of ['0061_website_chat.sql','0069_chat_telegram.sql','0070_support_reviews.sql','0071_chat_country.sql','0072_cee_bot.sql','0073_cee_knowledge_channels.sql','0074_non_scaling.sql','0075_chat_read_receipts.sql','0076_chat_idle.sql','0077_telegram_prompt_user.sql','0078_telegram_dm.sql','0079_chat_payment_links.sql','0080_chat_cards.sql','0081_telegram_booking_tasks.sql','0082_telegram_request_cards.sql','0084_chat_alerts_limits.sql','0085_booking_links.sql','0086_flight_status.sql','0087_flight_stats.sql','0088_flight_tracked.sql','0089_flight_watch.sql','0090_flight_settings.sql','0091_site_settings.sql'])for(const sql of (await readFile(root+'/drizzle/'+file,'utf8')).split('--> statement-breakpoint')) await db.prepare(sql).run();
globalThis.__phTest={env:{DB:db,ANTHROPIC_API_KEY:'test-key'}};
const vite=await createServer({root,configFile:false,appType:'custom',resolve:{alias:{'@':root}},plugins:[{name:'ph-env',enforce:'pre',resolveId(id){if(id==='cloudflare:workers')return '\0ph-env';if(id==='@/lib/cee/quotes'||id.endsWith('/lib/cee/quotes'))return '\0ph-quotes';},load(id){if(id==='\0ph-env')return 'export const env=globalThis.__phTest.env';if(id==='\0ph-quotes')return 'export async function quoteTransfer(){return {ok:false,reason:"x",handover:false}}';}}],server:{middlewareMode:true}});
after(async()=>{await vite.close();await mf.dispose();delete globalThis.__phTest;});
const ph=await vite.ssrLoadModule('/lib/telegram/post-helper.ts');
const now=new Date('2026-10-21T05:00:00Z');
const routedJson=(over={})=>JSON.stringify({language:'en',replyType:'info',kind:'travel',topic:'bkk-airport-to-pattaya-options',question:'How to get from Bangkok airport to Pattaya',timeSensitive:false,route:null,...over});
const searchBlocks=()=>[{type:'web_search_tool_result',content:[{type:'web_search_result',url:'https://www.airportthai.co.th/transport',title:'AOT',page_age:'September 2, 2026'},{type:'web_search_result',url:'https://blog.example.com/pattaya-tips',title:'Blog',page_age:'1 month ago'},{type:'web_search_result',url:'https://www.facebook.com/groups/x/posts/1',title:'FB',page_age:'1 day ago'}]},{type:'text',text:JSON.stringify({facts:[
 {claim:'Airport rail link runs to the city',category:'schedule',sources:['https://www.airportthai.co.th/transport']},
 {claim:'A blog says the visa fee is 2,000 baht',category:'fees',sources:['https://blog.example.com/pattaya-tips']},
 {claim:'A Facebook comment says it is cheap',category:'tip',sources:['https://www.facebook.com/groups/x/posts/1']},
 {claim:'Morning transfers are less busy',category:'tip',sources:['https://blog.example.com/pattaya-tips']},
 {claim:'Made-up fact',category:'general',sources:['https://example.com/not-returned']}]})}];
/** A scripted model: the router, the web search and the writer, told apart by their system prompt. */
function model(opts={}){const calls={router:0,search:0,compose:0,composeInputs:[]};
 return {calls,create:async(body)=>{const sys=String(body.system);
  if(sys.startsWith('You read a post')){calls.router++;(calls.routerInputs??=[]).push(body.messages[0].content);const r=Array.isArray(opts.router)?opts.router[calls.router-1]:opts.router;return {stop_reason:r?.stop_reason??'end_turn',content:[{type:'text',text:(r?.text??r)??routedJson()}]};}
  if(sys.startsWith('You research facts')){calls.search++;(calls.maxUses??=[]).push(body.tools[0].max_uses);return {stop_reason:'end_turn',content:searchBlocks()};}
  calls.compose++;calls.composeInputs.push(JSON.parse(body.messages[0].content));const c=Array.isArray(opts.compose)?opts.compose[calls.compose-1]:opts.compose;return {stop_reason:c?.stop_reason??'end_turn',content:[{type:'text',text:(c?.text??c)??JSON.stringify({comment:'Trains and taxis both work.',template:opts.template===undefined?null:opts.template})}]};}};}
const text=(d)=>d.parts.join('\n');

test('a fresh search: only facts with allowed, recent, supporting sources reach the writer and the team',async()=>{
 const m=model();const d=await ph.draftForPost('Anyone know how to get from BKK to Pattaya?',{client:m,now:()=>now});
 assert.deepEqual(m.calls.composeInputs[0].verifiedFacts.map((f)=>f.fact),['Airport rail link runs to the city','Morning transfers are less busy']);
 const out=text(d);
 assert.match(out,/Fresh search · Source from 21\/10\/2026/);assert.match(out,/airportthai\.co\.th/);assert.match(out,/blog\.example\.com/);
 assert.doesNotMatch(out,/facebook\.com|example\.com\/not-returned/);assert.match(out,/Left out: 3 statements/);assert.match(out,/Draft only/);
 assert.equal(m.calls.search,1);
 // What the Facebook leads flow reads to decide "ready to post" (lib/fb-leads-rules → reliability).
 assert.deepEqual([d.replyType,d.factCount,d.stale],['info',2,false]);
 assert.ok(!JSON.stringify(d.keyboard).includes('ph_save'),'no save button before the question repeats');
 // Two messages: the comment alone (easy to copy), then the checks with the buttons.
 assert.equal(d.parts.length,2);assert.ok(d.parts[0].startsWith('Trains and taxis both work.'));
 assert.doesNotMatch(d.parts[0],/Source|Sources|Check before|Fresh search|<b>/);
 assert.match(d.parts[1],/Check before posting/);assert.match(d.parts[1],/Up to date: searched just now/);assert.match(d.parts[1],/Sources/);
});

test('asked three times it can be saved (a person taps); then it is used without a web search, with its date',async()=>{
 const m=model();let d;for(let i=0;i<2;i++)d=await ph.draftForPost('Anyone know how to get from BKK to Pattaya? #'+i,{client:m,now:()=>now});
 assert.ok(JSON.stringify(d.keyboard).includes('ph_save:'+d.id),'3rd ask offers the save button (the 1st was counted above)');
 await ph.handlePostCallback('ph_save',d.id,'Anna','q1',undefined,'-100',{id:'78',isTeam:true},now);
 const row=await db.prepare("SELECT status,approved_by,collected_at FROM post_helper_knowledge WHERE topic_key='bkk-airport-to-pattaya-options'").first();
 assert.deepEqual([row.status,row.approved_by],['approved','Anna']);
 const before=m.calls.search;
 const later=await ph.draftForPost('Best way from BKK to Pattaya please',{client:m,now:()=>new Date('2026-11-02T05:00:00Z')});
 assert.equal(m.calls.search,before,'no web search for saved knowledge');
 assert.match(text(later),/Saved knowledge · Source from 21\/10\/2026/);
 assert.equal((await db.prepare("SELECT hits FROM post_helper_knowledge WHERE topic_key='bkk-airport-to-pattaya-options'").first()).hits,1);
 await ph.draftForPost('Best way from BKK to Pattaya please',{client:m,now:()=>now},{forceFresh:true});assert.equal(m.calls.search,before+1);
});

test('"Wrong or outdated" pauses the saved facts until checked',async()=>{
 const m=model();const d=await ph.draftForPost('BKK to Pattaya again',{client:m,now:()=>now});
 await ph.handlePostCallback('ph_bad',d.id,'Anna','q2',undefined,'-100',{id:'78',isTeam:true});
 assert.equal((await db.prepare("SELECT status FROM post_helper_knowledge WHERE topic_key='bkk-airport-to-pattaya-options'").first()).status,'review');
 const s=m.calls.search;await ph.draftForPost('BKK to Pattaya once more',{client:m,now:()=>now});assert.equal(m.calls.search,s+1,'paused knowledge is not reused');
});

test('a sales post gets the real quote in the comment, one WhatsApp line and no em dashes; no quote means no price',async()=>{
 const sales=routedJson({replyType:'sales',kind:'transport',topic:'phuket-airport-to-patong',question:'Phuket airport to Patong transport',route:{pickup:'Phuket Airport',dropoff:'Patong',passengers:2,bags:2}});
 const quote=async()=>({ok:true,kind:'transfer',summary:'Phuket Airport to Patong',notes:[],cars:[{vehicle:'economy_sedan',name:'Economy sedan',seats:2,bags:2,price:900,bookUrl:'https://waydidi.com/?x=1'}]});
 const m=model({router:sales,compose:JSON.stringify({comment:'Hi! 😊 A private car is easier with bags — from THB 900 in an Economy sedan. What is your travel date and hotel?'})});
 const d=await ph.draftForPost('Need a taxi Phuket airport to Patong for 2',{client:m,quote,now:()=>now});
 assert.equal(m.calls.composeInputs[0].waydidiQuote.cars[0].priceThb,900);
 const out=text(d);assert.match(out,/Sales \(wants to hire\)/);assert.match(out,/from THB 900/);assert.match(out,/WhatsApp[: ]+\+66 63 206 4884/);assert.doesNotMatch(out,/—/);
 assert.equal((out.match(/WhatsApp/g)||[]).length,1);
 const none=await ph.draftForPost('Need a taxi Phuket airport to Patong for 2',{client:model({router:sales}),quote:async()=>({ok:false,reason:'No price for that route.',handover:false}),now:()=>now});
 assert.match(text(none),/No Waydidi price in the comment/);
 const inputs=m.calls.composeInputs;assert.equal(inputs.length,1);
});

test('an information post gets no promotional sign-off and no WhatsApp; a social post gets no promotion; the number can be changed',async()=>{
 let infoSystem='';
 const infoModel=model({
  router:routedJson({replyType:'info',topic:'kata-or-karon'}),
  compose:JSON.stringify({comment:'Karon is quieter for families.\n\nMore honest Thailand route tips and local travel notes at Waydidi Travel.'}),
 });
 const spy={create:async(b)=>{if(Array.isArray(b.system))infoSystem=b.system[0].text;return infoModel.create(b);}};
 const info=await ph.draftForPost('Kata or Karon for a family?',{client:spy,now:()=>now});
 assert.match(text(info),/Information only/);
 assert.equal(info.parts[0],'Karon is quieter for families.','promotional signoff stripped and never appended');
 assert.doesNotMatch(info.parts[0],/WhatsApp|Waydidi Travel/);
 assert.match(infoSystem,/Never add a promotional sign-off or brand tagline at the end/);
 const social=await ph.draftForPost('First time in Thailand, anyone around?',{client:model({router:routedJson({replyType:'social',topic:'first-time-hello'})}),now:()=>now});
 assert.doesNotMatch(text(social),/WhatsApp|Waydidi Travel|check out Waydidi|shortcuts like this|local travel notes/);
 await db.prepare("INSERT INTO app_settings(key,value,updated_at) VALUES('post_helper_whatsapp','+66 99 000 0000','x')").run();
 const sales=await ph.draftForPost('Looking for a private driver Bangkok',{client:model({router:routedJson({replyType:'sales',kind:'transport',topic:'bkk-private-driver'})}),now:()=>now});
 assert.match(text(sales),/\+66 99 000 0000/);
 await db.prepare("DELETE FROM app_settings WHERE key='post_helper_whatsapp'").run();
});

test('a sales comment closes with a line for the poster\'s mood, avoids the group\'s recent lines, and the team sees the mood',async()=>{
 const rules=await vite.ssrLoadModule('/lib/post-helper-rules.ts');
 const family=rules.SALES_CLOSINGS.family.map((l)=>l.replace('{n}',rules.DEFAULT_WHATSAPP));
 const recent=family.slice(0,4).map((l)=>'Earlier comment.\n\n'+l);
 const d=await ph.draftForPost('5 days in Bangkok with our two kids, what should we do?',{client:model({router:routedJson({replyType:'adjacent',topic:'bkk-5-days-family',mood:'family'})}),now:()=>now},{recentComments:recent});
 assert.ok(d.parts[0].endsWith(family[4].replace(/'/g,'&#39;'))||d.parts[0].endsWith(family[4]),'the one family line the group has not seen lately');
 assert.match(d.parts[1],/Mood: Family/);
 const info=await ph.draftForPost('Kata or Karon?',{client:model({router:routedJson({replyType:'info',topic:'kata-or-karon-2',mood:'family'})}),now:()=>now});
 assert.doesNotMatch(info.parts[1],/Mood:/,'no mood label without a sales line');
});

test('the owner playbook is given to the writer, and its reference prices are marked as not quotes',async()=>{
 await db.prepare("INSERT INTO app_settings(key,value,updated_at) VALUES('post_helper_notes','PLAYBOOK: help first. Sedan 1,300','x')").run();
 let system='';const m=model();const wrapped={create:async(b)=>{if(String(JSON.stringify(b.system)).includes('Facebook community adviser'))system=JSON.stringify(b.system);return m.create({...b,system:Array.isArray(b.system)?b.system[0].text:b.system});}};
 await ph.draftForPost('Kata or Karon?',{client:wrapped,now:()=>now});
 assert.match(system,/PLAYBOOK: help first/);assert.match(system,/reference prices are NOT quotes/);
 await db.prepare("DELETE FROM app_settings WHERE key='post_helper_notes'").run();
});

test('unreadable model replies stop with an error',async()=>{
 await assert.rejects(()=>ph.draftForPost('hello there friends',{client:model({router:'sorry'}),now:()=>now}),/UNREADABLE/);
 await assert.rejects(()=>ph.draftForPost('hello there friends',{client:model({compose:'nope'}),now:()=>now}),/UNREADABLE/);
});

test('a router reply cut off at the token limit is asked for once more, JSON only',async()=>{
 const cut={stop_reason:'max_tokens',text:'Great question! The Ancient City (Muang Boran) is well worth it. {"language":"en","replyType":"adjacent","kind":"transport","topic":"ancient-ci'};
 let systems=[];const m=model({router:[cut,routedJson({topic:'ancient-city-from-bangkok'})]});
 const wrapped={create:async(b)=>{if(String(b.system).startsWith('You read a post'))systems.push(String(b.system));return m.create(b);}};
 const d=await ph.draftForPost('Worth it po ba Ancient City tour? If yes, how to get there from Bangkok?',{client:wrapped,now:()=>now});
 assert.equal(m.calls.router,2);assert.equal(m.calls.compose,1);assert.ok(d.parts.length>0);
 assert.doesNotMatch(systems[0],/could not be read/);assert.match(systems[1],/JSON object only/);
 const row=await db.prepare("SELECT count FROM post_helper_topics WHERE topic_key='ancient-city-from-bangkok'").first();assert.equal(row.count,1);
 const twice=model({router:[cut,cut]});
 await assert.rejects(()=>ph.draftForPost('Worth it po ba?',{client:twice,now:()=>now}),/UNREADABLE/);assert.equal(twice.calls.router,2,'only one retry');assert.equal(twice.calls.search,0);
});

test('twice-yearly refresh: due entries are searched again and replaced; ones with no good source are paused',async()=>{
 const old='2026-03-01T00:00:00.000Z';
 for(const [id,topic,q] of [['k1','refresh-ok','Question one'],['k2','refresh-none','Question two'],['k3','refresh-fresh','Question three']])
  await db.prepare("INSERT INTO post_helper_knowledge(id,topic_key,question,facts_json,status,time_sensitive,collected_at,refreshed_at) VALUES(?,?,?,?,?,0,?,?)").bind(id,topic,q,'[]','approved',old,id==='k3'?'2026-07-20T00:00:00.000Z':old).run();
 const at=new Date('2026-07-11T05:00:00Z');
 assert.equal(await ph.refreshKnowledgeDue(new Date('2026-07-09T05:00:00Z'),{client:model()},5),0,'not due before 10 July');
 const nothing={create:async()=>({stop_reason:'end_turn',content:[{type:'text',text:'{"facts":[]}'}]})};
 await db.prepare("UPDATE post_helper_knowledge SET status='paused-test' WHERE id='k2'").run();
 await ph.refreshKnowledgeDue(at,{client:model()},5);
 await db.prepare("UPDATE post_helper_knowledge SET status='approved' WHERE id='k2'").run();
 await ph.refreshKnowledgeDue(at,{client:nothing},5);
 const k1=await db.prepare("SELECT refreshed_at,facts_json FROM post_helper_knowledge WHERE id='k1'").first();
 assert.equal(k1.refreshed_at,at.toISOString());assert.ok(JSON.parse(k1.facts_json).length>=1);
 assert.equal((await db.prepare("SELECT status FROM post_helper_knowledge WHERE id='k2'").first()).status,'review');
 assert.equal((await db.prepare("SELECT refreshed_at FROM post_helper_knowledge WHERE id='k3'").first()).refreshed_at,'2026-07-20T00:00:00.000Z','refreshed after 10 July already');
});

test('pasted posts are deleted after 7 days',async()=>{
 await db.prepare("INSERT INTO post_helper_drafts(id,topic_key,text,routed_json,facts_json,mode,created_at) VALUES('old1','t','x','{}','[]','fresh',?)").bind('2026-10-01T00:00:00.000Z').run();
 await ph.purgeOldDrafts(now);
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM post_helper_drafts WHERE id='old1'").first()).n,0);
});

test('each person has a monthly comment limit: counted atomically, per person, per month; a failed draft gives it back', async () => {
 await db.prepare("INSERT INTO app_settings(key,value,updated_at) VALUES('post_helper_user_limit','3','x')").run();
 const t=new Date('2026-10-21T05:00:00Z');
 // Five taps at once for a limit of three: exactly three get through.
 const racing=await Promise.all(Array.from({length:5},()=>ph.claimComment('u1',t)));
 assert.equal(racing.filter((c)=>c.ok).length,3);
 assert.deepEqual(racing.filter((c)=>c.ok).map((c)=>c.used).sort(),[1,2,3]);
 const over=await ph.claimComment('u1',t);assert.deepEqual([over.ok,over.used,over.limit],[false,3,3]);
 // Other people and the next month are not affected.
 assert.equal((await ph.claimComment('u2',t)).ok,true);
 assert.equal((await ph.claimComment('u1',new Date('2026-11-01T01:00:00Z'))).ok,true);
 // A failed draft gives the comment back.
 await ph.releaseComment('u1',t);assert.equal((await ph.claimComment('u1',t)).ok,true);
 await ph.releaseComment('nobody',t); // nothing to give back: no error, no negative count
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM post_helper_usage WHERE telegram_user_id='nobody'").first()).n,0);
 assert.equal(await ph.userLimit(),3);
 await db.prepare("DELETE FROM app_settings WHERE key='post_helper_user_limit'").run();
 assert.equal(await ph.userLimit(),500);
 await db.prepare("INSERT INTO app_settings(key,value,updated_at) VALUES('post_helper_user_limit','not a number','x')").run();assert.equal(await ph.userLimit(),500);
 await db.prepare("DELETE FROM app_settings WHERE key='post_helper_user_limit'").run();
});
test('only the team can save knowledge; any group member can use the other buttons', async () => {
 const m=model();const d=await ph.draftForPost('BKK to Pattaya again and again',{client:m,now:()=>now});
 await db.prepare("DELETE FROM post_helper_knowledge WHERE topic_key='bkk-airport-to-pattaya-options'").run();
 await ph.handlePostCallback('ph_save',d.id,'Guest','q9',undefined,'-100',{id:'77',isTeam:false});
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM post_helper_knowledge WHERE topic_key='bkk-airport-to-pattaya-options'").first()).n,0);
 await ph.handlePostCallback('ph_save',d.id,'Anna','q10',undefined,'-100',{id:'78',isTeam:true});
 assert.equal((await db.prepare("SELECT status FROM post_helper_knowledge WHERE topic_key='bkk-airport-to-pattaya-options'").first()).status,'approved');
});

test('cheaper drafts for Facebook leads: a social post stops after sorting, booking requests skip the search, one search otherwise',async()=>{
 // Social: sorted, then nothing else is paid for.
 let m=model({router:routedJson({replyType:'social',kind:'other',topic:'cheap-social'})});
 let d=await ph.draftForPost('Anyone else on Koh Chang this week?',{client:m,now:()=>now},{leadsOnly:true});
 assert.deepEqual([d.replyType,d.parts.length,m.calls.search,m.calls.compose],['social',0,0,0]);
 // Booking request: written (offer and one question) without a web search; no "check the facts" warning.
 m=model({router:routedJson({replyType:'sales',kind:'transport',topic:'cheap-sales'})});
 d=await ph.draftForPost('Looking for a driver tomorrow',{client:m,now:()=>now},{leadsOnly:true,noSearchForBookings:true,maxSearches:1});
 assert.deepEqual([m.calls.search,m.calls.compose,d.factCount,d.searched],[0,1,0,false]);
 assert.match(text(d),/Booking request: no web search/);assert.doesNotMatch(text(d),/No fact passed/);
 // Information post: still searched, but at most once.
 m=model({router:routedJson({topic:'cheap-info'})});
 d=await ph.draftForPost('Which beach is best in Koh Chang?',{client:m,now:()=>now},{leadsOnly:true,noSearchForBookings:true,maxSearches:1});
 assert.deepEqual([m.calls.search,m.calls.maxUses,d.searched],[1,[1],true]);
 // /c is unchanged: two searches allowed, and a social post still gets a comment.
 m=model({router:routedJson({topic:'cheap-c'})});await ph.draftForPost('Which beach is best?',{client:m,now:()=>now});
 assert.deepEqual(m.calls.maxUses,[2]);
 m=model({router:routedJson({replyType:'social',kind:'other',topic:'cheap-c-social'})});
 d=await ph.draftForPost('Hello everyone',{client:m,now:()=>now});
 assert.equal(m.calls.compose,1);assert.equal(d.parts.length,2);
});

test('an advert (the sorter sees an offer) stops after sorting for Facebook leads; /c still drafts it', async () => {
  let m = model({ router: routedJson({ topic: 'cheap-advert', advert: true }) });
  let d = await ph.draftForPost('Luxury Private Pool Villas for Yearly Rental', { client: m, now: () => now }, { leadsOnly: true, maxSearches: 1, noSearchForBookings: true });
  assert.deepEqual([d.advert, d.parts.length, m.calls.search, m.calls.compose], [true, 0, 0, 0]);
  m = model({ router: routedJson({ topic: 'cheap-advert-c', advert: true }) });
  d = await ph.draftForPost('Luxury Private Pool Villas for Yearly Rental', { client: m, now: () => now });
  assert.equal(m.calls.compose, 1); assert.equal(d.parts.length, 2);
});

test('the sorter post type and place: only a request about Thailand becomes a lead; /c ignores both', async () => {
  for (const [over, want] of [[{ postType: 'news' }, 'news'], [{ postType: 'meme' }, 'meme'], [{ postType: 'giveaway' }, 'giveaway'], [{ inThailand: 'no' }, 'not_thailand']]) {
    const m = model({ router: routedJson({ topic: 'type-' + want, ...over }) });
    const d = await ph.draftForPost('A post', { client: m, now: () => now }, { leadsOnly: true, maxSearches: 1, noSearchForBookings: true });
    assert.deepEqual([d.skipReason, m.calls.search, m.calls.compose], [want, 0, 0], want);
  }
  const m = model({ router: routedJson({ topic: 'type-unclear', inThailand: 'unclear' }) });
  const d = await ph.draftForPost('Best beach?', { client: m, now: () => now }, { leadsOnly: true, maxSearches: 1 });
  assert.equal(d.skipReason, undefined, 'unclear place is kept');
  const c = model({ router: routedJson({ topic: 'type-c', postType: 'news', inThailand: 'no' }) });
  await ph.draftForPost('A post', { client: c, now: () => now });
  assert.equal(c.calls.compose, 1, '/c still drafts');
});

test('"no agents" posts: a booking request is answered as information, with no offer or WhatsApp', async () => {
  const m = model({ router: routedJson({ topic: 'no-agents', replyType: 'sales', kind: 'transport' }) });
  const d = await ph.draftForPost('Need a driver to Pattaya, no agents please', { client: m, now: () => now }, { leadsOnly: true, maxSearches: 1, noSearchForBookings: true, noSalesPitch: true });
  assert.equal(d.replyType, 'info');
  assert.equal(m.calls.search, 1, 'answered with checked facts like any information post');
  assert.match(d.parts[1], /Information only/);
  assert.doesNotMatch(d.parts[0], /WhatsApp|wa\.me/);
});

test('Facebook leads answer for the group\'s place: the sorter sees the group, the writer gets "where", knowledge is kept per area', async () => {
  // Owner's report: "Is anywhere doing anything for remembrance day" in Koh Chang Community was answered with Kanchanaburi.
  const m = model({ router: routedJson({ topic: 'remembrance-day-events', question: 'Remembrance Day events on Koh Chang this year', area: 'Koh Chang', timeSensitive: true }) });
  const d = await ph.draftForPost('Is anywhere doing anything for remembrance day', { client: m, now: () => now }, { leadsOnly: true, maxSearches: 1, noSearchForBookings: true, groupName: 'Koh Chang Community' });
  assert.match(m.calls.routerInputs[0], /^<group>Koh Chang Community<\/group>\n<post>/);
  assert.deepEqual(m.calls.composeInputs[0].where, { group: 'Koh Chang Community', area: 'Koh Chang' });
  const row = await db.prepare('SELECT topic_key FROM post_helper_drafts WHERE id=?').bind(d.id).first();
  assert.equal(row.topic_key, 'koh-chang-remembrance-day-events', 'a Koh Chang answer is never reused for another place');
  // /c has no group: no group line, no "where", topic unchanged.
  const c = model({ router: routedJson({ topic: 'remembrance-day-events-c' }) });
  const dc = await ph.draftForPost('Is anywhere doing anything for remembrance day', { client: c, now: () => now });
  assert.match(c.calls.routerInputs[0], /^<post>/);
  assert.equal('where' in c.calls.composeInputs[0], false);
  assert.equal((await db.prepare('SELECT topic_key FROM post_helper_drafts WHERE id=?').bind(dc.id).first()).topic_key, 'remembrance-day-events-c');
});

test('the writer is told to stay in the area and not to fill a gap with another province', async () => {
  let system = '';
  const m = model({ router: routedJson({ topic: 'area-rule', area: 'Koh Chang' }) });
  const spy = { create: async (body) => { if (!String(body.system).startsWith('You read a post') && !String(body.system).startsWith('You research facts')) system = JSON.stringify(body.system); return m.create(body); } };
  await ph.draftForPost('Any events this weekend?', { client: spy, now: () => now }, { leadsOnly: true, maxSearches: 1, groupName: 'Koh Chang Community' });
  assert.match(system, /answer for that area only/);
  assert.match(system, /Never recommend, describe or send people to events, places or services in another area/);
  assert.match(system, /move the comment toward how Waydidi can help directly/);
  assert.doesNotMatch(system, /not sure what is on there|worth checking/i, 'no hedge about missing local data');
  assert.doesNotMatch(system, /Koh Chang/, 'the group stays out of the cached instructions');
});

test('sorting on arrival: the sorter alone says lead or not; drafting reuses that answer without asking again', async () => {
  let m = model({ router: routedJson({ topic: 'arrive-chat', replyType: 'social', postType: 'chat' }) });
  let s = await ph.sortForLead('Hello everyone', 'Koh Chang Community', { client: m });
  assert.deepEqual([s.skipReason, m.calls.router, m.calls.search, m.calls.compose], ['chat', 1, 0, 0]);
  assert.match(m.calls.routerInputs[0], /<group>Koh Chang Community<\/group>/);
  m = model({ router: routedJson({ topic: 'arrive-lead', area: 'Koh Chang' }) });
  s = await ph.sortForLead('Best beach for kids?', 'Koh Chang Community', { client: m });
  assert.equal(s.skipReason, '');
  const d = await ph.draftForPost('Best beach for kids?', { client: m, now: () => now }, { leadsOnly: true, maxSearches: 1, groupName: 'Koh Chang Community', routed: s.routed });
  assert.equal(m.calls.router, 1, 'not sorted a second time');
  assert.equal(m.calls.compose, 1);
  assert.equal(d.skipReason, undefined);
});

test('the writer is told to avoid AI-sounding hedges, vary its openings, and never suggest asking someone else', async () => {
  let system = '';
  const m = model({ router: routedJson({ topic: 'quality-rule' }) });
  const spy = { create: async (body) => { if (!String(body.system).startsWith('You read a post') && !String(body.system).startsWith('You research facts')) system = JSON.stringify(body.system); return m.create(body); } };
  await ph.draftForPost('Any tips for a day trip?', { client: spy, now: () => now }, { leadsOnly: true, maxSearches: 1 });
  assert.match(system, /I can't confirm/);
  assert.match(system, /I don't have \[place\]-specific data/);
  assert.match(system, /vary your sentence openings/i);
  assert.match(system, /Your best bet is/);
  assert.match(system, /The trade-off is/);
  assert.match(system, /Never suggest the poster ask someone else/);
  assert.match(system, /Agoda, Booking\.com or Google review rating/);
});

test('"adjacent" now covers booking tours/activities online vs locally, and country comparisons are chat, not a request', async () => {
  const m = model({ router: routedJson({ topic: 'quality-router' }) });
  const spy = { create: async (body) => { if (String(body.system).startsWith('You read a post')) { assert.match(body.system, /whether\/where to book tours, activities or day trips/); assert.match(body.system, /Turkey or Thailand resort holidays, which is better/i); assert.match(body.system, /missing person/); } return m.create(body); } };
  await ph.draftForPost('Is it better to book activities on the app or locally for the best price?', { client: spy, now: () => now }, { leadsOnly: true, maxSearches: 1 });
});

test('"what to do" / itinerary requests route as a sales opening (adjacent), not plain info', async () => {
  const m = model({ router: routedJson({ topic: 'itinerary-router' }) });
  const spy = { create: async (body) => { if (String(body.system).startsWith('You read a post')) {
    assert.match(body.system, /the poster is asking what to do, for suggestions or for an itinerary/);
    assert.match(body.system, /sales opening even though they are not literally asking to hire/);
    assert.match(body.system, /not a broader "what should we do" or itinerary request, which is "adjacent" instead/);
  } return m.create(body); } };
  await ph.draftForPost('Traveling with my boys (17 and 8) I would need suggestion of what to do, we will spend 9 days in Phuket (Kata) from Nov 7 to Nov 16. Any suggestions of what to do? And where is the best place to book.', { client: spy, now: () => now }, { leadsOnly: true, maxSearches: 1 });
});

test('the owner\'s itinerary example is drafted as adjacent (an offer, not just information)', async () => {
  const m = model({ router: routedJson({ topic: 'itinerary-draft', replyType: 'adjacent', kind: 'travel', area: 'Phuket' }) });
  const d = await ph.draftForPost('We will spend 9 days in Phuket (Kata) with my boys 17 and 8, any suggestions of what to do and where to book?', { client: m, now: () => now }, { leadsOnly: true, maxSearches: 1 });
  assert.equal(d.replyType, 'adjacent');
  assert.match(d.parts[1], /Transport opportunity/);
});

test('for a broader trip (not a point-to-point transfer), the writer offers to help plan and arrange it, not a fixed line', async () => {
  let system = '';
  const m = model({ router: routedJson({ topic: 'trip-offer-rule' }) });
  const spy = { create: async (body) => { if (!String(body.system).startsWith('You read a post') && !String(body.system).startsWith('You research facts')) system = JSON.stringify(body.system); return m.create(body); } };
  await ph.draftForPost('9 days in Phuket with my boys, any suggestions of what to do?', { client: spy, now: () => now }, { leadsOnly: true, maxSearches: 1 });
  assert.match(system, /Waydidi Travel can help plan and arrange it for them, not only drive them/);
  assert.match(system, /never the same fixed sentence twice/);
  assert.match(system, /this is not one fixed line to reuse, write it the way a different staff member would each time/);
  // The transfer-specific wording (door to door, luggage) is still there for a plain point-to-point ask.
  assert.match(system, /door to door, luggage, several stops, comfort/);
});

test('COMPOSE enforces Playbook v2.0 Fun Local Travel Expert x Straight Line Persuasion voice and bans AI cliches', async () => {
  let system = '';
  const m = model({ router: routedJson({ topic: 'v2-voice-rule', replyType: 'adjacent', kind: 'transport' }) });
  const spy = { create: async (body) => { if (!String(body.system).startsWith('You read a post') && !String(body.system).startsWith('You research facts')) system = JSON.stringify(body.system); return m.create(body); } };
  await ph.draftForPost('Two weeks in Phuket in January with a mate, nightlife plus beaches?', { client: spy, now: () => now }, { leadsOnly: true, maxSearches: 1 });
  assert.match(system, /Fun Local Travel Expert/);
  assert.match(system, /Straight Line Persuasion/);
  assert.match(system, /future-pacing/);
  assert.match(system, /pain-vs-pleasure/);
  assert.match(system, /exact leg-mapping/);
  assert.match(system, /Welcome to Thailand!/);
  assert.match(system, /hidden gems/);
  assert.match(system, /buckle up/);
  assert.match(system, /vibrant/);
  assert.match(system, /unforgettable/);
  assert.match(system, /delve into/);
  assert.doesNotMatch(system, /—/);
});

test('ROUTER prompt defines kind rules for non-travel topics (including drumming/music lessons) and forbids classifying them as sales/adjacent', async () => {
  let routerSystem = '';
  const m = model({ router: routedJson({ topic: 'router-kind-check', kind: 'travel' }) });
  const spy = { create: async (body) => { if (String(body.system).startsWith('You read a post')) routerSystem = String(body.system); return m.create(body); } };
  await ph.draftForPost('Best Thai cooking class in Chiang Mai?', { client: spy, now: () => now }, { leadsOnly: true, maxSearches: 1 });
  assert.match(routerSystem, /"kind":/);
  assert.match(routerSystem, /drumming, music, instrument, or academic classes or teachers/i);
  assert.match(routerSystem, /weekly lessons/i);
  assert.match(routerSystem, /Thai cooking classes, Muay Thai, diving/i);
  assert.match(routerSystem, /Non-travel posts MUST have kind "other"/);
  assert.match(routerSystem, /MUST NOT be classified as "sales" or "adjacent"/);
  assert.match(routerSystem, /personal travel diaries, family adventure updates, round-the-world\/nomad journals, trip recaps, photo dumps/i);
  assert.match(routerSystem, /bucket list/i);
  assert.match(routerSystem, /MUST be classified as postType "chat" and replyType "social"/);
});

test('non-travel posts (kind "other") skip with skipReason "not_travel" and 0 search/compose in leadsOnly, sortForLead, and /c modes', async () => {
  const drummingPost = 'Hello everyone! Looking for any drumming classes or drumming teacher here on the island, for 1-2 weekly lessons. Thank you';
  const nonTravelRouted = routedJson({ topic: 'island-drumming-lessons', question: 'Drumming classes or teacher on the island', replyType: 'info', kind: 'other', postType: 'request', inThailand: 'yes' });

  // 1. sortForLead (arrival sorter)
  let m = model({ router: nonTravelRouted });
  const sorted = await ph.sortForLead(drummingPost, 'Koh Phangan Community', { client: m });
  assert.deepEqual([sorted.skipReason, m.calls.router, m.calls.search, m.calls.compose], ['not_travel', 1, 0, 0]);

  // 2. draftForPost in leadsOnly mode
  m = model({ router: nonTravelRouted });
  const leadDraft = await ph.draftForPost(drummingPost, { client: m, now: () => now }, { leadsOnly: true, maxSearches: 1, noSearchForBookings: true });
  assert.deepEqual([leadDraft.skipReason, leadDraft.parts.length, leadDraft.searched, m.calls.search, m.calls.compose], ['not_travel', 0, false, 0, 0]);

  // 3. draftForPost in manual /c mode (!leadsOnly)
  m = model({ router: nonTravelRouted });
  const cDraft = await ph.draftForPost(drummingPost, { client: m, now: () => now });
  assert.deepEqual([cDraft.skipReason, cDraft.parts.length, cDraft.searched, m.calls.search, m.calls.compose], ['not_travel', 0, false, 0, 0]);

  // 4. Tourist activity classes & transport asks still draft normally.
  m = model({ router: routedJson({ topic: 'thai-cooking-class', replyType: 'adjacent', kind: 'transport' }) });
  const cooking = await ph.draftForPost('Best Thai cooking class in Chiang Mai?', { client: m, now: () => now }, { leadsOnly: true, maxSearches: 1 });
  assert.equal(cooking.skipReason, undefined);
  assert.equal(m.calls.compose, 1);

  // 5. handlePostCommand (/c) skips non-travel posts cleanly, releases monthly quota, and sends skip notice.
  const origFetch = globalThis.fetch;
  const origBotToken = globalThis.__phTest.env.TELEGRAM_BOT_TOKEN;
  const sentMessages = [];
  globalThis.__phTest.env.TELEGRAM_BOT_TOKEN = 'test-bot-token';
  globalThis.fetch = async (url, init) => {
    const method = String(url).split('/').pop();
    if (method === 'sendMessage') sentMessages.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), { headers: { 'content-type': 'application/json' } });
  };
  try {
    m = model({ router: nonTravelRouted });
    await ph.handlePostCommand(`/c ${drummingPost}`, 99, null, '-200', { id: 'skip-quota-user' }, { client: m, now: () => now });
    assert.deepEqual([m.calls.router, m.calls.search, m.calls.compose], [1, 0, 0]);
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].text, '⏭ Skipped: this post is not related to travel, so no comment was drafted.');
    const usageRow = await db.prepare("SELECT count FROM post_helper_usage WHERE telegram_user_id='skip-quota-user'").first();
    assert.equal(usageRow.count, 0, 'monthly quota released after non-travel skip');
  } finally {
    globalThis.fetch = origFetch;
    if (origBotToken === undefined) delete globalThis.__phTest.env.TELEGRAM_BOT_TOKEN;
    else globalThis.__phTest.env.TELEGRAM_BOT_TOKEN = origBotToken;
  }
});

test('COMPOSE passes dynamic archetype, wordBudget, and mood riskReversal in user JSON while keeping system cacheable', async () => {
  let systemText = '';
  const m = model({
    router: routedJson({ replyType: 'sales', kind: 'transport', topic: 'late-dmk-hua-hin', mood: 'stressed', route: { pickup: 'DMK', dropoff: 'Hua Hin', passengers: 4, bags: 4 } }),
    compose: JSON.stringify({ comment: 'At 11:45pm with two tired toddlers, the highway to Hua Hin is empty and takes about 3 hours. Our private van tracks your flight and waits 120 mins free. When do you land?' }),
  });
  const spy = {
    create: async (body) => {
      if (Array.isArray(body.system)) systemText = body.system[0].text;
      return m.create(body);
    },
  };
  const d = await ph.draftForPost(
    'Landing at DMK at 11:45pm with two tired toddlers, heading to Hua Hin',
    { client: spy, now: () => now },
    { leadsOnly: true, noSearchForBookings: true, recentArchetypes: ['quick_punch'] },
  );
  assert.equal(d.archetype, 'empathetic_relief');
  assert.equal(m.calls.composeInputs[0].archetype, 'empathetic_relief');
  assert.deepEqual([m.calls.composeInputs[0].wordBudget.min, m.calls.composeInputs[0].wordBudget.max], [60, 95]);
  assert.match(m.calls.composeInputs[0].riskReversal, /120 mins free/);
  // System prompt enforces 85/15 autonomy framing and forbids double CTAs, with zero em dashes.
  assert.match(systemText, /85% specific local value and 15% effortless offer/);
  assert.match(systemText, /Autonomy-Supportive Framing/);
  assert.match(systemText, /DO NOT end with a qualifying question/);
  assert.doesNotMatch(systemText, /—/);
  // Two-Voice Seam: trailing "When do you land?" stripped before single WhatsApp closing.
  assert.doesNotMatch(d.parts[0], /When do you land\?/);
  assert.match(d.parts[1], /Style: Empathetic Relief/);
  assert.ok(d.wordCount > 10);
});

test('priceBoard fallback supplies live D1 fare when defaultQuote fails or router route is null; price guard blocks invented and per-person split THB', async () => {
  const routedNoRoute = routedJson({ replyType: 'sales', kind: 'transport', topic: 'bkk-pattaya-board', mood: 'price', route: null });
  const priceBoard = async () => ({
    ok: true,
    kind: 'transfer',
    summary: 'Suvarnabhumi Airport (BKK) → Pattaya, 4 passengers, 4 bags',
    cars: [{ vehicle: 'comfort_suv', name: 'SUV', seats: 4, bags: 4, price: 2100, bookUrl: 'https://waydidi.com/?x=1' }],
    notes: [],
  });

  // 1. Price board fallback works even when router returned route: null; waydidiQuote omits perPersonApproxThb and COMPOSE bans per-person splits.
  let composeSystem = '';
  const mOk = model({
    router: routedNoRoute,
    compose: JSON.stringify({ comment: 'Four adults with four big suitcases need an SUV. Our fixed private transfer starts from THB 2,100 per car, tolls included.' }),
  });
  const spyOk = {
    create: async (body) => {
      if (Array.isArray(body.system)) composeSystem = body.system[0].text;
      return mOk.create(body);
    },
  };
  const okDraft = await ph.draftForPost(
    'How much for a taxi from BKK to Pattaya for 4 adults with 4 suitcases?',
    { client: spyOk, priceBoard, now: () => now },
    { leadsOnly: true, noSearchForBookings: true },
  );
  assert.deepEqual(mOk.calls.composeInputs[0].waydidiQuote.cars[0], { car: 'SUV', seats: 4, priceThb: 2100 });
  assert.equal('perPersonApproxThb' in mOk.calls.composeInputs[0].waydidiQuote.cars[0], false);
  assert.match(composeSystem, /NEVER divide the fare or show a split cost per person/);
  assert.doesNotMatch(composeSystem, /per-person approximate split/i);
  assert.doesNotMatch(composeSystem, /—/);
  assert.equal(okDraft.hasPrice, true);
  assert.equal(okDraft.priceGuardTriggered, false);
  assert.deepEqual(okDraft.unverifiedPrices, []);

  // 2. Divided per-person THB figure triggers priceGuardTriggered and is stripped even when a live per-car quote is present.
  const mSplit = model({
    router: routedNoRoute,
    compose: JSON.stringify({ comment: 'Four adults with four big suitcases need an SUV. That works out to around THB 525 per person for four people. Roads take about 2 hours.' }),
  });
  const splitDraft = await ph.draftForPost(
    'How much for a taxi from BKK to Pattaya for 4 adults with 4 suitcases?',
    { client: mSplit, priceBoard, now: () => now },
    { leadsOnly: true, noSearchForBookings: true },
  );
  assert.equal(splitDraft.priceGuardTriggered, true);
  assert.deepEqual(splitDraft.unverifiedPrices, [525]);
  assert.equal(splitDraft.hasPrice, false);
  assert.doesNotMatch(splitDraft.parts[0], /525|per person/i);
  assert.match(splitDraft.parts[0], /Four adults with four big suitcases need an SUV\./);
  assert.match(splitDraft.parts[0], /Roads take about 2 hours\./);
  assert.match(splitDraft.parts[1], /Price guard:/);

  // 3. Hallucination Price Guard catches and strips unverified THB figure and flags draft not-ready.
  const mBad = model({
    router: routedNoRoute,
    compose: JSON.stringify({ comment: 'Roads take about 2 hours. Our private sedan costs THB 1,299 all-in.' }),
  });
  const badDraft = await ph.draftForPost(
    'How much for a taxi from BKK to Pattaya?',
    { client: mBad, priceBoard: async () => ({ ok: false, reason: 'No published D1 price.', handover: true }), now: () => now },
    { leadsOnly: true, noSearchForBookings: true },
  );
  assert.equal(badDraft.priceGuardTriggered, true);
  assert.deepEqual(badDraft.unverifiedPrices, [1299]);
  assert.equal(badDraft.hasPrice, false);
  assert.doesNotMatch(badDraft.parts[0], /1,299|1299/);
  assert.match(badDraft.parts[0], /Roads take about 2 hours\./);
  assert.match(badDraft.parts[1], /Price guard:/);
});

test('Phase 2: COMPOSE receives psychologyTheory JSON, header shows Theory badge, and ph_angle rerolls with 0 web searches', async () => {
  let systemText = '';
  const m = model({
    router: routedJson({ replyType: 'sales', kind: 'transport', topic: 'bkk-huahin-angle', mood: 'stressed', route: { pickup: 'BKK', dropoff: 'Hua Hin', passengers: 3, bags: 3 } }),
    compose: JSON.stringify({ comment: 'Skipping airport taxi queues after a late flight makes the 3-hour drive to Hua Hin painless.' }),
  });
  const spy = {
    create: async (body) => {
      if (Array.isArray(body.system)) systemText = body.system[0].text;
      return m.create(body);
    },
  };

  // Initial draft (1 web search because noSearchForBookings is false in /c mode).
  const first = await ph.draftForPost('Landing late at BKK with 3 people heading to Hua Hin', { client: spy, now: () => now });
  assert.equal(m.calls.search, 1);
  assert.ok(first.psychologyTheory);
  assert.equal(first.psychologyTheory, 'loss_aversion');
  assert.equal(m.calls.composeInputs[0].psychologyTheory.key, 'loss_aversion');
  assert.equal(m.calls.composeInputs[0].psychologyTheory.label, 'Loss Aversion & Certainty');
  assert.match(systemText, /psychologyTheory/);
  assert.doesNotMatch(systemText, /—/);
  assert.match(first.parts[1], /Style: Empathetic Relief · Theory: Loss Aversion · Mood: Stressed/);
  assert.ok(first.keyboard.flat().some((b) => b.callback_data === `ph_angle:${first.id}` && b.text === '🎲 Try another angle'));

  // Persisted draft row stores archetype, psychology_theory, tried_theories_json.
  const stored = await db.prepare('SELECT archetype, psychology_theory, tried_theories_json FROM post_helper_drafts WHERE id=?').bind(first.id).first();
  assert.equal(stored.archetype, 'empathetic_relief');
  assert.equal(stored.psychology_theory, 'loss_aversion');
  assert.deepEqual(JSON.parse(stored.tried_theories_json), ['loss_aversion']);

  // One-tap ph_angle reroll: 0 web searches, 0 router calls, picks a different theory, updates tried_theories_json.
  const origFetch = globalThis.fetch;
  const origBotToken = globalThis.__phTest.env.TELEGRAM_BOT_TOKEN;
  const tgOut = [];
  globalThis.__phTest.env.TELEGRAM_BOT_TOKEN = 'test-bot-token';
  globalThis.fetch = async (url, init) => {
    const method = String(url).split('/').pop();
    tgOut.push({ method, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 77 } }), { headers: { 'content-type': 'application/json' } });
  };
  try {
    const searchesBefore = m.calls.search;
    const routersBefore = m.calls.router;
    await ph.handlePostCallback('ph_angle', first.id, 'Anna', 'q-angle-1', 55, '-200', { id: 'angle-u1', isTeam: true }, now, { client: spy, now: () => now });
    assert.equal(m.calls.search, searchesBefore, 'ph_angle performs zero web searches');
    assert.equal(m.calls.router, routersBefore, 'ph_angle reuses stored routed_json');
    assert.equal(m.calls.compose, 2);
    const secondTheory = m.calls.composeInputs[1].psychologyTheory.key;
    assert.notEqual(secondTheory, 'loss_aversion', 'reroll picks a fresh psychology theory');
    const sentMsgs = tgOut.filter((c) => c.method === 'sendMessage');
    assert.equal(sentMsgs.length, 2);
    assert.match(sentMsgs[1].body.text, /Theory: /);
    const nextAngleBtn = sentMsgs[1].body.reply_markup.inline_keyboard.flat().find((b) => b.callback_data?.startsWith('ph_angle:'));
    assert.ok(nextAngleBtn);
    const newDraftId = nextAngleBtn.callback_data.split(':')[1];
    const newStored = await db.prepare('SELECT psychology_theory, tried_theories_json FROM post_helper_drafts WHERE id=?').bind(newDraftId).first();
    assert.equal(newStored.psychology_theory, secondTheory);
    assert.deepEqual(JSON.parse(newStored.tried_theories_json), ['loss_aversion', secondTheory]);
  } finally {
    globalThis.fetch = origFetch;
    if (origBotToken === undefined) delete globalThis.__phTest.env.TELEGRAM_BOT_TOKEN;
    else globalThis.__phTest.env.TELEGRAM_BOT_TOKEN = origBotToken;
  }
});

test('COMPOSE retries once on unreadable reply (preserving cached system block) and fails with UNREADABLE after 2 bad replies', async () => {
  // 1. Attempt 1 unreadable, Attempt 2 valid JSON -> succeeds with calls.compose === 2 and no extra router/search calls.
  const systems = [];
  const mOk = model({
    router: routedJson({ replyType: 'info', kind: 'travel', topic: 'compose-retry-ok' }),
    compose: [
      { stop_reason: 'max_tokens', text: '{"comment":"Cut off before closing' },
      JSON.stringify({ comment: 'Take the Airport Rail Link for solo light travel.' }),
    ],
  });
  const spy = {
    create: async (body) => {
      if (Array.isArray(body.system)) systems.push(body.system);
      return mOk.create(body);
    },
  };
  const d = await ph.draftForPost('Best way from BKK to city?', { client: spy, now: () => now });
  assert.equal(mOk.calls.router, 1);
  assert.equal(mOk.calls.search, 1);
  assert.equal(mOk.calls.compose, 2);
  assert.match(d.parts[0], /Take the Airport Rail Link/);
  assert.equal(systems.length, 2);
  assert.equal(systems[0].length, 1);
  assert.deepEqual(systems[0][0].cache_control, { type: 'ephemeral' });
  assert.equal(systems[1].length, 2);
  assert.equal(systems[1][0].text, systems[0][0].text, 'cached base system block stays identical on retry');
  assert.deepEqual(systems[1][0].cache_control, { type: 'ephemeral' });
  assert.match(systems[1][1].text, /could not be read as valid JSON/);

  // 2. Both attempts unreadable -> rejects with UNREADABLE after exactly 2 compose calls.
  const mFail = model({
    router: routedJson({ replyType: 'info', kind: 'travel', topic: 'compose-retry-fail' }),
    compose: ['nope', 'still nope'],
  });
  await assert.rejects(() => ph.draftForPost('Best way from BKK to city?', { client: mFail, now: () => now }), /UNREADABLE/);
  assert.equal(mFail.calls.router, 1);
  assert.equal(mFail.calls.search, 1);
  assert.equal(mFail.calls.compose, 2);
});

test('travelthailandgroup private transfer drafts include https://waydidi.com paired with WhatsApp; omitted for noSalesPitch, itinerary-only, other groups, and manual /c', async () => {
  const transferRouted = routedJson({
    replyType: 'sales',
    kind: 'transport',
    topic: 'bkk-to-pattaya-transfer-cta',
    question: 'Private transfer from BKK airport to Pattaya',
    mood: 'price',
    route: { pickup: 'BKK', dropoff: 'Pattaya', passengers: 3, bags: 3 },
  });
  let composeSystem = '';
  const m = model({
    router: transferRouted,
    compose: JSON.stringify({ comment: 'A private car takes about 2 hours door to door with tolls included.' }),
  });
  const spy = {
    create: async (body) => {
      if (Array.isArray(body.system)) composeSystem = body.system[0].text;
      return m.create(body);
    },
  };

  // 1. travelthailandgroup transfer lead -> gets both https://waydidi.com and WhatsApp, and COMPOSE stays static/cacheable.
  const dGroup = await ph.draftForPost(
    'Looking for a private transfer from BKK airport to Pattaya for 3 people',
    { client: spy, now: () => now },
    { leadsOnly: true, noSearchForBookings: true, groupKey: 'TravelThailandGroup', groupName: 'Travel Thailand' },
  );
  assert.match(dGroup.parts[0], /https:\/\/waydidi\.com/);
  assert.match(dGroup.parts[0], /WhatsApp \+66 63 206 4884/);
  assert.doesNotMatch(composeSystem, /travelthailandgroup|https:\/\/waydidi\.com/i, 'COMPOSE stays static and cacheable');

  // 2. noSalesPitch: true -> omits both WhatsApp and https://waydidi.com.
  const dNoPitch = await ph.draftForPost(
    'Need a private transfer from BKK to Pattaya, no agents please',
    { client: model({ router: transferRouted, compose: JSON.stringify({ comment: 'The expressway takes about 2 hours.' }) }), now: () => now },
    { leadsOnly: true, noSearchForBookings: true, noSalesPitch: true, groupKey: 'travelthailandgroup', groupName: 'Travel Thailand' },
  );
  assert.doesNotMatch(dNoPitch.parts[0], /waydidi\.com|WhatsApp/i);

  // 3. Pure itinerary / sightseeing ask in travelthailandgroup -> WhatsApp closing without https://waydidi.com.
  const dItin = await ph.draftForPost(
    'We have 5 days in Phuket with kids, what should we do?',
    { client: model({ router: routedJson({ replyType: 'adjacent', kind: 'transport', topic: 'phuket-5-day-itin-cta', question: '5 day Phuket itinerary with kids', mood: 'family', route: null }), compose: JSON.stringify({ comment: 'Day 1: Kata Beach and Old Town.' }) }), now: () => now },
    { leadsOnly: true, noSearchForBookings: true, groupKey: 'travelthailandgroup', groupName: 'Travel Thailand' },
  );
  assert.match(dItin.parts[0], /WhatsApp \+66 63 206 4884/);
  assert.doesNotMatch(dItin.parts[0], /waydidi\.com/i);

  // 4. Other Facebook group -> WhatsApp closing without https://waydidi.com.
  const dOther = await ph.draftForPost(
    'Looking for a private transfer from BKK airport to Pattaya',
    { client: model({ router: transferRouted, compose: JSON.stringify({ comment: 'A private car takes about 2 hours door to door.' }) }), now: () => now },
    { leadsOnly: true, noSearchForBookings: true, groupKey: 'kohchangcommunity', groupName: 'Koh Chang Community' },
  );
  assert.match(dOther.parts[0], /WhatsApp \+66 63 206 4884/);
  assert.doesNotMatch(dOther.parts[0], /waydidi\.com/i);

  // 5. Manual /c (no groupKey) -> WhatsApp closing without https://waydidi.com.
  const dManual = await ph.draftForPost(
    'Looking for a private transfer from BKK airport to Pattaya',
    { client: model({ router: transferRouted, compose: JSON.stringify({ comment: 'A private car takes about 2 hours door to door.' }) }), now: () => now },
  );
  assert.match(dManual.parts[0], /WhatsApp \+66 63 206 4884/);
  assert.doesNotMatch(dManual.parts[0], /waydidi\.com/i);
});

test('Hybrid model routing: router uses Haiku 5.5, research & compose use Sonnet 5.5, env overrides validate safely', async () => {
  const seenModels = { router: [], search: [], compose: [] };
  const base = model({ router: routedJson({ topic: 'hybrid-models-check', replyType: 'info' }) });
  const spy = {
    create: async (body) => {
      const sys = Array.isArray(body.system) ? body.system[0].text : String(body.system);
      if (sys.startsWith('You read a post')) seenModels.router.push(body.model);
      else if (sys.startsWith('You research facts')) seenModels.search.push(body.model);
      else seenModels.compose.push(body.model);
      return base.create(body);
    },
  };
  await ph.sortForLead('Which pier for Koh Chang ferry?', 'Koh Chang', { client: spy });
  await ph.draftForPost('Which pier for Koh Chang ferry?', { client: spy, now: () => now });
  assert.deepEqual(seenModels.router, ['claude-haiku-5-5', 'claude-haiku-5-5']);
  assert.deepEqual(seenModels.search, ['claude-sonnet-5-5']);
  assert.deepEqual(seenModels.compose, ['claude-sonnet-5-5']);

  // Valid env-var overrides take effect; malformed values fall back safely.
  globalThis.__phTest.env.POST_HELPER_ROUTER_MODEL = 'claude-haiku-4-5';
  globalThis.__phTest.env.POST_HELPER_WRITER_MODEL = 'claude-opus-5-5';
  try {
    assert.equal(ph.routerModel(), 'claude-haiku-4-5');
    assert.equal(ph.writerModel(), 'claude-opus-5-5');
    const seenOver = [];
    await ph.draftForPost('Best ferry pier?', {
      client: { create: async (body) => { seenOver.push(body.model); return base.create(body); } },
      now: () => now,
    });
    assert.deepEqual(seenOver, ['claude-haiku-4-5', 'claude-opus-5-5', 'claude-opus-5-5']);

    globalThis.__phTest.env.POST_HELPER_ROUTER_MODEL = 'INVALID MODEL!!';
    globalThis.__phTest.env.POST_HELPER_WRITER_MODEL = '../bad';
    assert.equal(ph.routerModel(), 'claude-haiku-5-5');
    assert.equal(ph.writerModel(), 'claude-sonnet-5-5');
  } finally {
    delete globalThis.__phTest.env.POST_HELPER_ROUTER_MODEL;
    delete globalThis.__phTest.env.POST_HELPER_WRITER_MODEL;
  }
});

test('time-sensitive sales posts trigger web search even with noSearchForBookings, and COMPOSE gets Thailand today in user JSON with static cacheable system prompt', async () => {
  const systems = [];
  const m = model({
    router: routedJson({
      replyType: 'sales',
      kind: 'transport',
      topic: 'koh-chang-ferry-transfer',
      question: 'Koh Chang ferry schedule and pier status',
      timeSensitive: true,
    }),
  });
  const spy = {
    create: async (body) => {
      if (Array.isArray(body.system)) systems.push(body.system[0]);
      return m.create(body);
    },
  };
  // 2026-10-21T18:30:00Z is 2026-10-22 01:30 in Thailand (UTC+7).
  const lateUtc = new Date('2026-10-21T18:30:00Z');
  const d = await ph.draftForPost(
    'Need a private van from BKK to Koh Chang ferry tomorrow, what is the last ferry?',
    { client: spy, now: () => lateUtc },
    { leadsOnly: true, noSearchForBookings: true, maxSearches: 2 },
  );
  assert.equal(m.calls.search, 1, 'timeSensitive sales post must search the web');
  assert.deepEqual(m.calls.maxUses, [2]);
  assert.equal(d.searched, true);
  assert.equal(d.timeSensitive, true);
  assert.equal(m.calls.composeInputs[0].today, '2026-10-22', 'COMPOSE user JSON carries Thailand YYYY-MM-DD');
  assert.doesNotMatch(systems[0].text, /2026-10-22/, 'COMPOSE system prompt stays static for prompt caching');
  assert.deepEqual(systems[0].cache_control, { type: 'ephemeral' });
  assert.match(systems[0].text, /Treat "today" in the user JSON as today's date in Thailand/);
  assert.match(systems[0].text, /never recall specific current fees, ferry or pier schedules, visa or TDAC rules/i);
  assert.doesNotMatch(systems[0].text, /—/);

  // Non-time-sensitive sales post still skips web search cleanly.
  const mPlain = model({
    router: routedJson({ replyType: 'sales', kind: 'transport', topic: 'plain-bkk-pattaya', timeSensitive: false }),
  });
  const dPlain = await ph.draftForPost(
    'Looking for a private driver from Bangkok to Pattaya next month',
    { client: mPlain, now: () => lateUtc },
    { leadsOnly: true, noSearchForBookings: true, maxSearches: 2 },
  );
  assert.equal(mPlain.calls.search, 0);
  assert.equal(dPlain.searched, false);
  assert.equal(dPlain.timeSensitive, false);
});

test('stale time-sensitive saved knowledge (> 30d) is bypassed for a fresh search and picked up by refreshKnowledgeDue', async () => {
  const staleAt = '2026-09-01T00:00:00.000Z'; // 50 days before 2026-10-21 (> 30d)
  const freshAt = '2026-10-05T00:00:00.000Z'; // 16 days before 2026-10-21 (<= 30d)
  await db.prepare(
    "INSERT OR REPLACE INTO post_helper_knowledge(id,topic_key,question,facts_json,status,time_sensitive,collected_at,refreshed_at) VALUES('ts-stale','ts-ferry-topic','Koh Chang ferry times','[{\"claim\":\"Old 2025 ferry time\",\"category\":\"schedule\",\"sources\":[],\"label\":\"official\",\"risky\":true}]','approved',1,?,?),('ts-fresh','ts-fresh-topic','Visa rule','[{\"claim\":\"Recent rule\",\"category\":\"visa\",\"sources\":[],\"label\":\"official\",\"risky\":true}]','approved',1,?,?)",
  ).bind(staleAt, staleAt, freshAt, freshAt).run();

  // 1. Stale (> 30d) time-sensitive saved knowledge is bypassed -> fresh search runs.
  const m1 = model({ router: routedJson({ topic: 'ts-ferry-topic', timeSensitive: true }) });
  const d1 = await ph.draftForPost('Koh Chang ferry times?', { client: m1, now: () => now });
  assert.equal(m1.calls.search, 1, 'stale time-sensitive saved knowledge must not be reused');
  assert.equal(d1.searched, true);
  assert.equal(d1.stale, false);

  // 2. Fresh (<= 30d) time-sensitive saved knowledge is still reused without searching.
  const m2 = model({ router: routedJson({ topic: 'ts-fresh-topic', timeSensitive: true }) });
  const d2 = await ph.draftForPost('Visa rule?', { client: m2, now: () => now });
  assert.equal(m2.calls.search, 0, 'recent time-sensitive saved knowledge is reused');
  assert.equal(d2.searched, false);

  // 3. refreshKnowledgeDue refreshes the >30d time-sensitive entry even though 10 July already passed, leaving the 16d entry untouched.
  const mRef = model();
  const refreshedCount = await ph.refreshKnowledgeDue(now, { client: mRef }, 5);
  assert.equal(refreshedCount, 1);
  const staleRow = await db.prepare("SELECT refreshed_at, collected_at FROM post_helper_knowledge WHERE id='ts-stale'").first();
  const freshRow = await db.prepare("SELECT refreshed_at FROM post_helper_knowledge WHERE id='ts-fresh'").first();
  assert.equal(staleRow.refreshed_at, now.toISOString());
  assert.equal(staleRow.collected_at, now.toISOString());
  assert.equal(freshRow.refreshed_at, freshAt);
});

test('COMPOSE bans Markdown formatting (no literal "bold" cue) and draftForPost deterministically strips Markdown from model output', async () => {
  const systems = [];
  const mdComment = '**Head into Phuket Town for your wait, not the airport.** The Sino-Portuguese streets are much nicer than waiting at HKT.\n\n* Grab coffee on *Thalang Road*\n* Store bags in the trunk';
  const m = model({
    router: routedJson({ replyType: 'info', topic: 'phuket-layover-markdown-check' }),
    compose: JSON.stringify({ comment: mdComment }),
  });
  const spy = {
    create: async (body) => {
      if (Array.isArray(body.system)) systems.push(body.system[0]);
      return m.create(body);
    },
  };
  const d = await ph.draftForPost('5-hour wait before my flight out of Phuket, where should I go?', { client: spy, now: () => now });
  assert.match(systems[0].text, /clear, direct, confident local verdict/);
  assert.doesNotMatch(systems[0].text, /bold, confident local verdict/);
  assert.match(systems[0].text, /Write plain text only for Facebook comments: never use Markdown formatting/);
  assert.deepEqual(systems[0].cache_control, { type: 'ephemeral' });
  assert.doesNotMatch(systems[0].text, /—/);
  assert.doesNotMatch(d.parts[0], /\*\*|\*Thalang/);
  assert.match(d.parts[0], /^Head into Phuket Town for your wait, not the airport\./);
  assert.match(d.parts[0], /- Grab coffee on Thalang Road\n- Store bags in the trunk/);
});
