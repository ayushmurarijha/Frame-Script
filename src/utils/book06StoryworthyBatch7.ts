export interface HumorUnderTensionReport {
  hasTensionContext: boolean;
  preservesStakes: boolean;
  balanced: boolean;
  recommendation: string;
}

export interface ContrastOpeningReport {
  score: number; // 0..100
  hookReady: boolean;
  recommendation: string;
}

export interface StakesInflationReport {
  organicGrowth: boolean;
  hypePenalty: number;
  score: number; // 0..100
  recommendation: string;
}

export interface CallbackDensityEntry {
  motif: string;
  count: number;
}

export interface CallbackDensityReport {
  sweetSpotMotifs: string[];
  overusedMotifs: string[];
  underusedMotifs: string[];
  recommendation: string;
}

export interface EndingSilenceBufferReport {
  bufferSeconds: number;
  abruptCut: boolean;
  valid: boolean;
  recommendation: string;
}

const HYPE_RE = /\b(insane|mind-?blowing|literally unbeatable|greatest of all time|unbelievable)\b/gi;

// 31. Keep humor/wit grounded under real tension without undercutting stakes
export function auditHumorUnderTension(input: {
  tensionPresent: boolean;
  witIsDryOrIronic: boolean;
  stakesRemainCredible: boolean;
}): HumorUnderTensionReport {
  const hasTensionContext = Boolean(input.tensionPresent);
  const preservesStakes = Boolean(input.witIsDryOrIronic && input.stakesRemainCredible);
  const balanced = hasTensionContext && preservesStakes;

  return {
    hasTensionContext,
    preservesStakes,
    balanced,
    recommendation: balanced
      ? 'Dry wit releases pressure cleanly while keeping stakes intact.'
      : 'Anchor irony inside real tension and avoid undercutting the core risk.',
  };
}

// 32. Score contrast-opening hooks for immediate curiosity
export function scoreContrastOpeningHook(input: {
  hasConcreteSubject: boolean;
  hasSharpContrast: boolean;
  underEighteenWords: boolean;
}): ContrastOpeningReport {
  const score =
    (input.hasConcreteSubject ? 35 : 0) +
    (input.hasSharpContrast ? 40 : 0) +
    (input.underEighteenWords ? 25 : 0);
  const hookReady = score >= 75;

  return {
    score,
    hookReady,
    recommendation: hookReady
      ? 'Opening hook pairs contrast and clarity for fast retention.'
      : 'Tighten the opener and contrast two opposing numbers, claims, or outcomes.',
  };
}

// 33. Audit stakes inflation so escalation stays earned rather than hyperbolic
export function auditStakesInflation(input: {
  narrativeLines: string[];
  hasEarnedEscalation: boolean;
}): StakesInflationReport {
  const joined = (input.narrativeLines || []).join(' ');
  const matches = joined.match(HYPE_RE) || [];
  const hypePenalty = Math.min(40, matches.length * 15);
  const base = input.hasEarnedEscalation ? 100 : 50;
  const score = Math.max(0, base - hypePenalty);
  const organicGrowth = Boolean(input.hasEarnedEscalation) && matches.length <= 1;

  return {
    organicGrowth,
    hypePenalty,
    score,
    recommendation: organicGrowth
      ? 'Stakes escalate organically without hollow hype.'
      : 'Replace empty superlatives with concrete financial, time, or reputational consequences.',
  };
}

// 34. Audit callback density so motifs hit the rule-of-three sweet spot
export function auditCallbackDensity(
  entries: CallbackDensityEntry[],
): CallbackDensityReport {
  const list = entries || [];
  const sweetSpotMotifs: string[] = [];
  const overusedMotifs: string[] = [];
  const underusedMotifs: string[] = [];

  for (const e of list) {
    if (e.count >= 2 && e.count <= 4) sweetSpotMotifs.push(e.motif);
    else if (e.count > 4) overusedMotifs.push(e.motif);
    else underusedMotifs.push(e.motif);
  }

  return {
    sweetSpotMotifs,
    overusedMotifs,
    underusedMotifs,
    recommendation:
      overusedMotifs.length === 0
        ? 'Recurring callbacks stay crisp without overstaying.'
        : `Trim repetitive callbacks for: ${overusedMotifs.join(', ')}.`,
  };
}

// 35. Validate ending silence/linger buffer so the final beat breathes
export function validateEndingSilenceBuffer(input: {
  bufferSeconds: number;
  abruptMusicCut: boolean;
}): EndingSilenceBufferReport {
  const bufferSeconds = Math.max(0, input.bufferSeconds);
  const abruptCut = Boolean(input.abruptMusicCut);
  const valid = bufferSeconds >= 1.2 && !abruptCut;

  return {
    bufferSeconds,
    abruptCut,
    valid,
    recommendation: valid
      ? `Ending breathes cleanly with a ${bufferSeconds}s buffer.`
      : 'Add at least 1.2s of room/tail buffer and fade music smoothly at the close.',
  };
}
