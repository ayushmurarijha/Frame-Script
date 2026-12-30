import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditFinaleFivePoints,
  auditPopeInThePoolExposition,
  auditDoubleMumboJumbo,
  auditLayingPipeLimit,
  scoreGlacierUrgency,
} from './book04SaveTheCatBatch4.ts';

test('Book 4 Batch 4 (Learnings 16-20): finale 5-point, pope in the pool, double mumbo jumbo, laying pipe, and glacier urgency work', () => {
  const finale = auditFinaleFivePoints({
    gathersTeamOrAssets: true,
    executesInitialPlan: true,
    hasHighTowerSurprise: true,
    digsDeepDown: true,
    executesNewPlan: true,
  });
  assert.equal(finale.complete, true);
  assert.equal(finale.score, 100);

  const pope = auditPopeInThePoolExposition([
    { id: 's1', hasNecessaryExposition: true, pairedWithVisualAction: true },
    { id: 's2', hasNecessaryExposition: true, pairedWithVisualAction: false },
  ]);
  assert.deepEqual(pope.maskedIds, ['s1']);
  assert.deepEqual(pope.dryIds, ['s2']);
  assert.equal(pope.maskingRatePct, 50);

  const mumbo = auditDoubleMumboJumbo(['Hidden $377B cash hoard']);
  assert.equal(mumbo.violatesRule, false);

  const pipe = auditLayingPipeLimit({ setupDurationSec: 45, totalDurationSec: 360 });
  assert.equal(pipe.tooMuchPipe, false);
  assert.equal(pipe.setupSharePct, 12.5);

  const glacier = scoreGlacierUrgency({
    hasClearDeadline: true,
    threatIsFastMoving: true,
    consequencesAreImmediate: true,
  });
  assert.equal(glacier.imminentThreat, true);
  assert.equal(glacier.urgencyScore, 100);
});
