import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectFiveSecondMoment,
  auditBeginningVsEndOppositePole,
  scoreHomeworkForLifeSpark,
  scoreFiveStakesTools,
  auditLocationGroundingAnchor,
} from './book06StoryworthyBatch1.ts';

test('Book 6 Batch 1 (Learnings 1-5): 5-second moment, opposite poles, homework spark, 5 stakes tools, and location grounding work', () => {
  const moment = detectFiveSecondMoment({
    momentDescription: 'Seeing the Q3 filing reveal $377B sitting quietly in T-bills',
    isSpecificTimeAndPlace: true,
    marksInternalOrStrategicShift: true,
  });
  assert.equal(moment.valid, true);
  assert.equal(moment.score, 100);

  const poles = auditBeginningVsEndOppositePole({
    beginningState: 'Dismissed as overly cautious and behind the AI rally',
    endingState: 'Recognized as the most liquid fortress in the market',
    isTrueOpposite: true,
  });
  assert.equal(poles.valid, true);
  assert.equal(poles.score, 100);

  const spark = scoreHomeworkForLifeSpark({
    dateOrAnchor: '2026-07-14',
    concreteMoment: 'Taylor Morrison deal took $6.8B actual cash out of the reserve',
    emotionalOrThematicWeight: true,
  });
  assert.equal(spark.storyworthy, true);
  assert.equal(spark.score, 100);

  const stakes = scoreFiveStakesTools({
    hasElephant: true,
    hasBackpack: true,
    hasBreadcrumbs: true,
    hasHourglass: true,
    hasCrystalBall: false,
  });
  assert.equal(stakes.highStakes, true);
  assert.equal(stakes.activeTools, 4);
  assert.equal(stakes.score, 80);

  const loc = auditLocationGroundingAnchor([
    { id: 's1', physicalLocation: 'Omaha shareholder arena' },
    { id: 's2', physicalLocation: '' },
  ]);
  assert.deepEqual(loc.groundedIds, ['s1']);
  assert.deepEqual(loc.ungroundedIds, ['s2']);
  assert.equal(loc.groundingPct, 50);
});
