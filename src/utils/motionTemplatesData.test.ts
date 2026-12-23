import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseChartDataPoints,
  parsePieSlices,
  resolveFirstAppearanceLowerThird,
} from './motionTemplatesData.ts';
import type { SceneItem } from '../types/video';

test('parseChartDataPoints parses JSON arrays and key:value strings', () => {
  const fromJson = parseChartDataPoints('[{"label":"2020","value":10},{"label":"2025","value":50}]');
  assert.equal(fromJson.length, 2);
  assert.equal(fromJson[1].value, 50);

  const fromKv = parseChartDataPoints('2021: 120, 2022: 240, 2023: 390');
  assert.equal(fromKv.length, 3);
  assert.equal(fromKv[2].label, '2023');
  assert.equal(fromKv[2].value, 390);
});

test('parsePieSlices assigns colors and positive values', () => {
  const slices = parsePieSlices('Digital: 62, TV: 38');
  assert.equal(slices.length, 2);
  assert.equal(slices[0].label, 'Digital');
  assert.ok(slices[0].color.startsWith('#'));
});

test('resolveFirstAppearanceLowerThird only triggers on first appearance of a person', () => {
  const scenes = [
    { id: '1', visualType: 'celebrity', celebrityName: 'Lalit Modi', photoCaption: 'Lalit Modi · Former IPL Commissioner' },
    { id: '2', visualType: 'celebrity', celebrityName: 'Lalit Modi', photoCaption: 'Lalit Modi · Former IPL Commissioner' },
  ] as unknown as SceneItem[];
  const first = resolveFirstAppearanceLowerThird(scenes, 0);
  const second = resolveFirstAppearanceLowerThird(scenes, 1);
  assert.deepEqual(first, { name: 'Lalit Modi', role: 'Former IPL Commissioner' });
  assert.equal(second, null);
});
