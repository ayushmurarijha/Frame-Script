export interface SameOnlyDifferentReport {
  hasFamiliarAnchor: boolean;
  hasFreshTwist: boolean;
  score: number; // 0..100
  compelling: boolean;
  recommendation: string;
}

export interface FourQuadrantInput {
  appealsToCasualViewers: boolean;
  appealsToDomainEnthusiasts: boolean;
  broadAgeRelevance: boolean;
  universalEmotionalHook: boolean;
}

export interface FourQuadrantReport {
  quadrantsHit: number;
  score: number; // 0..100
  broadAppeal: boolean;
  recommendation: string;
}

export interface VoiceSample {
  speaker: string;
  sampleLine: string;
}

export interface VoiceDistinctivenessReport {
  distinctSpeakers: string[];
  overlappingSpeakers: string[];
  distinctivenessPct: number;
  recommendation: string;
}

export type PolarityCharge = '+' | '-';

export interface ScenePolarityInput {
  id: string;
  startCharge: PolarityCharge;
  endCharge: PolarityCharge;
}

export interface ScenePolarityReport {
  turningIds: string[];
  flatIds: string[];
  turnRatePct: number;
  recommendation: string;
}

export interface RunningGagEntry {
  id: string;
  label: string;
  appearanceSceneIndices: number[];
}

export interface RunningGagReport {
  payoffIds: string[];
  underusedIds: string[];
  payoffPct: number;
  recommendation: string;
}

// 41. "Give me the same thing... only different": pair a familiar anchor with a fresh twist
export function scoreSameThingOnlyDifferent(input: {
  familiarAnchor: string;
  freshTwist: string;
}): SameOnlyDifferentReport {
  const anchor = (input.familiarAnchor || '').trim();
  const twist = (input.freshTwist || '').trim();
  const hasFamiliarAnchor = anchor.length >= 5;
  const hasFreshTwist = twist.length >= 5 && twist.toLowerCase() !== anchor.toLowerCase();
  const score = (hasFamiliarAnchor ? 50 : 0) + (hasFreshTwist ? 50 : 0);
  const compelling = hasFamiliarAnchor && hasFreshTwist;

  return {
    hasFamiliarAnchor,
    hasFreshTwist,
    score,
    compelling,
    recommendation: compelling
      ? 'Premise nails the familiar-anchor + fresh-twist formula.'
      : 'Pair a recognizable topic/format anchor with one unmistakable twist.',
  };
}

// 42. Check Four-Quadrant Appeal so the hook lands beyond a tiny insider bubble
export function auditFourQuadrantAppeal(input: FourQuadrantInput): FourQuadrantReport {
  const hits = [
    input.appealsToCasualViewers,
    input.appealsToDomainEnthusiasts,
    input.broadAgeRelevance,
    input.universalEmotionalHook,
  ].filter(Boolean).length;
  const score = Math.round((hits / 4) * 100);
  const broadAppeal = hits >= 3;

  return {
    quadrantsHit: hits,
    score,
    broadAppeal,
    recommendation: broadAppeal
      ? `Strong broad appeal (${hits}/4 quadrants covered).`
      : 'Widen the framing with a universal human stake so casual viewers care too.',
  };
}

// 43. Ensure featured speakers/voices sound distinct rather than identical
export function auditCharacterVoiceDistinctiveness(
  samples: VoiceSample[],
): VoiceDistinctivenessReport {
  const list = samples || [];
  const tokenSets = list.map((s) =>
    new Set(
      (s.sampleLine || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4),
    ),
  );

  const distinctSpeakers: string[] = [];
  const overlappingSpeakers: string[] = [];

  for (let i = 0; i < list.length; i++) {
    let maxOverlap = 0;
    for (let j = 0; j < list.length; j++) {
      if (i === j) continue;
      const a = tokenSets[i];
      const b = tokenSets[j];
      if (a.size === 0 || b.size === 0) continue;
      let shared = 0;
      for (const t of a) if (b.has(t)) shared++;
      const ratio = shared / Math.max(1, Math.min(a.size, b.size));
      if (ratio > maxOverlap) maxOverlap = ratio;
    }
    if (tokenSets[i].size > 0 && maxOverlap < 0.6) {
      distinctSpeakers.push(list[i].speaker);
    } else {
      overlappingSpeakers.push(list[i].speaker);
    }
  }

  const distinctivenessPct =
    list.length === 0 ? 100 : Math.round((distinctSpeakers.length / list.length) * 100);

  return {
    distinctSpeakers,
    overlappingSpeakers,
    distinctivenessPct,
    recommendation:
      overlappingSpeakers.length === 0
        ? 'Each voice carries a distinct vocabulary and cadence.'
        : `Differentiate tone/wording for overlapping voice(s): ${overlappingSpeakers.join(', ')}.`,
  };
}

// 44. Every scene should flip polarity (+ to - or - to +) so no beat stays flat
export function auditSceneConflictPolarity(scenes: ScenePolarityInput[]): ScenePolarityReport {
  const list = scenes || [];
  const turningIds: string[] = [];
  const flatIds: string[] = [];

  for (const sc of list) {
    if (sc.startCharge !== sc.endCharge) turningIds.push(sc.id);
    else flatIds.push(sc.id);
  }

  const turnRatePct = list.length === 0 ? 100 : Math.round((turningIds.length / list.length) * 100);
  return {
    turningIds,
    flatIds,
    turnRatePct,
    recommendation:
      flatIds.length === 0
        ? 'Every scene turns polarity — zero flat beats.'
        : `Rework ${flatIds.length} flat scene(s) so each ends in a different charge than it started.`,
  };
}

// 45. Track recurring callbacks / running gags using the Rule of Three (setup, callback, payoff)
export function trackRunningGagPayoffs(gags: RunningGagEntry[]): RunningGagReport {
  const list = gags || [];
  const payoffIds: string[] = [];
  const underusedIds: string[] = [];

  for (const g of list) {
    const uniqueBeats = new Set(g.appearanceSceneIndices || []).size;
    if (uniqueBeats >= 3) payoffIds.push(g.id);
    else underusedIds.push(g.id);
  }

  const payoffPct = list.length === 0 ? 100 : Math.round((payoffIds.length / list.length) * 100);
  return {
    payoffIds,
    underusedIds,
    payoffPct,
    recommendation:
      underusedIds.length === 0
        ? 'All recurring callbacks hit the Rule of Three cleanly.'
        : `Pay off ${underusedIds.length} underused callback(s) at least 3 times (plant, echo, twist).`,
  };
}
