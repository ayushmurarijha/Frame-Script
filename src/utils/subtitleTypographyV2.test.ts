import test from 'node:test';
import assert from 'node:assert/strict';
import {
  interpolateKaraokePill,
  resolveSubtitleStrokeAndShadow,
  detectRtlDirection,
  formatCalloutNumbers,
  isAutoBoldKeyword,
  wrapCaptionByCharCap,
  computeCueEntranceTransform,
  shouldBurnSubtitlesInExport,
  buildClickableTranscriptWords,
} from './subtitleTypographyV2.ts';
import type { SceneItem, SubtitleSettings } from '../types/video';

test('interpolateKaraokePill smoothly transitions rect', () => {
  const mid = interpolateKaraokePill({ x: 0, y: 10, w: 50, h: 30 }, { x: 100, y: 10, w: 80, h: 30 }, 0.5);
  assert.ok(mid.x > 50 && mid.x < 100);
  assert.ok(mid.w > 50 && mid.w < 80);
});

test('RTL detection, number formatting, keyword auto-bold, and char wrapping work', () => {
  assert.equal(detectRtlDirection('اردو متن', 'auto'), 'rtl');
  assert.equal(detectRtlDirection('Hello world', 'auto'), 'ltr');

  assert.ok(formatCalloutNumbers('Raised $10M', 'indian').includes('Cr'));
  assert.ok(formatCalloutNumbers('Valuation ₹84 Cr', 'international').includes('$10.0M'));

  assert.equal(isAutoBoldKeyword('CRASH!'), true);
  assert.equal(isAutoBoldKeyword('ordinary'), false);

  const lines = wrapCaptionByCharCap('This is a long subtitle sentence that must wrap cleanly', 22);
  assert.ok(lines.length >= 3);
  assert.ok(lines.every((l) => l.length <= 22));
});

test('cue animations, stroke/shadow clamping, soft-track toggle, and click-to-seek transcript work', () => {
  const slide = computeCueEntranceTransform('slide-up', 0.05);
  assert.ok(slide.offsetY > 0);
  const pop = computeCueEntranceTransform('pop-bounce', 0.15);
  assert.ok(pop.scale >= 1.0);

  const stroke = resolveSubtitleStrokeAndShadow({ outlineWidth: 99, shadowBlur: -5 } as SubtitleSettings);
  assert.equal(stroke.outlineWidth, 8);
  assert.equal(stroke.shadowBlur, 0);

  assert.equal(shouldBurnSubtitlesInExport({ exportMode: 'soft-track' } as SubtitleSettings), false);
  assert.equal(shouldBurnSubtitlesInExport({ exportMode: 'burned-in' } as SubtitleSettings), true);

  const words = buildClickableTranscriptWords([
    { id: 's1', duration: 4, narration: 'Hello world' },
    { id: 's2', duration: 2, narration: 'Next beat' },
  ] as unknown as SceneItem[]);
  assert.equal(words.length, 4);
  assert.equal(words[0].globalTimeSec, 0);
  assert.equal(words[2].globalTimeSec, 4);
});
