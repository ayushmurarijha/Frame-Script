import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditSubplotIntegration,
  validateMidpointShift,
  checkActClimaxIrreversibility,
  classifySuspenseMode,
  measureResolutionClosure,
} from './book03StoryBatch6.ts';

test('Book 3 Batch 6 (Learnings 26-30): subplot integration, midpoint shift, act irreversibility, suspense mode, and resolution closure work', () => {
  const sub = auditSubplotIntegration([
    { id: 'b1', label: 'Regulator inquiry', intersectsMainPlot: true, contrastsControllingIdea: false },
    { id: 'b2', label: 'Unrelated trivia', intersectsMainPlot: false, contrastsControllingIdea: false },
  ]);
  assert.deepEqual(sub.integratedIds, ['b1']);
  assert.deepEqual(sub.disconnectedIds, ['b2']);
  assert.equal(sub.integrationPct, 50);

  const mid = validateMidpointShift({ midpointSceneIndex: 5, totalScenes: 10, triggersStrategyChange: true });
  assert.equal(mid.valid, true);

  const act = checkActClimaxIrreversibility({
    canResetToStatusQuo: false,
    costPaid: true,
    raisesNextActStakes: true,
  });
  assert.equal(act.irreversible, true);
  assert.equal(act.impactScore, 100);

  const mode = classifySuspenseMode({ audienceKnowsSecret: true, protagonistKnowsSecret: false });
  assert.equal(mode.mode, 'dramatic-irony');

  const res = measureResolutionClosure({ openLoopsTotal: 4, openLoopsClosed: 4, resolutionSharePct: 10 });
  assert.equal(res.cleanEnding, true);
  assert.equal(res.bloatedOutro, false);
});
