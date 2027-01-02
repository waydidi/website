import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vite = await createServer({ root, configFile: false, appType: 'custom', resolve: { alias: { '@': root } }, server: { middlewareMode: true } });
after(() => vite.close());

const rules = await vite.ssrLoadModule('/lib/post-helper-rules.ts');
const replierSource = await readFile(new URL('../extensions/fb-leads/replier.js', import.meta.url), 'utf8');

function loadReplier() {
  const sandbox = {
    window: {},
    globalThis: {},
    setTimeout,
    clearTimeout,
    Promise,
    Date,
    RegExp,
    String,
    Object,
    Array,
    Math,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(replierSource, sandbox, { filename: 'replier.js' });
  return sandbox.WaydidiLeads;
}

const replier = loadReplier();

test('extensions/fb-leads/replier.js stripPromotionalSignoff matches lib/post-helper-rules.ts across all signoff and CTA cases', () => {
  const cases = [
    [
      'Karon is calmer for families.\n\nMore honest Thailand route tips and local travel notes at Waydidi Travel.',
      'Karon is calmer for families.',
    ],
    [
      'Karon is calmer for families.\n\nFor more real local Thailand tips and easy route ideas, check out Waydidi Travel.',
      'Karon is calmer for families.',
    ],
    [
      'Karon is calmer for families.\n\nAlways happy to share local Thailand shortcuts like this over at Waydidi Travel.',
      'Karon is calmer for families.',
    ],
    [
      'Go before 9am to avoid crowds. More honest Thailand route tips and local travel notes at Waydidi Travel! 😊',
      'Go before 9am to avoid crowds.',
    ],
    [
      'Go before 9am. Follow Waydidi Travel for more Phuket route ideas and local travel advice.',
      'Go before 9am.',
    ],
    [
      'Para 1.\n\nPara 2 is useful. Check out Waydidi Travel for more Thailand tips.',
      'Para 1.\n\nPara 2 is useful.',
    ],
    [
      'Kata is great.\n\nCheck out Waydidi Travel for more tips.\n\nMore honest Thailand route tips and local travel notes at Waydidi Travel.',
      'Kata is great.',
    ],
    [
      'More honest Thailand route tips and local travel notes at Waydidi Travel.',
      'More honest Thailand route tips and local travel notes at Waydidi Travel.',
    ],
    [
      'Private car takes 2 hours.\n\nDrop your dates here or message WhatsApp +66 63 206 4884 and we\'ll confirm the exact all-in fare.',
      'Private car takes 2 hours.\n\nDrop your dates here or message WhatsApp +66 63 206 4884 and we\'ll confirm the exact all-in fare.',
    ],
    [
      'Check out Waydidi Travel rates at https://waydidi.com for fixed private transfers.',
      'Check out Waydidi Travel rates at https://waydidi.com for fixed private transfers.',
    ],
    [
      'Waydidi Travel can help plan and arrange the full itinerary for your family.',
      'Waydidi Travel can help plan and arrange the full itinerary for your family.',
    ],
    [
      'Private car takes 2 hours.\n\nMessage WhatsApp +66 63 206 4884.\n\nMore honest Thailand route tips and local travel notes at Waydidi Travel.',
      'Private car takes 2 hours.\n\nMessage WhatsApp +66 63 206 4884.',
    ],
  ];

  for (const [input, expected] of cases) {
    const serverOut = rules.stripPromotionalSignoff(input);
    const extOut = replier.stripPromotionalSignoff(input);
    assert.equal(serverOut, expected, `server mismatch for: ${input}`);
    assert.equal(extOut, expected, `extension mismatch for: ${input}`);
    assert.equal(extOut, serverOut, `parity mismatch for: ${input}`);
  }
});

test('extensions/fb-leads/replier.js fillComment strips promotional signoff before inserting text into comment box', async () => {
  let inserted = '';
  const box = {
    textContent: '',
    focus() {},
    dispatchEvent() {},
  };
  const doc = {
    execCommand(cmd, _ui, value) {
      if (cmd === 'insertText') {
        inserted = value;
        box.textContent = value;
      }
      return true;
    },
  };

  const status = await replier.fillComment(
    doc,
    box,
    'Karon Beach is calmer for kids.\n\nMore honest Thailand route tips and local travel notes at Waydidi Travel.',
  );
  assert.equal(status, 'filled');
  assert.equal(inserted, 'Karon Beach is calmer for kids.');
  assert.doesNotMatch(box.textContent, /Waydidi Travel/);
});
