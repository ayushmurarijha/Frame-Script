export interface HeroLeadBeat {
  id: string;
  drivenByProtagonist: boolean;
}

export interface HeroLeadsReport {
  ledCount: number;
  passiveCount: number;
  agencyPct: number;
  heroLeads: boolean;
  recommendation: string;
}

export interface TalkingThePlotReport {
  flaggedIndices: number[];
  flaggedCount: number;
  clean: boolean;
  recommendation: string;
}

export interface BadGuyEscalationReport {
  escalates: boolean;
  peakThreat: number;
  dropCount: number;
  recommendation: string;
}

export interface TurnDensityReport {
  turnsPerTenScenes: number;
  hasMomentum: boolean;
  recommendation: string;
}

export type ToneTag = 'comedy' | 'curiosity' | 'tension' | 'triumph' | 'tragedy' | 'dread';

export interface EmotionalWhiplashReport {
  whiplashIndices: number[];
  hasWhiplash: boolean;
  recommendation: string;
}

const TALKING_PLOT_RE =
  /\b(as we saw earlier|now let'?s move to|in this next section|the reason this matters is|to summarize what just happened|let me explain why)\b/i;

const WHIPLASH_PAIRS = new Set([
  'comedy->tragedy',
  'tragedy->comedy',
  'triumph->tragedy',
  'tragedy->triumph',
  'comedy->dread',
]);

// 31. Hero Leads the Way: protagonist/subject must actively drive key turning beats
export function auditHeroLeadsTheWay(beats: HeroLeadBeat[]): HeroLeadsReport {
  const list = beats || [];
  const ledCount = list.filter((b) => b.drivenByProtagonist).length;
  const passiveCount = list.length - ledCount;
  const agencyPct = list.length === 0 ? 100 : Math.round((ledCount / list.length) * 100);
  const heroLeads = agencyPct >= 65;

  return {
    ledCount,
    passiveCount,
    agencyPct,
    heroLeads,
    recommendation: heroLeads
      ? 'Protagonist actively drives the narrative forward.'
      : 'Too many passive beats — have the subject initiate moves instead of waiting for events.',
  };
}

// 32. Avoid "Talking the Plot": show action and consequence instead of announcing structure
export function detectTalkingThePlot(lines: string[]): TalkingThePlotReport {
  const flaggedIndices: number[] = [];
  (lines || []).forEach((line, idx) => {
    if (TALKING_PLOT_RE.test(line || '')) {
      flaggedIndices.push(idx);
    }
  });
  const flaggedCount = flaggedIndices.length;
  const clean = flaggedCount === 0;

  return {
    flaggedIndices,
    flaggedCount,
    clean,
    recommendation: clean
      ? 'Narration stays inside the story without meta-explaining the plot.'
      : `Cut ${flaggedCount} meta-transition line(s) and let the next visual beat speak directly.`,
  };
}

// 33. "Make the Bad Guy Badder": opposing pressure should intensify across acts
export function auditBadGuyEscalation(threatScores: number[]): BadGuyEscalationReport {
  const scores = (threatScores || []).map((n) => Math.max(0, Math.min(10, n)));
  if (scores.length === 0) {
    return {
      escalates: false,
      peakThreat: 0,
      dropCount: 0,
      recommendation: 'Add threat intensity scores (0..10) per act to audit escalation.',
    };
  }
  let dropCount = 0;
  let peakThreat = scores[0];
  for (let i = 1; i < scores.length; i++) {
    if (scores[i] < scores[i - 1]) dropCount++;
    if (scores[i] > peakThreat) peakThreat = scores[i];
  }
  const escalates = dropCount === 0 && scores[scores.length - 1] > scores[0];

  return {
    escalates,
    peakThreat,
    dropCount,
    recommendation: escalates
      ? 'Antagonistic pressure escalates cleanly toward the climax.'
      : 'Opposition loses teeth mid-story — raise the rival/market threat in later acts.',
  };
}

// 34. "Turn, Turn, Turn": keep Act 2 moving with frequent twists and fresh information
export function scoreTurnTurnTurnDensity(input: {
  turnCount: number;
  totalScenes: number;
}): TurnDensityReport {
  const total = Math.max(1, input.totalScenes);
  const turns = Math.max(0, input.turnCount);
  const turnsPerTenScenes = Number(((turns / total) * 10).toFixed(1));
  const hasMomentum = turnsPerTenScenes >= 2.5;

  return {
    turnsPerTenScenes,
    hasMomentum,
    recommendation: hasMomentum
      ? `Strong turn density (${turnsPerTenScenes} turns per 10 scenes) keeps momentum brisk.`
      : 'Middle risks stalling — inject a fresh reveal, reversal, or complication every 3–4 scenes.',
  };
}

// 35. Emotional-Whiplash Guard: avoid abrupt, unearned jumps between opposite tones
export function auditEmotionalWhiplash(tones: ToneTag[]): EmotionalWhiplashReport {
  const list = tones || [];
  const whiplashIndices: number[] = [];

  for (let i = 1; i < list.length; i++) {
    const pair = `${list[i - 1]}->${list[i]}`;
    if (WHIPLASH_PAIRS.has(pair)) {
      whiplashIndices.push(i);
    }
  }

  const hasWhiplash = whiplashIndices.length > 0;
  return {
    whiplashIndices,
    hasWhiplash,
    recommendation: hasWhiplash
      ? `Detected ${whiplashIndices.length} abrupt tone jump(s) — insert a bridging curiosity or tension beat.`
      : 'Emotional transitions flow naturally without whiplash.',
  };
}
