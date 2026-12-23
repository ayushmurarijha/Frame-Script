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
