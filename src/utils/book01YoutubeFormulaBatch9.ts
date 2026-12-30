export interface SubscriberPoolHealth {
  activeRatioPct: number;
  hasDeadSubDrag: boolean;
  recommendation: string;
}

export interface StoryWeightRuntimeResult {
  estimatedNaturalMin: number;
  plannedMin: number;
  ratio: number;
  verdict: 'well-matched' | 'padded-risk' | 'rushed-risk';
  recommendation: string;
}

export interface CompetitorThumbInput {
  contrastRatio: number;
  focalClarityPct: number;
  wordCount: number;
}

export interface CompetitorThumbComparison {
  draftScore: number;
  avgCompetitorScore: number;
  delta: number;
  status: 'ahead' | 'competitive' | 'behind';
}

export interface FocalSeparationAudit {
  separated: boolean;
  score: number; // 0..100
  warnings: string[];
}

export type ExperimentVariable = 'title' | 'thumbnail' | 'hook' | 'runtime' | 'audio';

export interface SingleVariableExperimentEntry {
  id: string;
  variable: ExperimentVariable;
  fromValue: string;
  toValue: string;
  recordedAtIso: string;
}

// 41. Avoid sub-for-sub and dead subscribers; inactive subs drag down early CTR
export function evaluateSubscriberPoolHealth(
  activeReturningViewers: number,
  totalSubscribers: number,
): SubscriberPoolHealth {
  const subs = Math.max(1, totalSubscribers);
  const active = Math.max(0, activeReturningViewers);
  const activeRatioPct = Number(((active / subs) * 100).toFixed(2));
  const hasDeadSubDrag = subs >= 1000 && activeRatioPct < 2.5;
  return {
    activeRatioPct,
    hasDeadSubDrag,
    recommendation: hasDeadSubDrag
      ? 'High inactive-subscriber drag detected — rely on Browse/Suggested packaging and avoid sub-for-sub loops.'
      : 'Subscriber-to-active-viewer ratio is healthy.',
  };
}

// 42. Match video length to the story's true weight — never pad
export function matchVideoLengthToStoryWeight(
  scriptWordCount: number,
  plannedDurationSec: number,
  wordsPerMin = 145,
): StoryWeightRuntimeResult {
  const wpm = Math.max(80, wordsPerMin);
  const estimatedNaturalMin = Number((Math.max(1, scriptWordCount) / wpm).toFixed(1));
  const plannedMin = Number((Math.max(1, plannedDurationSec) / 60).toFixed(1));
  const ratio = Number((plannedMin / Math.max(0.1, estimatedNaturalMin)).toFixed(2));

  let verdict: StoryWeightRuntimeResult['verdict'] = 'well-matched';
  let recommendation = 'Runtime aligns with the natural weight of the script.';
  if (ratio > 1.35) {
    verdict = 'padded-risk';
    recommendation = 'Planned runtime looks padded — trim filler or tighten scene holds.';
  } else if (ratio < 0.7) {
    verdict = 'rushed-risk';
    recommendation = 'Planned runtime is tight for this word count — increase pacing or split into two parts.';
  }
  return { estimatedNaturalMin, plannedMin, ratio, verdict, recommendation };
}

// 43. Compare draft thumbnail side-by-side against top niche competitors
export function compareDraftToCompetitorThumbnails(
  draft: CompetitorThumbInput,
  competitors: CompetitorThumbInput[],
): CompetitorThumbComparison {
  const score = (t: CompetitorThumbInput) =>
    Math.min(100, Math.max(0, t.contrastRatio * 7.5 + t.focalClarityPct * 0.55 - Math.max(0, t.wordCount - 3) * 12));
  const draftScore = Number(score(draft).toFixed(1));
  const avgCompetitorScore = competitors.length
    ? Number((competitors.reduce((acc, c) => acc + score(c), 0) / competitors.length).toFixed(1))
    : 55;
  const delta = Number((draftScore - avgCompetitorScore).toFixed(1));
  const status: CompetitorThumbComparison['status'] =
    delta >= 5 ? 'ahead' : delta >= -5 ? 'competitive' : 'behind';
  return { draftScore, avgCompetitorScore, delta, status };
}

// 44. Use expressive faces and bright focal separation to draw the eye naturally
export function auditFocalSeparation(input: {
  hasExpressiveFace: boolean;
  subjectBrightnessPct: number; // 0..100
  backgroundBrightnessPct: number; // 0..100
  edgeRimContrastPct: number; // 0..100
}): FocalSeparationAudit {
  const warnings: string[] = [];
  if (!input.hasExpressiveFace) {
    warnings.push('No expressive human face detected — consider adding a recognizable reaction/portrait.');
  }
  const lumGap = input.subjectBrightnessPct - input.backgroundBrightnessPct;
  if (lumGap < 15) {
    warnings.push(`Low subject-vs-background brightness separation (${lumGap}%).`);
  }
  if (input.edgeRimContrastPct < 25) {
    warnings.push('Weak edge/rim separation — add a subtle rim light or backdrop vignette.');
  }
  const score = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        (input.hasExpressiveFace ? 35 : 10) +
          Math.max(0, lumGap) * 0.9 +
          input.edgeRimContrastPct * 0.4,
      ),
    ),
  );
  return { separated: warnings.length === 0, score, warnings };
}

// 45. Iterate one variable at a time so you know what actually improved performance
export function validateSingleVariableChange(
  changedVariables: ExperimentVariable[],
): { valid: boolean; message: string } {
  const unique = Array.from(new Set(changedVariables));
  if (unique.length === 0) {
    return { valid: false, message: 'No variable changed yet — pick one lever to test.' };
  }
  if (unique.length > 1) {
    return {
      valid: false,
      message: `Multiple variables changed (${unique.join(', ')}). Isolate one variable per test cycle.`,
    };
  }
  return { valid: true, message: `Single-variable test isolated on "${unique[0]}".` };
}

export function recordSingleVariableExperiment(
  log: SingleVariableExperimentEntry[],
  entry: Omit<SingleVariableExperimentEntry, 'recordedAtIso'>,
): SingleVariableExperimentEntry[] {
  const check = validateSingleVariableChange([entry.variable]);
  if (!check.valid) return log;
  return [...log, { ...entry, recordedAtIso: new Date().toISOString() }];
}
