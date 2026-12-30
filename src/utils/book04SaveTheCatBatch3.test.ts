import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMidpointBeat,
  trackBadGuysCloseIn,
  validateAllIsLostBeat,
  auditDarkNightOfTheSoul,
  auditBreakIntoThreeSynthesis,
} from './book04SaveTheCatBatch3.ts';

test('Book 4 Batch 3 (Learnings 11-15): midpoint, bad guys close in, all is lost, dark night, and break into three work', () => {
  const mid = classifyMidpointBeat({
    sceneIndex: 5,
    totalScenes: 10,
    polarity: 'false-victory',
    raisesStakes: true,
    startsTickingClock: true,
  });
  assert.equal(mid.valid, true);
  assert.equal(mid.positionPct, 50);

  const badGuys = trackBadGuysCloseIn({
    externalPressures: ['Rival OTT price war', 'Regulatory ad cap'],
    internalFractures: ['Rising content debt'],
  });
  assert.equal(badGuys.tighteningCleanly, true);
  assert.equal(badGuys.score, 100);

  const lost = validateAllIsLostBeat({ sceneIndex: 9, totalScenes: 12, hasWhiffOfDeath: true });
  assert.equal(lost.valid, true);
  assert.equal(lost.positionPct, 75);

  const dark = auditDarkNightOfTheSoul({ hasReflectionBeat: true, surfacesCoreLesson: true });
  assert.equal(dark.valid, true);

  const act3 = auditBreakIntoThreeSynthesis({
    sceneIndex: 8,
    totalScenes: 10,
    usesAStoryData: true,
    usesBStoryInsight: true,
  });
  assert.equal(act3.valid, true);
  assert.equal(act3.positionPct, 80);
});
