export interface SceneBeatInput {
  action: string;
  reaction: string;
  shiftsPower: boolean;
}

export interface MicroTurnReport {
  totalBeats: number;
  turningBeats: number;
  microTurnPct: number;
  strongMomentum: boolean;
}

export type SceneEmotion = 'hope' | 'fear' | 'triumph' | 'dread' | 'curiosity' | 'shock' | 'neutral';

export interface EmotionalContrastReport {
  distinctEmotions: number;
  maxConsecutiveSame: number;
  hasContrast: boolean;
  recommendation: string;
}

export interface ClicheAuditReport {
  clicheMatches: string[];
  clicheCount: number;
  needsRewrite: boolean;
  recommendation: string;
}

export interface ResearchDramaReport {
  factsPerScene: number;
  status: 'balanced' | 'info-dump' | 'under-researched';
  recommendation: string;
}

export interface DialogueCompressionReport {
  avgWordsPerLine: number;
  bloatedLineIndices: number[];
  isCompressed: boolean;
  recommendation: string;
}

const CLICHE_RE =
  /\b(at the end of the day|game changer|only time will tell|think outside the box|changed everything|shocking truth|tip of the iceberg)\b/gi;

// 31. Build scenes from action/reaction beats that shift power or value
export function analyzeSceneBeatMicroTurns(beats: SceneBeatInput[]): MicroTurnReport {
  const list = beats || [];
  const totalBeats = list.length;
  const turningBeats = list.filter((b) => b.shiftsPower).length;
  const microTurnPct = totalBeats === 0 ? 0 : Math.round((turningBeats / totalBeats) * 100);
  return {
    totalBeats,
    turningBeats,
    microTurnPct,
    strongMomentum: totalBeats > 0 && microTurnPct >= 50,
  };
}

// 32. Contrast emotional polarities across scenes so the audience never goes numb
export function auditEmotionalPolarityContrast(emotions: SceneEmotion[]): EmotionalContrastReport {
  const list = emotions || [];
  if (list.length === 0) {
    return {
      distinctEmotions: 0,
      maxConsecutiveSame: 0,
      hasContrast: false,
      recommendation: 'Tag scene emotions to audit contrast.',
    };
  }
  const distinctEmotions = new Set(list).size;
  let run = 1;
  let maxConsecutiveSame = 1;
  for (let i = 1; i < list.length; i++) {
    if (list[i] === list[i - 1]) {
      run++;
      if (run > maxConsecutiveSame) maxConsecutiveSame = run;
    } else {
      run = 1;
    }
  }
  const hasContrast = maxConsecutiveSame <= 2 && distinctEmotions >= Math.min(3, list.length);
  return {
    distinctEmotions,
    maxConsecutiveSame,
    hasContrast,
    recommendation: hasContrast
      ? 'Strong emotional contrast across scenes.'
      : 'Break up flat emotional streaks by alternating tension, surprise, and relief.',
  };
}

// 33. Kill clichés — replace generic phrasing with concrete, specific detail
export function auditClicheSpecificity(lines: string[]): ClicheAuditReport {
  const joined = (lines || []).join(' ');
  const rawMatches = joined.match(CLICHE_RE) || [];
  const clicheMatches = Array.from(new Set(rawMatches.map((m) => m.toLowerCase())));
  const clicheCount = rawMatches.length;
  const needsRewrite = clicheCount > 0;
  return {
    clicheMatches,
    clicheCount,
    needsRewrite,
    recommendation: needsRewrite
      ? `Replace ${clicheCount} cliché phrase(s) with concrete numbers, filings, or visual proof.`
      : 'Copy is specific and cliché-free.',
  };
}

// 34. Convert research into drama — never dump raw facts faster than scenes can dramatize them
export function auditResearchToDramaRatio(input: {
  researchFactCount: number;
  dramaticSceneCount: number;
}): ResearchDramaReport {
  const facts = Math.max(0, input.researchFactCount);
  const scenes = Math.max(1, input.dramaticSceneCount);
  const factsPerScene = Number((facts / scenes).toFixed(2));

  let status: ResearchDramaReport['status'] = 'balanced';
  let recommendation = 'Research density is well-paced for visual storytelling.';

  if (factsPerScene > 3) {
    status = 'info-dump';
    recommendation = 'Too many raw facts per scene — cut secondary trivia or split into more visual beats.';
  } else if (factsPerScene < 0.5) {
    status = 'under-researched';
    recommendation = 'Ground more scenes with concrete figures, dates, or primary-source evidence.';
  }

  return { factsPerScene, status, recommendation };
}

// 35. Compress dialogue and narration — maximum meaning in minimum words
export function measureDialogueCompression(
  lines: string[],
  maxAvgWords = 14,
  bloatedThreshold = 22,
): DialogueCompressionReport {
  const list = (lines || []).map((l) => (l || '').trim()).filter(Boolean);
  if (list.length === 0) {
    return {
      avgWordsPerLine: 0,
      bloatedLineIndices: [],
      isCompressed: true,
      recommendation: 'Add spoken lines to measure compression.',
    };
  }
  let totalWords = 0;
  const bloatedLineIndices: number[] = [];
  list.forEach((line, idx) => {
    const wc = line.split(/\s+/).filter(Boolean).length;
    totalWords += wc;
    if (wc > bloatedThreshold) bloatedLineIndices.push(idx);
  });
  const avgWordsPerLine = Number((totalWords / list.length).toFixed(1));
  const isCompressed = avgWordsPerLine <= maxAvgWords && bloatedLineIndices.length === 0;

  return {
    avgWordsPerLine,
    bloatedLineIndices,
    isCompressed,
    recommendation: isCompressed
      ? 'Narration is tight and punchy.'
      : `Tighten ${bloatedLineIndices.length} long line(s) to keep spoken pacing crisp.`,
  };
}
