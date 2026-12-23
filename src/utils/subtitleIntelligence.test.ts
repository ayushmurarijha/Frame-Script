import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasDevanagariScript,
  resolveSubtitleFontStack,
  parseWordColorOverride,
  matchPopupEmojiForWord,
  balanceSubtitleLines,
  buildVttContent,
  buildAssContent,
  buildEnglishSrtContent,
} from './subtitleIntelligence.ts';
import type { SceneItem, SubtitleSettings } from '../types/video';

test('Devanagari detection and font shaping fallback', () => {
  assert.equal(hasDevanagariScript('भारत का सबसे बड़ा बिज़नेस'), true);
  assert.equal(hasDevanagariScript('Hello world'), false);
  const stack = resolveSubtitleFontStack('Montserrat', 'भारत');
  assert.ok(stack.startsWith('"Noto Sans Devanagari"'));
});

test('parseWordColorOverride extracts manual word color', () => {
  const r = parseWordColorOverride('{red:loss}');
  assert.equal(r.text, 'loss');
  assert.equal(r.color, '#F87171');
  const plain = parseWordColorOverride('normal');
  assert.equal(plain.text, 'normal');
  assert.equal(plain.color, undefined);
});

test('matchPopupEmojiForWord matches Shorts keywords', () => {
  assert.equal(matchPopupEmojiForWord('billion'), '💰');
  assert.equal(matchPopupEmojiForWord('crash'), '📉');
});

test('balanceSubtitleLines prevents single-word orphan on line 2', () => {
  const balanced = balanceSubtitleLines([['this', 'is', 'a', 'big'], ['moment']]);
  assert.deepEqual(balanced, [['this', 'is', 'a'], ['big', 'moment']]);
});

test('VTT, ASS, and Dual-Language English SRT exporters produce valid output', () => {
  const scenes = [{ id: '1', duration: 3, narration: 'Kyunki paisa bahut bada hai', subtitleText: 'Kyunki {green:paisa} bahut bada hai' }] as unknown as SceneItem[];
  const vtt = buildVttContent(scenes);
  assert.ok(vtt.startsWith('WEBVTT'));
  assert.ok(vtt.includes('00:00:00.000 --> 00:00:03.000'));

  const ass = buildAssContent(scenes, { fontFamily: 'Inter', size: 'medium', position: 'bottom', uppercase: false } as SubtitleSettings);
  assert.ok(ass.includes('[V4+ Styles]'));
  assert.ok(ass.includes('Dialogue: 0,0:00:00.00,0:00:03.00'));

  const enSrt = buildEnglishSrtContent(scenes);
  assert.ok(enSrt.toLowerCase().includes('because'));
  assert.ok(enSrt.toLowerCase().includes('money'));
});
