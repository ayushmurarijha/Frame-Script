import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditHumorUnderTension,
  scoreContrastOpeningHook,
  auditStakesInflation,
  auditCallbackDensity,
  validateEndingSilenceBuffer,
} from './book06StoryworthyBatch7.ts';

test('Book 6 Batch 7 (Learnings 31-35): humor under tension, contrast hook, stakes inflation, callback density, and ending buffer work', () => {
  const humor = auditHumorUnderTension({
    tensionPresent: true,
    witIsDryOrIronic: true,
    stakesRemainCredible: true,
  });
  assert.equal(humor.balanced, true);

  const hook = scoreContrastOpeningHook({
    hasConcreteSubject: true,
    hasSharpContrast: true,
    underEighteenWords: true,
  });
  assert.equal(hook.hookReady, true);
  assert.equal(hook.score, 100);

  const inflation = auditStakesInflation({
    narrativeLines: ['Ratings dipped 18.8% while franchise bids climbed.'],
    hasEarnedEscalation: true,
  });
  assert.equal(inflation.organicGrowth, true);
  assert.equal(inflation.score, 100);

  const density = auditCallbackDensity([
    { motif: 'Cash fortress', count: 3 },
    { motif: 'Wait for it', count: 6 },
    { motif: 'Auction clock', count: 1 },
  ]);
  assert.deepEqual(density.sweetSpotMotifs, ['Cash fortress']);
  assert.deepEqual(density.overusedMotifs, ['Wait for it']);
  assert.deepEqual(density.underusedMotifs, ['Auction clock']);

  const buffer = validateEndingSilenceBuffer({
    bufferSeconds: 1.8,
    abruptMusicCut: false,
  });
  assert.equal(buffer.valid, true);
});
