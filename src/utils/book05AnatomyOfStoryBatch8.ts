export interface TraitActionEntry {
  id: string;
  claimedTrait: string;
  provenByConcreteAction: boolean;
}

export interface TraitGroundingReport {
  groundedIds: string[];
  unprovenIds: string[];
  groundingPct: number;
  recommendation: string;
}

export interface SubplotContrastReport {
  mirrorsMainTheme: boolean;
  contrastsMainChoice: boolean;
  score: number; // 0..100
  effective: boolean;
  recommendation: string;
}

export interface SymbolicLabelReport {
  resonantLabels: string[];
  genericLabels: string[];
  resonancePct: number;
  recommendation: string;
}

export interface MiniStorySceneInput {
  id: string;
  hasSceneDesire: boolean;
  hasObstacleOrConflict: boolean;
  hasTurningExit: boolean;
}

export interface MiniStoryReport {
  completeIds: string[];
  incompleteIds: string[];
  completenessPct: number;
  recommendation: string;
}

export interface ClimaxSpaceReport {
  compressed: boolean;
  score: number; // 0..100
  recommendation: string;
}

const GENERIC_LABEL_RE = /^(?:part|section|chapter|scene|act|point|step)\s*\d*$/i;

// 36. Ground every claimed character/company trait in concrete action — never just adjectives
export function auditTraitToActionGrounding(
  entries: TraitActionEntry[],
): TraitGroundingReport {
  const list = entries || [];
  const groundedIds: string[] = [];
  const unprovenIds: string[] = [];

  for (const e of list) {
    if ((e.claimedTrait || '').trim().length >= 3 && e.provenByConcreteAction) {
      groundedIds.push(e.id);
    } else {
      unprovenIds.push(e.id);
    }
  }

  const groundingPct =
    list.length === 0 ? 100 : Math.round((groundedIds.length / list.length) * 100);

  return {
    groundedIds,
    unprovenIds,
    groundingPct,
    recommendation:
      unprovenIds.length === 0
        ? 'Every claimed trait is backed by concrete observable action.'
        : `Prove ${unprovenIds.length} asserted trait(s) with a specific decision, filing, or move.`,
  };
}

// 37. Make every Subplot parallel or contrast the main story's central moral dilemma
export function auditSubplotParallelContrast(input: {
  subplotPresent: boolean;
  mirrorsMainTheme: boolean;
  contrastsMainChoice: boolean;
}): SubplotContrastReport {
  const score =
    (input.subplotPresent ? 30 : 0) +
    (input.mirrorsMainTheme ? 35 : 0) +
    (input.contrastsMainChoice ? 35 : 0);
  const effective = input.subplotPresent && input.mirrorsMainTheme && input.contrastsMainChoice;

  return {
    mirrorsMainTheme: input.mirrorsMainTheme,
    contrastsMainChoice: input.contrastsMainChoice,
    score,
    effective,
    recommendation: effective
      ? 'Subplot illuminates the main conflict through a sharp parallel contrast.'
      : 'Tie the secondary thread directly to the same core dilemma with a different choice.',
  };
}

// 38. Use Symbolic Names, Chapter Titles, and Labels that carry thematic weight
export function scoreSymbolicLabelResonance(labels: string[]): SymbolicLabelReport {
  const clean = (labels || []).map((l) => (l || '').trim()).filter(Boolean);
  const resonantLabels: string[] = [];
  const genericLabels: string[] = [];

  for (const label of clean) {
    if (label.length >= 6 && !GENERIC_LABEL_RE.test(label)) {
      resonantLabels.push(label);
    } else {
      genericLabels.push(label);
    }
  }

  const resonancePct =
    clean.length === 0 ? 100 : Math.round((resonantLabels.length / clean.length) * 100);

  return {
    resonantLabels,
    genericLabels,
    resonancePct,
    recommendation:
      genericLabels.length === 0
        ? 'Labels and chapter titles reinforce the story’s thematic imagery.'
        : `Replace ${genericLabels.length} generic label(s) with evocative, theme-linked titles.`,
  };
}

// 39. Treat every Scene as a complete Mini-Story (Desire + Obstacle + Turning Exit)
export function validateSceneMiniStoryCompleteness(
  scenes: MiniStorySceneInput[],
): MiniStoryReport {
  const list = scenes || [];
  const completeIds: string[] = [];
  const incompleteIds: string[] = [];

  for (const sc of list) {
    if (sc.hasSceneDesire && sc.hasObstacleOrConflict && sc.hasTurningExit) {
      completeIds.push(sc.id);
    } else {
      incompleteIds.push(sc.id);
    }
  }

  const completenessPct =
    list.length === 0 ? 100 : Math.round((completeIds.length / list.length) * 100);

  return {
    completeIds,
    incompleteIds,
    completenessPct,
    recommendation:
      incompleteIds.length === 0
        ? 'Every scene works as a self-contained mini-story.'
        : `Tighten ${incompleteIds.length} incomplete scene(s) to include a clear goal, friction, and turn.`,
  };
}

// 40. Compress Climax Space & Time so final pressure peaks in one tight arena
export function auditClimaxSpaceCompression(input: {
  climaxLocationCount: number;
  tightTimeWindow: boolean;
  directFaceOff: boolean;
}): ClimaxSpaceReport {
  const singleOrTightSpace = input.climaxLocationCount >= 1 && input.climaxLocationCount <= 2;
  const score =
    (singleOrTightSpace ? 40 : 0) +
    (input.tightTimeWindow ? 30 : 0) +
    (input.directFaceOff ? 30 : 0);
  const compressed = score >= 70;

  return {
    compressed,
    score,
    recommendation: compressed
      ? 'Climax compresses space and time cleanly for maximum pressure.'
      : 'Consolidate the final showdown into 1–2 tight locations and a compressed time window.',
  };
}
