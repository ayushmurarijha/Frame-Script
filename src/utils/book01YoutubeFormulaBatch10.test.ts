import test from 'node:test';
import assert from 'node:assert/strict';
import {
  logUploadResearchHypothesis,
  evaluateConsistencySystem,
  evaluateTrendingEvergreenBalance,
  compareTrafficSourceCtr,
  evaluateCompoundingMastery,
} from './book01YoutubeFormulaBatch10.ts';

test('Book 1 Batch 10 (Learnings 46-50): research log, consistency, trend/evergreen balance, source CTR, and mastery work', () => {
  const log = logUploadResearchHypothesis([], {
    videoId: 'ipl-1',
    title: 'IPL Valuation',
    hypothesis: 'Real face + paradox title lifts Browse CTR',
    outcome: 'validated',
    takeaway: 'Keep 0-repetition packaging rule',
  });
  assert.equal(log.length, 1);

  const cons = evaluateConsistencySystem({
    uploadsInLast90Days: 12,
    usesBatchedWorkflow: true,
    hasPreExportQa: true,
  });
  assert.equal(cons.tier, 'systemized');

  const bal = evaluateTrendingEvergreenBalance(4, 6);
  assert.equal(bal.status, 'balanced');

  const ctr = compareTrafficSourceCtr('browse', 6.1);
  assert.equal(ctr.verdict, 'outperforming');

  const mastery = evaluateCompoundingMastery(52, 48);
  assert.equal(mastery.phase, 'compounding');
});
