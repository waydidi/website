import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({
  root,
  configFile: false,
  appType: 'custom',
  resolve: { alias: { '@': root } },
  server: { middlewareMode: true, hmr: false },
});
const {
  loadMaps,
  attachPlaceAutocomplete,
  resolveGooglePlaceId,
  fetchPlaceSuggestions,
  detectQueryLanguage,
} = await vite.ssrLoadModule('/lib/google-places.ts');

const realFetch = globalThis.fetch;
const realTimer = globalThis.setTimeout;

class Element extends EventTarget {
  attrs = new Map();
  children = [];
  dataset = {};
  style = {};
  hidden = false;
  value = '';
  disabled = false;
  setAttribute(k, v) { this.attrs.set(k, v); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  removeAttribute(k) { this.attrs.delete(k); }
  appendChild(e) { this.children.push(e); return e; }
  replaceChildren() { this.children = []; }
  remove() { this.removed = true; }
  querySelectorAll() { return this.children.filter((e) => e.role === 'option'); }
  getBoundingClientRect() { return { left: 10, bottom: 100, width: 300 }; }
}

const tick = () => new Promise((r) => realTimer(r, 15));
let existing = null;
let scriptHandler;

function setup(htmlLang = 'en') {
  const body = new Element();
  const head = new Element();
  head.appendChild = (el) => {
    existing = el;
    scriptHandler?.(el);
    return el;
  };
  globalThis.document = {
    body,
    head,
    documentElement: { lang: htmlLang },
    activeElement: null,
    querySelector: () => (existing?.removed ? null : existing),
    createElement: () => new Element(),
  };
  globalThis.window = Object.assign(new EventTarget(), { innerWidth: 600, innerHeight: 800 });
  globalThis.setTimeout = (fn, ms, ...args) =>
    realTimer(fn, ms === 250 ? 1 : ms === 12000 ? 50 : ms, ...args);
}

after(async () => {
  await vite.close();
  globalThis.fetch = realFetch;
  globalThis.setTimeout = realTimer;
  delete globalThis.window;
  delete globalThis.document;
});

test('Maps loader shares requests, removes a failed script and allows a successful retry', async () => {
  setup();
  let fetches = 0;
  globalThis.fetch = async () => {
    fetches++;
    return new Response(JSON.stringify({ apiKey: 'browser-test' }));
  };
  scriptHandler = (el) => realTimer(() => el.dispatchEvent(new Event('error')), 1);
  const a = loadMaps();
  const b = loadMaps();
  assert.equal(a, b);
  assert.deepEqual(await Promise.all([a, b]), [false, false]);
  assert.equal(fetches, 1);
  assert.ok(existing.removed);
  scriptHandler = (el) =>
    realTimer(() => {
      window.google = { maps: { places: { AutocompleteSuggestion: {} } } };
      el.dispatchEvent(new Event('load'));
    }, 1);
  assert.equal(await loadMaps(), true);
  assert.equal(fetches, 2);
  assert.equal(await loadMaps(), true);
  assert.equal(fetches, 2);
});

test('a stale script without a load/error event times out rather than leaving every caller pending', async () => {
  setup();
  existing = new Element();
  scriptHandler = null;
  globalThis.fetch = async () => new Response(JSON.stringify({ apiKey: 'browser-test' }));
  assert.equal(await loadMaps(), false);
  assert.ok(existing.removed);
});

test('detectQueryLanguage infers script language and supported Latin site locales', () => {
  setup('th');
  assert.equal(detectQueryLanguage('Bangkok Marriott Marquis'), 'en');
  assert.equal(detectQueryLanguage('โรงแรมแมริออท สุขุมวิท'), 'th');
  assert.equal(detectQueryLanguage('曼谷万豪酒店'), 'zh-CN');
  assert.equal(detectQueryLanguage('방콕 메리어트 호텔'), 'ko');
  assert.equal(detectQueryLanguage('Бангкок отель'), 'ru');
  assert.equal(detectQueryLanguage('बैंकॉक होटल'), 'hi');
  assert.equal(detectQueryLanguage('10110'), undefined);
  assert.equal(detectQueryLanguage('   ---  '), undefined);

  for (const [docLang, expected] of [
    ['fr', 'fr'],
    ['fr-FR', 'fr'],
    ['de', 'de'],
    ['es-ES', 'es'],
    ['vi', 'vi'],
    ['id', 'id'],
    ['fil', 'fil'],
    ['en-US', 'en'],
    ['zh-Hans', 'en'],
  ]) {
    setup(docLang);
    assert.equal(detectQueryLanguage('Bangkok Airport'), expected, `docLang=${docLang}`);
  }
});

test('Places New suggestions use Thailand, bounds, query language and sessions; keyboard selection preserves prediction text and rotates token', async () => {
  setup('th');
  existing = null;
  const input = new Element();
  input.setAttribute('role', 'searchbox');
  document.activeElement = input;
  const requests = [];
  const picks = [];
  let fields = [];
  const prediction = {
    placeId: 'place-new',
    text: { toString: () => '<Hotel> Bangkok' },
    toPlace: () => ({
      id: 'place-new',
      displayName: 'โรงแรม แบงค็อก',
      formattedAddress: 'กรุงเทพมหานคร ประเทศไทย',
      location: { lat: () => 13.7, lng: () => 100.5 },
      fetchFields: async (o) => { fields = o.fields; },
    }),
  };
  window.google = {
    maps: {
      places: {
        AutocompleteSessionToken: class {},
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: async (request) => {
            requests.push(request);
            return { suggestions: [{ placePrediction: prediction }] };
          },
        },
      },
    },
  };
  const auto = attachPlaceAutocomplete(input, (p) => picks.push(p));
  auto.setBounds({ south: 13, west: 100, north: 14, east: 101 });
  input.value = 'Ho';
  input.dispatchEvent(new Event('input'));
  await tick();
  input.value = 'Hotel';
  input.dispatchEvent(new Event('input'));
  await tick();
  assert.deepEqual(requests[0].includedRegionCodes, ['th']);
  assert.equal(requests[0].language, 'en');
  assert.equal(requests[0].sessionToken, requests[1].sessionToken);
  assert.equal(requests[0].locationBias.north, 14);
  assert.equal(document.body.children[0].children[0].textContent, '<Hotel> Bangkok');
  assert.equal(document.body.children[0].getAttribute('translate'), 'no');
  assert.equal(input.getAttribute('aria-expanded'), 'true');
  for (const key of ['ArrowDown', 'Enter']) {
    input.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key }));
  }
  await tick();
  assert.deepEqual(fields, ['id', 'location']);
  assert.deepEqual(picks, [
    { placeId: 'place-new', address: '<Hotel> Bangkok', location: { lat: 13.7, lng: 100.5 } },
  ]);
  assert.equal(input.value, '<Hotel> Bangkok');
  input.value = 'Next';
  input.dispatchEvent(new Event('input'));
  await tick();
  assert.notEqual(requests[2].sessionToken, requests[1].sessionToken);
  auto.dispose();
  assert.equal(input.getAttribute('role'), 'searchbox');
  assert.equal(input.getAttribute('aria-controls'), null);
  assert.ok(document.body.children[0].removed);
  const count = requests.length;
  input.dispatchEvent(new Event('input'));
  await tick();
  assert.equal(requests.length, count);
  assert.equal(await resolveGooglePlaceId('Bangkok'), 'place-new');
  assert.equal(requests[requests.length - 1].language, 'en');
  assert.equal(await resolveGooglePlaceId('สนามบินสุวรรณภูมิ'), 'place-new');
  assert.equal(requests[requests.length - 1].language, 'th');
});

