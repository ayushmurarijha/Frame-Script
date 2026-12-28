import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activeProviders,
  fetchExternalPhotos,
  normalizeNasa,
  normalizeOpenverse,
  normalizePexels,
  normalizePixabay,
  normalizeUnsplash,
} from './photoSources.ts';
import { isAllowedHttpsUrl } from './security.ts';
import { EXTERNAL_IMAGE_HOSTS } from './photoSources.ts';

test('openverse keeps only allowlisted origins with known size', () => {
  const out = normalizeOpenverse({
    results: [
      { url: 'https://live.staticflickr.com/1/a.jpg', width: 2000, height: 1300, title: 'Stadium', license: 'by', license_version: '2.0', creator: 'Ann', tags: [{ name: 'cricket' }] },
      { url: 'https://evil.example.com/a.jpg', width: 2000, height: 1300 },
      { url: 'https://live.staticflickr.com/1/b.jpg', width: null, height: null },
    ],
  });
  assert.equal(out.length, 1);
  assert.match(out[0].credit, /Openverse · CC BY 2.0 · Ann/);
  assert.equal(out[0].description, 'cricket');
});

test('openverse accepts museum and archive hosts that are on the allowlist', () => {
  const out = normalizeOpenverse({
    results: [
      { url: 'https://images.metmuseum.org/CRDImages/as/original/DP1.jpg', width: 3000, height: 2000, title: 'Mumbai harbour' },
      { url: 'https://tile.loc.gov/storage-services/img.jpg', width: 3000, height: 2000, title: 'Archive' },
      { url: 'https://random-cdn.example.net/x.jpg', width: 3000, height: 2000, title: 'Unknown host' },
    ],
  });
  assert.equal(out.length, 2);
  for (const p of out) assert.ok(isAllowedHttpsUrl(p.url, EXTERNAL_IMAGE_HOSTS), p.url);
});

test('pexels, pixabay, unsplash, nasa normalise to delivered sizes', () => {
  const px = normalizePexels({ photos: [{ width: 4000, height: 2000, alt: 'night stadium', photographer: 'Raj', src: { large2x: 'https://images.pexels.com/x.jpg' } }] });
  assert.deepEqual([px[0].width, px[0].height], [1880, 940]);
  const pb = normalizePixabay({ hits: [{ largeImageURL: 'https://pixabay.com/get/x.jpg', imageWidth: 5000, imageHeight: 3000, tags: 'crowd, cricket', user: 'u' }] });
  assert.deepEqual([pb[0].width, pb[0].height], [1280, 768]);
  const un = normalizeUnsplash({ results: [{ urls: { raw: 'https://images.unsplash.com/photo-1?ixid=a' }, width: 6000, height: 4000, alt_description: 'stadium', user: { name: 'Sam' } }] });
  assert.match(un[0].url, /w=1920/);
  assert.equal(un[0].height, 1280);
  const na = normalizeNasa({ collection: { items: [{ data: [{ title: 'Launch', date_created: '2019-05-01T00:00:00Z' }], links: [{ href: 'https://images-assets.nasa.gov/image/A/A~thumb.jpg' }] }] } });
  assert.equal(na[0].url, 'https://images-assets.nasa.gov/image/A/A~large.jpg');
  assert.equal(na[0].year, 2019);
  for (const p of [...px, ...pb, ...un, ...na]) assert.ok(isAllowedHttpsUrl(p.url, EXTERNAL_IMAGE_HOSTS), p.url);
});

test('providers depend on keys and query, and can be disabled', () => {
  assert.deepEqual(activeProviders({}, 'ipl stadium'), ['openverse']);
  // Openverse now runs in parallel with stock providers instead of only as a fallback.
  assert.deepEqual(activeProviders({ PEXELS_API_KEY: 'k', UNSPLASH_ACCESS_KEY: 'u' }, 'isro rocket launch'), ['pexels', 'unsplash', 'openverse', 'nasa']);
  assert.deepEqual(activeProviders({ PIXABAY_API_KEY: 'p' }, 'cricket crowd'), ['pixabay', 'openverse']);
  assert.ok(activeProviders({}, 'chandrayaan landing').includes('nasa'));
  assert.deepEqual(activeProviders({ PEXELS_API_KEY: 'k', EXTRA_PHOTO_SOURCES: '0' }, 'x'), []);
});

test('one failing provider does not break the others', async () => {
  const fakeFetch = (async (url: string) => {
    if (String(url).includes('openverse')) throw new Error('down');
    return { ok: true, json: async () => ({ photos: [{ width: 3000, height: 2000, alt: 'crowd', photographer: 'P', src: { large2x: 'https://images.pexels.com/y.jpg' } }] }) };
  }) as unknown as typeof fetch;
  const out = await fetchExternalPhotos('crowd', { PEXELS_API_KEY: 'k' }, { fetchImpl: fakeFetch });
  assert.equal(out.length, 1);
  assert.equal(out[0].provider, 'pexels');
});
