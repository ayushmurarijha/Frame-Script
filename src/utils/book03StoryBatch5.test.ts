import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditStoryWorldConsistency,
  auditCoincidencePlacement,
  auditSceneEntryExit,
  scoreProtagonistAgency,
  auditObligatoryScenes,
} from './book03StoryBatch5.ts';

test('Book 3 Batch 5 (Learnings 21-25): world consistency, coincidence, entry/exit, agency, and obligatory scenes work', () => {
  const world = auditStoryWorldConsistency({
    establishedRules: ['All figures cite official filings', 'No unverified rumors'],
    ruleViolations: [],
  });
  assert.equal(world.consistent, true);
  assert.equal(world.score, 100);

  const goodCoinc = auditCoincidencePlacement([{ sceneIndex: 1, role: 'creates-problem' }], 10);
  assert.equal(goodCoinc.hasDeusExMachina, false);

  const badCoinc = auditCoincidencePlacement([{ sceneIndex: 8, role: 'solves-problem' }], 10);
  assert.equal(badCoinc.hasDeusExMachina, true);

  const trim = auditSceneEntryExit([
    { id: 's1', setupWords: 5, coreWords: 40, outroWords: 5 },
    { id: 's2', setupWords: 20, coreWords: 30, outroWords: 15 },
  ]);
  assert.deepEqual(trim.tightIds, ['s1']);
  assert.deepEqual(trim.trimIds, ['s2']);

  const agency = scoreProtagonistAgency([
    { actorAction: 'active-pursuit' },
    { actorAction: 'active-pursuit' },
    { actorAction: 'active-pursuit' },
    { actorAction: 'passive-reaction' },
  ]);
  assert.equal(agency.activeSharePct, 75);
  assert.equal(agency.isActiveProtagonist, true);

  const payoff = auditObligatoryScenes(['Data Reveal', '2028 Risk'], ['data reveal']);
  assert.deepEqual(payoff.fulfilled, ['Data Reveal']);
  assert.deepEqual(payoff.missing, ['2028 Risk']);
  assert.equal(payoff.completionPct, 50);
  assert.equal(payoff.ready, false);
});
