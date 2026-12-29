import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_VEHICLES,
  isKohChangKoodAreaId,
  isKohChangKoodPoint,
  isKohChangKoodRoute,
  isVehicleAllowedOnRoute,
  limitVehicles,
  routeHasAllPrices,
  transferVehicleListed,
} from '../lib/vehicle-routes.ts';
import { DEMO_PRICES, demoTripFor } from '../lib/demo-route.ts';
import { VEHICLES } from '../lib/vehicles.ts';

const BKK = { latitude: 13.6900, longitude: 100.7501 };
const DMK = { latitude: 13.9126, longitude: 100.6067 };
const SUKHUMVIT = { latitude: 13.7376, longitude: 100.5601 };
const PATTAYA = { latitude: 12.9236, longitude: 100.8825 };
const HUA_HIN = { latitude: 12.5684, longitude: 99.9577 };
const BAN_PHE = { latitude: 12.6331, longitude: 101.4411 };
const RAYONG = { latitude: 12.6814, longitude: 101.2816 };
const KOH_CHANG = { latitude: 12.106, longitude: 102.274 };
const AO_THAMMACHAT = { latitude: 12.1758, longitude: 102.3023 };
const KOH_KOOD = { latitude: 11.655, longitude: 102.548 };
const LAEM_SOK = { latitude: 12.031, longitude: 102.585 };
const KOH_MAK = { latitude: 11.819, longitude: 102.48 };

test('the retired Comfort BMW is stripped from every route, even Bangkok to its airports', () => {
  for (const [from, to] of [[BKK, SUKHUMVIT], [SUKHUMVIT, DMK], [BKK, PATTAYA], [SUKHUMVIT, SUKHUMVIT]]) {
    assert.deepEqual(Object.keys(limitVehicles({ economy_sedan: 1, comfort_bmw: 2 }, from, to)), ['economy_sedan']);
  }
});

test('a route needs a price for every active car sold on it, and nothing more', () => {
  assert.deepEqual([...ALL_VEHICLES].sort(), Object.keys(VEHICLES).sort());
  assert.equal(ALL_VEHICLES.length, 5);
  assert.equal(ALL_VEHICLES.includes('comfort_bmw'), false);
  const three = { economy_sedan: 1, comfort_suv: 1, premium_minivan: 1 };
  for (const to of [PATTAYA, SUKHUMVIT, DMK, KOH_CHANG, KOH_KOOD]) {
    assert.equal(routeHasAllPrices(three, BKK, to), true);
    assert.equal(routeHasAllPrices({ ...three, comfort_bmw: 1 }, BKK, to), true, 'a stale BMW price changes nothing');
  }
  for (const id of Object.keys(three)) {
    const missing = { ...three };
    delete missing[id];
    assert.equal(routeHasAllPrices(missing, BKK, PATTAYA), false, id);
    assert.equal(routeHasAllPrices(missing, BKK, SUKHUMVIT), false, id);
  }
  assert.equal(routeHasAllPrices({}, BKK, PATTAYA), false);
});

test('results list shows only quoted active cars, never the Comfort BMW', () => {
  const pattaya = limitVehicles({ economy_sedan: 1, comfort_sedan: 1.5, comfort_bmw: 2, comfort_suv: 3, premium_minivan: 4, luxury_minivan: 5 }, BKK, PATTAYA);
  assert.deepEqual(ALL_VEHICLES.filter((id) => transferVehicleListed(id, pattaya)), ['economy_sedan', 'comfort_sedan', 'comfort_suv', 'premium_minivan', 'luxury_minivan']);
  const basic = limitVehicles({ economy_sedan: 1, comfort_bmw: 2, comfort_suv: 3, premium_minivan: 4 }, BKK, PATTAYA);
  assert.deepEqual(ALL_VEHICLES.filter((id) => transferVehicleListed(id, basic)), ['economy_sedan', 'comfort_suv', 'premium_minivan']);
  const city = limitVehicles({ economy_sedan: 1, comfort_bmw: 2, comfort_suv: 3, premium_minivan: 4 }, BKK, SUKHUMVIT);
  assert.equal(transferVehicleListed('comfort_bmw', city), false);
  assert.equal(transferVehicleListed('comfort_bmw', { comfort_bmw: 1 }), false);
  assert.equal(transferVehicleListed('comfort_bmw', null), false);
  assert.equal(transferVehicleListed('economy_sedan', null), true);
  assert.equal(transferVehicleListed('comfort_sedan', null), true);
  assert.equal(transferVehicleListed('luxury_minivan', null), true);
});

