import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditStakesEscalationCurve,
  auditDialogueCompression,
  auditForeshadowingWithoutSpoiling,
  validateSceneExitHook,
  evaluateStoryworthyShipGate,
} from './book06StoryworthyBatch4.ts';

test('Book 6 Batch 4 (Learnings 16-20): stakes curve, dialogue compression, foreshadowing guard, exit hooks, and ship gate work', () => {
  const curve = auditStakesEscalationCurve([2, 5, 7, 9]);
  assert.equal(curve.risesCleanly, true);
  assert.equal(curve.netGain, 7);

  const comp = auditDialogueCompression([
    'Cash reserves hit $377B.',
    'The auction stalled.',
  ]);
  assert.equal(comp.compressed, true);

  const fore = auditForeshadowingWithoutSpoiling({
    clueCount: 2,
    revealsTwistBeforePayoff: false,
  });
  assert.equal(fore.safeAndEffective, true);

  const exits = validateSceneExitHook([
    { id: 's1', endsOnQuestionOrTurn: true },
    { id: 's2', endsOnQuestionOrTurn: false, isDeadStop: true },
  ]);
  assert.deepEqual(exits.hookedIds, ['s1']);
  assert.deepEqual(exits.flatExitIds, ['s2']);
  assert.equal(exits.exitHookPct, 50);

  const gate = evaluateStoryworthyShipGate({
    hasFiveSecondMoment: true,
    hasOppositePoles: true,
    locationsGrounded: true,
    hasCausalTransitions: true,
    hasEndingCallback: true,
  });
  assert.equal(gate.readyToShip, true);
  assert.equal(gate.score, 100);
});
