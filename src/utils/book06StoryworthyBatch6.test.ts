import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditOpeningQuestionPayoff,
  auditSensoryContrastDensity,
  auditClimaxEconomy,
  auditSecondaryCharacterUtility,
  auditReReadabilityPolish,
} from './book06StoryworthyBatch6.ts';

test('Book 6 Batch 6 (Learnings 26-30): opening question payoff, sensory contrast, climax economy, secondary utility, and re-readability work', () => {
  const q = auditOpeningQuestionPayoff({
    openingQuestion: 'Why did the broadcast auction stall?',
    answeredLater: true,
    reframedByEnding: true,
  });
  assert.equal(q.score, 100);

  const sensory = auditSensoryContrastDensity([
    { id: 's1', hasSensoryCue: true, hasContrastingCue: true },
    { id: 's2', hasSensoryCue: false, hasContrastingCue: false },
  ]);
  assert.deepEqual(sensory.richIds, ['s1']);
  assert.deepEqual(sensory.flatIds, ['s2']);
  assert.equal(sensory.densityPct, 50);

  const climax = auditClimaxEconomy({
    climaxText: 'Cash reserves held firm while over-leveraged rivals retreated.',
    hasTangents: false,
  });
  assert.equal(climax.economical, true);

  const chars = auditSecondaryCharacterUtility([
    { name: 'CFO', servesPlotOrTheme: true },
    { name: 'Cameo', servesPlotOrTheme: false },
  ]);
  assert.deepEqual(chars.usefulNames, ['CFO']);
  assert.deepEqual(chars.fillerNames, ['Cameo']);
  assert.equal(chars.utilityPct, 50);

  const polish = auditReReadabilityPolish([
    'Markets froze.',
    'Every bid stalled as ad buyers pulled back from multi-year commitments.',
  ]);
  assert.equal(polish.polished, true);
  assert.equal(polish.cadenceScore, 100);
});