test('Koh Chang & Koh Kood routes strip luxury_minivan (Alphard) in BOTH directions while keeping all 4 remaining classes', () => {
  const full = {
    economy_sedan: 3800,
    comfort_sedan: 4000,
    comfort_bmw: 5000,
    comfort_suv: 4000,
    premium_minivan: 4500,
    luxury_minivan: 8500,
  };
  const origins = [BKK, DMK, SUKHUMVIT, PATTAYA, RAYONG, BAN_PHE];
  const islandPoints = [KOH_CHANG, AO_THAMMACHAT, KOH_KOOD, LAEM_SOK, KOH_MAK];

  for (const pt of islandPoints) {
    assert.equal(isKohChangKoodPoint(pt), true);
  }
  for (const pt of [...origins, HUA_HIN]) {
    assert.equal(isKohChangKoodPoint(pt), false);
  }

  for (const origin of origins) {
    for (const island of islandPoints) {
      for (const [from, to] of [[origin, island], [island, origin]]) {
        const limited = limitVehicles(full, from, to);
        assert.deepEqual(Object.keys(limited).sort(), ['comfort_sedan', 'comfort_suv', 'economy_sedan', 'premium_minivan']);
        assert.equal('luxury_minivan' in limited, false);
        assert.equal('comfort_bmw' in limited, false);
        assert.equal(routeHasAllPrices(limited, from, to), true);
        assert.equal(transferVehicleListed('luxury_minivan', limited), false);
        assert.equal(isVehicleAllowedOnRoute('luxury_minivan', { from, to }), false);
        assert.equal(isVehicleAllowedOnRoute('premium_minivan', { from, to }), true);
      }
    }
  }

  // Area ID guard works even without geo coordinates.
  for (const areaId of [
    'bangkok-trat-koh-chang-kood',
    'pattaya-trat-koh-chang-kood',
    'rayong-trat-koh-chang-kood',
    'ban-phe-trat-koh-chang-kood',
    'koh-chang',
    'koh-kood',
    'sample-koh-kood',
  ]) {
    assert.equal(isKohChangKoodAreaId(areaId), true, areaId);
    assert.equal(isKohChangKoodRoute({ areaId }), true, areaId);
    assert.equal(isVehicleAllowedOnRoute('luxury_minivan', { areaId }), false, areaId);
    const limited = limitVehicles(full, undefined, undefined, areaId);
    assert.equal('luxury_minivan' in limited, false, areaId);
    assert.equal(Object.keys(limited).length, 4, areaId);
  }

  // Non-Koh-Chang routes still show luxury_minivan (Alphard) normally.
  for (const [from, to, areaId] of [
    [BKK, PATTAYA, 'bkk-airport-pattaya'],
    [PATTAYA, BKK, 'bkk-airport-pattaya'],
    [BKK, HUA_HIN, 'bangkok-hua-hin'],
    [HUA_HIN, BKK, 'bangkok-hua-hin'],
    [BKK, SUKHUMVIT, 'bkk-dmk-bangkok-rattanakosin'],
    [BKK, BAN_PHE, 'bangkok-ban-phe-koh-samet'],
  ]) {
    const limited = limitVehicles(full, from, to, areaId);
    assert.equal(limited.luxury_minivan, 8500, areaId);
    assert.equal(isVehicleAllowedOnRoute('luxury_minivan', { from, to, areaId }), true, areaId);
  }
});

test('sample routes: Pattaya keeps Alphard, Koh Kood never prices Comfort BMW or Alphard', () => {
  assert.equal('comfort_bmw' in DEMO_PRICES, false);
  assert.equal('luxury_minivan' in DEMO_PRICES, true);
  const kood = demoTripFor('Suvarnabhumi', 'Koh Kood');
  assert.equal('comfort_bmw' in kood.prices, false);
  assert.equal('luxury_minivan' in kood.prices, false);
  assert.deepEqual(Object.keys(kood.prices).sort(), ['comfort_sedan', 'comfort_suv', 'economy_sedan', 'premium_minivan']);
});
