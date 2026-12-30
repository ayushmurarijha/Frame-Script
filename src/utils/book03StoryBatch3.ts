export interface SegmentTurnInput {
  id: string;
  turnsValue: boolean;
  advancesCoreQuestion: boolean;
}

export interface SegmentTurnFilterResult {
  keepIds: string[];
  cutIds: string[];
  keepRatioPct: number;
}

export interface ControllingIdeaResult {
  statement: string;
  valid: boolean;
  recommendation: string;
}

export interface RiskEscalationReport {
  escalatesCleanly: boolean;
  peakRisk: number;
  dipCount: number;
  recommendation: string;
}

export interface TurningPointReport {
  turningPointIndices: number[];
  hasTurningPoints: boolean;
  densityPct: number;
}

export type TensionLevel = 'high' | 'medium' | 'low';

export interface TensionRhythmAudit {
  maxConsecutiveHigh: number;
  numbingRisk: boolean;
  recommendation: string;
}

const TURNING_POINT_RE =
  /\b(revealed|leaked|sued|banned|cancelled|walked out|halved|collapsed|secretly|audit|reversal|override|shock)\b/i;

// 11. Cut any segment that does not turn a value or advance the core question
export function filterFlatSegments(segments: SegmentTurnInput[]): SegmentTurnFilterResult {
  const list = segments || [];
  const keepIds: string[] = [];
  const cutIds: string[] = [];
  for (const seg of list) {
    if (seg.turnsValue || seg.advancesCoreQuestion) {
      keepIds.push(seg.id);
    } else {
      cutIds.push(seg.id);
    }
  }
  const keepRatioPct = list.length === 0 ? 0 : Math.round((keepIds.length / list.length) * 100);
  return { keepIds, cutIds, keepRatioPct };
}

// 12. Distill the entire story into a single 1-sentence Controlling Idea (Value + Cause)
export function buildControllingIdeaStatement(input: {
  valueAtStake: string;
  cause: string;
}): ControllingIdeaResult {
  const value = (input.valueAtStake || '').trim().replace(/[.?!]+$/, '');
  const cause = (input.cause || '').trim().replace(/[.?!]+$/, '');
  const valid = value.length >= 5 && cause.length >= 5;
  const statement = valid ? `${value} when ${cause}.` : '';
  return {
    statement,
    valid,
    recommendation: valid
      ? 'Controlling Idea is locked — test every scene against this single sentence.'
      : 'Provide both a clear value outcome and the root cause driving it.',
  };
}

// 13. Ensure stakes and risk escalate progressively across the narrative
export function scoreRiskEscalation(riskLevels: number[]): RiskEscalationReport {
  const levels = (riskLevels || []).map((n) => Math.max(0, Math.min(10, n)));
  if (levels.length === 0) {
    return {
      escalatesCleanly: false,
      peakRisk: 0,
      dipCount: 0,
      recommendation: 'Add act risk scores (0..10) to evaluate escalation.',
    };
  }
  let dipCount = 0;
  let peakRisk = levels[0];
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] < levels[i - 1]) dipCount++;
    if (levels[i] > peakRisk) peakRisk = levels[i];
  }
  const escalatesCleanly = dipCount === 0 && levels[levels.length - 1] >= levels[0];
  return {
    escalatesCleanly,
    peakRisk,
    dipCount,
    recommendation: escalatesCleanly
      ? 'Stakes climb steadily toward the climax.'
      : `Detected ${dipCount} risk dip(s) — reorder beats so pressure peaks near the end.`,
  };
}

// 14. Place turning points (action or revelation) that redirect the story
export function detectTurningPoints(scenes: string[]): TurningPointReport {
  const list = scenes || [];
  const turningPointIndices: number[] = [];
  list.forEach((text, idx) => {
    if (TURNING_POINT_RE.test(text || '')) {
      turningPointIndices.push(idx);
    }
  });
  const densityPct = list.length === 0 ? 0 : Math.round((turningPointIndices.length / list.length) * 100);
  return {
    turningPointIndices,
    hasTurningPoints: turningPointIndices.length > 0,
    densityPct,
  };
}

// 15. Alternate tension and brief release beats so the audience does not numb out
export function auditTensionReleaseRhythm(
  levels: TensionLevel[],
  maxHighStreak = 3,
): TensionRhythmAudit {
  let currentHigh = 0;
  let maxConsecutiveHigh = 0;
  for (const lvl of levels || []) {
    if (lvl === 'high') {
      currentHigh++;
      if (currentHigh > maxConsecutiveHigh) maxConsecutiveHigh = currentHigh;
    } else {
      currentHigh = 0;
    }
  }
  const numbingRisk = maxConsecutiveHigh > maxHighStreak;
  return {
    maxConsecutiveHigh,
    numbingRisk,
    recommendation: numbingRisk
      ? `High tension runs ${maxConsecutiveHigh} beats straight — insert a brief analytical breathing beat.`
      : 'Healthy tension-and-release pacing.',
  };
}
