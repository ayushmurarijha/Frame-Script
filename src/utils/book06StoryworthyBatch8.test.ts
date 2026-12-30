import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditSpecificVerbActions,
  auditStakesMirroringSceneLength,
  validateTwistSetupParity,
  scoreViewerQuestionAnticipation,
  auditSecondDraftCutRatio,
} from './book06StoryworthyBatch8.ts';

test('Book 6 Batch 8 (Learnings 36-40): verb actions, stakes mirroring, twist parity, viewer anticipation, and cut ratio work', () => {
  const verbs = auditSpecificVerbActions([
    { id: 'v1', actionLine: 'Treasurers locked yields into short-dated bills.' },
    { id: 'v2', actionLine: 'The team was basically doing things.' },
  ]);
  assert.deepEqual(verbs.crispIds, ['v1']);
  assert.deepEqual(verbs.vagueIds, ['v2']);
  assert.equal(verbs.clarityPct, 50);

  const stakes = auditStakesMirroringSceneLength([
    { id: 's1', stakesLevel: 5, seconds: 36 },
    { id: 's2', stakesLevel: 5, seconds: 10 },
  ]);
  assert.equal(stakes.aligned, false);
  assert.deepEqual(stakes.mismatchedIds, ['s2']);

  const twist = validateTwistSetupParity({
    plantedCluesCount: 3,
    twistDependsOnHiddenFact: false,
    resolvedWithoutRetcon: true,
  });
  assert.equal(twist.valid, true);

  const q = scoreViewerQuestionAnticipation({
    surfacesObjectionsEarly: true,
    answersCounterfactuals: true,
    avoidsStrawman: true,
  });
  assert.equal(q.anticipated, true);
  assert.equal(q.score, 100);

  const cut = auditSecondDraftCutRatio({
    draftOneWords: 1000,
    draftTwoWords: 780,
  });
  assert.equal(cut.cutRatioPct, 22);
  assert.equal(cut.withinTarget, true);
});
