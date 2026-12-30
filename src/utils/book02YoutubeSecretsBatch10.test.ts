import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateHubAndHeroMix,
  auditRuntimeVsPromise,
  recordMilestoneLog,
  evaluateFlatlinePhasePatience,
  estimateEvergreenAssetValue,
} from './book02YoutubeSecretsBatch10.ts';

test('Book 2 Batch 10 (Learnings 46-50): hub/hero mix, runtime audit, milestone log, flatline patience, and asset value work', () => {
  const mix = evaluateHubAndHeroMix(4, 6);
  assert.equal(mix.balanced, true);

  const rt = auditRuntimeVsPromise(900, 420);
  assert.equal(rt.respectsTime, false);

  const log = recordMilestoneLog([], { id: 'm1', label: '50th Upload', lesson: 'Zero-repetition packaging wins' });
  assert.equal(log.length, 1);

  const flat = evaluateFlatlinePhasePatience(21, 5.2, 44);
  assert.equal(flat.inFlatlinePhase, true);

  const asset = estimateEvergreenAssetValue(12_000, 240);
  assert.equal(asset.tier, 'compounding-asset');
  assert.equal(asset.estimated12mViews, 144_000);
});
