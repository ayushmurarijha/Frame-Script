export interface StakesCurveReport {
  pointCount: number;
  peakStakes: number;
  netGain: number;
  risesCleanly: boolean;
  recommendation: string;
}

export interface DialogueCompressionReport {
  lineCount: number;
  fillerHits: number;
  compressed: boolean;
  recommendation: string;
}

export interface ForeshadowingGuardReport {
  plantedCount: number;
  leaksTwistEarly: boolean;
  safeAndEffective: boolean;
  recommendation: string;
}

export interface SceneExitInput {
  id: string;
  endsOnQuestionOrTurn: boolean;
  isDeadStop?: boolean;
}

export interface SceneExitReport {
  hookedIds: string[];
  flatExitIds: string[];
  exitHookPct: number;
  recommendation: string;
}

export interface StoryworthyShipInput {
  hasFiveSecondMoment: boolean;
  hasOppositePoles: boolean;
  locationsGrounded: boolean;
  hasCausalTransitions: boolean;
  hasEndingCallback: boolean;
}

export interface StoryworthyShipReport {
  score: number; // 0..100
  missingPillars: string[];
  readyToShip: boolean;
  recommendation: string;
}

const FILLER_RE = /\b(kind of|sort of|basically|literally|actually|just|you know|i mean)\b/gi;

// 16. Audit the Stakes-Escalation Curve so tension rises toward the climax
export function auditStakesEscalationCurve(stakesScores: number[]): StakesCurveReport {
  const list = (stakesScores || []).map((n) => Math.max(0, Math.min(10, n)));
  if (list.length < 2) {
    return {
      pointCount: list.length,
      peakStakes: list[0] ?? 0,
      netGain: 0,
      risesCleanly: false,
      recommendation: 'Provide at least 2 stakes checkpoints to measure escalation.',
    };
  }
  const peakStakes = Math.max(...list);
  const netGain = list[list.length - 1] - list[0];
  let drops = 0;
  for (let i = 1; i < list.length; i++) {
    if (list[i] < list[i - 1]) drops++;
  }
  const risesCleanly = netGain >= 3 && drops <= 1 && list[list.length - 1] >= peakStakes - 1;

  return {
    pointCount: list.length,
    peakStakes,
    netGain,
    risesCleanly,
    recommendation: risesCleanly
      ? 'Stakes climb cleanly into the final beat.'
      : 'Flatten late drops and raise the ceiling so the climax hits harder than the setup.',
  };
}

// 17. Compress dialogue and narration by stripping filler qualifiers
export function auditDialogueCompression(lines: string[]): DialogueCompressionReport {
  const list = lines || [];
  let fillerHits = 0;
  for (const line of list) {
    const matches = (line || '').match(FILLER_RE);
    if (matches) fillerHits += matches.length;
  }
  const compressed = fillerHits <= 1;

  return {
    lineCount: list.length,
    fillerHits,
    compressed,
    recommendation: compressed
      ? 'Narration and quotes are tightly compressed.'
      : `Trim ${fillerHits} filler qualifier(s) ("kind of", "basically", "just") for sharper cadence.`,
  };
}

// 18. Foreshadow clues without spoiling the twist early
export function auditForeshadowingWithoutSpoiling(input: {
  clueCount: number;
  revealsTwistBeforePayoff: boolean;
}): ForeshadowingGuardReport {
  const plantedCount = Math.max(0, input.clueCount);
  const leaksTwistEarly = Boolean(input.revealsTwistBeforePayoff);
  const safeAndEffective = plantedCount >= 1 && !leaksTwistEarly;

  return {
    plantedCount,
    leaksTwistEarly,
    safeAndEffective,
    recommendation: safeAndEffective
      ? 'Foreshadowing builds intrigue without giving away the ending.'
      : leaksTwistEarly
        ? 'Remove early spoilers so the payoff retains its surprise.'
        : 'Plant at least one subtle clue before the final reveal.',
  };
}

// 19. Validate scene-exit hooks so transitions pull viewers forward
export function validateSceneExitHook(scenes: SceneExitInput[]): SceneExitReport {
  const list = scenes || [];
  const hookedIds: string[] = [];
  const flatExitIds: string[] = [];

  for (const sc of list) {
    if (!sc.isDeadStop && sc.endsOnQuestionOrTurn) hookedIds.push(sc.id);
    else flatExitIds.push(sc.id);
  }

  const exitHookPct =
    list.length === 0 ? 100 : Math.round((hookedIds.length / list.length) * 100);

  return {
    hookedIds,
    flatExitIds,
    exitHookPct,
    recommendation:
      flatExitIds.length === 0
        ? 'Every scene exits on an active hook or reversal.'
        : `Add a forward question or reversal to ${flatExitIds.length} flat scene exit(s).`,
  };
}

// 20. Final Storyworthy Ship-Readiness Gate across the 5 core pillars
export function evaluateStoryworthyShipGate(
  input: StoryworthyShipInput,
): StoryworthyShipReport {
  const pillars: Array<{ label: string; ok: boolean }> = [
    { label: 'Five-Second Moment', ok: input.hasFiveSecondMoment },
    { label: 'Opposite Poles', ok: input.hasOppositePoles },
    { label: 'Physical Location Grounding', ok: input.locationsGrounded },
    { label: 'Causal Transitions', ok: input.hasCausalTransitions },
    { label: 'Ending Callback', ok: input.hasEndingCallback },
  ];

  const missingPillars = pillars.filter((p) => !p.ok).map((p) => p.label);
  const score = Math.round(((pillars.length - missingPillars.length) / pillars.length) * 100);
  const readyToShip = missingPillars.length === 0;

  return {
    score,
    missingPillars,
    readyToShip,
    recommendation: readyToShip
      ? 'All 5 Storyworthy pillars locked — narrative is ready to ship.'
      : `Lock missing pillar(s) before shipping: ${missingPillars.join(', ')}.`,
  };
}
