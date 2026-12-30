import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditExpositionAsAmmunition,
  scoreChoiceUnderPressureDepth,
  trackMotifEchoPayoffs,
  auditThemeWithoutPreaching,
  evaluateStoryCompletenessGate,
} from './book03StoryBatch10.ts';

test('Book 3 Batch 10 (Learnings 46-50): exposition ammunition, pressure choice, motif echo, preaching guard, and completeness gate work', () => {
  const expo = auditExpositionAsAmmunition([
    { id: 'e1', fact: 'Q3 cash hit $377B', usedAsLeverageInConflict: true },
    { id: 'e2', fact: 'Founded in 1839', usedAsLeverageInConflict: false },
  ]);
  assert.deepEqual(expo.weaponizedIds, ['e1']);
  assert.deepEqual(expo.dryDumpIds, ['e2']);
  assert.equal(expo.ammunitionPct, 50);

  const choice = scoreChoiceUnderPressureDepth({
    hasRealCost: true,
    isIrreversible: true,
    pitsCompetingValues: true,
  });
  assert.equal(choice.depthScore, 100);
  assert.equal(choice.revealsTrueCharacter, true);

  const motifs = trackMotifEchoPayoffs(
    ['cash pile', 'train'],
    [
      'The cash pile stood at $377B.',
      'A freight train crossed Nebraska.',
      'Even after buybacks, the cash pile kept growing.',
    ],
  );
  assert.deepEqual(motifs.resolvedMotifs, ['cash pile']);
  assert.deepEqual(motifs.orphanMotifs, ['train']);
  assert.equal(motifs.echoRatePct, 50);

  const preach = auditThemeWithoutPreaching([
    'The moral of the story is to stay patient.',
    'Margins compressed by 12%.',
  ]);
  assert.equal(preach.isPreachy, true);
  assert.equal(preach.preachyMatches.length, 1);

  const gate = evaluateStoryCompletenessGate({
    hasControllingIdea: true,
    hasIncitingIncident: true,
    hasMidpointShift: true,
    hasClimaxPayoff: true,
    hasCleanResolution: true,
  });
  assert.equal(gate.score, 100);
  assert.equal(gate.readyToProduce, true);
});
