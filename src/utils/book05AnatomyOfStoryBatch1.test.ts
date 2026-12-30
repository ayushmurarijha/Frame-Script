import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validatePremiseLine,
  auditDesigningPrinciple,
  splitMoralVsPsychologicalWeakness,
  scoreDesireLineFocus,
  auditOpponentValueClash,
} from './book05AnatomyOfStoryBatch1.ts';

test('Book 5 Batch 1 (Learnings 1-5): premise line, designing principle, weakness split, desire line, and opponent clash work', () => {
  const premise = validatePremiseLine(
    'When linear TV ratings plunge 18.8%, a dominant sports league must reinvent its media auction or risk a valuation collapse.',
  );
  assert.equal(premise.valid, true);
  assert.equal(premise.sentenceCount, 1);

  const design = auditDesigningPrinciple({
    organizingMetaphorOrStructure: 'Follow the $377B cash trail quarter by quarter like a forensic audit',
    notJustChronologicalRecap: true,
    tiesThemeToPlot: true,
  });
  assert.equal(design.score, 100);
  assert.equal(design.isOriginal, true);

  const weak = splitMoralVsPsychologicalWeakness({
    psychologicalWeakness: 'Fear of overpaying in a frothy market',
    moralWeakness: 'Leaving minority shareholders exposed to idle-cash drag',
  });
  assert.equal(weak.completeDepth, true);

  const desire = scoreDesireLineFocus(['Preserve liquidity for a generational market crash']);
  assert.equal(desire.focused, true);
  assert.equal(desire.score, 100);

  const opp = auditOpponentValueClash({
    competesForSameGoal: true,
    hasOpposingWorldview: true,
    exploitsProtagonistWeakness: true,
  });
  assert.equal(opp.strongClash, true);
  assert.equal(opp.clashScore, 100);
});
