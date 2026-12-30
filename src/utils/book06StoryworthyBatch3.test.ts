import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditPersonalStakesBridge,
  auditSpecificDetailOverSummary,
  validateEndingCallbackPayoff,
  pruneTangentCutouts,
  scoreAudienceEmpathyEntry,
} from './book06StoryworthyBatch3.ts';

test('Book 6 Batch 3 (Learnings 11-15): personal bridge, specific details, ending callback, tangent pruning, and empathy entry work', () => {
  const bridge = auditPersonalStakesBridge({
    macroTopic: 'Media rights inflation',
    viewerRelatableStake: 'Higher subscription bundles and ad interruptions',
    connectsInFirstHalf: true,
  });
  assert.equal(bridge.bridged, true);
  assert.equal(bridge.score, 100);

  const detail = auditSpecificDetailOverSummary([
    { id: 's1', concreteDetail: '18.8% drop in linear TV ratings' },
    { id: 's2', concreteDetail: 'Stuff happened', isSummaryOnly: true },
  ]);
  assert.deepEqual(detail.concreteIds, ['s1']);
  assert.deepEqual(detail.summaryIds, ['s2']);
  assert.equal(detail.detailPct, 50);

  const callback = validateEndingCallbackPayoff({
    plantedDetail: 'Empty stadium seats during off-peak overs',
    closingEcho: 'Digital streams filling every phone even as seats stay selective',
    reframesMeaning: true,
  });
  assert.equal(callback.valid, true);

  const tangents = pruneTangentCutouts([
    { id: 's1', advancesFiveSecondMoment: true },
    { id: 's2', advancesFiveSecondMoment: false },
  ]);
  assert.deepEqual(tangents.keptIds, ['s1']);
  assert.deepEqual(tangents.tangentIds, ['s2']);
  assert.equal(tangents.focusPct, 50);

  const empathy = scoreAudienceEmpathyEntry({
    namesSharedTension: true,
    avoidsCondescension: true,
    invitesViewerCuriosity: true,
  });
  assert.equal(empathy.strongEntry, true);
  assert.equal(empathy.score, 100);
});
