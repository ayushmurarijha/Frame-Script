export interface CausalityTransitionInput {
  fromBeat: string;
  toBeat: string;
  connectorType: 'but' | 'therefore' | 'and-then';
}

export interface ButAndThereforeReport {
  totalTransitions: number;
  causalCount: number;
  flatCount: number;
  causalityPct: number;
  recommendation: string;
}

export interface PresentTenseReport {
  presentScore: number; // 0..100
  immediate: boolean;
  recommendation: string;
}

export interface ThesisOpeningReport {
  flagged: boolean;
  matchedPhrase: string | null;
  recommendation: string;
}

export interface SurpriseVsSuspenseReport {
  hasForeshadowing: boolean;
  hasPayoffTwist: boolean;
  balanceScore: number; // 0..100
  balanced: boolean;
  recommendation: string;
}

export interface ContrastIronyReport {
  score: number; // 0..100
  sharpIrony: boolean;
  recommendation: string;
}

const THESIS_OPENING_RE =
  /\b(in this video we will|the thesis of|today we are going to discuss|my goal is to explain|this essay argues)\b/i;

// 6. Enforce "But" and "Therefore" causality over flat "and then" transitions
export function auditButAndThereforeCausality(
  transitions: CausalityTransitionInput[],
): ButAndThereforeReport {
  const list = transitions || [];
  const causalCount = list.filter((t) => t.connectorType !== 'and-then').length;
  const flatCount = list.length - causalCount;
  const causalityPct =
    list.length === 0 ? 100 : Math.round((causalCount / list.length) * 100);

  return {
    totalTransitions: list.length,
    causalCount,
    flatCount,
    causalityPct,
    recommendation:
      flatCount === 0
        ? 'Every transition uses causal but/therefore momentum.'
        : `Replace ${flatCount} flat "and then" transition(s) with but/therefore pivots.`,
  };
}

// 7. Check Present-Tense Immediacy so scenes feel live rather than distant recaps
export function auditPresentTenseImmediacy(input: {
  usesLiveSceneFraming: boolean;
  avoidsDistantHindsight: boolean;
  keepsActionActive: boolean;
}): PresentTenseReport {
  const presentScore =
    (input.usesLiveSceneFraming ? 35 : 0) +
    (input.avoidsDistantHindsight ? 35 : 0) +
    (input.keepsActionActive ? 30 : 0);
  const immediate = presentScore >= 70;

  return {
    presentScore,
    immediate,
    recommendation: immediate
      ? 'Opening and key beats feel immediate and present-tense.'
      : 'Pull the viewer closer to the live moment instead of narrating from hindsight.',
  };
}

// 8. Guard against lecture-style Thesis Statement openings
export function detectThesisStatementOpening(openingLine: string): ThesisOpeningReport {
  const line = (openingLine || '').trim();
  const match = THESIS_OPENING_RE.exec(line);
  const flagged = Boolean(match);

  return {
    flagged,
    matchedPhrase: match ? match[0] : null,
    recommendation: flagged
      ? `Cut thesis/meta opener ("${match?.[0]}") and drop into a concrete moment or paradox.`
      : 'Opening avoids dry thesis framing.',
  };
}

// 9. Balance Surprise and Suspense across foreshadowed clues and payoffs
export function auditSurpriseVsSuspenseTiming(input: {
  foreshadowedCluesCount: number;
  hasEarnedTwist: boolean;
  avoidsCheapSpoiler: boolean;
}): SurpriseVsSuspenseReport {
  const clues = Math.max(0, input.foreshadowedCluesCount);
  const hasForeshadowing = clues >= 1;
  const hasPayoffTwist = Boolean(input.hasEarnedTwist);
  const balanceScore =
    (hasForeshadowing ? 35 : 0) +
    (hasPayoffTwist ? 40 : 0) +
    (input.avoidsCheapSpoiler ? 25 : 0);
  const balanced = hasForeshadowing && hasPayoffTwist && input.avoidsCheapSpoiler;

  return {
    hasForeshadowing,
    hasPayoffTwist,
    balanceScore,
    balanced,
    recommendation: balanced
      ? 'Suspense clues and surprise payoff are cleanly timed.'
      : 'Plant at least one earlier clue without spoiling the twist before the payoff.',
  };
}

// 10. Score Contrast and Irony inside a beat
export function scoreContrastAndIronyBeat(input: {
  expectation: string;
  actualOutcome: string;
  hasReversal: boolean;
}): ContrastIronyReport {
  const exp = (input.expectation || '').trim().toLowerCase();
  const act = (input.actualOutcome || '').trim().toLowerCase();
  const opposite = exp.length >= 4 && act.length >= 4 && exp !== act;
  const score = (opposite ? 50 : 0) + (input.hasReversal ? 50 : 0);
  const sharpIrony = opposite && input.hasReversal;

  return {
    score,
    sharpIrony,
    recommendation: sharpIrony
      ? 'Beat delivers sharp contrast and irony.'
      : 'Contrast what the audience expects against what actually happens.',
  };
}
