import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePhotoYear, scorePhotoQuality } from './photoQuality.ts';

const base = { nativeW: 2400, nativeH: 1600, metadata: 'wankhede stadium mumbai ipl match', query: 'ipl stadium' };

test('modern sharp photo outranks old soft one', () => {
  const sharp = scorePhotoQuality({ ...base, year: 2023 });
  const soft = scorePhotoQuality({ ...base, nativeW: 900, nativeH: 700, year: 1998 });
  assert.ok(sharp > soft + 30);
});

test('logos, screenshots and collages are penalised unless requested', () => {
  assert.ok(scorePhotoQuality({ ...base, metadata: 'ipl logo svg' }) < scorePhotoQuality(base) - 40);
  assert.ok(scorePhotoQuality({ ...base, metadata: 'ipl team collage' }) < scorePhotoQuality(base) - 40);
  const asked = scorePhotoQuality({ ...base, metadata: 'ipl logo', query: 'ipl logo' });
  assert.ok(asked > scorePhotoQuality({ ...base, metadata: 'ipl logo' }));
});

test('year parsing', () => {
  assert.equal(parsePhotoYear('2021:04:09 18:22:01'), 2021);
  assert.equal(parsePhotoYear('Taken in 1987'), 1987);
  assert.equal(parsePhotoYear(''), null);
});
