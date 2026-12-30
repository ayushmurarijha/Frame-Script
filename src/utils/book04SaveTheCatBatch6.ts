export interface BadGuyMirrorReport {
  sameArena: boolean;
  mirrorScore: number; // 0..100
  effectiveClash: boolean;
  recommendation: string;
}

export type EmotionalColor =
  | 'curiosity'
  | 'dread'
  | 'awe'
  | 'anger'
  | 'relief'
  | 'triumph'
  | 'empathy';

export interface EmotionalColorWheelReport {
  uniqueColors: EmotionalColor[];
  colorCount: number;
  balancedPalette: boolean;
  recommendation: string;
}

export interface BoardRowCounts {
  act1: number;
  act2A: number;
  act2B: number;
  act3: number;
}

export interface BoardStructureReport {
  totalCards: number;
  imbalancedRows: string[];
  balanced: boolean;
  recommendation: string;
}

export interface BlackVetSimplicityReport {
  traitCount: number;
  overcomplicated: boolean;
  recommendation: string;
}

export interface WhydunitFocusReport {
  explainsMotive: boolean;
  exposesSystemicIncentive: boolean;
  strongWhydunit: boolean;
  recommendation: string;
}

// 26. Keep the Bad Guy close enough — a mirror/foil in the same arena raises the clash
export function auditBadGuyCloseEnough(input: {
  sharesSameArena: boolean;
  competesForSamePrize: boolean;
  mirrorsProtagonistFlaw: boolean;
}): BadGuyMirrorReport {
  const mirrorScore =
    (input.sharesSameArena ? 40 : 0) +
    (input.competesForSamePrize ? 35 : 0) +
    (input.mirrorsProtagonistFlaw ? 25 : 0);
  const effectiveClash = input.sharesSameArena && mirrorScore >= 75;

  return {
    sameArena: input.sharesSameArena,
    mirrorScore,
    effectiveClash,
    recommendation: effectiveClash
      ? 'Antagonist is a tight mirror in the same arena — conflict feels inevitable.'
      : 'Pull the opposing force into the same arena competing for the exact same prize.',
  };
}

// 27. Map the Emotional Color Wheel — hit multiple distinct emotional notes across the runtime
export function mapEmotionalColorWheel(colors: EmotionalColor[]): EmotionalColorWheelReport {
  const uniqueColors = Array.from(new Set(colors || []));
  const colorCount = uniqueColors.length;
  const balancedPalette = colorCount >= 3;

  return {
    uniqueColors,
    colorCount,
    balancedPalette,
    recommendation: balancedPalette
      ? `Rich emotional palette (${colorCount} distinct colors) keeps viewers engaged.`
      : 'Add at least 3 distinct emotional colors (e.g. curiosity, dread, relief) so tone never flattens.',
  };
}

// 28. Balance the 4-row Story Board (Act 1, Act 2A, Act 2B, Act 3) so no act bloats
export function auditBoardCardStructure(rows: BoardRowCounts): BoardStructureReport {
  const a1 = Math.max(0, rows.act1);
  const a2a = Math.max(0, rows.act2A);
  const a2b = Math.max(0, rows.act2B);
  const a3 = Math.max(0, rows.act3);
  const totalCards = a1 + a2a + a2b + a3;

  if (totalCards === 0) {
    return {
      totalCards: 0,
      imbalancedRows: ['act1', 'act2A', 'act2B', 'act3'],
      balanced: false,
      recommendation: 'Add scene cards across all 4 board rows to audit structure.',
    };
  }

  const shares: Array<{ name: string; pct: number }> = [
    { name: 'act1', pct: (a1 / totalCards) * 100 },
    { name: 'act2A', pct: (a2a / totalCards) * 100 },
    { name: 'act2B', pct: (a2b / totalCards) * 100 },
    { name: 'act3', pct: (a3 / totalCards) * 100 },
  ];

  // Target ~25% per row (allow 15%..38% flexibility)
  const imbalancedRows = shares
    .filter((r) => r.pct < 15 || r.pct > 38)
    .map((r) => r.name);

  const balanced = imbalancedRows.length === 0;
  return {
    totalCards,
    imbalancedRows,
    balanced,
    recommendation: balanced
      ? `All 4 board rows are well-proportioned across ${totalCards} cards.`
      : `Rebalance row(s) outside the 15%–38% band: ${imbalancedRows.join(', ')}.`,
  };
}

// 29. "Black Vet" / Too Much Marzipan Guard: keep each concept to 1–2 crisp traits
export function auditBlackVetSimplicity(conceptTraits: string[], maxTraits = 2): BlackVetSimplicityReport {
  const clean = (conceptTraits || []).map((t) => t.trim()).filter(Boolean);
  const traitCount = clean.length;
  const overcomplicated = traitCount > maxTraits;

  return {
    traitCount,
    overcomplicated,
    recommendation: overcomplicated
      ? `Concept stacks ${traitCount} competing traits — strip down to ${maxTraits} crisp angles so viewers grasp it instantly.`
      : 'Concept is clean, focused, and immediately graspable.',
  };
}

// 30. Prioritize "Whydunit" over dry "Whodunit" — reveal the deeper motive and incentive
export function auditWhydunitFocus(input: {
  identifiesActorOrEvent: boolean;
  explainsMotive: boolean;
  exposesSystemicIncentive: boolean;
}): WhydunitFocusReport {
  const strongWhydunit =
    input.identifiesActorOrEvent && (input.explainsMotive || input.exposesSystemicIncentive);

  return {
    explainsMotive: input.explainsMotive,
    exposesSystemicIncentive: input.exposesSystemicIncentive,
    strongWhydunit,
    recommendation: strongWhydunit
      ? 'Strong Whydunit — exposes the underlying motive/incentive behind the event.'
      : 'Go beyond who/what happened — uncover the hidden incentive or human flaw driving it.',
  };
}
