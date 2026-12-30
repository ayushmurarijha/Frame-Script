import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scoreLoglineIrony,
  classifySaveTheCatGenre,
  auditOpeningFinalImageMirror,
  checkSaveTheCatBeat,
  validateCatalystTiming,
} from './book04SaveTheCatBatch1.ts';

test('Book 4 Batch 1 (Learnings 1-5): logline irony, genre, opening/final mirror, empathy beat, and catalyst timing work', () => {
  const logline = scoreLoglineIrony(
    'While Wall Street chased AI highs, Warren Buffett secretly hoarded $377 billion in cash before passing.',
  );
  assert.equal(logline.hasIronyContrast, true);
  assert.equal(logline.hasStakes, true);
  assert.equal(logline.score, 100);

  const genre = classifySaveTheCatGenre('Why did Berkshire secretly hoard $377B in cash?');
  assert.equal(genre.genre, 'whydunit');

  const mirror = auditOpeningFinalImageMirror({
    openingImage: 'Packed stadium cheering record TV ratings',
    finalImage: 'Empty broadcast studio facing a 2028 auction reset',
    showsTransformation: true,
  });
  assert.equal(mirror.hasContrast, true);
  assert.equal(mirror.mirrorScore, 100);

  const cat = checkSaveTheCatBeat({ hasEmpathyBeat: true, beatSceneIndex: 1, totalScenes: 12 });
  assert.equal(cat.valid, true);

  const catalyst = validateCatalystTiming(1, 10);
  assert.equal(catalyst.positionPct, 10);
  assert.equal(catalyst.onBeat, true);
});
