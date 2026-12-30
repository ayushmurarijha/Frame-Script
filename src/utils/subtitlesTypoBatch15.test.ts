import test from 'node:test';
import assert from 'node:assert/strict';
import {
  wrapHinglishSubtitleLines,
  dragRetimeWordBoundary,
  tokenizeSubtitleHighlights,
  buildLocalFontOptions,
  DOCUMENTARY_CLEAN_SUBTITLE_PRESET,
} from './subtitlesTypoBatch15.ts';

test('Batch 15 (71-75): Hinglish wrapping, drag-retiming, auto-highlight, local fonts, and documentary preset work', () => {
  const lines = wrapHinglishSubtitleLines('IPL teams itne mehenge kyun bik rahi hain aaj?', 26);
  assert.equal(lines.length, 2);
  assert.ok(!lines[0].toLowerCase().endsWith('kyun'));

  const words = [
    { word: 'IPL', startSec: 0, endSec: 0.4 },
    { word: 'valuation', startSec: 0.4, endSec: 1.0 },
  ];
  const retimed = dragRetimeWordBoundary(words, 1, 'start', 0.2, 2.0);
  assert.equal(retimed[1].startSec, 0.4); // clamped to prev end

  const tokens = tokenizeSubtitleHighlights('BCCI signed $20.6B deal with JioStar.');
  assert.equal(tokens[0].highlight, 'entity');
  assert.equal(tokens[2].highlight, 'number');
  assert.equal(tokens[5].highlight, 'entity');

  const fonts = buildLocalFontOptions(['Bebas_Neue.ttf', '../bad.ttf', 'Inter-Bold.woff2', 'readme.txt']);
  assert.equal(fonts.length, 2);
  assert.equal(fonts[0].family, 'Bebas Neue');
  assert.equal(fonts[1].format, 'woff2');

  assert.equal(DOCUMENTARY_CLEAN_SUBTITLE_PRESET.animation, 'fade-subtle');
});
