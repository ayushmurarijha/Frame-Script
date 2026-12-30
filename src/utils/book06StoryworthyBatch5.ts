export interface StakesBeforeActionReport {
  hasStakesBeforeAction: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface MemoryPalaceSceneInput {
  id: string;
  spatialCue: string;
}

export interface MemoryPalaceReport {
  anchoredIds: string[];
  unanchoredIds: string[];
  anchorPct: number;
  recommendation: string;
}

export interface PredictionReversalReport {
  hasPrediction: boolean;
  hasReversal: boolean;
  earned: boolean;
  recommendation: string;
}

export interface VulnerabilityScoreReport {
  score: number; // 0..100
  grounded: boolean;
  recommendation: string;
}

export interface CompressionReadabilityReport {
  lineCount: number;
  overlongIndices: number[];
  readable: boolean;
  recommendation: string;
}

// 21. Establish stakes before launching into action or analysis
export function auditStakesBeforeAction(input: {
  stakesIntroducedBeforeAction: boolean;
  consequenceIsConcrete: boolean;
  viewerFeelsRisk: boolean;
}): StakesBeforeActionReport {
  const score =
    (input.stakesIntroducedBeforeAction ? 40 : 0) +
    (input.consequenceIsConcrete ? 35 : 0) +
    (input.viewerFeelsRisk ? 25 : 0);
  const hasStakesBeforeAction = score >= 70;

  return {
    hasStakesBeforeAction,
    score,
    recommendation: hasStakesBeforeAction
      ? 'Stakes are established before the action builds.'
      : 'Surface concrete consequences early so viewers care what happens next.',
  };
}

// 22. Anchor beats in distinct spatial/visual cues for effortless recall
export function auditMemoryPalaceAnchoring(
  scenes: MemoryPalaceSceneInput[],
): MemoryPalaceReport {
  const list = scenes || [];
  const anchoredIds: string[] = [];
  const unanchoredIds: string[] = [];

  for (const sc of list) {
    if ((sc.spatialCue || '').trim().length >= 4) anchoredIds.push(sc.id);
    else unanchoredIds.push(sc.id);
  }

  const anchorPct =
    list.length === 0 ? 100 : Math.round((anchoredIds.length / list.length) * 100);

  return {
    anchoredIds,
    unanchoredIds,
    anchorPct,
    recommendation:
      unanchoredIds.length === 0
        ? 'Every scene has a distinct spatial or visual anchor.'
        : `Add a clear visual landmark to ${unanchoredIds.length} unanchored scene(s).`,
  };
}

// 23. Set up a plausible audience prediction and reverse it cleanly
export function auditAudiencePredictionReversal(input: {
  audiencePrediction: string;
  actualTwist: string;
  fairlyClued: boolean;
}): PredictionReversalReport {
  const hasPrediction = (input.audiencePrediction || '').trim().length >= 6;
  const hasReversal =
    (input.actualTwist || '').trim().length >= 6 &&
    input.audiencePrediction.trim().toLowerCase() !== input.actualTwist.trim().toLowerCase();
  const earned = hasPrediction && hasReversal && Boolean(input.fairlyClued);

  return {
    hasPrediction,
    hasReversal,
    earned,
    recommendation: earned
      ? 'Prediction reversal is sharp and fairly earned.'
      : 'State the expected outcome clearly, plant fair clues, and pivot to a surprising payoff.',
  };
}

// 24. Show candor and blind spots without slipping into self-pity
export function scoreVulnerabilityWithoutSelfPity(input: {
  admitsBlindSpotOrError: boolean;
  ownsResponsibility: boolean;
  avoidsMelodrama: boolean;
}): VulnerabilityScoreReport {
  const score =
    (input.admitsBlindSpotOrError ? 35 : 0) +
    (input.ownsResponsibility ? 35 : 0) +
    (input.avoidsMelodrama ? 30 : 0);
  const grounded = score >= 70;

  return {
    score,
    grounded,
    recommendation: grounded
      ? 'Candor feels grounded and credible without self-pity.'
      : 'Keep admissions matter-of-fact and tied to concrete decisions rather than melodrama.',
  };
}

// 25. Keep spoken lines crisp and readable during compression passes
export function auditCompressionPassReadability(
  lines: string[],
  maxWords = 24,
): CompressionReadabilityReport {
  const list = lines || [];
  const overlongIndices: number[] = [];

  list.forEach((line, idx) => {
    const wc = (line || '').trim().split(/\s+/).filter(Boolean).length;
    if (wc > maxWords) overlongIndices.push(idx);
  });

  const readable = overlongIndices.length === 0;
  return {
    lineCount: list.length,
    overlongIndices,
    readable,
    recommendation: readable
      ? 'Spoken lines pass compression readability checks.'
      : `Split or trim ${overlongIndices.length} line(s) over ${maxWords} words.`,
  };
}
