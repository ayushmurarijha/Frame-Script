import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateThemeStatedPlacement,
  scoreDebateBeatTension,
  validateBreakIntoTwoCommitment,
  auditBStoryThemeCarrier,
  auditFunAndGamesPromise,
} from './book04SaveTheCatBatch2.ts';

test('Book 4 Batch 2 (Learnings 6-10): theme stated, debate tension, break into two, B-story, and fun & games work', () => {
  const theme = validateThemeStatedPlacement({ sceneIndex: 1, totalScenes: 15, subtleDelivery: true });
  assert.equal(theme.valid, true);
  assert.equal(theme.inWindow, true);

  const debate = scoreDebateBeatTension({
    hasRealDoubt: true,
    listsDownsideCost: true,
    asksCentralQuestion: true,
  });
  assert.equal(debate.score, 100);
  assert.equal(debate.strongDebate, true);

  const act2 = validateBreakIntoTwoCommitment({
    sceneIndex: 3,
    totalScenes: 12,
    proactiveChoice: true,
    entersNewArena: true,
  });
  assert.equal(act2.valid, true);
  assert.equal(act2.positionPct, 25);

  const bStory = auditBStoryThemeCarrier({
    present: true,
    carriesTheme: true,
    connectsToMainConflict: true,
  });
  assert.equal(bStory.effective, true);
  assert.equal(bStory.score, 100);

  const fun = auditFunAndGamesPromise({
    promisedDeliverables: ['Cash Breakdown', 'Valuation Math', '2028 Risk'],
    deliveredInActTwo: ['cash breakdown', 'valuation math', '2028 risk'],
  });
  assert.equal(fun.fulfillmentPct, 100);
  assert.equal(fun.deliversPromise, true);
});
