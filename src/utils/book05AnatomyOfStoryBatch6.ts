export interface WorldMetaphorReport {
  hasNaturalElement: boolean;
  hasManMadeElement: boolean;
  mirrorsTheme: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface TimeCompressionReport {
  timeSpanMonths: number;
  markerCount: number;
  compressedCleanly: boolean;
  recommendation: string;
}

export interface StoryWorldRulesReport {
  ruleCount: number;
  consistentApplication: boolean;
  score: number; // 0..100
  valid: boolean;
  recommendation: string;
}

export type ArcPolarity = 'positive-growth' | 'tragic-fall' | 'static';

export interface CharacterArcPolarityReport {
  arcType: ArcPolarity;
  hasClearShift: boolean;
  recommendation: string;
}

export interface DesireVsNeedReport {
  tensionScore: number; // 0..100
  highFriction: boolean;
  recommendation: string;
}

// 26. Contrast Natural vs. Man-Made World elements to visually mirror the thematic conflict
export function auditNaturalVsManMadeWorldMetaphor(input: {
  naturalOrHumanElements: string[];
  manMadeOrInstitutionalElements: string[];
  mirrorsCoreTheme: boolean;
}): WorldMetaphorReport {
  const hasNaturalElement = (input.naturalOrHumanElements || []).some((s) => (s || '').trim().length >= 3);
  const hasManMadeElement = (input.manMadeOrInstitutionalElements || []).some((s) => (s || '').trim().length >= 3);
  const mirrorsTheme = Boolean(input.mirrorsCoreTheme);
  const score = (hasNaturalElement ? 35 : 0) + (hasManMadeElement ? 35 : 0) + (mirrorsTheme ? 30 : 0);

  return {
    hasNaturalElement,
    hasManMadeElement,
    mirrorsTheme,
    score,
    recommendation:
      score >= 70
        ? 'World contrast visually reinforces the thematic divide.'
        : 'Pair institutional/man-made visuals with human/organic counterpoints to sharpen visual contrast.',
  };
}

// 27. Compress Passage of Time cleanly using clear anchors rather than dragging through dead air
export function auditPassageOfTimeCompression(input: {
  timeSpanMonths: number;
  explicitTimeMarkers: string[];
  skipsUneventfulGaps: boolean;
}): TimeCompressionReport {
  const timeSpanMonths = Math.max(0, input.timeSpanMonths);
  const markerCount = (input.explicitTimeMarkers || []).filter((m) => (m || '').trim().length >= 2).length;
  const needsMarkers = timeSpanMonths >= 6;
  const compressedCleanly = input.skipsUneventfulGaps && (!needsMarkers || markerCount >= 2);

  return {
    timeSpanMonths,
    markerCount,
    compressedCleanly,
    recommendation: compressedCleanly
      ? 'Timeline compression keeps momentum brisk across time jumps.'
      : 'Add crisp year/quarter anchors and cut uneventful stretches between turning points.',
  };
}

// 28. Establish and honor Story-World Technology, Financial, and Regulatory Rules consistently
export function validateStoryWorldTechAndRules(input: {
  definedRules: string[];
  rulesBrokenConveniently: number;
}): StoryWorldRulesReport {
  const ruleCount = (input.definedRules || []).filter((r) => (r || '').trim().length >= 5).length;
  const broken = Math.max(0, input.rulesBrokenConveniently);
  const consistentApplication = ruleCount >= 1 && broken === 0;
  const score = ruleCount === 0 ? 0 : Math.max(0, 100 - broken * 35);
  const valid = consistentApplication;

  return {
    ruleCount,
    consistentApplication,
    score,
    valid,
    recommendation: valid
      ? `${ruleCount} arena rule(s) established and honored consistently.`
      : 'State the arena’s core rules clearly and never break them just to force a plot turn.',
  };
}

// 29. Track the Character-Change Arc polarity from starting belief to ending belief
export function trackCharacterChangeArcPolarity(input: {
  openingBelief: string;
  closingBelief: string;
  outcomeDirection: 'growth' | 'decline' | 'unchanged';
}): CharacterArcPolarityReport {
  const open = (input.openingBelief || '').trim().toLowerCase();
  const close = (input.closingBelief || '').trim().toLowerCase();
  const distinct = open.length >= 4 && close.length >= 4 && open !== close;

  let arcType: ArcPolarity = 'static';
  if (distinct && input.outcomeDirection === 'growth') arcType = 'positive-growth';
  else if (distinct && input.outcomeDirection === 'decline') arcType = 'tragic-fall';

  const hasClearShift = arcType !== 'static';
  return {
    arcType,
    hasClearShift,
    recommendation: hasClearShift
      ? `Clear ${arcType} arc from opening belief to closing truth.`
      : 'Sharpen the contrast between the subject’s starting worldview and ending realization.',
  };
}

// 30. Maximize friction between Hero Desire (external goal) and Need (internal truth)
export function scoreHeroDesireVsNeedTension(input: {
  externalDesire: string;
  internalNeed: string;
  desireClashesWithNeed: boolean;
}): DesireVsNeedReport {
  const hasDesire = (input.externalDesire || '').trim().length >= 5;
  const hasNeed = (input.internalNeed || '').trim().length >= 5;
  const tensionScore =
    (hasDesire ? 30 : 0) + (hasNeed ? 30 : 0) + (input.desireClashesWithNeed ? 40 : 0);
  const highFriction = hasDesire && hasNeed && input.desireClashesWithNeed;

  return {
    tensionScore,
    highFriction,
    recommendation: highFriction
      ? 'Strong Desire-vs-Need friction powers the emotional core.'
      : 'Make the external goal directly collide with the internal truth so the climax forces a real choice.',
  };
}
