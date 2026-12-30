import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditStoryWorldCycleSymbolism,
  scoreMoralChoiceMaxPressure,
  auditOpponentHumanization,
  trackVisualMotifTransformation,
  validateEndingResonanceEcho,
} from './book05AnatomyOfStoryBatch9.ts';

test('Book 5 Batch 9 (Learnings 41-45): cycle symbolism, max-pressure moral choice, opponent humanization, motif transform, and ending echo work', () => {
  const cycle = auditStoryWorldCycleSymbolism({
    macroCycle: 'Late-cycle media valuation bubble',
    mirrorsProtagonistArc: true,
    shiftsByEnding: true,
  });
  assert.equal(cycle.aligned, true);
  assert.equal(cycle.score, 100);

  const choice = scoreMoralChoiceMaxPressure({
    pitsTwoRealValues: true,
    atPeakPressure: true,
    avoidsEasyGoodVsEvil: true,
  });
  assert.equal(choice.highStakesMoralChoice, true);
  assert.equal(choice.score, 100);

  const opp = auditOpponentHumanization({
    hasUnderstandableMotive: true,
    hasInternalLogic: true,
    isCompetentThreat: true,
  });
  assert.equal(opp.credibleOpponent, true);
  assert.equal(opp.score, 100);

  const motifs = trackVisualMotifTransformation([
    { motif: 'Cash pile', openingMeaning: 'Cautious hesitation', closingMeaning: 'Strategic fortress' },
    { motif: 'Ticker tape', openingMeaning: 'Market noise', closingMeaning: 'Market noise' },
  ]);
  assert.deepEqual(motifs.transformedMotifs, ['Cash pile']);
  assert.deepEqual(motifs.staticMotifs, ['Ticker tape']);
  assert.equal(motifs.transformationPct, 50);

  const ending = validateEndingResonanceEcho({
    echoesOpeningImageOrQuestion: true,
    carriesTransformedMeaning: true,
    avoidsPreachySummary: true,
  });
  assert.equal(ending.resonantEnding, true);
  assert.equal(ending.score, 100);
});