test('selecting English or Thai suggestions never overwrites the chosen search language with mismatched fetchFields locale', async () => {
  setup('th');
  const requests = [];
  const englishPrediction = {
    placeId: 'place-marriott-bkk',
    text: { toString: () => "Bangkok Marriott Marquis Queen's Park, Sukhumvit 22, Bangkok, Thailand" },
    toPlace: () => ({
      id: 'place-marriott-bkk',
      displayName: 'โรงแรมแบงค็อก แมริออท มาร์คีส์ ควีนส์ปาร์ค',
      formattedAddress: '199 ซ. สุขุมวิท 22 แขวงคลองตัน เขตคลองเตย กรุงเทพมหานคร',
      location: { lat: () => 13.7305, lng: () => 100.5648 },
      fetchFields: async () => {},
    }),
  };
  const thaiPrediction = {
    placeId: 'place-marriott-pty',
    text: { toString: () => 'โรงแรม พัทยา แมริออท รีสอร์ต แอนด์ สปา, นาจอมเทียน' },
    toPlace: () => ({
      id: 'place-marriott-pty',
      displayName: 'Pattaya Marriott Resort and Spa',
      formattedAddress: '64 Na Chom Thian, Sattahip, Chon Buri, Thailand',
      location: { lat: () => 12.8256, lng: () => 100.9135 },
      fetchFields: async () => {},
    }),
  };
  window.google = {
    maps: {
      places: {
        AutocompleteSessionToken: class {},
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: async (request) => {
            requests.push(request);
            return {
              suggestions: [
                {
                  placePrediction: request.language === 'th' ? thaiPrediction : englishPrediction,
                },
              ],
            };
          },
        },
      },
    },
  };

  // 1) English query on a Thai browser: desktop attachPlaceAutocomplete
  const desktopInput = new Element();
  document.activeElement = desktopInput;
  const desktopPicks = [];
  const auto = attachPlaceAutocomplete(desktopInput, (p) => desktopPicks.push(p));
  desktopInput.value = 'Bangkok Marriott Marquis';
  desktopInput.dispatchEvent(new Event('input'));
  await tick();
  assert.equal(requests[requests.length - 1].language, 'en');
  document.body.children[0].children[0].dispatchEvent(new Event('pointerdown', { cancelable: true }));
  await tick();
  assert.equal(
    desktopInput.value,
    "Bangkok Marriott Marquis Queen's Park, Sukhumvit 22, Bangkok, Thailand",
  );
  assert.equal(
    desktopPicks[0].address,
    "Bangkok Marriott Marquis Queen's Park, Sukhumvit 22, Bangkok, Thailand",
  );
  assert.deepEqual(desktopPicks[0].location, { lat: 13.7305, lng: 100.5648 });

  // 2) Thai query on an English browser: desktop attachPlaceAutocomplete
  document.documentElement.lang = 'en';
  desktopInput.value = 'โรงแรม พัทยา แมริออท';
  desktopInput.dispatchEvent(new Event('input'));
  await tick();
  assert.equal(requests[requests.length - 1].language, 'th');
  document.body.children[0].children[0].dispatchEvent(new Event('pointerdown', { cancelable: true }));
  await tick();
  assert.equal(desktopInput.value, 'โรงแรม พัทยา แมริออท รีสอร์ต แอนด์ สปา, นาจอมเทียน');
  assert.equal(desktopPicks[1].address, 'โรงแรม พัทยา แมริออท รีสอร์ต แอนด์ สปา, นาจอมเทียน');
  assert.deepEqual(desktopPicks[1].location, { lat: 12.8256, lng: 100.9135 });
  auto.dispose();

  // 3) Mobile bottom sheet fetchPlaceSuggestions: English query keeps English even when fetchFields returns Thai
  document.documentElement.lang = 'th';
  const enItems = await fetchPlaceSuggestions('Bangkok Marriott Marquis');
  assert.equal(requests[requests.length - 1].language, 'en');
  assert.equal(enItems.length, 1);
  const enResolved = await enItems[0].resolve();
  assert.equal(
    enResolved.address,
    "Bangkok Marriott Marquis Queen's Park, Sukhumvit 22, Bangkok, Thailand",
  );
  assert.deepEqual(enResolved.location, { lat: 13.7305, lng: 100.5648 });

  // 4) Mobile bottom sheet fetchPlaceSuggestions: Thai query keeps Thai even when fetchFields returns English
  document.documentElement.lang = 'en';
  const thItems = await fetchPlaceSuggestions('โรงแรม พัทยา แมริออท');
  assert.equal(requests[requests.length - 1].language, 'th');
  assert.equal(thItems.length, 1);
  const thResolved = await thItems[0].resolve();
  assert.equal(thResolved.address, 'โรงแรม พัทยา แมริออท รีสอร์ต แอนด์ สปา, นาจอมเทียน');
  assert.deepEqual(thResolved.location, { lat: 12.8256, lng: 100.9135 });
});

