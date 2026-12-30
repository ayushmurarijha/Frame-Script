import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateSevenKeyStepsSpine,
  auditCharacterWebContrast,
  auditGhostAndStoryWorldLink,
  auditAllyVsFakeAllyTension,
  auditFourCornerOpposition,
} from './book05AnatomyOfStoryBatch2.ts';

test('Book 5 Batch 2 (Learnings 6-10): 7-step spine, character web, ghost/world link, ally tension, and 4-corner opposition work', () => {
  const spine = validateSevenKeyStepsSpine({
    hasWeaknessAndNeed: true,
    hasDesire: true,
    hasOpponent: true,
    hasPlan: true,
    hasBattle: true,
    hasSelfRevelation: true,
    hasNewEquilibrium: true,
  });
  assert.equal(spine.complete, true);
  assert.equal(spine.score, 100);

  const web = auditCharacterWebContrast([
    { name: 'Founder', role: 'hero', coreValue: 'Long-term discipline' },
    { name: 'Rival', role: 'opponent', coreValue: 'Blitzscaling at any cost' },
    { name: 'Regulator', role: 'fake-ally-opponent', coreValue: 'Consumer protection' },
  ]);
  assert.equal(web.strongWeb, true);
  assert.equal(web.contrastScore, 100);

  const ghost = auditGhostAndStoryWorldLink({
    ghostEvent: '2008 liquidity freeze nearly wiped out peers',
    openingWorldTrap: 'Hoarding $377B cash while market rallies',
    ghostCausesCurrentTrap: true,
  });
  assert.equal(ghost.linked, true);
  assert.equal(ghost.score, 100);

  const ally = auditAllyVsFakeAllyTension({
    allyChallengesProtagonist: true,
    hasOwnIndependentGoal: true,
    isFakeAllyOpponent: true,
  });
  assert.equal(ally.effective, true);

  const four = auditFourCornerOpposition([
    { name: 'League', valueStance: 'Maximize media valuation' },
    { name: 'Broadcaster', valueStance: 'Protect ad margins' },
    { name: 'Advertiser', valueStance: 'Demand verified ROI' },
    { name: 'Viewer', valueStance: 'Free frictionless streaming' },
  ]);
  assert.equal(four.completeFourCorners, true);
  assert.equal(four.distinctStanceCount, 4);
});
