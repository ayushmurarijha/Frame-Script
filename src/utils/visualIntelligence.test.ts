import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDHashFromGrayscale,
  hammingDistanceHex,
  deduplicateSimilarItems,
} from './visualIntelligence.ts';

test('computeDHashFromGrayscale and hammingDistanceHex detect identical and similar hashes', () => {
  const grad = Array.from({ length: 72 }, (_, i) => (i % 9) * 28);
  const grad2 = grad.map((v) => v + 2);
  const h1 = computeDHashFromGrayscale(grad);
  const h2 = computeDHashFromGrayscale(grad2);
  assert.equal(h1.length, 16);
  assert.equal(hammingDistanceHex(h1, h2), 0);

  const inverted = grad.map((v) => 255 - v);
  const h3 = computeDHashFromGrayscale(inverted);
  assert.ok(hammingDistanceHex(h1, h3) > 30);
});

test('deduplicateSimilarItems removes near-duplicate hashes and duplicate URLs', () => {
  const items = [
    { url: 'https://images.pexels.com/a.jpg?w=800', title: 'Cricket stadium night', phash: '0000000000000000' },
    { url: 'https://images.pexels.com/b.jpg?w=800', title: 'Cricket stadium night 2', phash: '0000000000000001' },
    { url: 'https://images.pexels.com/c.jpg?w=800', title: 'Stock market chart', phash: 'ffffffffffffffff' },
  ];
  const deduped = deduplicateSimilarItems(items, 4);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].url, 'https://images.pexels.com/a.jpg?w=800');
  assert.equal(deduped[1].url, 'https://images.pexels.com/c.jpg?w=800');
});
