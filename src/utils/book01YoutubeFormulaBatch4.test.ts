import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateReturningViewerAffinity,
  reframePostMortemDataNotDrama,
  detect30sRetentionCliff,
  detectGradualRetentionSlope,
  extractRetentionSpikePlaybook,
} from './book01YoutubeFormulaBatch4.ts';

test('Book 1 Batch 4 (Learnings 16-20): returning viewers, data-not-drama, 30s cliff, slope, and spike playbook work', () => {
  assert.equal(evaluateReturningViewerAffinity(42).tier, 'strong-affinity');

  const ref = reframePostMortemDataNotDrama({
    notes: 'Algorithm hates me, total flop.',
    ctrPct: 1.8,
    retention30sPct: 62,
  });
  assert.equal(ref.primaryHypothesis, 'packaging');
  assert.ok(ref.removedDramaTerms.length >= 1);

  const cliff = detect30sRetentionCliff(100, 52);
  assert.equal(cliff.hasCliff, true);
  assert.equal(cliff.dropPct, 48);

  const slope = detectGradualRetentionSlope([
    { sec: 30, retentionPct: 65 },
    { sec: 90, retentionPct: 54 },
    { sec: 150, retentionPct: 43 },
  ]);
  assert.equal(slope.hasGradualSlide, true);

  const spikes = extractRetentionSpikePlaybook(
    [
      { sec: 30, retentionPct: 50 },
      { sec: 110, retentionPct: 59 },
      { sec: 200, retentionPct: 48 },
    ],
    50,
  );
  assert.equal(spikes.spikes.length, 1);
  assert.equal(spikes.spikes[0].sec, 110);
});
