import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditNaturalVsManMadeWorldMetaphor,
  auditPassageOfTimeCompression,
  validateStoryWorldTechAndRules,
  trackCharacterChangeArcPolarity,
  scoreHeroDesireVsNeedTension,
} from './book05AnatomyOfStoryBatch6.ts';

test('Book 5 Batch 6 (Learnings 26-30): world metaphor, time compression, world rules, arc polarity, and desire-vs-need work', () => {
  const world = auditNaturalVsManMadeWorldMetaphor({
    naturalOrHumanElements: ['Packed local cricket maidan'],
    manMadeOrInstitutionalElements: ['Glass corporate boardroom'],
    mirrorsCoreTheme: true,
  });
  assert.equal(world.score, 100);

  const time = auditPassageOfTimeCompression({
    timeSpanMonths: 60,
    explicitTimeMarkers: ['2023', '2026', '2028'],
    skipsUneventfulGaps: true,
  });
  assert.equal(time.compressedCleanly, true);

  const rules = validateStoryWorldTechAndRules({
    definedRules: ['Exclusive 5-year media auction cycle', 'Mandatory ad-cap compliance'],
    rulesBrokenConveniently: 0,
  });
  assert.equal(rules.valid, true);
  assert.equal(rules.score, 100);

  const arc = trackCharacterChangeArcPolarity({
    openingBelief: 'Growth at any price wins',
    closingBelief: 'Unit economics determine survival',
    outcomeDirection: 'growth',
  });
  assert.equal(arc.arcType, 'positive-growth');
  assert.equal(arc.hasClearShift, true);

  const tension = scoreHeroDesireVsNeedTension({
    externalDesire: 'Win the $6B broadcast auction',
    internalNeed: 'Protect long-term cash flow solvency',
    desireClashesWithNeed: true,
  });
  assert.equal(tension.highFriction, true);
  assert.equal(tension.tensionScore, 100);
});
