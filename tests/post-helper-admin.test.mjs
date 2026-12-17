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
globalThis.__pwTest={env:{DB:db,ANTHROPIC_API_KEY:'test-key'}};
const vite=await createServer({root,configFile:false,appType:'custom',resolve:{alias:{'@':root}},plugins:[{name:'pw-env',enforce:'pre',resolveId(id){if(id==='cloudflare:workers')return '\0pw-env';if(id==='@/lib/admin'||id.endsWith('/lib/admin'))return '\0pw-admin';if(id==='@/lib/cee/quotes'||id.endsWith('/lib/cee/quotes'))return '\0pw-quotes';},load(id){if(id==='\0pw-env')return 'export const env=globalThis.__pwTest.env';if(id==='\0pw-admin')return 'export async function getWaydidiAdmin(){return globalThis.__pwTest.user}';if(id==='\0pw-quotes')return 'export async function quoteTransfer(){return {ok:false,reason:"x",handover:false}}';}}],server:{middlewareMode:true}});
globalThis.__pwTest.user={email:'owner@example.invalid',displayName:'Owner',role:'owner'};
after(async()=>{await vite.close();await mf.dispose();delete globalThis.__pwTest;});
const route=await vite.ssrLoadModule('/app/api/admin/post-helper/route.ts');
const post=(body,origin='https://example.invalid')=>new Request('https://example.invalid/api/admin/post-helper',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)});
const good={action:'save',notes:'PLAYBOOK\r\nHelp first.',whatsapp:'+66 63 206 4884',userLimit:250,blocked:['https://www.Facebook.com/groups','reddit.com','reddit.com']};

test('only the owner can read or change the playbook; other roles and other sites are refused',async()=>{
 for(const role of ['support','operations','finance']){globalThis.__pwTest.user={email:'x',displayName:'X',role};
  assert.equal((await route.GET()).status,403);assert.equal((await route.POST(post(good))).status,403);}
 globalThis.__pwTest.user=null;assert.equal((await route.GET()).status,403);
 globalThis.__pwTest.user={email:'owner@example.invalid',displayName:'Owner',role:'owner'};
 assert.equal((await route.POST(post(good,'https://evil.example'))).status,403);
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM app_settings WHERE key='post_helper_notes'").first()).n,0);
});
test('saving stores the playbook, the number and a cleaned blocked list; bad input is refused',async()=>{
 assert.equal((await route.POST(post(good))).status,200);
 const data=await (await route.GET()).json();
 assert.equal(data.notes,'PLAYBOOK\nHelp first.');assert.equal(data.whatsapp,'+66 63 206 4884');assert.deepEqual(data.blocked,['facebook.com','reddit.com']);assert.equal(data.userLimit,250);
 for(const bad of [{...good,notes:'x'.repeat(40001)},{...good,whatsapp:'call me'},{...good,blocked:['not a site!']},{...good,blocked:'reddit.com'},{...good,userLimit:0},{...good,userLimit:100001},{...good,userLimit:1.5},{...good,userLimit:'500'},{action:'nope'}])assert.equal((await route.POST(post(bad))).status,400);
 assert.equal((await (await route.GET()).json()).notes,'PLAYBOOK\nHelp first.');
});
test('saved knowledge: approve a paused answer, retire, delete; a repeated click is a plain conflict',async()=>{
 const at='2026-10-21T00:00:00.000Z';
 await route.GET();
 await db.prepare("INSERT INTO post_helper_knowledge(id,topic_key,question,facts_json,status,time_sensitive,collected_at,refreshed_at) VALUES('e1','t1','Q1','[]','review',0,?,?)").bind(at,at).run();
 assert.equal((await route.POST(post({action:'approve',id:'e1'}))).status,200);
 assert.deepEqual(await db.prepare("SELECT status,approved_by FROM post_helper_knowledge WHERE id='e1'").first(),{status:'approved',approved_by:'Owner'});
 assert.equal((await route.POST(post({action:'approve',id:'e1'}))).status,409);
 assert.equal((await route.POST(post({action:'retire',id:'e1'}))).status,200);
 assert.equal((await route.POST(post({action:'delete',id:'e1'}))).status,200);
 assert.equal((await route.POST(post({action:'delete',id:'e1'}))).status,409);
 assert.equal((await route.POST(post({action:'retire'}))).status,400);
});

