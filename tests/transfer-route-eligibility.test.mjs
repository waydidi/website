import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
const result=await build({entryPoints:['lib/transfer-routes.ts'],bundle:true,write:false,format:'esm',platform:'neutral'});
const {TRANSFER_ROUTES,quoteTransferRoute}=await import('data:text/javascript,'+encodeURIComponent(result.outputFiles[0].text));
const three={economy_sedan:{total:1500},comfort_suv:{total:2000},premium_minivan:{total:3000}};
const staleBmw={...three,comfort_bmw:{total:2500}};
const deps=prices=>({matchArea:async()=>({id:'test',pricingType:'fixed'}),prices:async()=>prices});
test('fully priced routes publish the three required cars, and never the retired Comfort BMW',async()=>{
 for(const route of TRANSFER_ROUTES){
  for(const prices of [three,staleBmw]){
   const quote=await quoteTransferRoute(route,deps({...prices}));
   assert.ok(quote,route.slug);
   assert.equal(quote.pricesMinor.economy_sedan,150000);
   assert.equal(Object.keys(quote.pricesMinor).length,3,route.slug);
   assert.equal('comfort_bmw' in quote.pricesMinor,false,route.slug);
  }
 }
});
test('a route is hidden when a required car has no price, on every route including Bangkok airports',async()=>{
 for(const slug of ['bangkok-to-pattaya','bkk-airport-to-bangkok']){
  const route=TRANSFER_ROUTES.find(r=>r.slug===slug);
  for(const id of Object.keys(three)){
   const missing={...staleBmw};delete missing[id];
   assert.equal(await quoteTransferRoute(route,deps(missing)),null,`${slug} ${id}`);
  }
  assert.ok(await quoteTransferRoute(route,deps({...three})),`${slug} needs no Comfort BMW price`);
 }
});
