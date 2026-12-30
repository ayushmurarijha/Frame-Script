import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditStoryArchiveTags,
  planLiveDeliveryPauses,
  buildPostExportRetentionCheck,
  auditCrossEpisodeThreadLedger,
  certifyBook06Complete,
} from './book06StoryworthyBatch10.ts';

test('Book 6 Batch 10 (Learnings 46-50): archive tags, delivery pauses, retention check, thread ledger, and certificate work', () => {
  const tags = auditStoryArchiveTags([
    { id: 'a1', tags: ['cash', 'reversal'] },
    { id: 'a2', tags: [] },
  ]);
  assert.deepEqual(tags.taggedIds, ['a1']);
  assert.deepEqual(tags.underTaggedIds, ['a2']);
  assert.equal(tags.coveragePct, 50);

  const pauses = planLiveDeliveryPauses([
    'Why did the auction stall?',
    'Cash reserves climbed to $377B.',
    'Markets rotated.',
    'Bidders hesitated.',
    'The final bell rang.',
  ]);
  assert.equal(pauses.pauses.length >= 2, true);
  assert.equal(pauses.totalPauseSeconds > 0, true);

  const check = buildPostExportRetentionCheck({
    title: 'Treasury Fortress',
    hasTwist: true,
  });
  assert.equal(check.requiresEndingBufferAudit, true);
  assert.equal(check.checkpoints.length, 4);

  const ledger = auditCrossEpisodeThreadLedger([
    { threadId: 't1', status: 'paid_off' },
    { threadId: 't2', status: 'open' },
  ]);
  assert.equal(ledger.healthy, true);

  const cert = certifyBook06Complete(10);
  assert.equal(cert.certified, true);
  assert.equal(cert.totalLearnings, 50);
});
