import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditPremiseToClimaxAlignment,
  auditSecondaryCharacterMirroring,
  validateSceneObjectives,
  auditNarrativeVoiceConsistency,
  scorePacingAccelerationCurve,
} from './book03StoryBatch9.ts';

test('Book 3 Batch 9 (Learnings 41-45): premise alignment, mirroring, scene objectives, voice consistency, and pacing curve work', () => {
  const align = auditPremiseToClimaxAlignment({
    premiseQuestion: 'Can IPL media rights sustain a $20B valuation?',
    climaxAnswer: 'Media rights valuation faces a reset unless ad margins recover.',
  });
  assert.equal(align.aligned, true);
  assert.ok(align.overlapScore >= 25);

  const mirror = auditSecondaryCharacterMirroring([
    { name: 'Rival Broadcaster', role: 'foil', contrastsCoreDilemma: true },
    { name: 'Random Commentator', role: 'redundant', contrastsCoreDilemma: false },
  ]);
  assert.deepEqual(mirror.purposefulNames, ['Rival Broadcaster']);
  assert.deepEqual(mirror.redundantNames, ['Random Commentator']);
  assert.equal(mirror.castEfficiencyPct, 50);

  const obj = validateSceneObjectives([
    { id: 's1', objective: 'Secure exclusive streaming rights', obstacle: 'Bidding war doubles price' },
    { id: 's2', objective: 'Talk', obstacle: '' },
  ]);
  assert.deepEqual(obj.clearIds, ['s1']);
  assert.deepEqual(obj.unclearIds, ['s2']);

  const voice = auditNarrativeVoiceConsistency(['documentary', 'documentary', 'documentary', 'analytical']);
  assert.equal(voice.dominantRegister, 'documentary');
  assert.equal(voice.consistent, true);

  const pace = scorePacingAccelerationCurve([12, 10, 8, 6]);
  assert.equal(pace.acceleratesTowardClimax, true);
  assert.ok(pace.lateAvgSec < pace.earlyAvgSec);
});
