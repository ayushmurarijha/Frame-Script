import test from 'node:test';
import assert from 'node:assert/strict';
import {
  suggestPatternInterrupts,
  trackCuriosityLoops,
  computeDeadAirTrimPlan,
  detectRewindSpikeCandidates,
  buildOutroBridgeAndSafeZone,
} from './hookRetentionBatch6.ts';

test('Batch 6 (26-30): pattern interrupts, curiosity loops, dead-air trim, rewind-spike, and outro bridge work', () => {
  const longScenes = Array.from({ length: 12 }, (_, i) => ({
    id: `s${i + 1}`,
    visualType: 'cinematic',
    duration: 10,
    narration: i === 0 ? 'IPL valuation itni high kyun hai?' : i === 8 ? 'Valuation broadcast rights se aati hai.' : 'Story beat.',
  }));
  const interrupts = suggestPatternInterrupts(longScenes, 60);
  assert.ok(interrupts.length >= 1);

  const loops = trackCuriosityLoops(longScenes);
  assert.equal(loops.length, 1);
  assert.equal(loops[0].status, 'paid-off');
  assert.equal(loops[0].payoffSceneId, 's9');

  const trim = computeDeadAirTrimPlan([{ id: 's1', silentGapsSec: [0.2, 0.72, 1.02] }]);
  assert.equal(trim[0].trimmedGapCount, 2);
  assert.equal(trim[0].timeSavedSec, 1.3);

  const rewind = detectRewindSpikeCandidates([{ id: 's1', narration: 'Revenue $20.6B aur growth 18.8% rahi.', visualType: 'cinematic' }]);
  assert.equal(rewind.length, 1);
  assert.equal(rewind[0].recommendedPauseSec, 0.5);

  const outro = buildOutroBridgeAndSafeZone('Thanks for watching, like share subscribe!', 'Reliance Jio case study');
  assert.equal(outro.hasWeakOutro, true);
  assert.ok(outro.suggestedBridge.includes('Reliance Jio case study'));
});
