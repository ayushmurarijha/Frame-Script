import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditCovenantOfTheArc,
  auditKeepThePressOut,
  scoreTakeAStepBackArc,
  auditLimpAndEyePatch,
  validatePrimalStakes,
} from './book04SaveTheCatBatch5.ts';

test('Book 4 Batch 5 (Learnings 21-25): covenant of arc, keep press out, step back, limp/eye-patch, and primal stakes work', () => {
  const arc = auditCovenantOfTheArc([
    { name: 'Founder', startState: 'Overconfident', endState: 'Disciplined' },
    { name: 'Rival', isAntagonist: true, startState: 'Aggressive', endState: 'Aggressive' },
  ]);
  assert.equal(arc.honorsCovenant, true);
  assert.equal(arc.arcCoveragePct, 100);

  const press = auditKeepThePressOut({ publicMediaEntersAtPct: 85 });
  assert.equal(press.containedTension, true);

  const stepBack = scoreTakeAStepBackArc({
    startsFlawedOrUnderdog: true,
    resistsChangeInitially: true,
    visibleGrowthByEnd: true,
  });
  assert.equal(stepBack.hasRoomToGrow, true);
  assert.equal(stepBack.arcHeadroomScore, 100);

  const tags = auditLimpAndEyePatch([
    { name: 'Buffett', visualOrVerbalTag: 'Cherry Coke & 13F filings' },
    { name: 'Analyst', visualOrVerbalTag: '' },
  ]);
  assert.deepEqual(tags.distinctNames, ['Buffett']);
  assert.deepEqual(tags.genericNames, ['Analyst']);
  assert.equal(tags.distinctivenessPct, 50);

  const stakes = validatePrimalStakes(['fear-of-loss', 'legacy']);
  assert.equal(stakes.primal, true);
  assert.deepEqual(stakes.drives, ['fear-of-loss', 'legacy']);
});
