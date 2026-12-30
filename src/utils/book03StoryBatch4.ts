export interface ProtagonistDesireAudit {
  clearDesire: boolean;
  hasInnerNeedTension: boolean;
  clarityScore: number; // 0..100
  recommendation: string;
}

export type AntagonismLayer = 'inner' | 'personal' | 'extra-personal';

export interface AntagonismBalanceAudit {
  verdict: 'worthy-opposition' | 'underpowered-antagonist' | 'overwhelming-odds';
  layerCount: number;
  powerGap: number;
  recommendation: string;
}

export interface CrisisDilemmaAudit {
  isTrueCrisis: boolean;
  tensionScore: number; // 0..100
  recommendation: string;
}

export interface SetupPlant {
  id: string;
  keyword: string;
  sceneIndex: number;
}

export interface SetupPayoffReport {
  resolvedIds: string[];
  danglingIds: string[];
  payoffRatePct: number;
}

export interface SubtextAudit {
  hasSubtext: boolean;
  onTheNose: boolean;
  overlapRatio: number;
  recommendation: string;
}

const VAGUE_GOAL_RE = /^(succeed|win|do well|grow|be happy|make money|improve)$/i;

// 16. Anchor the narrative on a clear protagonist desire (plus deeper unconscious need)
export function evaluateProtagonistDesire(input: {
  protagonist: string;
  consciousGoal: string;
  deeperNeed?: string;
}): ProtagonistDesireAudit {
  const who = (input.protagonist || '').trim();
  const goal = (input.consciousGoal || '').trim();
  const need = (input.deeperNeed || '').trim();

  const concreteGoal = goal.length >= 8 && !VAGUE_GOAL_RE.test(goal);
  const clearDesire = who.length >= 2 && concreteGoal;
  const hasInnerNeedTension = need.length >= 8 && need.toLowerCase() !== goal.toLowerCase();

  const clarityScore = (who.length >= 2 ? 25 : 0) + (concreteGoal ? 55 : 15) + (hasInnerNeedTension ? 20 : 0);

  return {
    clearDesire,
    hasInnerNeedTension,
    clarityScore: Math.min(100, clarityScore),
    recommendation: clearDesire
      ? 'Protagonist desire is concrete and actionable.'
      : 'Sharpen the conscious goal into a specific, testable objective.',
  };
}

// 17. Apply the Principle of Antagonism: opposition must equal or exceed the protagonist's power
export function auditAntagonisticForces(input: {
  protagonistPower: number; // 0..10
  antagonistPower: number; // 0..10
  forceLayers: AntagonismLayer[];
}): AntagonismBalanceAudit {
  const pro = Math.max(0, Math.min(10, input.protagonistPower));
  const ant = Math.max(0, Math.min(10, input.antagonistPower));
  const powerGap = Number((ant - pro).toFixed(1));
  const layerCount = new Set(input.forceLayers || []).size;

  let verdict: AntagonismBalanceAudit['verdict'] = 'worthy-opposition';
  let recommendation = 'Forces of antagonism create credible dramatic pressure.';

  if (powerGap < -1) {
    verdict = 'underpowered-antagonist';
    recommendation = 'Opposition is too weak — raise rival, regulatory, or market resistance.';
  } else if (powerGap > 3) {
    verdict = 'overwhelming-odds';
    recommendation = 'Odds feel lopsided — clarify the protagonist’s hidden leverage or counter-move.';
  }

  return { verdict, layerCount, powerGap, recommendation };
}

// 18. Build a true Crisis Dilemma: irreconcilable goods or the lesser of two evils
export function scoreCrisisDilemma(input: {
  optionA: string;
  optionB: string;
  dilemmaType: 'irreconcilable-goods' | 'lesser-of-two-evils' | 'obvious-choice';
}): CrisisDilemmaAudit {
  const a = (input.optionA || '').trim();
  const b = (input.optionB || '').trim();
  const hasBoth = a.length >= 4 && b.length >= 4 && a.toLowerCase() !== b.toLowerCase();
  const isTrueCrisis = hasBoth && input.dilemmaType !== 'obvious-choice';

  const tensionScore = !hasBoth
    ? 0
    : input.dilemmaType === 'irreconcilable-goods'
      ? 95
      : input.dilemmaType === 'lesser-of-two-evils'
        ? 90
        : 30;

  return {
    isTrueCrisis,
    tensionScore,
    recommendation: isTrueCrisis
      ? 'True dilemma — forces a revealing choice under pressure.'
      : 'Avoid an obvious good-vs-bad choice; make both options carry real cost.',
  };
}

// 19. Link every planted setup to a later payoff so no clue is left dangling
export function linkSetupsAndPayoffs(
  setups: SetupPlant[],
  scenes: string[],
): SetupPayoffReport {
  const plants = setups || [];
  const list = scenes || [];
  const resolvedIds: string[] = [];
  const danglingIds: string[] = [];

  for (const p of plants) {
    const kw = (p.keyword || '').trim().toLowerCase();
    const paidOff =
      kw.length > 0 &&
      list.some((text, idx) => idx > p.sceneIndex && (text || '').toLowerCase().includes(kw));
    if (paidOff) resolvedIds.push(p.id);
    else danglingIds.push(p.id);
  }

  const payoffRatePct =
    plants.length === 0 ? 100 : Math.round((resolvedIds.length / plants.length) * 100);

  return { resolvedIds, danglingIds, payoffRatePct };
}

// 20. Write with subtext rather than "on the nose" exposition
export function detectSubtextLayer(input: {
  surfaceLine: string;
  hiddenIntent: string;
}): SubtextAudit {
  const tokenize = (s: string) =>
    new Set(
      (s || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4),
    );

  const surfaceTokens = tokenize(input.surfaceLine);
  const intentTokens = tokenize(input.hiddenIntent);

  if (surfaceTokens.size === 0 || intentTokens.size === 0) {
    return {
      hasSubtext: false,
      onTheNose: true,
      overlapRatio: 1,
      recommendation: 'Define both the spoken surface line and the underlying motive.',
    };
  }

  let shared = 0;
  for (const t of surfaceTokens) {
    if (intentTokens.has(t)) shared++;
  }
  const union = new Set([...surfaceTokens, ...intentTokens]).size;
  const overlapRatio = Number((shared / Math.max(1, union)).toFixed(2));
  const onTheNose = overlapRatio >= 0.45;

  return {
    hasSubtext: !onTheNose,
    onTheNose,
    overlapRatio,
    recommendation: onTheNose
      ? 'Line reads on-the-nose — let the visual or contrast imply the real motive.'
      : 'Strong subtext — surface statement contrasts cleanly with hidden intent.',
  };
}
