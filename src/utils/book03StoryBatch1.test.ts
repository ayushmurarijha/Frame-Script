import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeActionRealityGap,
  auditSceneValueTurns,
  auditShowDontTellRatio,
  detectRepeatedBeatFatigue,
  evaluateIncitingIncidentTiming,
} from './book03StoryBatch1.ts';

test('Book 3 Batch 1 (Learnings 1-5): action-reality gap, value turns, show-dont-tell, beat fatigue, and inciting incident work', () => {
  const gap = analyzeActionRealityGap('Analysts expected TV ratings to keep rising, but digital bids doubled.');
  assert.equal(gap.hasGap, true);

  const turns = auditSceneValueTurns(['positive', 'negative', 'positive']);
  assert.equal(turns[1].turnedFromPrevious, true);
  assert.equal(turns[2].turnedFromPrevious, true);

  const show = auditShowDontTellRatio([
    'BCCI sold 2023 media rights for $6.02B.',
    'Viewers shifted to mobile screens.',
  ]);
  assert.equal(show.dramatizedRatioPct, 50);

  const fatigue = detectRepeatedBeatFatigue(['stat', 'stat', 'stat', 'quote']);
  assert.equal(fatigue.hasFatigue, true);

  const inc = evaluateIncitingIncidentTiming([
    { startSec: 0, text: 'A surprise auction shock hit the league.' },
    { startSec: 60, text: 'Background history.' },
  ]);
  assert.equal(inc.triggeredEarly, true);
});
