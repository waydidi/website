import assert from 'node:assert/strict';
import test,{after} from 'node:test';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
// Exercise the real Worker, language delivery, HTMLRewriter and cache. Replace only
// unrelated notification machinery, auth DB lookup and the vinext renderer boundary.
const stubs={
 'vinext/server/image-optimization':`export const DEFAULT_DEVICE_SIZES=[];export const DEFAULT_IMAGE_SIZES=[];export async function handleImageOptimization(){return new Response('image')}`,
 'vinext/server/app-router-entry':`export default {async fetch(request){const path=new URL(request.url).pathname;const body=request.method==='POST'?await request.text():'';return new Response('<html lang="en"><head><title>Private transfer</title></head><body><h1>Private transfer</h1><p>'+path+'</p><pre>'+body+'</pre></body></html>',{headers:{'content-type':'text/html'}})}}`,
 '../lib/site-translate':`export async function cachedTranslations(lang){return new Map([['Private transfer',lang==='th'?'รถรับส่ง':'接送']])}`,
 '../lib/staff-security':`export const STAFF_COOKIE='staff';export function readCookie(request){const c=request.headers.get('cookie')||'';const m=c.match(/staff=([a-z]+)/);return m?m[1]:''}export async function staffForToken(db,token){return token==='valid'?{role:'owner'}:token==='finance'?{role:'finance'}:token==='ops'?{role:'operations'}:null}export function allowedStaffRoute(role){return role==='owner'}`,
 '../lib/operations-automation':`export async function runOperationsAutomation(){}`,
 '../lib/cee/bot':`export async function runCee(){}`,
 '../lib/cee/schedule':`export const WAIT_MS=5000;`,
};
const realWorkerModules=new Set(['../lib/worker-db','../lib/admin-gate','../lib/site','../lib/edge-cache','../lib/language-delivery','../lib/language-html','../lib/language-urls','../lib/maintenance-paths']);
const bundled=await build({entryPoints:['worker/index.ts'],bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers','node:*'],plugins:[{name:'worker-test-boundaries',setup(build){build.onResolve({filter:/.*/},args=>{if(args.importer.endsWith('/worker/index.ts')&&args.path.startsWith('../lib/')&&!realWorkerModules.has(args.path)&&!stubs[args.path])stubs[args.path]='export default {}';return stubs[args.path]?{path:args.path,namespace:'test-boundary'}:null;});build.onLoad({filter:/.*/,namespace:'test-boundary'},args=>({contents:stubs[args.path],loader:'js'}));}}]});
const mf=new Miniflare({modules:true,script:bundled.outputFiles[0].text,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],bindings:{PUBLIC_LANGUAGE_URLS:'1',SITEMAP_LANGUAGE_URLS:'1',MCP_PUBLIC:'1'},d1Databases:['DB']});
after(()=>mf.dispose());
const db=await mf.getD1Database('DB');
await db.prepare('CREATE TABLE site_settings(key TEXT PRIMARY KEY,value TEXT)').run();
test('legacy language paths serve 200 HTML without cookie redirects and retain security headers',async()=>{
 for(const [lang,htmlLang] of [['th','th'],['zh','zh-Hans']]){
  const res=await mf.dispatchFetch(`https://waydidi.com/${lang}/about`,{redirect:'manual',headers:{cookie:'waydidi-lang=fr'}});
  assert.equal(res.status,200);assert.equal(res.headers.get('location'),null);
  assert.ok(res.headers.get('content-security-policy'));assert.equal(res.headers.get('x-frame-options'),'DENY');
  const html=await res.text();assert.match(html,new RegExp(`<html lang="${htmlLang}"`));assert.match(html,new RegExp(`rel="canonical" href="https://waydidi.com/${lang}/about"`));
 }
});
test('localized cache entries cannot cross languages or change unprefixed English',async()=>{
 await new Promise(r=>setTimeout(r,150));
 for(const [path,text] of [['/th/about','รถรับส่ง'],['/zh/about','接送'],['/about','Private transfer']]){
  const res=await mf.dispatchFetch('https://waydidi.com'+path,{headers:{cookie:'waydidi-lang=zh'}});
  const html=await res.text();assert.ok(html.includes(`<h1>${text}</h1>`));
 }
});
test('private and unknown prefixes fail closed before reaching the renderer',async()=>{
 for(const path of ['/th/mcp','/th/llms.txt','/zh/.well-known/mcp.json','/th/api/fare-quote','/zh/admin','/th/quote/token','/fr/marketing/token','/zz/about']){
  const res=await mf.dispatchFetch('https://waydidi.com'+path,{redirect:'manual'});assert.equal(res.status,404,path);assert.ok(res.headers.get('content-security-policy'));await res.text();
 }
});
test('short English endpoints reach the Worker renderer for GET, HEAD and POST',async()=>{
 for(const path of ['/mcp','/go','/app']) for(const method of ['GET','HEAD','POST']){
  const res=await mf.dispatchFetch('https://waydidi.com'+path,{method,redirect:'manual',...(method==='POST'?{body:'request-body'}:{})});
  assert.equal(res.status,200,method+' '+path);assert.ok(res.headers.get('content-security-policy'));
  const text=await res.text();
  // Language delivery must not consume the POST body before the renderer (MCP is JSON-RPC over POST).
  if(method==='POST')assert.ok(text.includes('<pre>request-body</pre>'),'POST body reaches renderer: '+path);
 }
});

test('localized visitor pages still obey maintenance mode',async()=>{
 // A separate instance avoids the production 20-second maintenance cache.
 const blocked=new Miniflare({modules:true,script:bundled.outputFiles[0].text,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],bindings:{PUBLIC_LANGUAGE_URLS:'1',MCP_PUBLIC:'1'},d1Databases:['DB']});
 try{
  const maintenanceDb=await blocked.getD1Database('DB');await maintenanceDb.prepare('CREATE TABLE site_settings(key TEXT PRIMARY KEY,value TEXT)').run();await maintenanceDb.prepare("INSERT INTO site_settings VALUES('maintenance','on')").run();
  const res=await blocked.dispatchFetch('https://waydidi.com/th/about');assert.equal(res.status,503);assert.equal(res.headers.get('retry-after'),'3600');assert.equal(res.headers.get('cache-control'),'no-store');await res.text();
 }finally{await blocked.dispose();}
});

