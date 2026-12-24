import assert from 'node:assert/strict';
import test from 'node:test';
import { pickVersusSides } from './versusSides.ts';

test('identical sides fall back to a different beat', () => {
  const r = pickVersusSides({ metricStart: 'Linear TV -18.8%', metricEnd: 'LINEAR TV -18.8%', beats: ['Linear TV -18.8%', 'Connected TV +26%'] });
  assert.equal(r.left, 'Linear TV -18.8%');
  assert.equal(r.right, 'Connected TV +26%');
});
test('normal cards are unchanged', () => {
  assert.deepEqual(pickVersusSides({ metricStart: 'Old', metricEnd: 'New', beats: [] }), { left: 'Old', right: 'New' });
});
test('no distinct text still returns something', () => {
  assert.equal(pickVersusSides({ beats: ['Same'] }).right, 'BREAKTHROUGH');
});
