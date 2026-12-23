import test from 'node:test';
import assert from 'node:assert/strict';
import { checkHook } from './hookCheck.ts';
import { collectSourceCues, extractSourceLabel } from './sourceChips.ts';
import { applyPacingSplits, checkPacing, splitNarrationAtSentences } from './pacingCheck.ts';
import type { SceneItem } from '../types/video';

const scene = (over: Partial<SceneItem>): SceneItem =>
  ({
    id: 's1',
    narration: '',
    subtitleText: '',
    visualType: 'cinematic',
    celebrityName: '',
    photoCaption: '',
    selectedPhotoUrl: '',
    cameraMotion: 'zoom-in',
    duration: 4,
    audioStatus: 'ready',
    ...over,
  }) as unknown as SceneItem;

test('hook check flags greeting openers and passes a strong hook', () => {
  const bad = checkHook('Namaste dosto, aaj ke video mein hum IPL ke baare mein baat karenge. Like aur subscribe karein.');
  assert.ok(bad.findings.some((f) => f.severity === 'bad'));
  assert.ok(bad.score < 60);
  const good = checkHook(
    'Ek IPL team ki value 2025 mein 18,000 crore thi. Lekin kya aapko pata hai ki zyaadatar team loss mein kyun hain? Is raaz ke peeche ek simple formula hai.',
  );
  assert.equal(good.findings[0].severity, 'good');
  assert.ok(good.score >= 80);
});

test('source label extraction', () => {
  assert.equal(extractSourceLabel('Bar chart of brand values. Source: Brand Finance 2025'), 'Brand Finance 2025');
  assert.equal(extractSourceLabel('Source: Houlihan Lokey; zoom in'), 'Houlihan Lokey');
  assert.equal(extractSourceLabel('Just a stadium shot'), null);
  const long = extractSourceLabel('Source: ' + 'Very Long Institute Name '.repeat(6)) as string;
  assert.ok(long.length <= 55 && long.endsWith('…'));
  const cues = collectSourceCues(['a', 'Source: BCCI', 'b', 'source: ESPNcricinfo'], [0, 10, 20, 30]);
  assert.deepEqual(cues, [
    { text: 'BCCI', wordIndex: 10 },
    { text: 'ESPNcricinfo', wordIndex: 30 },
  ]);
});

test('sentence splitting keeps pieces under the word cap', () => {
  const text =
    'Pehla sentence yahan hai jo kaafi lamba chal raha hai aur rukne ka naam nahi le raha. Doosra sentence bhi kaafi bada hai aur isme kaafi saari details hain. Teesra chhota hai.';
  const parts = splitNarrationAtSentences(text, 20);
  assert.ok(parts.length >= 2);
  for (const p of parts) assert.ok(p.split(/\s+/).length <= 20, p);
  assert.equal(parts.join(' ').replace(/\s+/g, ' '), text);
});

test('pacing guard detects and splits long scenes', () => {
  const long =
    'BCCI ne 2023 mein media rights bechne ka faisla kiya aur isse kamai kaafi badh gayi. Is deal ki value kai hazaar crore thi aur sabko hairaani hui. Phir sponsors ne bhi paisa lagana shuru kiya. Ye sab milakar ek bada business ban gaya.';
  const scenes = [scene({ id: 'a', narration: long, duration: 14 }), scene({ id: 'b', narration: 'Chhota scene hai.', duration: 20 })];
  const issues = checkPacing(scenes);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].sceneId, 'a');

  let n = 0;
  const res = applyPacingSplits(
    [scene({ id: 'a', narration: long, duration: 14, calloutStat: '₹48,390 CR', sfxCues: ['whoosh'], source: 'BCCI' })],
    () => `new${++n}`,
  );
  assert.equal(res.splitCount, 1);
  assert.ok(res.scenes.length >= 2);
  assert.equal(res.scenes[0].id, 'a');
  assert.equal(res.scenes[0].calloutStat, '₹48,390 CR');
  assert.equal(res.scenes[1].calloutStat, undefined);
  assert.equal(res.scenes[1].sfxCues, undefined);
  assert.equal(res.scenes[1].audioStatus, 'idle');
  assert.notEqual(res.scenes[1].cameraMotion, res.scenes[0].cameraMotion);
  assert.equal(res.scenes.map((s) => s.narration).join(' '), long);
  assert.equal(checkPacing(res.scenes).length, 0);
});

import { buildSourcesBlock, findUnsourcedNumbers, withSourcesBlock } from './sourceList.ts';

test('sources block dedupes and refreshes instead of duplicating', () => {
  const sc = [scene({ source: 'BCCI' }), scene({ source: 'Brand Finance' }), scene({ source: 'bcci' }), scene({})];
  assert.equal(buildSourcesBlock(sc), 'Sources:\n- BCCI\n- Brand Finance');
  const once = withSourcesBlock('Desc line\n\n0:00 Intro', sc);
  const twice = withSourcesBlock(once, sc);
  assert.equal(once, twice);
  assert.equal(withSourcesBlock('Only desc', [scene({})]), 'Only desc');
});

test('numbers without a nearby source are reported', () => {
  const sc = [
    scene({ id: '1', calloutStat: '20.6 BILLION' }),
    scene({ id: '2', source: 'Houlihan Lokey' }),
    scene({ id: '3', calloutStat: '-8%' }),
    scene({ id: '4' }),
    scene({ id: '5' }),
    scene({ id: '6', visualType: 'stat-card' }),
  ];
  assert.deepEqual(findUnsourcedNumbers(sc).map((c) => c.sceneId), ['1', '6']);
});

import { pickThumbnailCandidates } from './thumbnailPicker.ts';

test('thumbnail picker prefers loaded photos with short stats, skips stickman and duplicates', () => {
  const sc = [
    scene({ id: 'a', visualType: 'stickman', narration: 'intro' }),
    scene({ id: 'b', visualType: 'celebrity', selectedPhotoUrl: 'p1', calloutStat: '$30 BILLION', narration: 'ye ek gamble tha', duration: 5 }),
    scene({ id: 'c', visualType: 'cinematic', selectedPhotoUrl: 'p1', narration: 'same photo again' }),
    scene({ id: 'd', visualType: 'cinematic', selectedPhotoUrl: '', narration: 'no photo yet' }),
    scene({ id: 'e', visualType: 'cinematic', selectedPhotoUrl: 'p2', narration: 'stadium' }),
  ];
  const picks = pickThumbnailCandidates(sc, (s) => !!s.selectedPhotoUrl, () => 1.2, 4);
  assert.equal(picks[0].sceneId, 'b');
  assert.ok(Math.abs(picks[0].timeSec - 2.2) < 1e-9);
  assert.equal(picks.filter((p) => p.sceneId === 'c').length, 0);
  assert.ok(picks.findIndex((p) => p.sceneId === 'e') < picks.findIndex((p) => p.sceneId === 'a'));
});
