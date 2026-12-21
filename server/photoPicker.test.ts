import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDistinctPicker } from './photoPicker.ts';

const p = (n: number) => ({ url: `u${n}`, proxyUrl: `p${n}` });

describe('createDistinctPicker', () => {
  it('prefers unused photos from the top results', () => {
    const pick = createDistinctPicker<ReturnType<typeof p>>();
    const pool = [p(1), p(2), p(3), p(4), p(5), p(6)];
    assert.equal(pick('a', pool)!.url, 'u1');
    assert.equal(pick('a', pool)!.url, 'u2');
    assert.equal(pick('a', pool)!.url, 'u3');
  });
  it('reuses the best matches instead of drifting to weak results', () => {
    const pick = createDistinctPicker<ReturnType<typeof p>>();
    const pool = [p(1), p(2), p(3), p(4), p(5), p(6)];
    for (let i = 0; i < 3; i++) pick('a', pool);
    const next = Array.from({ length: 6 }, () => pick('a', pool)!.url);
    assert.ok(next.every((u) => ['u1', 'u2', 'u3'].includes(u)), next.join(','));
  });
  it('respects photos used in earlier chapters', () => {
    const pick = createDistinctPicker<ReturnType<typeof p>>(['u1', 'p1']);
    assert.equal(pick('a', [p(1), p(2)])!.url, 'u2');
  });
  it('handles empty pools', () => {
    assert.equal(createDistinctPicker()('a', []), undefined);
  });
});
