import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRUBY_22_STEPS,
  auditTwentyTwoStepCoverage,
  auditCharacterWebSymmetry,
  auditSceneDialogueEconomy,
  scoreMoralArgumentToPlotUnity,
  evaluateAnatomyOfStoryShipGate,
} from './book05AnatomyOfStoryBatch10.ts';

test('Book 5 Batch 10 (Learnings 46-50): 22-step gate, web symmetry, dialogue economy, moral-plot unity, and ship gate work', () => {
  const steps = auditTwentyTwoStepCoverage([...TRUBY_22_STEPS]);
  assert.equal(steps.complete, true);
  assert.equal(steps.coveragePct, 100);

  const sym = auditCharacterWebSymmetry({ heroSideCount: 2, opponentSideCount: 3 });
  assert.equal(sym.balanced, true);

  const econ = auditSceneDialogueEconomy([
    'Cash reserves crossed $377 billion.',
    'Wall Street called it overly cautious.',
    'Then the market cracked.',
  ]);
  assert.equal(econ.economical, true);
  assert.equal(econ.bloatedIndices.length, 0);

  const unity = scoreMoralArgumentToPlotUnity({
    plotTurnsTestCoreValue: true,
    opponentEmbodiesCounterValue: true,
    climaxResolvesThemeViaAction: true,
  });
  assert.equal(unity.unified, true);
  assert.equal(unity.score, 100);

  const gate = evaluateAnatomyOfStoryShipGate({
    hasPremiseAndDesigningPrinciple: true,
    sevenStepsComplete: true,
    strongCharacterWeb: true,
    dramatizedMoralArgument: true,
    earnedSelfRevelation: true,
  });
  assert.equal(gate.readyToShip, true);
  assert.equal(gate.score, 100);
});
