import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditStakesBeforeAction,
  auditMemoryPalaceAnchoring,
  auditAudiencePredictionReversal,
  scoreVulnerabilityWithoutSelfPity,
  auditCompressionPassReadability,
} from './book06StoryworthyBatch5.ts';

test('Book 6 Batch 5 (Learnings 21-25): stakes before action, memory palace, prediction reversal, vulnerability, and compression work', () => {
  const stakes = auditStakesBeforeAction({
    stakesIntroducedBeforeAction: true,
    consequenceIsConcrete: true,
    viewerFeelsRisk: true,
  });
  assert.equal(stakes.hasStakesBeforeAction, true);
  assert.equal(stakes.score, 100);

  const palace = auditMemoryPalaceAnchoring([
    { id: 's1', spatialCue: 'Treasury bill vault' },
    { id: 's2', spatialCue: '' },
  ]);
  assert.deepEqual(palace.anchoredIds, ['s1']);
  assert.deepEqual(palace.unanchoredIds, ['s2']);
  assert.equal(palace.anchorPct, 50);

  const rev = auditAudiencePredictionReversal({
    audiencePrediction: 'AI hype pushes valuations higher indefinitely',
    actualTwist: 'Cash reserves surge as discipline beats chasing peaks',
    fairlyClued: true,
  });
  assert.equal(rev.earned, true);

  const vuln = scoreVulnerabilityWithoutSelfPity({
    admitsBlindSpotOrError: true,
    ownsResponsibility: true,
    avoidsMelodrama: true,
  });
  assert.equal(vuln.grounded, true);
  assert.equal(vuln.score, 100);

  const comp = auditCompressionPassReadability([
    'Cash hit $377B.',
    'Markets rotated fast.',
  ]);
  assert.equal(comp.readable, true);
});
