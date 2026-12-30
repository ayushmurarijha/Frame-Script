import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_THE_CAT_15_BEATS,
  auditBeatSheetFifteenBeats,
  trackEmotionalChangePerScene,
  validatePosterImageVisualHook,
  auditRewritePassChecklist,
  evaluateSaveTheCatShipGate,
} from './book04SaveTheCatBatch10.ts';

test('Book 4 Batch 10 (Learnings 46-50): 15-beat gate, emotional change, poster hook, rewrite passes, and ship gate work', () => {
  const beats = auditBeatSheetFifteenBeats([...SAVE_THE_CAT_15_BEATS]);
  assert.equal(beats.complete, true);
  assert.equal(beats.coveragePct, 100);

  const emo = trackEmotionalChangePerScene([
    { id: 's1', startEmotion: 'curiosity', endEmotion: 'shock' },
    { id: 's2', startEmotion: 'dread', endEmotion: 'dread' },
  ]);
  assert.deepEqual(emo.shiftedIds, ['s1']);
  assert.deepEqual(emo.staticIds, ['s2']);
  assert.equal(emo.shiftRatePct, 50);

  const poster = validatePosterImageVisualHook({
    hasSingleFocalSubject: true,
    instantEmotionalRead: true,
    signalsGenreOrStakes: true,
    minimalTextOverlay: true,
  });
  assert.equal(poster.posterReady, true);
  assert.equal(poster.score, 100);

  const rewrite = auditRewritePassChecklist({
    characterVoicePassDone: true,
    expositionTrimPassDone: true,
    boardPacingPassDone: true,
    dialogueTightenPassDone: true,
  });
  assert.equal(rewrite.ready, true);
  assert.equal(rewrite.score, 100);

  const gate = evaluateSaveTheCatShipGate({
    hasStrongLogline: true,
    deliversGenrePromise: true,
    beatSheetComplete: true,
    honorsCovenantOfArc: true,
    hasPrimalStakes: true,
  });
  assert.equal(gate.readyToShip, true);
  assert.equal(gate.score, 100);
});
