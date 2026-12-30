import test from 'node:test';
import assert from 'node:assert/strict';
import {
  scoreVisualOverVerbalCues,
  splitCharacterizationVsTrueCharacter,
  auditSequenceClimaxHierarchy,
  auditSettingAsPressure,
  validateEndingEmotionalResonance,
} from './book03StoryBatch8.ts';

test('Book 3 Batch 8 (Learnings 36-40): visual cues, character depth, climax hierarchy, setting pressure, and ending resonance work', () => {
  const vis = scoreVisualOverVerbalCues([
    { visualAction: 'Stock ticker drops red across trading floor', spokenWords: 10 },
    { visualAction: 'Signed contract stamped cancelled', spokenWords: 12 },
    { visualAction: 'Static chart', spokenWords: 28 },
  ]);
  assert.equal(vis.visualFirstCount, 2);
  assert.equal(vis.strongVisualStorytelling, true);

  const depth = splitCharacterizationVsTrueCharacter({
    surfaceTraits: ['Billionaire founder', 'Oxford grad'],
    pressureChoices: ['Sacrificed short-term profit to keep distribution control'],
  });
  assert.equal(depth.hasTrueCharacterDepth, true);

  const hierarchy = auditSequenceClimaxHierarchy([4, 6, 8, 10]);
  assert.equal(hierarchy.finalIsPeak, true);
  assert.equal(hierarchy.isAscending, true);

  const setting = auditSettingAsPressure({
    setting: '2026 Indian OTT Ad Market',
    constraintsApplied: ['Strict regulatory cap', 'Falling linear TV ad spend'],
  });
  assert.equal(setting.activePressure, true);
  assert.equal(setting.score, 100);

  const ending = validateEndingEmotionalResonance({
    deliversPromisedEmotion: true,
    echoesOpeningImage: true,
    earnedByClimax: true,
  });
  assert.equal(ending.resonant, true);
  assert.equal(ending.resonanceScore, 100);
});
