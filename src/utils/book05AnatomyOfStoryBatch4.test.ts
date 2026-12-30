import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditObsessiveDriveFocus,
  auditAudienceRevelationTiming,
  validateThirdRevelationEscalation,
  scoreGateGauntletVisitToDeath,
  auditBattleFunnelConvergence,
} from './book05AnatomyOfStoryBatch4.ts';

test('Book 5 Batch 4 (Learnings 16-20): obsessive drive, audience reveal, 3rd revelation, gate/gauntlet, and battle funnel work', () => {
  const drive = auditObsessiveDriveFocus({
    secondHalfGoalCommitment: true,
    eliminatesSideQuests: true,
    willingToRiskAll: true,
  });
  assert.equal(drive.isObsessiveDrive, true);
  assert.equal(drive.focusScore, 100);

  const aud = auditAudienceRevelationTiming({
    revealSceneIndex: 7,
    totalScenes: 10,
    audienceLearnsBeforeHero: true,
    raisesTension: true,
  });
  assert.equal(aud.valid, true);
  assert.equal(aud.positionPct, 70);

  const rev = validateThirdRevelationEscalation([4, 7, 10]);
  assert.equal(rev.valid, true);
  assert.equal(rev.strictlyEscalating, true);

  const crucible = scoreGateGauntletVisitToDeath({
    narrowsOptionsGate: true,
    escalatesTrialsGauntlet: true,
    hasBrushWithFailureVisitToDeath: true,
  });
  assert.equal(crucible.completeCrucible, true);
  assert.equal(crucible.score, 100);

  const funnel = auditBattleFunnelConvergence({
    totalActiveThreads: 4,
    threadsConvergingInBattle: 4,
    narrowArenaSpace: true,
  });
  assert.equal(funnel.convergedCleanly, true);
  assert.equal(funnel.convergencePct, 100);
});
