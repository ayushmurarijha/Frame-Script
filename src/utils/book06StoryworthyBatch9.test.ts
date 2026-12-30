import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditFinalLineEcho,
  auditBRollMotivation,
  auditTensionReleasePacing,
  scoreAudienceStandInClarity,
  validateExportNarrativeLock,
} from './book06StoryworthyBatch9.ts';

test('Book 6 Batch 9 (Learnings 41-45): final echo, b-roll motivation, tension pacing, stand-in clarity, and export lock work', () => {
  const echo = auditFinalLineEcho({
    openingOrMidMotif: 'cash fortress',
    closingLine: 'That cash fortress bought freedom when rivals ran out of time.',
    reframesMeaning: true,
  });
  assert.equal(echo.valid, true);
  assert.equal(echo.hasEcho, true);

  const broll = auditBRollMotivation([
    { id: 'b1', motivatedByBeat: true },
    { id: 'b2', motivatedByBeat: false },
  ]);
  assert.deepEqual(broll.motivatedIds, ['b1']);
  assert.deepEqual(broll.decorativeIds, ['b2']);
  assert.equal(broll.motivationPct, 50);

  const pacing = auditTensionReleasePacing({
    tensionBeats: 4,
    releaseBeats: 2,
  });
  assert.equal(pacing.balanced, true);
  assert.equal(pacing.releaseRatioPct, 33);

  const clarity = scoreAudienceStandInClarity({
    definesKeyTerms: true,
    statesGoalPlainly: true,
    lowJargonDensity: true,
  });
  assert.equal(clarity.clearToOutsiders, true);
  assert.equal(clarity.score, 100);

  const lock = validateExportNarrativeLock({
    hookReady: true,
    stakesEstablished: true,
    twistFair: true,
    endingBufferValid: true,
  });
  assert.equal(lock.ready, true);
  assert.deepEqual(lock.blockers, []);
});
