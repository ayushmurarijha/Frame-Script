export interface FiveSecondMomentReport {
  hasSingularMoment: boolean;
  isSpecificAndDated: boolean;
  marksTransformation: boolean;
  score: number; // 0..100
  valid: boolean;
  recommendation: string;
}

export interface OppositePoleReport {
  distinctPoles: boolean;
  explicitContrast: boolean;
  score: number; // 0..100
  valid: boolean;
  recommendation: string;
}

export interface HomeworkSparkReport {
  score: number; // 0..100
  storyworthy: boolean;
  recommendation: string;
}

export interface FiveStakesToolsInput {
  hasElephant: boolean; // Clear central question/problem early
  hasBackpack: boolean; // Audience carries the plan/weight of stakes
  hasBreadcrumbs: boolean; // Clues teased without spoiling the payoff
  hasHourglass: boolean; // Time slows down right before the climax
  hasCrystalBall: boolean; // False prediction that gets subverted
}

export interface FiveStakesToolsReport {
  activeTools: number;
  missingTools: string[];
  score: number; // 0..100
  highStakes: boolean;
  recommendation: string;
}

export interface SceneLocationInput {
  id: string;
  physicalLocation: string;
}

export interface LocationGroundingReport {
  groundedIds: string[];
  ungroundedIds: string[];
  groundingPct: number;
  recommendation: string;
}

// 1. Anchor the entire story on a single Five-Second Moment of transformation
export function detectFiveSecondMoment(input: {
  momentDescription: string;
  isSpecificTimeAndPlace: boolean;
  marksInternalOrStrategicShift: boolean;
}): FiveSecondMomentReport {
  const desc = (input.momentDescription || '').trim();
  const hasSingularMoment = desc.length >= 10;
  const isSpecificAndDated = Boolean(input.isSpecificTimeAndPlace);
  const marksTransformation = Boolean(input.marksInternalOrStrategicShift);
  const score =
    (hasSingularMoment ? 35 : 0) +
    (isSpecificAndDated ? 30 : 0) +
    (marksTransformation ? 35 : 0);
  const valid = hasSingularMoment && isSpecificAndDated && marksTransformation;

  return {
    hasSingularMoment,
    isSpecificAndDated,
    marksTransformation,
    score,
    valid,
    recommendation: valid
      ? 'Story locks onto a crisp Five-Second Moment of transformation.'
      : 'Pinpoint the exact 5-second turning moment where realization or change struck.',
  };
}

// 2. Make the Beginning the opposite of the End to maximize transformation contrast
export function auditBeginningVsEndOppositePole(input: {
  beginningState: string;
  endingState: string;
  isTrueOpposite: boolean;
}): OppositePoleReport {
  const start = (input.beginningState || '').trim().toLowerCase();
  const end = (input.endingState || '').trim().toLowerCase();
  const distinctPoles = start.length >= 4 && end.length >= 4 && start !== end;
  const explicitContrast = Boolean(input.isTrueOpposite);
  const score = (distinctPoles ? 50 : 0) + (explicitContrast ? 50 : 0);
  const valid = distinctPoles && explicitContrast;

  return {
    distinctPoles,
    explicitContrast,
    score,
    valid,
    recommendation: valid
      ? 'Beginning and ending form opposite poles — arc contrast lands sharply.'
      : 'Open in the direct opposite state of your ending so viewers feel the full distance traveled.',
  };
}

// 3. Score a "Homework for Life" story spark for concrete story-worthiness
export function scoreHomeworkForLifeSpark(input: {
  dateOrAnchor: string;
  concreteMoment: string;
  emotionalOrThematicWeight: boolean;
}): HomeworkSparkReport {
  const hasDate = (input.dateOrAnchor || '').trim().length >= 4;
  const hasMoment = (input.concreteMoment || '').trim().length >= 10;
  const score =
    (hasDate ? 25 : 0) +
    (hasMoment ? 40 : 0) +
    (input.emotionalOrThematicWeight ? 35 : 0);
  const storyworthy = score >= 75;

  return {
    score,
    storyworthy,
    recommendation: storyworthy
      ? 'Spark is concrete and storyworthy — ready to expand into a full beat sheet.'
      : 'Capture a specific date/anchor, one observable anomaly, and why it mattered.',
  };
}

// 4. Score Matthew Dicks's 5 Stakes Tools: Elephant, Backpack, Breadcrumbs, Hourglass, Crystal Ball
export function scoreFiveStakesTools(input: FiveStakesToolsInput): FiveStakesToolsReport {
  const tools: Array<{ label: string; ok: boolean }> = [
    { label: 'Elephant', ok: input.hasElephant },
    { label: 'Backpack', ok: input.hasBackpack },
    { label: 'Breadcrumbs', ok: input.hasBreadcrumbs },
    { label: 'Hourglass', ok: input.hasHourglass },
    { label: 'Crystal Ball', ok: input.hasCrystalBall },
  ];

  const missingTools = tools.filter((t) => !t.ok).map((t) => t.label);
  const activeTools = tools.length - missingTools.length;
  const score = Math.round((activeTools / tools.length) * 100);
  const highStakes = activeTools >= 3;

  return {
    activeTools,
    missingTools,
    score,
    highStakes,
    recommendation: highStakes
      ? `Strong stakes engineering (${activeTools}/5 tools active).`
      : `Add stakes mechanics (missing: ${missingTools.join(', ')}) to build suspense before the payoff.`,
  };
}

// 5. Ground every scene in a concrete Physical Location ("put a movie in the audience's mind")
export function auditLocationGroundingAnchor(
  scenes: SceneLocationInput[],
): LocationGroundingReport {
  const list = scenes || [];
  const groundedIds: string[] = [];
  const ungroundedIds: string[] = [];

  for (const sc of list) {
    if ((sc.physicalLocation || '').trim().length >= 4) {
      groundedIds.push(sc.id);
    } else {
      ungroundedIds.push(sc.id);
    }
  }

  const groundingPct =
    list.length === 0 ? 100 : Math.round((groundedIds.length / list.length) * 100);

  return {
    groundedIds,
    ungroundedIds,
    groundingPct,
    recommendation:
      ungroundedIds.length === 0
        ? 'Every scene is grounded in a clear physical location.'
        : `Anchor ${ungroundedIds.length} floating scene(s) in a concrete room, city, or venue so viewers visualize it immediately.`,
  };
}
