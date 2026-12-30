export interface OpeningQuestionPayoffReport {
  hasOpeningQuestion: boolean;
  answeredLater: boolean;
  reframedByEnding: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface SensorySceneInput {
  id: string;
  hasSensoryCue: boolean;
  hasContrastingCue: boolean;
}

export interface SensoryContrastReport {
  richIds: string[];
  flatIds: string[];
  densityPct: number;
  recommendation: string;
}

export interface ClimaxEconomyReport {
  wordCount: number;
  hasTangents: boolean;
  economical: boolean;
  recommendation: string;
}

export interface SecondaryCharacterEntry {
  name: string;
  servesPlotOrTheme: boolean;
}

export interface SecondaryCharacterReport {
  usefulNames: string[];
  fillerNames: string[];
  utilityPct: number;
  recommendation: string;
}

export interface ReReadabilityReport {
  lineCount: number;
  cadenceScore: number; // 0..100
  polished: boolean;
  recommendation: string;
}

// 26. Track opening questions and verify they pay off with reframed meaning
export function auditOpeningQuestionPayoff(input: {
  openingQuestion: string;
  answeredLater: boolean;
  reframedByEnding: boolean;
}): OpeningQuestionPayoffReport {
  const trimmed = (input.openingQuestion || '').trim();
  const hasOpeningQuestion = trimmed.endsWith('?') || trimmed.length >= 8;
  const answeredLater = Boolean(input.answeredLater);
  const reframedByEnding = Boolean(input.reframedByEnding);
  const score =
    (hasOpeningQuestion ? 35 : 0) +
    (answeredLater ? 35 : 0) +
    (reframedByEnding ? 30 : 0);

  return {
    hasOpeningQuestion,
    answeredLater,
    reframedByEnding,
    score,
    recommendation:
      score >= 70
        ? 'Opening question is answered and reframed cleanly by the close.'
        : 'Pay off the hook question later in the script with a sharper twist.',
  };
}

// 27. Audit sensory contrast density across scenes
export function auditSensoryContrastDensity(
  scenes: SensorySceneInput[],
): SensoryContrastReport {
  const list = scenes || [];
  const richIds: string[] = [];
  const flatIds: string[] = [];

  for (const sc of list) {
    if (sc.hasSensoryCue && sc.hasContrastingCue) richIds.push(sc.id);
    else flatIds.push(sc.id);
  }

  const densityPct =
    list.length === 0 ? 100 : Math.round((richIds.length / list.length) * 100);

  return {
    richIds,
    flatIds,
    densityPct,
    recommendation:
      flatIds.length === 0
        ? 'Scenes balance concrete sensory detail with sharp contrast.'
        : `Add contrasting sight, sound, or scale cues to ${flatIds.length} flat scene(s).`,
  };
}

// 28. Guard climax economy so the turning moment stays sharp and uncluttered
export function auditClimaxEconomy(input: {
  climaxText: string;
  hasTangents: boolean;
  maxWords?: number;
}): ClimaxEconomyReport {
  const maxWords = input.maxWords ?? 80;
  const wordCount = (input.climaxText || '').trim().split(/\s+/).filter(Boolean).length;
  const hasTangents = Boolean(input.hasTangents);
  const economical = wordCount > 0 && wordCount <= maxWords && !hasTangents;

  return {
    wordCount,
    hasTangents,
    economical,
    recommendation: economical
      ? `Climax stays tight at ${wordCount} words with zero tangents.`
      : 'Trim side commentary around the climax so the turning moment hits cleanly.',
  };
}

// 29. Audit secondary characters/voices for real plot or thematic utility
export function auditSecondaryCharacterUtility(
  entries: SecondaryCharacterEntry[],
): SecondaryCharacterReport {
  const list = entries || [];
  const usefulNames: string[] = [];
  const fillerNames: string[] = [];

  for (const e of list) {
    if (e.servesPlotOrTheme) usefulNames.push(e.name);
    else fillerNames.push(e.name);
  }

  const utilityPct =
    list.length === 0 ? 100 : Math.round((usefulNames.length / list.length) * 100);

  return {
    usefulNames,
    fillerNames,
    utilityPct,
    recommendation:
      fillerNames.length === 0
        ? 'Every supporting voice earns its place in the arc.'
        : `Cut or merge filler voice(s): ${fillerNames.join(', ')}.`,
  };
}

// 30. Score aloud re-readability and cadence variety before lock
export function auditReReadabilityPolish(lines: string[]): ReReadabilityReport {
  const list = (lines || []).map((l) => (l || '').trim()).filter(Boolean);
  if (list.length === 0) {
    return {
      lineCount: 0,
      cadenceScore: 100,
      polished: true,
      recommendation: 'No lines to audit.',
    };
  }

  const lengths = list.map((l) => l.split(/\s+/).length);
  const maxLen = Math.max(...lengths);
  const minLen = Math.min(...lengths);
  const hasVariation = list.length === 1 || maxLen - minLen >= 3;
  const noRunOns = maxLen <= 28;
  const cadenceScore = (hasVariation ? 50 : 20) + (noRunOns ? 50 : 15);
  const polished = cadenceScore >= 80;

  return {
    lineCount: list.length,
    cadenceScore,
    polished,
    recommendation: polished
      ? 'Spoken cadence reads naturally with healthy sentence-length variety.'
      : 'Vary sentence lengths and shorten run-on lines so aloud delivery breathes.',
  };
}
