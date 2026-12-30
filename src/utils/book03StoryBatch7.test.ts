import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSceneBeatMicroTurns,
  auditEmotionalPolarityContrast,
  auditClicheSpecificity,
  auditResearchToDramaRatio,
  measureDialogueCompression,
} from './book03StoryBatch7.ts';

test('Book 3 Batch 7 (Learnings 31-35): micro-turns, emotional contrast, clichés, research-to-drama, and compression work', () => {
  const micro = analyzeSceneBeatMicroTurns([
    { action: 'Bid opens', reaction: 'Rival doubles', shiftsPower: true },
    { action: 'Pause', reaction: 'Review', shiftsPower: false },
    { action: 'Counter-offer', reaction: 'Exclusive lock', shiftsPower: true },
  ]);
  assert.equal(micro.microTurnPct, 67);
  assert.equal(micro.strongMomentum, true);

  const contrast = auditEmotionalPolarityContrast(['curiosity', 'fear', 'triumph', 'dread']);
  assert.equal(contrast.hasContrast, true);
  assert.equal(contrast.distinctEmotions, 4);

  const cliche = auditClicheSpecificity([
    'At the end of the day, it was a game changer.',
    'BCCI locked $6.02B in 2023.',
  ]);
  assert.equal(cliche.clicheCount, 2);
  assert.equal(cliche.needsRewrite, true);

  const ratio = auditResearchToDramaRatio({ researchFactCount: 6, dramaticSceneCount: 3 });
  assert.equal(ratio.factsPerScene, 2);
  assert.equal(ratio.status, 'balanced');

  const comp = measureDialogueCompression(['Margins fell 18%.', 'Ad buyers walked out.']);
  assert.equal(comp.avgWordsPerLine, 3.5);
  assert.equal(comp.isCompressed, true);
});
