export const TRUBY_22_STEPS = [
  'Self-Revelation, Need, and Desire',
  'Ghost and Story World',
  'Weakness and Need',
  'Inciting Event',
  'Desire',
  'Ally or Allies',
  'Opponent and/or Mystery',
  'Fake-Ally Opponent',
  'First Revelation and Decision',
  'Plan',
  'Opponent\'s Plan and Main Counterattack',
  'Drive',
  'Attack by Ally',
  'Apparent Defeat',
  'Second Revelation and Decision',
  'Audience Revelation',
  'Third Revelation and Decision',
  'Gate, Gauntlet, Visit to Death',
  'Battle',
  'Self-Revelation',
  'Moral Decision',
  'New Equilibrium',
] as const;

export type TrubyStepName = (typeof TRUBY_22_STEPS)[number];

export interface TwentyTwoStepReport {
  presentCount: number;
  totalSteps: number;
  missingSteps: TrubyStepName[];
  coveragePct: number;
  complete: boolean;
  recommendation: string;
}

export interface CharacterWebSymmetryReport {
  heroSideCount: number;
  opponentSideCount: number;
  balanced: boolean;
  recommendation: string;
}

export interface DialogueEconomyReport {
  lineCount: number;
  avgWordsPerLine: number;
  bloatedIndices: number[];
  economical: boolean;
  recommendation: string;
}

export interface MoralPlotUnityReport {
  score: number; // 0..100
  unified: boolean;
  recommendation: string;
}

export interface AnatomyShipGateInput {
  hasPremiseAndDesigningPrinciple: boolean;
  sevenStepsComplete: boolean;
  strongCharacterWeb: boolean;
  dramatizedMoralArgument: boolean;
  earnedSelfRevelation: boolean;
}

export interface AnatomyShipGateReport {
  score: number; // 0..100
  missingPillars: string[];
  readyToShip: boolean;
  recommendation: string;
}

// 46. Verify coverage across John Truby's 22 Story Structure Steps
export function auditTwentyTwoStepCoverage(
  presentSteps: string[],
): TwentyTwoStepReport {
  const presentSet = new Set(
    (presentSteps || []).map((s) => (s || '').trim().toLowerCase()).filter(Boolean),
  );
  const missingSteps = TRUBY_22_STEPS.filter(
    (step) => !presentSet.has(step.toLowerCase()),
  );
  const totalSteps = TRUBY_22_STEPS.length;
  const presentCount = totalSteps - missingSteps.length;
  const coveragePct = Math.round((presentCount / totalSteps) * 100);
  const complete = missingSteps.length === 0;

  return {
    presentCount,
    totalSteps,
    missingSteps,
    coveragePct,
    complete,
    recommendation: complete
      ? 'All 22 Truby story-structure steps are covered.'
      : `Fill missing step(s): ${missingSteps.slice(0, 4).join(', ')}${missingSteps.length > 4 ? '...' : ''}.`,
  };
}

// 47. Check Character-Web Symmetry so hero and opposition forces feel evenly matched
export function auditCharacterWebSymmetry(input: {
  heroSideCount: number;
  opponentSideCount: number;
}): CharacterWebSymmetryReport {
  const hero = Math.max(0, input.heroSideCount);
  const opp = Math.max(0, input.opponentSideCount);
  const balanced = hero >= 1 && opp >= 1 && Math.abs(hero - opp) <= 1;

  return {
    heroSideCount: hero,
    opponentSideCount: opp,
    balanced,
    recommendation: balanced
      ? `Balanced character web (${hero} vs. ${opp}) keeps conflict evenly contested.`
      : `Rebalance character web (${hero} hero-side vs. ${opp} opponent-side) so neither side overwhelms without friction.`,
  };
}

// 48. Audit Scene-Dialogue Economy — keep spoken lines crisp and free of bloated monologues
export function auditSceneDialogueEconomy(
  lines: string[],
  maxWordsPerLine = 22,
): DialogueEconomyReport {
  const clean = (lines || []).map((l) => (l || '').trim()).filter(Boolean);
  const bloatedIndices: number[] = [];
  let totalWords = 0;

  clean.forEach((line, idx) => {
    const wc = line.split(/\s+/).filter(Boolean).length;
    totalWords += wc;
    if (wc > maxWordsPerLine) bloatedIndices.push(idx);
  });

  const lineCount = clean.length;
  const avgWordsPerLine = lineCount === 0 ? 0 : Number((totalWords / lineCount).toFixed(1));
  const economical = bloatedIndices.length === 0 && avgWordsPerLine <= maxWordsPerLine;

  return {
    lineCount,
    avgWordsPerLine,
    bloatedIndices,
    economical,
    recommendation: economical
      ? `Crisp dialogue economy (avg ${avgWordsPerLine} words/line).`
      : `Trim ${bloatedIndices.length} bloated line(s) exceeding ${maxWordsPerLine} words for sharper spoken rhythm.`,
  };
}

// 49. Ensure Moral Argument and Plot are one unified organism, not a separate sermon
export function scoreMoralArgumentToPlotUnity(input: {
  plotTurnsTestCoreValue: boolean;
  opponentEmbodiesCounterValue: boolean;
  climaxResolvesThemeViaAction: boolean;
}): MoralPlotUnityReport {
  const score =
    (input.plotTurnsTestCoreValue ? 35 : 0) +
    (input.opponentEmbodiesCounterValue ? 35 : 0) +
    (input.climaxResolvesThemeViaAction ? 30 : 0);
  const unified = score === 100;

  return {
    score,
    unified,
    recommendation: unified
      ? 'Plot and moral argument operate as one seamless dramatic engine.'
      : 'Bind every major plot turn and the opponent’s stance directly to the core moral question.',
  };
}

// 50. Final Anatomy-of-Story Ship-Readiness Gate across the 5 core pillars
export function evaluateAnatomyOfStoryShipGate(
  input: AnatomyShipGateInput,
): AnatomyShipGateReport {
  const pillars: Array<{ label: string; ok: boolean }> = [
    { label: 'Premise & Designing Principle', ok: input.hasPremiseAndDesigningPrinciple },
    { label: '7-Key-Steps Spine', ok: input.sevenStepsComplete },
    { label: 'Character Web', ok: input.strongCharacterWeb },
    { label: 'Moral Argument', ok: input.dramatizedMoralArgument },
    { label: 'Self-Revelation', ok: input.earnedSelfRevelation },
  ];

  const missingPillars = pillars.filter((p) => !p.ok).map((p) => p.label);
  const score = Math.round(((pillars.length - missingPillars.length) / pillars.length) * 100);
  const readyToShip = missingPillars.length === 0;

  return {
    score,
    missingPillars,
    readyToShip,
    recommendation: readyToShip
      ? 'All 5 Anatomy-of-Story pillars locked — script architecture is ready to produce.'
      : `Lock missing pillar(s) before shipping: ${missingPillars.join(', ')}.`,
  };
}
