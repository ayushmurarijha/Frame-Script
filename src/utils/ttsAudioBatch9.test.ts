import test from 'node:test';
import assert from 'node:assert/strict';
import {
  preprocessNumbersForTts,
  upsertPronunciationRule,
  applyPronunciationDictionary,
  CALM_INDIAN_DOC_VOICE_PRESET,
  buildSingleSceneRerenderRequest,
  recordVoiceTakeAB,
  selectActiveVoiceTake,
} from './ttsAudioBatch9.ts';

test('Batch 9 (41-45): phonetic numbers, Indian dictionary, calm preset, single-scene re-render, and A/B takes work', () => {
  const spoken = preprocessNumbersForTts('Berkshire holds $377B, deal is ₹48,390 Cr, growth 18.8%.');
  assert.ok(spoken.includes('377 billion dollars'));
  assert.ok(spoken.includes('48,390 crore rupees'));
  assert.ok(spoken.includes('18.8 percent'));

  const dict = upsertPronunciationRule({ BCCI: 'B C C I' }, 'JioStar', 'Jio Star');
  assert.equal(applyPronunciationDictionary('JioStar and BCCI signed.', dict), 'Jio Star and B C C I signed.');

  assert.equal(CALM_INDIAN_DOC_VOICE_PRESET.speechRate, 0.96);

  const req = buildSingleSceneRerenderRequest({
    sceneId: 's4',
    text: 'JioStar paid ₹48,390 Cr to BCCI.',
    pronunciationDict: dict,
  });
  assert.equal(req.sceneId, 's4');
  assert.ok(req.ttsReadyText.includes('Jio Star'));
  assert.ok(req.ttsReadyText.includes('48,390 crore rupees'));

  let ab = recordVoiceTakeAB({ activeTakeId: null, takes: [] }, { audioBase64: 'AAA', durationSec: 4.2 });
  ab = recordVoiceTakeAB(ab, { audioBase64: 'BBB', durationSec: 3.9 });
  assert.equal(ab.takes.length, 2);
  assert.equal(ab.activeTakeId, 'take-b');
  ab = selectActiveVoiceTake(ab, 'take-a');
  assert.equal(ab.activeTakeId, 'take-a');
});
