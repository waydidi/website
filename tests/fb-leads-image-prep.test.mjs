import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const loadExt = (file, extra = {}) => {
  const src = readFileSync(fileURLToPath(new URL('../extensions/fb-leads/' + file, import.meta.url)), 'utf8');
  const box = {
    URL,
    Date,
    Math,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Promise,
    Uint8Array,
    Buffer,
    TextEncoder,
    setTimeout,
    clearTimeout,
    AbortController,
    ...extra,
  };
  box.self = box;
  vm.createContext(box);
  vm.runInContext(src, box);
  return box;
};

const IP = loadExt('image-prep.js').WaydidiImagePrep;
const plain = (x) => JSON.parse(JSON.stringify(x));

test('image-prep: isAllowedImageUrl allows Facebook CDN photos and blocks off-origin, facebook.com redirectors, static UI assets, emojis, SVGs, and GIFs', () => {
  assert.equal(IP.isAllowedImageUrl('https://scontent.fbkk5-3.fna.fbcdn.net/v/t39.30808-6/12345_n.jpg?_nc_cat=101'), true);
  assert.equal(IP.isAllowedImageUrl('https://scontent-bkk1-1.xx.fbcdn.net/v/t39.30808-6/itinerary.png'), true);

  for (const bad of [
    '',
    'http://scontent.fbcdn.net/a.jpg',
    'https://evil.example.com/itinerary.jpg',
    'https://scontent.fbcdn.net.evil.com/a.jpg',
    'https://user:pass@scontent.fbcdn.net/a.jpg',
    'https://www.facebook.com/l.php?u=https%3A%2F%2Fevil.example.com%2Fa.jpg',
    'https://www.facebook.com/flx/warn/?u=https%3A%2F%2Fevil.example.com',
    'https://www.facebook.com/photo/download/?fbid=12345',
    'https://static.xx.fbcdn.net/rsrc.php/v3/y1/r/icon.png',
    'https://scontent.fbcdn.net/images/emoji.php/v9/t1/16/1f600.png',
    'https://scontent.fbcdn.net/v/t39/sticker.gif',
    'https://scontent.fbcdn.net/v/t39/vector.svg',
    'javascript:alert(1)',
    'data:image/png;base64,AAAA',
    null,
    42,
  ]) {
    assert.equal(IP.isAllowedImageUrl(bad), false, 'should reject: ' + String(bad));
  }
});

test('image-prep: fitDimensions preserves aspect ratio without upscaling', () => {
  assert.deepEqual(plain(IP.fitDimensions(800, 600, 1024)), { width: 800, height: 600 });
  assert.deepEqual(plain(IP.fitDimensions(2048, 1024, 1024)), { width: 1024, height: 512 });
  assert.deepEqual(plain(IP.fitDimensions(1000, 2000, 1024)), { width: 512, height: 1024 });
});

test('image-prep: preparePosts strips imageUrls, caps at 3 unique images, skips images on skipped posts, and tolerates failed loads', async () => {
  const seenUrls = [];
  const loader = async (url) => {
    seenUrls.push(url);
    if (url.includes('fail')) return null;
    return { mediaType: 'image/jpeg', data: Buffer.from('img:' + url).toString('base64') };
  };

  const posts = [
    {
      url: 'https://www.facebook.com/groups/111/posts/10001/',
      text: 'Please review our Thailand itinerary',
      groupName: 'Thailand Travel',
      imageUrls: [
        'https://scontent.fbcdn.net/v/1.jpg',
        'https://scontent.fbcdn.net/v/1.jpg', // duplicate
        'https://evil.example.com/nope.jpg', // blocked host
        'https://scontent.fbcdn.net/v/fail.jpg', // fails to load
        'https://scontent.fbcdn.net/v/2.jpg',
        'https://scontent.fbcdn.net/v/3.jpg', // 4th valid unique URL -> over MAX_IMAGES_PER_POST=3 (1, fail, 2 were first 3)
      ],
    },
    {
      url: 'https://www.facebook.com/groups/111/posts/10002/',
      text: 'Already answered itinerary post?',
      groupName: 'Thailand Travel',
      skip: 'already_engaged',
      imageUrls: ['https://scontent.fbcdn.net/v/skip.jpg'],
    },
    {
      url: 'https://www.facebook.com/groups/111/posts/10003/',
      text: 'Need a private driver from Phuket airport to Khao Lak',
      groupName: 'Thailand Travel',
    },
  ];

  const prepared = plain(await IP.preparePosts(posts, loader));
  assert.deepEqual(seenUrls, [
    'https://scontent.fbcdn.net/v/1.jpg',
    'https://scontent.fbcdn.net/v/fail.jpg',
    'https://scontent.fbcdn.net/v/2.jpg',
  ]);
  assert.equal('imageUrls' in prepared[0], false);
  assert.equal(prepared[0].images.length, 2);
  assert.equal(prepared[0].images[0].mediaType, 'image/jpeg');
  assert.equal('images' in prepared[1], false);
  assert.equal(prepared[1].skip, 'already_engaged');
  assert.equal('images' in prepared[2], false);
});

