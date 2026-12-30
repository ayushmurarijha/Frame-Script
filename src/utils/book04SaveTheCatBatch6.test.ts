import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditBadGuyCloseEnough,
  mapEmotionalColorWheel,
  auditBoardCardStructure,
  auditBlackVetSimplicity,
  auditWhydunitFocus,
} from './book04SaveTheCatBatch6.ts';

test('Book 4 Batch 6 (Learnings 26-30): bad-guy mirror, color wheel, board structure, simplicity guard, and whydunit work', () => {
  const badGuy = auditBadGuyCloseEnough({
    sharesSameArena: true,
    competesForSamePrize: true,
    mirrorsProtagonistFlaw: true,
  });
  assert.equal(badGuy.effectiveClash, true);
  assert.equal(badGuy.mirrorScore, 100);

  const wheel = mapEmotionalColorWheel(['curiosity', 'dread', 'awe', 'relief']);
  assert.equal(wheel.balancedPalette, true);
  assert.equal(wheel.colorCount, 4);

  const board = auditBoardCardStructure({ act1: 10, act2A: 10, act2B: 10, act3: 10 });
  assert.equal(board.balanced, true);
  assert.equal(board.totalCards, 40);

  const simple = auditBlackVetSimplicity(['Tax arbitrage', 'Cash hoarding']);
  assert.equal(simple.overcomplicated, false);

  const why = auditWhydunitFocus({
    identifiesActorOrEvent: true,
    explainsMotive: true,
    exposesSystemicIncentive: true,
  });
  assert.equal(why.strongWhydunit, true);
});
