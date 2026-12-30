export interface CharacterArcEntry {
  name: string;
  isAntagonist?: boolean;
  startState: string;
  endState: string;
}

export interface CovenantOfTheArcReport {
  changedNames: string[];
  staticNames: string[];
  arcCoveragePct: number;
  honorsCovenant: boolean;
  recommendation: string;
}

export interface KeepThePressOutReport {
  prematureLeak: boolean;
  containedTension: boolean;
  recommendation: string;
}

export interface TakeAStepBackReport {
  hasRoomToGrow: boolean;
  arcHeadroomScore: number; // 0..100
  recommendation: string;
}

export interface CharacterSignatureInput {
  name: string;
  visualOrVerbalTag: string;
}

export interface LimpAndEyePatchReport {
  distinctNames: string[];
  genericNames: string[];
  distinctivenessPct: number;
  recommendation: string;
}

export type PrimalDrive = 'survival' | 'status' | 'fear-of-loss' | 'legacy' | 'justice' | 'abstract';

export interface PrimalStakesReport {
  primal: boolean;
  drives: PrimalDrive[];
  recommendation: string;
}

// 21. Covenant of the Arc: every major character (except the antagonist) must change
export function auditCovenantOfTheArc(characters: CharacterArcEntry[]): CovenantOfTheArcReport {
  const nonAntagonists = (characters || []).filter((c) => !c.isAntagonist);
  const changedNames: string[] = [];
  const staticNames: string[] = [];

  for (const ch of nonAntagonists) {
    const start = (ch.startState || '').trim().toLowerCase();
    const end = (ch.endState || '').trim().toLowerCase();
    if (start.length >= 3 && end.length >= 3 && start !== end) {
      changedNames.push(ch.name);
    } else {
      staticNames.push(ch.name);
    }
  }

  const arcCoveragePct =
    nonAntagonists.length === 0 ? 100 : Math.round((changedNames.length / nonAntagonists.length) * 100);
  const honorsCovenant = staticNames.length === 0;

  return {
    changedNames,
    staticNames,
    arcCoveragePct,
    honorsCovenant,
    recommendation: honorsCovenant
      ? 'Every key non-antagonist figure shows a clear arc.'
      : `Give static figure(s) a visible shift by the ending: ${staticNames.join(', ')}.`,
  };
}

// 22. "Keep the Press Out": keep the conflict contained inside its arena until the climax
export function auditKeepThePressOut(input: {
  publicMediaEntersAtPct: number; // 0..100, or 100 if never
  isPublicScandalGenre?: boolean;
}): KeepThePressOutReport {
  const pct = Math.max(0, Math.min(100, input.publicMediaEntersAtPct));
  const prematureLeak = !input.isPublicScandalGenre && pct < 75;
  const containedTension = !prematureLeak;

  return {
    prematureLeak,
    containedTension,
    recommendation: containedTension
      ? 'Conflict stays tightly contained inside its core arena.'
      : `Media/public spotlight enters at ${pct}% — delay external press until the late climax to preserve tension.`,
  };
}

// 23. "Take a Step Back": start the subject further back so the transformation has room to breathe
export function scoreTakeAStepBackArc(input: {
  startsFlawedOrUnderdog: boolean;
  resistsChangeInitially: boolean;
  visibleGrowthByEnd: boolean;
}): TakeAStepBackReport {
  const arcHeadroomScore =
    (input.startsFlawedOrUnderdog ? 40 : 0) +
    (input.resistsChangeInitially ? 30 : 0) +
    (input.visibleGrowthByEnd ? 30 : 0);
  const hasRoomToGrow = arcHeadroomScore >= 70;

  return {
    hasRoomToGrow,
    arcHeadroomScore,
    recommendation: hasRoomToGrow
      ? 'Strong arc headroom — the starting flaw makes the payoff feel earned.'
      : 'Pull the starting baseline back a step so the subject has clear room to transform.',
  };
}

// 24. "Limp and an Eye Patch": give every key figure a distinct visual or verbal signature
export function auditLimpAndEyePatch(characters: CharacterSignatureInput[]): LimpAndEyePatchReport {
  const list = characters || [];
  const distinctNames: string[] = [];
  const genericNames: string[] = [];
  const seenTags = new Set<string>();

  for (const ch of list) {
    const tag = (ch.visualOrVerbalTag || '').trim().toLowerCase();
    if (tag.length >= 4 && !seenTags.has(tag)) {
      seenTags.add(tag);
      distinctNames.push(ch.name);
    } else {
      genericNames.push(ch.name);
    }
  }

  const distinctivenessPct =
    list.length === 0 ? 100 : Math.round((distinctNames.length / list.length) * 100);

  return {
    distinctNames,
    genericNames,
    distinctivenessPct,
    recommendation:
      genericNames.length === 0
        ? 'Every key figure has a memorable, distinct signature.'
        : `Add a unique visual or verbal cue for: ${genericNames.join(', ')}.`,
  };
}

// 25. Ground the conflict in Primal Stakes (survival, status, fear of loss, legacy, or justice)
export function validatePrimalStakes(drives: PrimalDrive[]): PrimalStakesReport {
  const unique = Array.from(new Set(drives || []));
  const primalDrives = unique.filter((d) => d !== 'abstract');
  const primal = primalDrives.length > 0;

  return {
    primal,
    drives: primalDrives,
    recommendation: primal
      ? `Anchored in primal drive(s): ${primalDrives.join(', ')}.`
      : 'Translate abstract metrics into primal stakes (survival, status, legacy, or fear of loss).',
  };
}