test('admin landing restores a missing Strict cookie before rendering sign-in, with no anonymous redirect loop', async () => {
 for (const secFetchSite of ['cross-site', 'none']) {
  const first = await mf.dispatchFetch('https://waydidi.com/admin', {
   redirect: 'manual', headers: { accept: 'text/html', 'sec-fetch-site': secFetchSite },
  });
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  assert.match(await first.text(), /location\.replace\("\/admin\?__hop=1"\)/);
 }
 const resumed = await mf.dispatchFetch('https://waydidi.com/admin?__hop=1', {
  redirect: 'manual', headers: { accept: 'text/html', cookie: 'staff=valid', 'sec-fetch-site': 'same-origin' },
 });
 assert.equal(resumed.status, 200);
 assert.match(await resumed.text(), /<p>\/admin<\/p>/);
 const anonymous = await mf.dispatchFetch('https://waydidi.com/admin?__hop=1', {
  redirect: 'manual', headers: { accept: 'text/html', 'sec-fetch-site': 'same-origin' },
 });
 assert.equal(anonymous.status, 200, 'render the sign-in route instead of redirecting it to itself');
 assert.equal(anonymous.headers.get('location'), null);
 assert.doesNotMatch(await anonymous.text(), /location\.replace/);
 const protectedPage = await mf.dispatchFetch('https://waydidi.com/admin/bookings?__hop=1', {
  redirect: 'manual', headers: { accept: 'text/html', 'sec-fetch-site': 'same-origin' },
 });
 assert.equal(protectedPage.status, 302);
 assert.equal(protectedPage.headers.get('location'), '/admin');
 const api = await mf.dispatchFetch('https://waydidi.com/api/admin/bookings', {
  redirect: 'manual', headers: { accept: 'application/json' },
 });
 assert.equal(api.status, 401);
});

