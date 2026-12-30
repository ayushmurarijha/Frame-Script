import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scoreSameThingOnlyDifferent,
  auditFourQuadrantAppeal,
  auditCharacterVoiceDistinctiveness,
  auditSceneConflictPolarity,
  trackRunningGagPayoffs,
} from './book04SaveTheCatBatch9.ts';

test('Book 4 Batch 9 (Learnings 41-45): same-only-different, 4-quadrant, voice distinctiveness, polarity shift, and running gag work', () => {
  const hook = scoreSameThingOnlyDifferent({
    familiarAnchor: 'Sports franchise valuation breakdown',
    freshTwist: 'Teams lose money yet trade at $1.78B',
  });
  assert.equal(hook.compelling, true);
  assert.equal(hook.score, 100);

  const quad = auditFourQuadrantAppeal({
    appealsToCasualViewers: true,
    appealsToDomainEnthusiasts: true,
    broadAgeRelevance: true,
    universalEmotionalHook: false,
  });
  assert.equal(quad.broadAppeal, true);
  assert.equal(quad.score, 75);

  const voices = auditCharacterVoiceDistinctiveness([
    { speaker: 'Buffett', sampleLine: 'Liquidity protects Berkshire during market panics.' },
    { speaker: 'Broadcaster', sampleLine: 'Advertising ratings dropped sharply across linear television.' },
  ]);
  assert.equal(voices.distinctivenessPct, 100);

  const pol = auditSceneConflictPolarity([
    { id: 's1', startCharge: '+', endCharge: '-' },
    { id: 's2', startCharge: '-', endCharge: '-' },
  ]);
  assert.deepEqual(pol.turningIds, ['s1']);
  assert.deepEqual(pol.flatIds, ['s2']);
  assert.equal(pol.turnRatePct, 50);

  const gags = trackRunningGagPayoffs([
    { id: 'g1', label: 'Cash pile counter', appearanceSceneIndices: [0, 5, 11] },
    { id: 'g2', label: 'Empty stadium', appearanceSceneIndices: [1] },
  ]);
  assert.deepEqual(gags.payoffIds, ['g1']);
  assert.deepEqual(gags.underusedIds, ['g2']);
});
