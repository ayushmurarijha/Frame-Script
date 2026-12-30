import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateTitleThumbnailRepetition,
  evaluateMobileTitleLength,
  checkFaceFirstThumbnail,
  checkThumbnailWordCount,
  buildFaceCutoutEnhancePreset,
} from './packagingLabBatch3.ts';

test('Batch 3 (11-12): zero-repetition validator and 50-char mobile title meter work', () => {
  const rep = validateTitleThumbnailRepetition('IPL Value $20.6B Kaise Hui?', '$20.6B CRASH');
  assert.equal(rep.hasRepetition, true);
  assert.deepEqual(rep.repeatedNumbers, ['20.6']);

  const clean = validateTitleThumbnailRepetition('Loss Ke Baad Bhi IPL Itna Mehenga Kyun?', '$20.6B');
  assert.equal(clean.hasRepetition, false);

  assert.equal(evaluateMobileTitleLength('Short Hinglish Title').status, 'green');
  assert.equal(evaluateMobileTitleLength('A'.repeat(48)).status, 'yellow');
  const red = evaluateMobileTitleLength('A'.repeat(56));
  assert.equal(red.status, 'red');
  assert.equal(red.overflowChars, 6);
});

test('Batch 3 (13-15): face-first check, 1-2 word guard, and face-cutout enhancer work', () => {
  assert.equal(checkFaceFirstThumbnail({ hasRecognizableFace: false, isChartOrVectorOnly: true }).passed, false);
  assert.equal(checkFaceFirstThumbnail({ hasRecognizableFace: true }).passed, true);

  assert.equal(checkThumbnailWordCount('$377B CASH').passed, true);
  assert.equal(checkThumbnailWordCount('WHY WARREN BUFFETT HOLDS CASH').passed, false);

  const preset = buildFaceCutoutEnhancePreset('high-contrast-amber');
  assert.ok(preset.cssFilter.includes('contrast('));
  assert.equal(preset.rimLightColor, '#F59E0B');
});
