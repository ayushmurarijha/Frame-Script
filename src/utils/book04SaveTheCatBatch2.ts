export interface ThemeStatedReport {
  positionPct: number;
  inWindow: boolean;
  valid: boolean;
  recommendation: string;
}

export interface DebateTensionReport {
  score: number; // 0..100
  strongDebate: boolean;
  recommendation: string;
}

export interface BreakIntoTwoReport {
  positionPct: number;
  inWindow: boolean;
  valid: boolean;
  recommendation: string;
}

export interface BStoryThemeReport {
  score: number; // 0..100
  effective: boolean;
  recommendation: string;
}

export interface FunAndGamesReport {
  delivered: string[];
  missing: string[];
  fulfillmentPct: number;
  deliversPromise: boolean;
  recommendation: string;
}

// 6. Plant the Theme Stated subtly early (~5% mark) as a question or offhand truth
export function validateThemeStatedPlacement(input: {
  sceneIndex: number;
  totalScenes: number;
  subtleDelivery: boolean;
}): ThemeStatedReport {
  const total = Math.max(1, input.totalScenes);
  const positionPct = Math.round((Math.max(0, input.sceneIndex) / total) * 100);
  const inWindow = positionPct >= 2 && positionPct <= 15;
  const valid = inWindow && input.subtleDelivery;

  return {
    positionPct,
    inWindow,
    valid,
    recommendation: valid
      ? `Theme Stated lands subtly at ${positionPct}% — clean setup for the arc.`
      : 'Plant the thematic question subtly within the first 2%–15% without lecturing.',
  };
}

// 7. Build a real Debate beat after the Catalyst showing hesitation, cost, and the core question
export function scoreDebateBeatTension(input: {
  hasRealDoubt: boolean;
  listsDownsideCost: boolean;
  asksCentralQuestion: boolean;
}): DebateTensionReport {
  const score =
    (input.hasRealDoubt ? 35 : 0) +
    (input.listsDownsideCost ? 35 : 0) +
    (input.asksCentralQuestion ? 30 : 0);
  const strongDebate = score >= 70;

  return {
    score,
    strongDebate,
    recommendation: strongDebate
      ? 'Debate beat creates genuine tension before Act 2 begins.'
      : 'Show real hesitation and downside risk before the subject commits.',
  };
}

// 8. Make Break Into Two (~20%-25%) a proactive choice into a new arena
export function validateBreakIntoTwoCommitment(input: {
  sceneIndex: number;
  totalScenes: number;
  proactiveChoice: boolean;
  entersNewArena: boolean;
}): BreakIntoTwoReport {
  const total = Math.max(1, input.totalScenes);
  const positionPct = Math.round((Math.max(0, input.sceneIndex) / total) * 100);
  const inWindow = positionPct >= 18 && positionPct <= 30;
  const valid = inWindow && input.proactiveChoice && input.entersNewArena;

  return {
    positionPct,
    inWindow,
    valid,
    recommendation: valid
      ? `Break Into Two locks cleanly at ${positionPct}% via a proactive leap.`
      : 'Have the subject actively step into the new arena between 18%–30% runtime.',
  };
}

// 9. Use the B-Story to carry the theme and illuminate the main conflict
export function auditBStoryThemeCarrier(input: {
  present: boolean;
  carriesTheme: boolean;
  connectsToMainConflict: boolean;
}): BStoryThemeReport {
  const score =
    (input.present ? 30 : 0) +
    (input.carriesTheme ? 40 : 0) +
    (input.connectsToMainConflict ? 30 : 0);
  const effective = input.present && input.carriesTheme && input.connectsToMainConflict;

  return {
    score,
    effective,
    recommendation: effective
      ? 'B-Story carries the theme and deepens the central conflict.'
      : 'Tie the secondary lens or rivalry directly to the theme and main stakes.',
  };
}

// 10. Deliver the "Promise of the Premise" during the Fun & Games stretch (Act 2A)
export function auditFunAndGamesPromise(input: {
  promisedDeliverables: string[];
  deliveredInActTwo: string[];
}): FunAndGamesReport {
  const promised = (input.promisedDeliverables || []).map((s) => s.trim()).filter(Boolean);
  const deliveredSet = new Set(
    (input.deliveredInActTwo || []).map((s) => s.trim().toLowerCase()).filter(Boolean),
  );

  const delivered: string[] = [];
  const missing: string[] = [];
  for (const item of promised) {
    if (deliveredSet.has(item.toLowerCase())) delivered.push(item);
    else missing.push(item);
  }

  const fulfillmentPct = promised.length === 0 ? 100 : Math.round((delivered.length / promised.length) * 100);
  const deliversPromise = missing.length === 0;

  return {
    delivered,
    missing,
    fulfillmentPct,
    deliversPromise,
    recommendation: deliversPromise
      ? 'Act 2A fully delivers the Promise of the Premise.'
      : `Deliver missing premise payoff(s) in Act 2A: ${missing.join(', ')}.`,
  };
}