test('GET returns zero-PII comment telemetry aggregated by archetype and hasPrice without double-counting multiple followups',async()=>{
 await route.GET();
 const at='2026-10-21T00:00:00.000Z';
 const insLead=(id,status,archetype,hasPrice,words,guardHit)=>db.prepare(
  "INSERT INTO fb_leads(id,group_key,group_name,post_key,post_url,post_text,status,comment_archetype,comment_has_price,comment_word_count,price_guard_hit,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)"
 ).bind(id,'g1','Private Group Name',id,`https://www.facebook.com/groups/g1/posts/${id}/`,'Private traveler post text',status,archetype,hasPrice,words,guardHit,at,at).run();
 await insLead('1000000000000001','posted','quick_punch',1,50,0);
 await insLead('1000000000000002','posted','quick_punch',1,60,0);
 await insLead('1000000000000003','sent','insider_tip',0,80,1);
 await insLead('1000000000000004','posted',null,0,70,0);
 await insLead('1000000000000005','not_lead','quick_punch',0,20,0);
 // Two followups on the same posted lead count as 1 lead with followup (followupRatePct <= 100%, avgWords unaffected).
 await db.prepare("INSERT INTO fb_lead_followups(lead_id,reply_hash,reply_snippet,created_at) VALUES('1000000000000001','h1','Thanks!',?)").bind(at).run();
 await db.prepare("INSERT INTO fb_lead_followups(lead_id,reply_hash,reply_snippet,created_at) VALUES('1000000000000001','h2','Will message now',?)").bind(at).run();

 const res=await route.GET();
 assert.equal(res.status,200);
 const data=await res.json();
 const raw=JSON.stringify(data.telemetry);
 assert.doesNotMatch(raw,/Private Group Name|Private traveler post text|Thanks!|Will message now/,'zero PII in telemetry');
 assert.deepEqual(data.telemetry.totals,{drafted:4,posted:3,followups:1,followupRatePct:33.3,avgWords:65,priceGuardHits:1});
 assert.deepEqual(data.telemetry.byArchetype.quick_punch,{drafted:2,posted:2,followups:1,followupRatePct:50,avgWords:55,priceGuardHits:0});
 assert.deepEqual(data.telemetry.byArchetype.insider_tip,{drafted:1,posted:0,followups:0,followupRatePct:0,avgWords:80,priceGuardHits:1});
 assert.deepEqual(data.telemetry.byArchetype.untagged,{drafted:1,posted:1,followups:0,followupRatePct:0,avgWords:70,priceGuardHits:0});
 assert.deepEqual(data.telemetry.byArchetype.itinerary,{drafted:0,posted:0,followups:0,followupRatePct:0,avgWords:0,priceGuardHits:0});
 assert.deepEqual(data.telemetry.byHasPrice.withPrice,{drafted:2,posted:2,followups:1,followupRatePct:50,avgWords:55,priceGuardHits:0});
 assert.deepEqual(data.telemetry.byHasPrice.withoutPrice,{drafted:2,posted:1,followups:0,followupRatePct:0,avgWords:75,priceGuardHits:1});
});

