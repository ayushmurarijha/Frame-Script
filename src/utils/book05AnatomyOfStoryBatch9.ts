export interface CycleSymbolismReport {
  hasMacroCycle: boolean;
  aligned: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface MoralPressureChoiceReport {
  score: number; // 0..100
  highStakesMoralChoice: boolean;
  recommendation: string;
}

export interface OpponentHumanizationReport {
  score: number; // 0..100
  credibleOpponent: boolean;
  recommendation: string;
}

export interface VisualMotifTransformEntry {
  motif: string;
  openingMeaning: string;
  closingMeaning: string;
}

export interface VisualMotifTransformReport {
  transformedMotifs: string[];
  staticMotifs: string[];
  transformationPct: number;
  recommendation: string;
}

export interface EndingResonanceReport {
  score: number; // 0..100
  resonantEnding: boolean;
  recommendation: string;
}

// 41. Align Story-World Seasons / Market Cycles with the protagonist's arc
export function auditStoryWorldCycleSymbolism(input: {
  macroCycle: string;
  mirrorsProtagonistArc: boolean;
  shiftsByEnding: boolean;
}): CycleSymbolismReport {
  const hasMacroCycle = (input.macroCycle || '').trim().length >= 4;
  const score =
    (hasMacroCycle ? 35 : 0) +
    (input.mirrorsProtagonistArc ? 35 : 0) +
    (input.shiftsByEnding ? 30 : 0);
  const aligned = hasMacroCycle && input.mirrorsProtagonistArc;

  return {
    hasMacroCycle,
    aligned,
    score,
    recommendation: aligned
      ? 'Macro season/market cycle reinforces the subject’s arc.'
      : 'Connect the broader market or seasonal cycle directly to the protagonist’s turning points.',
  };
}

// 42. Force a Moral Choice Under Maximum Pressure between two real competing values
export function scoreMoralChoiceMaxPressure(input: {
  pitsTwoRealValues: boolean;
  atPeakPressure: boolean;
  avoidsEasyGoodVsEvil: boolean;
}): MoralPressureChoiceReport {
  const score =
    (input.pitsTwoRealValues ? 40 : 0) +
    (input.atPeakPressure ? 30 : 0) +
    (input.avoidsEasyGoodVsEvil ? 30 : 0);
  const highStakesMoralChoice = score >= 70;

  return {
    score,
    highStakesMoralChoice,
    recommendation: highStakesMoralChoice
      ? 'Climax forces a genuinely difficult value choice at peak pressure.'
      : 'Raise the dilemma so both options carry real cost instead of an obvious hero-vs-villain pick.',
  };
}

// 43. Humanize the Opponent with credible motive, internal logic, and real competence
export function auditOpponentHumanization(input: {
  hasUnderstandableMotive: boolean;
  hasInternalLogic: boolean;
  isCompetentThreat: boolean;
}): OpponentHumanizationReport {
  const score =
    (input.hasUnderstandableMotive ? 35 : 0) +
    (input.hasInternalLogic ? 35 : 0) +
    (input.isCompetentThreat ? 30 : 0);
  const credibleOpponent = score >= 70;

  return {
    score,
    credibleOpponent,
    recommendation: credibleOpponent
      ? 'Opponent feels credible and formidable, elevating the entire conflict.'
      : 'Show why the opponent believes they are right and why their strategy is genuinely dangerous.',
  };
}

// 44. Transform recurring Visual Motifs so their meaning evolves from opening to closing
export function trackVisualMotifTransformation(
  motifs: VisualMotifTransformEntry[],
): VisualMotifTransformReport {
  const list = motifs || [];
  const transformedMotifs: string[] = [];
  const staticMotifs: string[] = [];

  for (const m of list) {
    const open = (m.openingMeaning || '').trim().toLowerCase();
    const close = (m.closingMeaning || '').trim().toLowerCase();
    if (open.length >= 3 && close.length >= 3 && open !== close) {
      transformedMotifs.push(m.motif);
    } else {
      staticMotifs.push(m.motif);
    }
  }

  const transformationPct =
    list.length === 0 ? 100 : Math.round((transformedMotifs.length / list.length) * 100);

  return {
    transformedMotifs,
    staticMotifs,
    transformationPct,
    recommendation:
      staticMotifs.length === 0
        ? 'Visual motifs transform cleanly across the arc.'
        : `Evolve the closing meaning of ${staticMotifs.length} static motif(s) so the callback lands harder.`,
  };
}

// 45. Land an Ending-Resonance Echo that callbacks an opening beat with transformed meaning
export function validateEndingResonanceEcho(input: {
  echoesOpeningImageOrQuestion: boolean;
  carriesTransformedMeaning: boolean;
  avoidsPreachySummary: boolean;
}): EndingResonanceReport {
  const score =
    (input.echoesOpeningImageOrQuestion ? 40 : 0) +
    (input.carriesTransformedMeaning ? 35 : 0) +
    (input.avoidsPreachySummary ? 25 : 0);
  const resonantEnding = input.echoesOpeningImageOrQuestion && input.carriesTransformedMeaning;

  return {
    score,
    resonantEnding,
    recommendation: resonantEnding
      ? 'Closing beat echoes the opening with earned, lingering resonance.'
      : 'Callback the opening image or question with a fresh twist instead of summarizing the lesson.',
  };
}
