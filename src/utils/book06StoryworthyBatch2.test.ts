import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditButAndThereforeCausality,
  auditPresentTenseImmediacy,
  detectThesisStatementOpening,
  auditSurpriseVsSuspenseTiming,
  scoreContrastAndIronyBeat,
} from './book06StoryworthyBatch2.ts';

test('Book 6 Batch 2 (Learnings 6-10): causality, present tense, no-thesis opening, surprise/suspense, and irony work', () => {
  const causality = auditButAndThereforeCausality([
    { fromBeat: 'Hook', toBeat: 'Cash pile', connectorType: 'but' },
    { fromBeat: 'Cash pile', toBeat: 'Buyback', connectorType: 'therefore' },
    { fromBeat: 'Buyback', toBeat: 'Filler', connectorType: 'and-then' },
  ]);
  assert.equal(causality.causalCount, 2);
  assert.equal(causality.flatCount, 1);

  const tense = auditPresentTenseImmediacy({
    usesLiveSceneFraming: true,
    avoidsDistantHindsight: true,
    keepsActionActive: true,
  });
  assert.equal(tense.immediate, true);

  const thesis = detectThesisStatementOpening('In this video we will examine IPL rights.');
  assert.equal(thesis.flagged, true);

  const suspense = auditSurpriseVsSuspenseTiming({
    foreshadowedCluesCount: 2,
    hasEarnedTwist: true,
    avoidsCheapSpoiler: true,
  });
  assert.equal(suspense.balanced, true);

  const irony = scoreContrastAndIronyBeat({
    expectation: 'Higher TV ratings lift ad revenue',
    actualOutcome: 'Ratings fell 18.8% while valuations hit $20.6B',
    hasReversal: true,
  });
  assert.equal(irony.sharpIrony, true);
  assert.equal(irony.score, 100);
});
