import assert from 'node:assert/strict';
import test from 'node:test';
import { splitSentences } from './sentences.ts';
import {
  applyPacingSplits,
  splitNarrationAtSentences,
  splitNarrationBalanced,
} from './pacingCheck.ts';
import type { SceneItem } from '../types/video.ts';

test('decimals are never cut: 16.8 stays together', () => {
  const t = 'JioStar ke CEO ne kaha ki lagbhag 16.8 million dollar per match unsustainable hai. Doosra sentence yahan hai.';
  const s = splitSentences(t);
  assert.equal(s.length, 2);
  assert.ok(s[0].includes('16.8 million'));
  assert.ok(!s.some((x) => /^8 million/.test(x)));
});

test('Rs. and other abbreviations do not end a sentence', () => {
  assert.equal(splitSentences('Rs. 48,390 crore ka deal hua. Phir kuch badla.').length, 2);
  assert.equal(splitSentences('Dr. Rao ne kaha. Theek hai.').length, 2);
});

test('questions, exclamations and trailing quotes still split', () => {
  const s = splitSentences('Ye kaise possible hai? Bilkul nahi! "Sach hai." Aakhri line');
  assert.equal(s.length, 4);
});

test('pacing splitter keeps 20.6 and 1.78 intact', () => {
  const long =
    'IPL ki business value 20.6 billion dollar hai aur ek team 1.78 billion dollar mein bik gayi, jabki brand value sirf 680 million dollar hai. ' +
    'Ye farq kyun hai ye hum aage dekhenge aur phir samjhenge ki khareedar kya soch rahe hain aaj kal.';
  const parts = splitNarrationAtSentences(long, 22);
  assert.ok(parts.every((p) => !/^\d+ (billion|million)/.test(p)));
  assert.ok(parts.join(' ').includes('20.6 billion'));
  assert.ok(parts.join(' ').includes('1.78 billion'));
});

test('balanced splitter cuts a single short sentence into equal parts', () => {
  const t = 'Aur sabse dilchasp baat ye hai ki JioStar ke sports CEO ne khud kaha ki ye keemat ab commercially mushkil hai';
  const parts = splitNarrationBalanced(t, 2);
  assert.equal(parts.length, 2);
  assert.equal(parts.join(' '), t);
  assert.ok(parts.every((p) => p.split(' ').length >= 4));
});

test('long-by-voice single sentence scene is now split (button no longer does nothing)', () => {
  const scene = {
    id: 's1',
    narration: 'Aur sabse dilchasp baat ye hai ki JioStar ke sports CEO ne khud kaha ki ye keemat ab commercially mushkil hai',
    duration: 14,
    visualType: 'stat-card',
    cameraMotion: 'zoom-in',
  } as unknown as SceneItem;
  let n = 0;
  const res = applyPacingSplits([scene], () => `new-${++n}`);
  assert.equal(res.splitCount, 1);
  assert.ok(res.scenes.length >= 2);
  assert.equal(res.scenes[0].id, 's1');
});
