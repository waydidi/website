import assert from 'node:assert/strict';
import test from 'node:test';
import { ALL_VEHICLES, limitVehicles, routeHasAllPrices, transferVehicleListed } from '../lib/vehicle-routes.ts';
import { DEMO_PRICES, demoTripFor } from '../lib/demo-route.ts';
import { VEHICLES } from '../lib/vehicles.ts';
const BKK={latitude:13.6900,longitude:100.7501},DMK={latitude:13.9126,longitude:100.6067},SUKHUMVIT={latitude:13.7376,longitude:100.5601},PATTAYA={latitude:12.9236,longitude:100.8825};
test('the retired Comfort BMW is stripped from every route, even Bangkok to its airports',()=>{
 for(const [from,to] of [[BKK,SUKHUMVIT],[SUKHUMVIT,DMK],[BKK,PATTAYA],[SUKHUMVIT,SUKHUMVIT]]){
  assert.deepEqual(Object.keys(limitVehicles({economy_sedan:1,comfort_bmw:2},from,to)),['economy_sedan']);
 }
});
test('a route needs a price for every active car sold on it, and nothing more',()=>{
 assert.deepEqual([...ALL_VEHICLES].sort(),Object.keys(VEHICLES).sort());
 assert.equal(ALL_VEHICLES.length,5);
 assert.equal(ALL_VEHICLES.includes('comfort_bmw'),false);
 const three={economy_sedan:1,comfort_suv:1,premium_minivan:1};
 for(const to of [PATTAYA,SUKHUMVIT,DMK]){
  assert.equal(routeHasAllPrices(three,BKK,to),true);
  assert.equal(routeHasAllPrices({...three,comfort_bmw:1},BKK,to),true,'a stale BMW price changes nothing');
 }
 for(const id of Object.keys(three)){const missing={...three};delete missing[id];assert.equal(routeHasAllPrices(missing,BKK,PATTAYA),false,id);assert.equal(routeHasAllPrices(missing,BKK,SUKHUMVIT),false,id);}
 assert.equal(routeHasAllPrices({},BKK,PATTAYA),false);
});

test('results list shows only quoted active cars, never the Comfort BMW',()=>{
 const pattaya=limitVehicles({economy_sedan:1,comfort_sedan:1.5,comfort_bmw:2,comfort_suv:3,premium_minivan:4,luxury_minivan:5},BKK,PATTAYA);
 assert.deepEqual(ALL_VEHICLES.filter(id=>transferVehicleListed(id,pattaya)),['economy_sedan','comfort_sedan','comfort_suv','premium_minivan','luxury_minivan']);
 const basic=limitVehicles({economy_sedan:1,comfort_bmw:2,comfort_suv:3,premium_minivan:4},BKK,PATTAYA);
 assert.deepEqual(ALL_VEHICLES.filter(id=>transferVehicleListed(id,basic)),['economy_sedan','comfort_suv','premium_minivan']);
 const city=limitVehicles({economy_sedan:1,comfort_bmw:2,comfort_suv:3,premium_minivan:4},BKK,SUKHUMVIT);
 assert.equal(transferVehicleListed('comfort_bmw',city),false);
 assert.equal(transferVehicleListed('comfort_bmw',{comfort_bmw:1}),false);
 assert.equal(transferVehicleListed('comfort_bmw',null),false);
 assert.equal(transferVehicleListed('economy_sedan',null),true);
 assert.equal(transferVehicleListed('comfort_sedan',null),true);
 assert.equal(transferVehicleListed('luxury_minivan',null),true);
});
test('sample routes (Pattaya, Koh Kood) never price Comfort BMW',()=>{
 assert.equal('comfort_bmw' in DEMO_PRICES,false);
 assert.equal('comfort_bmw' in demoTripFor('Suvarnabhumi','Koh Kood').prices,false);
});
