import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditSelfRevelationDepth,
  validateMoralDecisionAction,
  auditNewEquilibriumContrast,
  auditSceneWeaveCrossCut,
  scoreSymphonicDialogueLayering,
} from './book05AnatomyOfStoryBatch5.ts';

test('Book 5 Batch 5 (Learnings 21-25): self-revelation, moral decision, new equilibrium, scene weave, and symphonic dialogue work', () => {
  const rev = auditSelfRevelationDepth({
    psychologicalInsight: 'Chasing vanity valuation hid shrinking ad margins',
    moralRealization: 'Small franchise partners absorb the downside when bids overheat',
  });
  assert.equal(rev.doubleRevelation, true);
  assert.equal(rev.score, 100);

  const decision = validateMoralDecisionAction({
    concreteActionTaken: 'Capped media bid and restructured revenue share',
    carriesSacrificeOrCost: true,
    followsSelfRevelation: true,
  });
  assert.equal(decision.valid, true);
  assert.equal(decision.score, 100);

  const eq = auditNewEquilibriumContrast({
    openingState: 'Unchecked bidding frenzy',
    closingState: 'Disciplined cash-flow-first broadcast market',
    direction: 'higher',
    isIrreversible: true,
  });
  assert.equal(eq.valid, true);

  const weave = auditSceneWeaveCrossCut(['league', 'broadcaster', 'league', 'advertiser', 'broadcaster']);
  assert.equal(weave.wellWoven, true);
  assert.equal(weave.distinctThreads, 3);
  assert.equal(weave.maxConsecutiveSameThread, 1);

  const sym = scoreSymphonicDialogueLayering({
    advancesStoryConflict: true,
    carriesMoralOrThematicSubtext: true,
    usesDistinctVoiceOrIdiom: true,
  });
  assert.equal(sym.symphonic, true);
  assert.equal(sym.score, 100);
});