test('late suggestions and detail results cannot overwrite newer typing or a disposed input', async () => {
  setup();
  const input = new Element();
  document.activeElement = input;
  let resolveSuggestions;
  let resolveDetails;
  const picks = [];
  const prediction = {
    placeId: 'old',
    text: { toString: () => 'Old' },
    toPlace: () => ({
      id: 'old',
      formattedAddress: 'Old address',
      fetchFields: () => new Promise((r) => { resolveDetails = r; }),
    }),
  };
  window.google = {
    maps: {
      places: {
        AutocompleteSessionToken: class {},
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: () =>
            new Promise((r) => { resolveSuggestions = r; }),
        },
      },
    },
  };
  const auto = attachPlaceAutocomplete(input, (p) => picks.push(p));
  input.value = 'Old';
  input.dispatchEvent(new Event('input'));
  await tick();
  const first = resolveSuggestions;
  input.value = 'New';
  input.dispatchEvent(new Event('input'));
  await tick();
  first({ suggestions: [{ placePrediction: prediction }] });
  await tick();
  assert.equal(input.getAttribute('aria-expanded'), 'false');
  resolveSuggestions({ suggestions: [{ placePrediction: prediction }] });
  await tick();
  document.body.children[0].children[0].dispatchEvent(new Event('pointerdown', { cancelable: true }));
  await tick();
  input.value = 'Changed';
  input.dispatchEvent(new Event('input'));
  resolveDetails();
  await tick();
  assert.deepEqual(picks, []);
  assert.equal(input.value, 'Changed');
  auto.dispose();
  resolveSuggestions({ suggestions: [{ placePrediction: prediction }] });
  await tick();
  assert.ok(document.body.children[0].removed);
  assert.deepEqual(picks, []);
});
