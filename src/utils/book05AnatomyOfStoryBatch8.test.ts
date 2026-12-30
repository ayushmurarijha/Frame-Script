import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditTraitToActionGrounding,
  auditSubplotParallelContrast,
  scoreSymbolicLabelResonance,
  validateSceneMiniStoryCompleteness,
  auditClimaxSpaceCompression,
} from './book05AnatomyOfStoryBatch8.ts';

test('Book 5 Batch 8 (Learnings 36-40): trait grounding, subplot contrast, symbolic labels, mini-story scenes, and climax compression work', () => {
  const traits = auditTraitToActionGrounding([
    { id: 't1', claimedTrait: 'Disciplined', provenByConcreteAction: true },
    { id: 't2', claimedTrait: 'Visionary', provenByConcreteAction: false },
  ]);
  assert.deepEqual(traits.groundedIds, ['t1']);
  assert.deepEqual(traits.unprovenIds, ['t2']);
  assert.equal(traits.groundingPct, 50);

  const sub = auditSubplotParallelContrast({
    subplotPresent: true,
    mirrorsMainTheme: true,
    contrastsMainChoice: true,
  });
  assert.equal(sub.effective, true);
  assert.equal(sub.score, 100);

  const labels = scoreSymbolicLabelResonance(['The $377B Fortress', 'Part 2']);
  assert.deepEqual(labels.resonantLabels, ['The $377B Fortress']);
  assert.deepEqual(labels.genericLabels, ['Part 2']);
  assert.equal(labels.resonancePct, 50);

  const mini = validateSceneMiniStoryCompleteness([
    { id: 's1', hasSceneDesire: true, hasObstacleOrConflict: true, hasTurningExit: true },
    { id: 's2', hasSceneDesire: true, hasObstacleOrConflict: false, hasTurningExit: false },
  ]);
  assert.deepEqual(mini.completeIds, ['s1']);
  assert.deepEqual(mini.incompleteIds, ['s2']);
  assert.equal(mini.completenessPct, 50);

  const climax = auditClimaxSpaceCompression({
    climaxLocationCount: 1,
    tightTimeWindow: true,
    directFaceOff: true,
  });
  assert.equal(climax.compressed, true);
  assert.equal(climax.score, 100);
});
