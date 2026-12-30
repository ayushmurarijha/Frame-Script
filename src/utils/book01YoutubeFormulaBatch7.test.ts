import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateTestingPoolReadiness,
  auditEarlyChannelFocus,
  buildSecondaryCuriosityLoop,
  stripVideoPreamble,
  planPatternInterruptCadence,
} from './book01YoutubeFormulaBatch7.ts';

test('Book 1 Batch 7 (Learnings 31-35): testing pool, channel focus, secondary loop, preamble stripper, and interrupts work', () => {
  const pool = evaluateTestingPoolReadiness({ impressions: 800, hoursSincePublish: 3 });
  assert.equal(pool.readyForVerdict, false);
  assert.equal(pool.phase, 'core-testing-pool');

  const focus = auditEarlyChannelFocus(['finance', 'finance', 'finance', 'travel']);
  assert.equal(focus.isTightlyFocused, true);
  assert.equal(focus.dominantTopicSharePct, 75);

  const loop = buildSecondaryCuriosityLoop({
    primaryLoopResolvedAtSec: 180,
    secondaryQuestion: 'kya sponsor ne asli cost chhupayi',
  });
  assert.equal(loop.openAtSec, 150);
  assert.ok(loop.loopQuestion.endsWith('?'));

  const pre = stripVideoPreamble('Hey guys, welcome back! IPL teams itni mehengi kyun hain?');
  assert.equal(pre.hadPreamble, true);
  assert.equal(pre.cleanedOpening, 'IPL teams itni mehengi kyun hain?');

  const slots = planPatternInterruptCadence(25, 6);
  assert.equal(slots.length, 4);
  assert.equal(slots[0].atSec, 6);
});
