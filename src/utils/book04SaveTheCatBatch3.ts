export type MidpointPolarity = 'false-victory' | 'false-defeat' | 'flat';

export interface MidpointBeatReport {
  positionPct: number;
  inWindow: boolean;
  polarity: MidpointPolarity;
  raisesStakes: boolean;
  valid: boolean;
  recommendation: string;
}

export interface BadGuysCloseInReport {
  externalPressureCount: number;
  internalFractureCount: number;
  tighteningCleanly: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface AllIsLostReport {
  positionPct: number;
  inWindow: boolean;
  hasWhiffOfDeath: boolean;
  valid: boolean;
  recommendation: string;
}

export interface DarkNightReport {
  hasReflectionBeat: boolean;
  surfacesCoreLesson: boolean;
  valid: boolean;
  recommendation: string;
}

export interface BreakIntoThreeReport {
  positionPct: number;
  inWindow: boolean;
  synthesizesAAndB: boolean;
  valid: boolean;
  recommendation: string;
}

// 11. Land the Midpoint (~50%) as a False Victory or False Defeat that raises stakes
export function classifyMidpointBeat(input: {
  sceneIndex: number;
  totalScenes: number;
  polarity: MidpointPolarity;
  raisesStakes: boolean;
  startsTickingClock?: boolean;
}): MidpointBeatReport {
  const total = Math.max(1, input.totalScenes);
  const positionPct = Math.round((Math.max(0, input.sceneIndex) / total) * 100);
  const inWindow = positionPct >= 42 && positionPct <= 58;
  const valid = inWindow && input.polarity !== 'flat' && input.raisesStakes;

  return {
    positionPct,
    inWindow,
    polarity: input.polarity,
    raisesStakes: input.raisesStakes,
    valid,
    recommendation: valid
      ? `Midpoint (${input.polarity}) lands cleanly at ${positionPct}% and raises stakes.`
      : 'Place a clear False Victory or False Defeat near 50% that raises stakes or starts a ticking clock.',
  };
}

// 12. In Act 2B (Bad Guys Close In), tighten both external opposition and internal fractures
export function trackBadGuysCloseIn(input: {
  externalPressures: string[];
  internalFractures: string[];
}): BadGuysCloseInReport {
  const ext = (input.externalPressures || []).filter((s) => (s || '').trim().length >= 3);
  const int = (input.internalFractures || []).filter((s) => (s || '').trim().length >= 3);
  const externalPressureCount = ext.length;
  const internalFractureCount = int.length;
  const tighteningCleanly = externalPressureCount >= 1 && internalFractureCount >= 1;
  const score = Math.min(100, externalPressureCount * 35 + internalFractureCount * 35);

  return {
    externalPressureCount,
    internalFractureCount,
    tighteningCleanly,
    score,
    recommendation: tighteningCleanly
      ? 'Act 2B squeezes the subject from both outside and inside.'
      : 'Layer both external rivals/regulators and internal doubts/cracks so pressure compounds.',
  };
}

// 13. Hit All Is Lost (~75%) with a clear setback or "whiff of death"
export function validateAllIsLostBeat(input: {
  sceneIndex: number;
  totalScenes: number;
  hasWhiffOfDeath: boolean;
}): AllIsLostReport {
  const total = Math.max(1, input.totalScenes);
  const positionPct = Math.round((Math.max(0, input.sceneIndex) / total) * 100);
  const inWindow = positionPct >= 68 && positionPct <= 82;
  const valid = inWindow && input.hasWhiffOfDeath;

  return {
    positionPct,
    inWindow,
    hasWhiffOfDeath: input.hasWhiffOfDeath,
    valid,
    recommendation: valid
      ? `All Is Lost hits at ${positionPct}% with a clear low-point setback.`
      : 'Place a decisive setback or "whiff of death" between 68%–82% runtime.',
  };
}

// 14. Follow All Is Lost with a brief Dark Night of the Soul reflection before the turn
export function auditDarkNightOfTheSoul(input: {
  hasReflectionBeat: boolean;
  surfacesCoreLesson: boolean;
}): DarkNightReport {
  const valid = input.hasReflectionBeat && input.surfacesCoreLesson;
  return {
    hasReflectionBeat: input.hasReflectionBeat,
    surfacesCoreLesson: input.surfacesCoreLesson,
    valid,
    recommendation: valid
      ? 'Dark Night beat earns the final turnaround.'
      : 'Pause briefly after the low point to surface the deeper truth before Act 3.',
  };
}

// 15. Break Into Three (~80%) by synthesizing the A-Story problem with the B-Story insight
export function auditBreakIntoThreeSynthesis(input: {
  sceneIndex: number;
  totalScenes: number;
  usesAStoryData: boolean;
  usesBStoryInsight: boolean;
}): BreakIntoThreeReport {
  const total = Math.max(1, input.totalScenes);
  const positionPct = Math.round((Math.max(0, input.sceneIndex) / total) * 100);
  const inWindow = positionPct >= 75 && positionPct <= 88;
  const synthesizesAAndB = input.usesAStoryData && input.usesBStoryInsight;
  const valid = inWindow && synthesizesAAndB;

  return {
    positionPct,
    inWindow,
    synthesizesAAndB,
    valid,
    recommendation: valid
      ? `Break Into Three locks at ${positionPct}% by combining external facts with thematic insight.`
      : 'Launch Act 3 between 75%–88% by fusing the main conflict with the B-Story lesson.',
  };
}
