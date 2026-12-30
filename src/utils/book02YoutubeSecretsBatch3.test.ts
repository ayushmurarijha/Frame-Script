import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePaidTuitionStage,
  evaluateGoldenHourCommentSla,
  auditRevenueDiversification,
  scorePeerCollaborationFit,
  compareAgainstOwnLastUpload,
} from './book02YoutubeSecretsBatch3.ts';

test('Book 2 Batch 3 (Learnings 11-15): tuition stage, comment SLA, revenue pillars, peer collab, and self-benchmark work', () => {
  const tuition = evaluatePaidTuitionStage(12, 'zero-repetition packaging');
  assert.equal(tuition.inTuitionPhase, true);

  const sla = evaluateGoldenHourCommentSla(2, 80);
  assert.equal(sla.tier, 'fast-responder');

  const rev = auditRevenueDiversification({
    pillars: ['adsense', 'sponsors', 'digital-products'],
    adsenseSharePct: 40,
  });
  assert.equal(rev.resilient, true);

  const collab = scorePeerCollaborationFit({
    creatorName: 'FinCreator',
    stageMatchPct: 85,
    audienceOverlapPct: 75,
    sharedValues: true,
  });
  assert.equal(collab.tier, 'high-fit');

  const cmp = compareAgainstOwnLastUpload({ views: 1500, ctrPct: 4.8 }, { views: 1000, ctrPct: 3.9 });
  assert.equal(cmp.verdict, 'improving');
});
