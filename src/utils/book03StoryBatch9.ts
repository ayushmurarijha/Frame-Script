export interface PremiseClimaxAlignmentReport {
  aligned: boolean;
  overlapScore: number; // 0..100
  recommendation: string;
}

export interface SecondaryCharacterInput {
  name: string;
  role: 'foil' | 'ally' | 'regulator' | 'redundant';
  contrastsCoreDilemma: boolean;
}

export interface SecondaryMirroringReport {
  purposefulNames: string[];
  redundantNames: string[];
  castEfficiencyPct: number;
  recommendation: string;
}

export interface SceneObjectiveInput {
  id: string;
  objective: string;
  obstacle: string;
}

export interface SceneObjectiveReport {
  clearIds: string[];
  unclearIds: string[];
  clarityPct: number;
}

export type NarrativeRegister = 'documentary' | 'analytical' | 'conversational' | 'hype';

export interface VoiceConsistencyReport {
  dominantRegister: NarrativeRegister;
  shiftCount: number;
  consistent: boolean;
  recommendation: string;
}

export interface PacingAccelerationReport {
  earlyAvgSec: number;
  lateAvgSec: number;
  acceleratesTowardClimax: boolean;
  recommendation: string;
}

// 41. Align the Climax directly with the core question raised by the opening Premise
export function auditPremiseToClimaxAlignment(input: {
  premiseQuestion: string;
  climaxAnswer: string;
}): PremiseClimaxAlignmentReport {
  const tokenize = (s: string) =>
    new Set(
      (s || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4),
    );

  const pTokens = tokenize(input.premiseQuestion);
  const cTokens = tokenize(input.climaxAnswer);

  if (pTokens.size === 0 || cTokens.size === 0) {
    return {
      aligned: false,
      overlapScore: 0,
      recommendation: 'Define both the opening premise question and the climax answer.',
    };
  }

  let shared = 0;
  for (const t of pTokens) {
    if (cTokens.has(t)) shared++;
  }
  const overlapScore = Math.min(100, Math.round((shared / Math.max(1, Math.min(pTokens.size, cTokens.size))) * 100));
  const aligned = overlapScore >= 25;

  return {
    aligned,
    overlapScore,
    recommendation: aligned
      ? 'Climax directly resolves the central question planted in the premise.'
      : 'Tighten the climax so it explicitly answers the opening premise rather than pivoting away.',
  };
}

// 42. Design secondary characters to mirror, contrast, or pressure the protagonist's dilemma
export function auditSecondaryCharacterMirroring(
  characters: SecondaryCharacterInput[],
): SecondaryMirroringReport {
  const list = characters || [];
  const purposefulNames: string[] = [];
  const redundantNames: string[] = [];

  for (const ch of list) {
    if (ch.role !== 'redundant' && ch.contrastsCoreDilemma) {
      purposefulNames.push(ch.name);
    } else {
      redundantNames.push(ch.name);
    }
  }

  const castEfficiencyPct = list.length === 0 ? 100 : Math.round((purposefulNames.length / list.length) * 100);
  return {
    purposefulNames,
    redundantNames,
    castEfficiencyPct,
    recommendation:
      redundantNames.length === 0
        ? 'Every supporting figure sharpens the core conflict.'
        : `Merge or cut ${redundantNames.length} redundant supporting figure(s) to keep focus tight.`,
  };
}

// 43. Give every scene a clear objective and obstacle so no beat meanders
export function validateSceneObjectives(scenes: SceneObjectiveInput[]): SceneObjectiveReport {
  const list = scenes || [];
  const clearIds: string[] = [];
  const unclearIds: string[] = [];

  for (const sc of list) {
    const hasObj = (sc.objective || '').trim().length >= 6;
    const hasObs = (sc.obstacle || '').trim().length >= 6;
    if (hasObj && hasObs) clearIds.push(sc.id);
    else unclearIds.push(sc.id);
  }

  const clarityPct = list.length === 0 ? 100 : Math.round((clearIds.length / list.length) * 100);
  return { clearIds, unclearIds, clarityPct };
}

// 44. Maintain a consistent narrative voice and register across the entire piece
export function auditNarrativeVoiceConsistency(
  registers: NarrativeRegister[],
): VoiceConsistencyReport {
  const list = registers || [];
  if (list.length === 0) {
    return {
      dominantRegister: 'documentary',
      shiftCount: 0,
      consistent: true,
      recommendation: 'Tag scene registers to verify voice consistency.',
    };
  }

  const counts = new Map<NarrativeRegister, number>();
  let shiftCount = 0;
  for (let i = 0; i < list.length; i++) {
    counts.set(list[i], (counts.get(list[i]) || 0) + 1);
    if (i > 0 && list[i] !== list[i - 1]) shiftCount++;
  }

  let dominantRegister: NarrativeRegister = list[0];
  let best = -1;
  counts.forEach((c, reg) => {
    if (c > best) {
      best = c;
      dominantRegister = reg;
    }
  });

  const consistent = shiftCount <= Math.max(1, Math.floor(list.length * 0.25));
  return {
    dominantRegister,
    shiftCount,
    consistent,
    recommendation: consistent
      ? `Narrative voice holds steady in "${dominantRegister}" register.`
      : `Detected ${shiftCount} register shifts — smooth tonal jumps back toward "${dominantRegister}".`,
  };
}

// 45. Accelerate pacing toward the climax by tightening late-act scene durations
export function scorePacingAccelerationCurve(sceneDurationsSec: number[]): PacingAccelerationReport {
  const list = (sceneDurationsSec || []).map((d) => Math.max(0.5, d));
  if (list.length < 2) {
    return {
      earlyAvgSec: list[0] ?? 0,
      lateAvgSec: list[0] ?? 0,
      acceleratesTowardClimax: true,
      recommendation: 'Add at least 2 scenes to evaluate pacing acceleration.',
    };
  }

  const mid = Math.floor(list.length / 2);
  const early = list.slice(0, mid);
  const late = list.slice(mid);
  const earlyAvgSec = Number((early.reduce((a, b) => a + b, 0) / early.length).toFixed(1));
  const lateAvgSec = Number((late.reduce((a, b) => a + b, 0) / late.length).toFixed(1));
  const acceleratesTowardClimax = lateAvgSec <= earlyAvgSec;

  return {
    earlyAvgSec,
    lateAvgSec,
    acceleratesTowardClimax,
    recommendation: acceleratesTowardClimax
      ? 'Scene rhythm tightens cleanly as the story approaches its climax.'
      : 'Late scenes run slower than early scenes — tighten cuts to build climax momentum.',
  };
}
