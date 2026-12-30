export interface ObsessiveDriveReport {
  focusScore: number; // 0..100
  isObsessiveDrive: boolean;
  recommendation: string;
}

export interface AudienceRevelationReport {
  positionPct: number;
  inWindow: boolean;
  createsSuspense: boolean;
  valid: boolean;
  recommendation: string;
}

export interface RevelationEscalationReport {
  revelationCount: number;
  strictlyEscalating: boolean;
  peakImpact: number;
  valid: boolean;
  recommendation: string;
}

export interface GateGauntletReport {
  score: number; // 0..100
  missingStages: string[];
  completeCrucible: boolean;
  recommendation: string;
}

export interface BattleFunnelReport {
  convergencePct: number;
  convergedCleanly: boolean;
  recommendation: string;
}

// 16. Escalate the protagonist's pursuit into an Obsessive Drive with zero side-quest drift
export function auditObsessiveDriveFocus(input: {
  secondHalfGoalCommitment: boolean;
  eliminatesSideQuests: boolean;
  willingToRiskAll: boolean;
}): ObsessiveDriveReport {
  const focusScore =
    (input.secondHalfGoalCommitment ? 40 : 0) +
    (input.eliminatesSideQuests ? 30 : 0) +
    (input.willingToRiskAll ? 30 : 0);
  const isObsessiveDrive = focusScore >= 70;

  return {
    focusScore,
    isObsessiveDrive,
    recommendation: isObsessiveDrive
      ? 'Protagonist locks into a singular, high-stakes drive.'
      : 'Cut late-act tangents so every beat feeds directly into the core pursuit.',
  };
}

// 17. Place an Audience Revelation in the right window to heighten suspense before the climax
export function auditAudienceRevelationTiming(input: {
  revealSceneIndex: number;
  totalScenes: number;
  audienceLearnsBeforeHero: boolean;
  raisesTension: boolean;
}): AudienceRevelationReport {
  const total = Math.max(1, input.totalScenes);
  const positionPct = Math.round((Math.max(0, input.revealSceneIndex) / total) * 100);
  const inWindow = positionPct >= 55 && positionPct <= 85;
  const createsSuspense = input.audienceLearnsBeforeHero && input.raisesTension;
  const valid = inWindow && createsSuspense;

  return {
    positionPct,
    inWindow,
    createsSuspense,
    valid,
    recommendation: valid
      ? `Audience Revelation lands at ${positionPct}% and sharpens pre-climax suspense.`
      : 'Drop a key truth to the audience between 55%–85% so they brace for the clash.',
  };
}

// 18. Build an escalating chain of Revelations so the Third Revelation hits hardest
export function validateThirdRevelationEscalation(
  revelationImpacts: number[],
): RevelationEscalationReport {
  const impacts = (revelationImpacts || []).map((n) => Math.max(0, Math.min(10, n)));
  const revelationCount = impacts.length;
  if (revelationCount < 3) {
    return {
      revelationCount,
      strictlyEscalating: false,
      peakImpact: impacts.length ? Math.max(...impacts) : 0,
      valid: false,
      recommendation: 'Include at least 3 escalating revelations to power the middle and climax.',
    };
  }

  let strictlyEscalating = true;
  for (let i = 1; i < impacts.length; i++) {
    if (impacts[i] <= impacts[i - 1]) {
      strictlyEscalating = false;
      break;
    }
  }
  const peakImpact = Math.max(...impacts);
  const valid = strictlyEscalating && impacts[impacts.length - 1] === peakImpact;

  return {
    revelationCount,
    strictlyEscalating,
    peakImpact,
    valid,
    recommendation: valid
      ? 'Each revelation tops the previous one, driving unstoppable momentum.'
      : 'Reorder or sharpen revelations so each reveal carries higher stakes than the last.',
  };
}

// 19. Compress the pre-climax through Gate, Gauntlet, and Visit to Death
export function scoreGateGauntletVisitToDeath(input: {
  narrowsOptionsGate: boolean;
  escalatesTrialsGauntlet: boolean;
  hasBrushWithFailureVisitToDeath: boolean;
}): GateGauntletReport {
  const stages: Array<{ label: string; ok: boolean }> = [
    { label: 'Gate (Narrowed Options)', ok: input.narrowsOptionsGate },
    { label: 'Gauntlet (Escalating Trials)', ok: input.escalatesTrialsGauntlet },
    { label: 'Visit to Death (Brush with Failure)', ok: input.hasBrushWithFailureVisitToDeath },
  ];

  const missingStages = stages.filter((s) => !s.ok).map((s) => s.label);
  const score = Math.round(((stages.length - missingStages.length) / stages.length) * 100);
  const completeCrucible = missingStages.length === 0;

  return {
    score,
    missingStages,
    completeCrucible,
    recommendation: completeCrucible
      ? 'Pre-climax crucible compresses options cleanly into the final Battle.'
      : `Strengthen missing crucible stage(s): ${missingStages.join(', ')}.`,
  };
}

// 20. Funnel all major players, subplots, and values into one narrow Battle arena
export function auditBattleFunnelConvergence(input: {
  totalActiveThreads: number;
  threadsConvergingInBattle: number;
  narrowArenaSpace: boolean;
}): BattleFunnelReport {
  const total = Math.max(1, input.totalActiveThreads);
  const converged = Math.max(0, Math.min(total, input.threadsConvergingInBattle));
  const convergencePct = Math.round((converged / total) * 100);
  const convergedCleanly = convergencePct >= 75 && input.narrowArenaSpace;

  return {
    convergencePct,
    convergedCleanly,
    recommendation: convergedCleanly
      ? `Strong Battle Funnel — ${convergencePct}% of active threads collide in one tight arena.`
      : 'Pull remaining subplots and rivals into the single climax arena instead of resolving them separately.',
  };
}
