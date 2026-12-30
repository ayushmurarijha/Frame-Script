import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyOrganicVsEpisodicPlot,
  auditHiddenOpponentRevealTiming,
  scorePlanModificationAdaptability,
  validateSceneOpeningInMediaRes,
  auditDialogueSubtextContrast,
} from './book05AnatomyOfStoryBatch7.ts';

test('Book 5 Batch 7 (Learnings 31-35): organic plot, hidden opponent, plan adaptability, in-media-res, and subtext work', () => {
  const plot = classifyOrganicVsEpisodicPlot([
    { id: 's1', causedByPrevious: false, escalatesCentralConflict: true },
    { id: 's2', causedByPrevious: true, escalatesCentralConflict: true },
    { id: 's3', causedByPrevious: true, escalatesCentralConflict: true },
  ]);
  assert.equal(plot.plotType, 'organic');
  assert.equal(plot.organicScore, 100);

  const reveal = auditHiddenOpponentRevealTiming({
    revealSceneIndex: 6,
    totalScenes: 10,
    foreshadowedEarlier: true,
    reframesEarlierEvents: true,
  });
  assert.equal(reveal.valid, true);
  assert.equal(reveal.positionPct, 60);

  const plan = scorePlanModificationAdaptability({
    initialPlanFailed: true,
    heroAdaptsStrategy: true,
    adaptationCount: 2,
  });
  assert.equal(plan.adaptive, true);
  assert.equal(plan.score, 100);

  const entry = validateSceneOpeningInMediaRes([
    { id: 's1', openingLine: 'The bid doubled in four seconds.', startsMidAction: true },
    { id: 's2', openingLine: 'Before we begin, let us review history.', startsMidAction: false },
  ]);
  assert.deepEqual(entry.inMediaResIds, ['s1']);
  assert.deepEqual(entry.sluggishIds, ['s2']);
  assert.equal(entry.entryRatePct, 50);

  const subtext = auditDialogueSubtextContrast([
    {
      id: 'd1',
      surfaceText: 'We welcome healthy competition in broadcasting.',
      underlyingIntent: 'Quietly squeezing rival cash reserves before the 2028 auction',
    },
    {
      id: 'd2',
      surfaceText: 'We want to crush our rival.',
      underlyingIntent: 'We want to crush our rival.',
    },
  ]);
  assert.deepEqual(subtext.subtextRichIds, ['d1']);
  assert.deepEqual(subtext.onTheNoseIds, ['d2']);
  assert.equal(subtext.subtextPct, 50);
});
