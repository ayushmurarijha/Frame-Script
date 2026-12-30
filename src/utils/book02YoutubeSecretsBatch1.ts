export interface ChannelMissionStatement {
  audience: string;
  outcome: string;
  statement: string;
  isComplete: boolean;
}

export type SevenCsPillar =
  | 'courage'
  | 'clarity'
  | 'channel'
  | 'content'
  | 'community'
  | 'cash'
  | 'consistency';

export interface SevenCsScorecard {
  averageScore: number; // 0..10
  lowestPillar: SevenCsPillar;
  scores: Record<SevenCsPillar, number>;
  focusRecommendation: string;
}

export interface CouragePublishGateResult {
  readyToShip: boolean;
  blockers: string[];
  message: string;
}

export interface NicheClarityAudit {
  isFocused: boolean;
  nicheSharePct: number;
  recommendation: string;
}

export interface StarterGearReadiness {
  readyToRecord: boolean;
  score: number; // 0..100
  tips: string[];
}

// 1. Craft a One-Sentence Channel Mission
export function buildChannelMissionStatement(
  audience: string,
  outcome: string,
): ChannelMissionStatement {
  const cleanAudience = (audience || '').trim();
  const cleanOutcome = (outcome || '').trim();
  const isComplete = cleanAudience.length >= 3 && cleanOutcome.length >= 5;
  return {
    audience: cleanAudience,
    outcome: cleanOutcome,
    statement: isComplete
      ? `I help ${cleanAudience} achieve ${cleanOutcome} through clear, actionable videos.`
      : 'Define both who you serve and the outcome delivered to lock your mission.',
    isComplete,
  };
}

// 2. Master the 7 C's
export function scoreSevenCsCreatorReadiness(
  input: Partial<Record<SevenCsPillar, number>>,
): SevenCsScorecard {
  const pillars: SevenCsPillar[] = [
    'courage',
    'clarity',
    'channel',
    'content',
    'community',
    'cash',
    'consistency',
  ];
  const scores = {} as Record<SevenCsPillar, number>;
  let sum = 0;
  let lowestPillar: SevenCsPillar = 'courage';
  let lowestVal = Infinity;

  for (const p of pillars) {
    const val = Math.min(10, Math.max(0, Number(input[p] ?? 5)));
    scores[p] = val;
    sum += val;
    if (val < lowestVal) {
      lowestVal = val;
      lowestPillar = p;
    }
  }

  const averageScore = Number((sum / pillars.length).toFixed(1));
  return {
    averageScore,
    lowestPillar,
    scores,
    focusRecommendation: `Prioritize "${lowestPillar}" (${lowestVal}/10) next to lift overall channel momentum.`,
  };
}

// 3. Choose Courage before perfection
export function evaluateCouragePublishGate(input: {
  hasAudio: boolean;
  hasCorePromise: boolean;
  hasFatalComplianceIssue: boolean;
  perfectionismDelayDays?: number;
}): CouragePublishGateResult {
  const blockers: string[] = [];
  if (!input.hasAudio) blockers.push('missing-audio');
  if (!input.hasCorePromise) blockers.push('missing-core-promise');
  if (input.hasFatalComplianceIssue) blockers.push('fatal-compliance-issue');

  const readyToShip = blockers.length === 0;
  const delayNote =
    (input.perfectionismDelayDays ?? 0) >= 7
      ? ' Delayed 7+ days — ship the current cut and iterate on the next upload.'
      : '';

  return {
    readyToShip,
    blockers,
    message: readyToShip
      ? `Clear to publish — courage beats perfection.${delayNote}`
      : `Resolve blockers before publishing: ${blockers.join(', ')}.`,
  };
}

// 4. Prioritize Clarity over broad appeal
export function auditNicheClarityFocus(
  recentTopics: string[],
  coreNiche: string,
): NicheClarityAudit {
  const target = (coreNiche || '').trim().toLowerCase();
  const list = (recentTopics || []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (!target || list.length === 0) {
    return {
      isFocused: false,
      nicheSharePct: 0,
      recommendation: 'Set a core niche and tag recent uploads to measure clarity.',
    };
  }
  const matches = list.filter((t) => t.includes(target) || target.includes(t)).length;
  const nicheSharePct = Math.round((matches / list.length) * 100);
  const isFocused = nicheSharePct >= 70;
  return {
    isFocused,
    nicheSharePct,
    recommendation: isFocused
      ? `Strong niche clarity (${nicheSharePct}% on ${coreNiche}).`
      : `Clarity diluted (${nicheSharePct}% on ${coreNiche}) — tighten topic selection.`,
  };
}

// 5. Start with the gear you already own
export function evaluateStarterGearReadiness(input: {
  hasCameraOrPhone: boolean;
  hasCleanLight: boolean;
  hasClearMic: boolean;
}): StarterGearReadiness {
  const tips: string[] = [];
  let score = 0;
  if (input.hasCameraOrPhone) score += 30;
  else tips.push('Use your smartphone camera to start.');
  if (input.hasCleanLight) score += 30;
  else tips.push('Face a soft window or key light for clean framing.');
  if (input.hasClearMic) score += 40;
  else tips.push('Prioritize a basic mic or quiet room for crisp voiceover.');

  return {
    readyToRecord: input.hasCameraOrPhone && input.hasClearMic,
    score,
    tips,
  };
}
