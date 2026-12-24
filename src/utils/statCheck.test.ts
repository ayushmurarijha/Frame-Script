import assert from 'node:assert/strict';
import test from 'node:test';
import { applyStatFixes, findStatMismatches, suggestStatFromNarration } from './statCheck.ts';
import type { SceneItem } from '../types/video.ts';

const scene = (id: string, narration: string, extra: Partial<SceneItem> = {}) =>
  ({ id, narration, subtitleText: narration, photoCaption: '', calloutStat: '', visualType: 'stat-card', ...extra }) as unknown as SceneItem;

test('flags a card number the narrator never says', () => {
  const s = [scene('a', 'BCCI ko lagbhag 118 crore rupaye ek match ke mile.', { calloutStat: 'RS 64 CR / MATCH' })];
  const issues = findStatMismatches(s);
  assert.equal(issues.length, 1);
  assert.deepEqual(issues[0].badNumbers, ['64']);
  assert.equal(issues[0].suggestion, '118 CRORE');
});

test('correct numbers, commas, decimals and neighbours pass', () => {
  const s = [
    scene('a', 'Rights 48,390 crore ke the.', { calloutStat: 'Rs 48,390 CRORE' }),
    scene('b', 'Per match 13.2 million dollar se 11.5 million.', { photoCaption: '$13.2M → $11.5M (-13%)' }),
    scene('c', 'Ye 13 percent kam hai.'),
  ];
  assert.deepEqual(findStatMismatches(s), []);
});

test('small labels like JAWAB 3 and 3X are not claims', () => {
  const s = [scene('a', 'Teesra jawab sabse ajeeb hai.', { calloutStat: 'JAWAB 3 · 3X' })];
  assert.deepEqual(findStatMismatches(s), []);
});

test('headline mismatch is found and fixed', () => {
  const s = [
    scene('a', 'Star India ne TV rights lagbhag 23,575 crore rupaye mein liye.', {
      storyMotion: { template: 'timeline-reel', headline: 'TV: Rs 18,898 CR', beats: [] } as never,
    }),
  ];
  assert.equal(findStatMismatches(s).length, 1);
  const res = applyStatFixes(s);
  assert.equal(res.fixedCount, 1);
  assert.equal(res.scenes[0].storyMotion?.headline, '23,575 CRORE');
  assert.deepEqual(findStatMismatches(res.scenes), []);
  assert.equal(s[0].storyMotion?.headline, 'TV: Rs 18,898 CR', 'input is not mutated');
});

test('suggestion prefers a number with a unit', () => {
  assert.equal(suggestStatFromNarration('Saal 2022 mein 48,390 crore rupaye ki nilaami hui'), '48,390 CRORE');
  assert.equal(suggestStatFromNarration('Ratings 18.8 percent gir gayi'), '18.8%');
  assert.equal(suggestStatFromNarration('Koi number nahi'), '');
});