test('CSP permits Cloudflare Web Analytics while preserving strict frame and default directives', async () => {
 for (const path of ['/about', '/liff']) {
  const res = await mf.dispatchFetch('https://waydidi.com' + path, { redirect: 'manual' });
  assert.equal(res.status, 200, path);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  const csp = res.headers.get('content-security-policy') ?? '';
  const directives = Object.fromEntries(
   csp.split(';').map((part) => part.trim()).filter(Boolean).map((part) => {
    const [name, ...rest] = part.split(/\s+/);
    return [name, rest];
   }),
  );
  assert.deepEqual(directives['default-src'], ["'self'"]);
  assert.deepEqual(directives['frame-ancestors'], ["'none'"]);
  assert.deepEqual(directives['base-uri'], ["'self'"]);
  assert.ok(directives['script-src']?.includes('https://static.cloudflareinsights.com'), `${path} script-src missing Cloudflare Insights`);
  assert.ok(directives['connect-src']?.includes('https://cloudflareinsights.com'), `${path} connect-src missing Cloudflare Insights`);
  assert.equal(directives['script-src']?.includes('https://cloudflareinsights.com'), false);
  assert.equal(directives['connect-src']?.includes('https://static.cloudflareinsights.com'), false);
  await res.text();
 }
});

test('Worker edge auth permits finance GET on v1 ledger/payout read routes while keeping mutations owner-only', async () => {
 for (const path of ['/api/v1/admin/ledger/driver-payables', '/api/v1/admin/ledger/profit-summary', '/api/v1/admin/payouts/export?batch_id=B1&bank=KBANK']) {
  const unauth = await mf.dispatchFetch('https://waydidi.com' + path, { redirect: 'manual' });
  assert.equal(unauth.status, 401, path);
  const finOk = await mf.dispatchFetch('https://waydidi.com' + path, { redirect: 'manual', headers: { cookie: 'staff=finance' } });
  assert.equal(finOk.status, 200, path);
  const opsBlocked = await mf.dispatchFetch('https://waydidi.com' + path, { redirect: 'manual', headers: { cookie: 'staff=ops' } });
  assert.equal(opsBlocked.status, 403, path);
 }
 for (const path of ['/api/v1/admin/ledger/transactions', '/api/v1/admin/payouts/batches', '/api/v1/admin/payouts/p1/mark-paid']) {
  const finPostBlocked = await mf.dispatchFetch('https://waydidi.com' + path, { method: 'POST', redirect: 'manual', headers: { cookie: 'staff=finance' }, body: '{}' });
  assert.equal(finPostBlocked.status, 403, path);
  const ownerOk = await mf.dispatchFetch('https://waydidi.com' + path, { method: 'POST', redirect: 'manual', headers: { cookie: 'staff=valid' }, body: '{}' });
  assert.equal(ownerOk.status, 200, path);
 }
});

test('without SITEMAP_LANGUAGE_URLS prefixed pages stay English, noindex+follow, canonical to English, with no hreflang', async () => {
 // Default rollout state: URL languages are served, but alternates are not advertised yet.
 const plain = new Miniflare({ modules: true, script: bundled.outputFiles[0].text, compatibilityDate: '2026-05-15', compatibilityFlags: ['nodejs_compat'], bindings: { PUBLIC_LANGUAGE_URLS: '1', MCP_PUBLIC: '1' }, d1Databases: ['DB'] });
 try {
  const plainDb = await plain.getD1Database('DB'); await plainDb.prepare('CREATE TABLE site_settings(key TEXT PRIMARY KEY,value TEXT)').run();
  const res = await plain.dispatchFetch('https://waydidi.com/th/about', { redirect: 'manual' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, follow');
  const html = await res.text();
  assert.match(html, /<html lang="en"/);
  assert.match(html, /data-url-language="th"/);
  assert.match(html, /<meta name="robots" content="noindex, follow">/);
  assert.match(html, /rel="canonical" href="https:\/\/waydidi\.com\/about"/);
  assert.equal((html.match(/hreflang=/g) || []).length, 0);
  const english = await plain.dispatchFetch('https://waydidi.com/about');
  const englishHtml = await english.text();
  assert.match(englishHtml, /rel="canonical" href="https:\/\/waydidi\.com\/about"/);
  assert.equal((englishHtml.match(/hreflang=/g) || []).length, 0);
  assert.equal(english.headers.get('x-robots-tag'), null);
 } finally { await plain.dispose(); }
});
