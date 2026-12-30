import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterFlatSegments,
  buildControllingIdeaStatement,
  scoreRiskEscalation,
  detectTurningPoints,
  auditTensionReleaseRhythm,
} from './book03StoryBatch3.ts';

test('Book 3 Batch 3 (Learnings 11-15): flat segment filter, controlling idea, risk escalation, turning points, and tension rhythm work', () => {
  const segs = filterFlatSegments([
    { id: 's1', turnsValue: true, advancesCoreQuestion: true },
    { id: 's2', turnsValue: false, advancesCoreQuestion: false },
    { id: 's3', turnsValue: false, advancesCoreQuestion: true },
  ]);
  assert.deepEqual(segs.keepIds, ['s1', 's3']);
  assert.deepEqual(segs.cutIds, ['s2']);
  assert.equal(segs.keepRatioPct, 67);

  const idea = buildControllingIdeaStatement({
    valueAtStake: 'Market dominance is lost',
    cause: 'incumbents ignore mobile distribution',
  });
  assert.equal(idea.valid, true);
  assert.ok(idea.statement.includes('when incumbents ignore mobile distribution.'));

  const risk = scoreRiskEscalation([2, 5, 8, 10]);
  assert.equal(risk.escalatesCleanly, true);
  assert.equal(risk.peakRisk, 10);

  const turns = detectTurningPoints([
    'An internal audit revealed hidden debt.',
    'Steady quarterly update.',
    'Regulators banned the merger overnight.',
  ]);
  assert.deepEqual(turns.turningPointIndices, [0, 2]);
  assert.equal(turns.hasTurningPoints, true);

  const rhythm = auditTensionReleaseRhythm(['high', 'high', 'high', 'high', 'low']);
  assert.equal(rhythm.numbingRisk, true);
  assert.equal(rhythm.maxConsecutiveHigh, 4);
});