test('Phase 2 & 3: GET exposes byTheory, weightingStatus, psychologyConfig; POST save_psychology validates strictly and persists',async()=>{
 await route.GET();
 const at='2026-10-21T00:00:00.000Z';
 // Seed 20 posted leads in group g_active so group weighting activates (>= default 20)
 const insTheory=(id,groupKey,theory,words=60)=>db.prepare(
  "INSERT OR REPLACE INTO fb_leads(id,group_key,group_name,post_key,post_url,post_text,status,comment_archetype,psychology_theory,selection_mode,comment_has_price,comment_word_count,price_guard_hit,created_at,updated_at) VALUES(?,?,?,?,?,?,'posted','insider_tip',?,'mood_rotation',0,?,0,?,?)"
 ).bind(id,groupKey,'Secret Group Name',id,`https://www.facebook.com/groups/${groupKey}/posts/${id}/`,'Secret post body',theory,words,at,at).run();

 for(let i=1;i<=10;i++){
  const id=`20000000000000${String(i).padStart(2,'0')}`;
  await insTheory(id,'g_active','loss_aversion',65);
  if(i<=6) await db.prepare("INSERT OR IGNORE INTO fb_lead_followups(lead_id,reply_hash,reply_snippet,created_at) VALUES(?,?,?,?)").bind(id,`h_${i}`,'Interested!',at).run();
 }
 for(let i=11;i<=20;i++){
  const id=`20000000000000${String(i).padStart(2,'0')}`;
  await insTheory(id,'g_active','cognitive_ease',55);
  if(i===11) await db.prepare("INSERT OR IGNORE INTO fb_lead_followups(lead_id,reply_hash,reply_snippet,created_at) VALUES(?,?,?,?)").bind(id,`h_${i}`,'Maybe',at).run();
 }

 const g1=await (await route.GET()).json();
 assert.doesNotMatch(JSON.stringify(g1.telemetry),/Secret Group Name|Secret post body|Interested!|Maybe/,'zero PII in byTheory/weightingStatus');
 assert.equal(g1.telemetry.byTheory.loss_aversion.posted,10);
 assert.equal(g1.telemetry.byTheory.loss_aversion.followups,6);
 assert.equal(g1.telemetry.byTheory.loss_aversion.followupRatePct,60);
 assert.equal(g1.telemetry.byTheory.cognitive_ease.posted,10);
 assert.equal(g1.telemetry.byTheory.cognitive_ease.followups,1);
 assert.equal(g1.telemetry.weightingStatus.activeScope,'group');
 assert.equal(g1.telemetry.weightingStatus.activeGroupCount,1);
 assert.equal(g1.telemetry.weightingStatus.topWinnerTheory,'loss_aversion');
 assert.ok(g1.telemetry.weightingStatus.effectiveWeights.loss_aversion > g1.telemetry.weightingStatus.effectiveWeights.cognitive_ease);
 assert.equal(g1.psychologyConfig.enabledTheories.length,6);

 // Auth & CSRF checks for save_psychology
 const validPayload={
  action:'save_psychology',
  psychologyConfig:{
   enabledTheories:['loss_aversion','cognitive_ease','local_authority'],
   moodPins:{stressed:'loss_aversion',unsure:null},
   winnerWeighting:{enabled:true,minPostedPerGroup:15,minPostedGlobal:80,explorationRatePct:25},
  },
 };
 globalThis.__pwTest.user={email:'s@example.invalid',displayName:'Support',role:'support'};
 assert.equal((await route.POST(post(validPayload))).status,403);
 globalThis.__pwTest.user={email:'owner@example.invalid',displayName:'Owner',role:'owner'};
 assert.equal((await route.POST(post(validPayload,'https://evil.example'))).status,403);

 // Strict boundary validation -> 400
 const badPayloads=[
  {action:'save_psychology',psychologyConfig:null},
  {action:'save_psychology',psychologyConfig:{...validPayload.psychologyConfig,enabledTheories:[]}},
  {action:'save_psychology',psychologyConfig:{...validPayload.psychologyConfig,enabledTheories:['not_a_theory']}},
  {action:'save_psychology',psychologyConfig:{...validPayload.psychologyConfig,moodPins:{stressed:'value_anchoring'}}}, // disabled theory
  {action:'save_psychology',psychologyConfig:{...validPayload.psychologyConfig,moodPins:{angry:'loss_aversion'}}}, // invalid mood
  {action:'save_psychology',psychologyConfig:{...validPayload.psychologyConfig,winnerWeighting:{enabled:'yes',minPostedPerGroup:20,minPostedGlobal:100,explorationRatePct:20}}},
  {action:'save_psychology',psychologyConfig:{...validPayload.psychologyConfig,winnerWeighting:{enabled:true,minPostedPerGroup:4,minPostedGlobal:100,explorationRatePct:20}}},
  {action:'save_psychology',psychologyConfig:{...validPayload.psychologyConfig,winnerWeighting:{enabled:true,minPostedPerGroup:20,minPostedGlobal:9,explorationRatePct:20}}},
  {action:'save_psychology',psychologyConfig:{...validPayload.psychologyConfig,winnerWeighting:{enabled:true,minPostedPerGroup:20,minPostedGlobal:100,explorationRatePct:51}}},
  {action:'save_psychology',psychologyConfig:{...validPayload.psychologyConfig,winnerWeighting:{enabled:true,minPostedPerGroup:20.5,minPostedGlobal:100,explorationRatePct:20}}},
 ];
 for(const bad of badPayloads){
  assert.equal((await route.POST(post(bad))).status,400,JSON.stringify(bad));
 }

 // Valid save persists and zeroes disabled theories in effectiveWeights
 const savedRes=await route.POST(post(validPayload));
 assert.equal(savedRes.status,200);
 const savedBody=await savedRes.json();
 assert.equal(savedBody.ok,true);
 assert.deepEqual(savedBody.psychologyConfig.enabledTheories,['loss_aversion','cognitive_ease','local_authority']);
 assert.deepEqual(savedBody.psychologyConfig.moodPins,{stressed:'loss_aversion'});
 assert.equal(savedBody.weightingStatus.effectiveWeights.value_anchoring,0);
 assert.equal(savedBody.weightingStatus.effectiveWeights.autonomy_contrast,0);
 assert.equal(savedBody.weightingStatus.explorationRatePct,25);
 assert.equal(savedBody.weightingStatus.activeScope,'group');

 // Round-trips cleanly via GET
 const g2=await (await route.GET()).json();
 assert.deepEqual(g2.psychologyConfig,savedBody.psychologyConfig);
 assert.equal(g2.telemetry.weightingStatus.effectiveWeights.value_anchoring,0);
});
