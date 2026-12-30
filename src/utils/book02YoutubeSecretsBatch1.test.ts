import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChannelMissionStatement,
  scoreSevenCsCreatorReadiness,
  evaluateCouragePublishGate,
  auditNicheClarityFocus,
  evaluateStarterGearReadiness,
} from './book02YoutubeSecretsBatch1.ts';

test('Book 2 Batch 1 (Learnings 1-5): mission, 7 Cs, courage gate, niche clarity, and starter gear work', () => {
  const mission = buildChannelMissionStatement('Indian investors', 'understand business case studies');
  assert.equal(mission.isComplete, true);

  const cs = scoreSevenCsCreatorReadiness({ courage: 8, clarity: 9, consistency: 4 });
  assert.equal(cs.lowestPillar, 'consistency');

  const gate = evaluateCouragePublishGate({ hasAudio: true, hasCorePromise: true, hasFatalComplianceIssue: false });
  assert.equal(gate.readyToShip, true);

  const clarity = auditNicheClarityFocus(['finance case study', 'finance breakdown', 'finance'], 'finance');
  assert.equal(clarity.isFocused, true);

  const gear = evaluateStarterGearReadiness({ hasCameraOrPhone: true, hasCleanLight: false, hasClearMic: true });
  assert.equal(gear.readyToRecord, true);
  assert.equal(gear.score, 70);
});