test('image-prep: chunkPayloads splits batches under maxBytes and trims images if a single post exceeds the byte cap', () => {
  const bigData = 'A'.repeat(20000);
  const posts = [
    { url: 'https://www.facebook.com/groups/111/posts/20001/', text: 'Itinerary 1?', groupName: 'G', images: [{ mediaType: 'image/jpeg', data: bigData }] },
    { url: 'https://www.facebook.com/groups/111/posts/20002/', text: 'Itinerary 2?', groupName: 'G', images: [{ mediaType: 'image/jpeg', data: bigData }] },
    { url: 'https://www.facebook.com/groups/111/posts/20003/', text: 'Itinerary 3?', groupName: 'G', images: [{ mediaType: 'image/jpeg', data: bigData }, { mediaType: 'image/jpeg', data: bigData }] },
  ];

  const chunks = plain(IP.chunkPayloads(posts, 25000, 25));
  assert.equal(chunks.length, 3);
  // Post 3 had 2 images (40 KB > 25 KB), so trailing image was trimmed to fit safely under 25 KB.
  assert.equal(chunks[2][0].images.length, 1);
  for (const c of chunks) {
    assert.ok(Buffer.byteLength(JSON.stringify({ posts: c }), 'utf8') <= 25000);
  }
});

test('image-prep: chunkPayloads enforces MAX_IMAGES_PER_CHUNK=9 even when total bytes are small so no images are silently dropped', () => {
  const smallImg = { mediaType: 'image/jpeg', data: 'AAAA' };
  const posts = Array.from({ length: 5 }, (_, idx) => ({
    url: `https://www.facebook.com/groups/111/posts/3000${idx}/`,
    text: `Itinerary ${idx}?`,
    groupName: 'Thailand Travel',
    images: [smallImg, smallImg, smallImg], // 3 images x 5 posts = 15 images, well under 1.1 MB
  }));

  const chunks = plain(IP.chunkPayloads(posts));
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].length, 3); // 9 images
  assert.equal(chunks[1].length, 2); // 6 images
  for (const c of chunks) {
    const imgTotal = c.reduce((sum, p) => sum + (p.images?.length ?? 0), 0);
    assert.ok(imgTotal <= IP.MAX_IMAGES_PER_CHUNK, `chunk exceeded max images: ${imgTotal}`);
  }
});

test('image-prep: fetchAndPrepareImage rejects redirect escapes, empty Content-Type, non-image content types, and oversized downloads safely', async () => {
  const compressOk = async () => ({ mediaType: 'image/jpeg', data: 'AAAA' });

  const redirectEscape = async () => ({
    ok: true,
    url: 'https://evil.example.com/steal.jpg',
    headers: new Headers({ 'content-type': 'image/jpeg' }),
    blob: async () => new Blob(['img']),
  });
  assert.equal(await IP.fetchAndPrepareImage('https://scontent.fbcdn.net/v/1.jpg', { fetch: redirectEscape, compress: compressOk }), null);

  const missingType = async () => ({
    ok: true,
    url: 'https://scontent.fbcdn.net/v/1.jpg',
    headers: new Headers(),
    blob: async () => new Blob(['img']),
  });
  assert.equal(await IP.fetchAndPrepareImage('https://scontent.fbcdn.net/v/1.jpg', { fetch: missingType, compress: compressOk }), null);

  const validFetch = async () => ({
    ok: true,
    url: 'https://scontent-bkk1-1.xx.fbcdn.net/v/1.jpg',
    headers: new Headers({ 'content-type': 'image/jpeg' }),
    blob: async () => new Blob(['img']),
  });
  assert.deepEqual(plain(await IP.fetchAndPrepareImage('https://scontent.fbcdn.net/v/1.jpg', { fetch: validFetch, compress: compressOk })), {
    mediaType: 'image/jpeg',
    data: 'AAAA',
  });

  const htmlFetch = async () => ({
    ok: true,
    headers: new Headers({ 'content-type': 'text/html' }),
    blob: async () => new Blob(['<html></html>']),
  });
  const resHtml = await IP.fetchAndPrepareImage('https://scontent.fbcdn.net/v/1.jpg', { fetch: htmlFetch, compress: compressOk });
  assert.equal(resHtml, null);

  const hugeFetch = async () => ({
    ok: true,
    headers: new Headers({ 'content-type': 'image/jpeg', 'content-length': String(20 * 1024 * 1024) }),
    blob: async () => new Blob(['x']),
  });
  const resHuge = await IP.fetchAndPrepareImage('https://scontent.fbcdn.net/v/1.jpg', { fetch: hugeFetch, compress: compressOk });
  assert.equal(resHuge, null);
});
