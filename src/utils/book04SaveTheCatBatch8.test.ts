import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stripHiHowAreYouDialogue,
  auditOneThingAtATime,
  auditSetUpWorldRules,
  auditStasisEqualsDeath,
  scoreTitleSellsTheMovie,
} from './book04SaveTheCatBatch8.ts';

test('Book 4 Batch 8 (Learnings 36-40): small-talk strip, one-thing clarity, world rules, stasis=death, and title scorer work', () => {
  const stripped = stripHiHowAreYouDialogue([
    'Welcome back, today we look at Berkshire.',
    'Cash reserves hit $377B.',
  ]);
  assert.equal(stripped.strippedCount, 1);
  assert.equal(stripped.cleanedLines[0], 'today we look at Berkshire.');

  const focus = auditOneThingAtATime([
    { id: 's1', distinctIdeasCount: 1 },
    { id: 's2', distinctIdeasCount: 3 },
  ]);
  assert.deepEqual(focus.focusedIds, ['s1']);
  assert.deepEqual(focus.overloadedIds, ['s2']);
  assert.equal(focus.focusPct, 50);

  const world = auditSetUpWorldRules({
    definesArena: true,
    definesCoreStakes: true,
    definesConstraintsOrRules: true,
    introducesKeyPlayers: true,
  });
  assert.equal(world.complete, true);
  assert.equal(world.score, 100);

  const stasis = auditStasisEqualsDeath({
    showsStatusQuoFlaw: true,
    hasCostOfInaction: true,
    triggersUrgencyToChange: true,
  });
  assert.equal(stasis.urgent, true);
  assert.equal(stasis.tensionScore, 100);

  const title = scoreTitleSellsTheMovie('The $20.6B IPL Valuation Paradox');
  assert.equal(title.score, 100);
  assert.equal(title.hasHookOrIrony, true);
});
