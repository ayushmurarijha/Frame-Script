export interface FinaleFivePointsInput {
  gathersTeamOrAssets: boolean;
  executesInitialPlan: boolean;
  hasHighTowerSurprise: boolean;
  digsDeepDown: boolean;
  executesNewPlan: boolean;
}

export interface FinaleFivePointsReport {
  completedSteps: number;
  missingSteps: string[];
  score: number; // 0..100
  complete: boolean;
  recommendation: string;
}

export interface ExpositionSceneInput {
  id: string;
  hasNecessaryExposition: boolean;
  pairedWithVisualAction: boolean;
}

export interface PopeInThePoolReport {
  maskedIds: string[];
  dryIds: string[];
  maskingRatePct: number;
  recommendation: string;
}

export interface DoubleMumboJumboReport {
  coreLeapCount: number;
  violatesRule: boolean;
  recommendation: string;
}

export interface LayingPipeReport {
  setupSharePct: number;
  tooMuchPipe: boolean;
  recommendation: string;
}

export interface GlacierUrgencyReport {
  urgencyScore: number; // 0..100
  imminentThreat: boolean;
  recommendation: string;
}

// 16. Execute the 5-Point Finale: Gather Team, Execute Plan, High Tower Surprise, Dig Deep, New Plan
export function auditFinaleFivePoints(input: FinaleFivePointsInput): FinaleFivePointsReport {
  const steps: Array<{ label: string; ok: boolean }> = [
    { label: 'Gather the Team', ok: input.gathersTeamOrAssets },
    { label: 'Execute the Plan', ok: input.executesInitialPlan },
    { label: 'High Tower Surprise', ok: input.hasHighTowerSurprise },
    { label: 'Dig Deep Down', ok: input.digsDeepDown },
    { label: 'Execution of the New Plan', ok: input.executesNewPlan },
  ];

  const missingSteps = steps.filter((s) => !s.ok).map((s) => s.label);
  const completedSteps = steps.length - missingSteps.length;
  const score = Math.round((completedSteps / steps.length) * 100);
  const complete = missingSteps.length === 0;

  return {
    completedSteps,
    missingSteps,
    score,
    complete,
    recommendation: complete
      ? 'All 5 Finale beats are present — climax earns its payoff.'
      : `Add missing Finale beat(s): ${missingSteps.join(', ')}.`,
  };
}

// 17. "Pope in the Pool": mask necessary exposition inside entertaining visual action
export function auditPopeInThePoolExposition(scenes: ExpositionSceneInput[]): PopeInThePoolReport {
  const expoScenes = (scenes || []).filter((s) => s.hasNecessaryExposition);
  const maskedIds: string[] = [];
  const dryIds: string[] = [];

  for (const s of expoScenes) {
    if (s.pairedWithVisualAction) maskedIds.push(s.id);
    else dryIds.push(s.id);
  }

  const maskingRatePct =
    expoScenes.length === 0 ? 100 : Math.round((maskedIds.length / expoScenes.length) * 100);

  return {
    maskedIds,
    dryIds,
    maskingRatePct,
    recommendation:
      dryIds.length === 0
        ? 'Exposition is cleanly masked behind visual movement.'
        : `Pair ${dryIds.length} dry exposition beat(s) with visual contrast, charts in motion, or b-roll action.`,
  };
}

// 18. Avoid "Double Mumbo Jumbo": ask the audience to buy only ONE core extraordinary leap
export function auditDoubleMumboJumbo(extraordinaryPremises: string[]): DoubleMumboJumboReport {
  const clean = (extraordinaryPremises || []).map((p) => p.trim()).filter(Boolean);
  const coreLeapCount = clean.length;
  const violatesRule = coreLeapCount > 1;

  return {
    coreLeapCount,
    violatesRule,
    recommendation: violatesRule
      ? `Found ${coreLeapCount} competing leaps — anchor the video on ONE core premise so credibility holds.`
      : 'Single clean premise — easy for the audience to buy into immediately.',
  };
}

// 19. Don't "Lay Too Much Pipe": cap upfront setup/background before the conflict starts
export function auditLayingPipeLimit(input: {
  setupDurationSec: number;
  totalDurationSec: number;
  maxSetupSharePct?: number;
}): LayingPipeReport {
  const total = Math.max(1, input.totalDurationSec);
  const setup = Math.max(0, input.setupDurationSec);
  const maxPct = input.maxSetupSharePct ?? 18;
  const setupSharePct = Number(((setup / total) * 100).toFixed(1));
  const tooMuchPipe = setupSharePct > maxPct;

  return {
    setupSharePct,
    tooMuchPipe,
    recommendation: tooMuchPipe
      ? `Setup consumes ${setupSharePct}% of runtime (cap ${maxPct}%) — cut background and enter the conflict sooner.`
      : `Setup stays lean at ${setupSharePct}% of runtime.`,
  };
}

// 20. Avoid "Watch Out for That Glacier!": make the threat fast, close, and urgent
export function scoreGlacierUrgency(input: {
  hasClearDeadline: boolean;
  threatIsFastMoving: boolean;
  consequencesAreImmediate: boolean;
}): GlacierUrgencyReport {
  const urgencyScore =
    (input.hasClearDeadline ? 35 : 0) +
    (input.threatIsFastMoving ? 35 : 0) +
    (input.consequencesAreImmediate ? 30 : 0);
  const imminentThreat = urgencyScore >= 70;

  return {
    urgencyScore,
    imminentThreat,
    recommendation: imminentThreat
      ? 'Threat feels immediate and urgent — viewers stay locked in.'
      : 'Speed up the threat or add a concrete ticking deadline so danger doesn’t feel like a slow glacier.',
  };
}
