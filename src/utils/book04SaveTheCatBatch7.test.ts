import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditHeroLeadsTheWay,
  detectTalkingThePlot,
  auditBadGuyEscalation,
  scoreTurnTurnTurnDensity,
  auditEmotionalWhiplash,
} from './book04SaveTheCatBatch7.ts';

test('Book 4 Batch 7 (Learnings 31-35): hero agency, talking-the-plot, bad-guy escalation, turn density, and whiplash guard work', () => {
  const hero = auditHeroLeadsTheWay([
    { id: 'b1', drivenByProtagonist: true },
    { id: 'b2', drivenByProtagonist: true },
    { id: 'b3', drivenByProtagonist: false },
  ]);
  assert.equal(hero.heroLeads, true);
  assert.equal(hero.agencyPct, 67);

  const talk = detectTalkingThePlot([
    'Revenue doubled in Q3.',
    'Now let\'s move to the next point.',
  ]);
  assert.equal(talk.clean, false);
  assert.deepEqual(talk.flaggedIndices, [1]);

  const badGuy = auditBadGuyEscalation([3, 6, 9]);
  assert.equal(badGuy.escalates, true);
  assert.equal(badGuy.peakThreat, 9);

  const turns = scoreTurnTurnTurnDensity({ turnCount: 4, totalScenes: 12 });
  assert.equal(turns.hasMomentum, true);

  const whip = auditEmotionalWhiplash(['curiosity', 'tension', 'dread', 'triumph']);
  assert.equal(whip.hasWhiplash, false);

  const badWhip = auditEmotionalWhiplash(['comedy', 'tragedy']);
  assert.equal(badWhip.hasWhiplash, true);
  assert.deepEqual(badWhip.whiplashIndices, [1]);
});
