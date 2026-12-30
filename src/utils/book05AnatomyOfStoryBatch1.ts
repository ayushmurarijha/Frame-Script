export interface PremiseLineReport {
  sentenceCount: number;
  wordCount: number;
  hasEventAndOutcome: boolean;
  valid: boolean;
  recommendation: string;
}

export interface DesigningPrincipleReport {
  hasOrganizingSpine: boolean;
  isOriginal: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface WeaknessSplitReport {
  hasPsychologicalWeakness: boolean;
  hasMoralWeakness: boolean;
  completeDepth: boolean;
  recommendation: string;
}

export interface DesireLineReport {
  goalCount: number;
  focused: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface OpponentValueClashReport {
  sameGoalCompetition: boolean;
  opposingValues: boolean;
  clashScore: number; // 0..100
  strongClash: boolean;
  recommendation: string;
}

const OUTCOME_CUE_RE = /\b(must|forces|leads to|triggers|exposes|risks|costs|discovers|faces|reshapes|collapses|wins|loses)\b/i;

// 1. Condense the entire story into a single Premise Line (event + action + outcome)
export function validatePremiseLine(premise: string): PremiseLineReport {
  const clean = (premise || '').trim();
  const sentences = clean.split(/[.!?]+(?=\s|$)/).map((s) => s.trim()).filter(Boolean);
  const sentenceCount = sentences.length;
  const wordCount = clean ? clean.split(/\s+/).length : 0;
  const hasEventAndOutcome = OUTCOME_CUE_RE.test(clean);
  const valid = sentenceCount === 1 && wordCount >= 10 && wordCount <= 38 && hasEventAndOutcome;

  return {
    sentenceCount,
    wordCount,
    hasEventAndOutcome,
    valid,
    recommendation: valid
      ? 'Premise line is a tight, single-sentence engine.'
      : 'Compress into 1 sentence (10–38 words) showing the inciting event, action, and outcome.',
  };
}

// 2. Define a Designing Principle — the unique structural spine that organizes the story
export function auditDesigningPrinciple(input: {
  organizingMetaphorOrStructure: string;
  notJustChronologicalRecap: boolean;
  tiesThemeToPlot: boolean;
}): DesigningPrincipleReport {
  const spine = (input.organizingMetaphorOrStructure || '').trim();
  const hasOrganizingSpine = spine.length >= 8;
  const isOriginal = hasOrganizingSpine && input.notJustChronologicalRecap;
  const score =
    (hasOrganizingSpine ? 40 : 0) +
    (input.notJustChronologicalRecap ? 30 : 0) +
    (input.tiesThemeToPlot ? 30 : 0);

  return {
    hasOrganizingSpine,
    isOriginal,
    score,
    recommendation:
      score >= 80
        ? 'Clear Designing Principle gives the story a distinctive structural spine.'
        : 'Define an organizing metaphor or investigative structure instead of a plain timeline.',
  };
}

// 3. Separate Psychological Weakness (hurts self) from Moral Weakness (hurts others)
export function splitMoralVsPsychologicalWeakness(input: {
  psychologicalWeakness: string;
  moralWeakness: string;
}): WeaknessSplitReport {
  const psych = (input.psychologicalWeakness || '').trim();
  const moral = (input.moralWeakness || '').trim();
  const hasPsychologicalWeakness = psych.length >= 5;
  const hasMoralWeakness = moral.length >= 5 && moral.toLowerCase() !== psych.toLowerCase();
  const completeDepth = hasPsychologicalWeakness && hasMoralWeakness;

  return {
    hasPsychologicalWeakness,
    hasMoralWeakness,
    completeDepth,
    recommendation: completeDepth
      ? 'Both internal blind spot and external moral cost are clearly separated.'
      : 'Define both how the flaw hurts the subject internally and how it harms stakeholders externally.',
  };
}

// 4. Lock onto a single, concrete Desire Line that drives the entire plot
export function scoreDesireLineFocus(goals: string[]): DesireLineReport {
  const clean = (goals || []).map((g) => g.trim()).filter((g) => g.length >= 5);
  const goalCount = clean.length;
  const focused = goalCount === 1;
  const score = goalCount === 1 ? 100 : goalCount === 2 ? 60 : goalCount > 2 ? 30 : 0;

  return {
    goalCount,
    focused,
    score,
    recommendation: focused
      ? 'Single concrete Desire Line keeps the narrative spine razor-sharp.'
      : goalCount === 0
        ? 'Define one specific, measurable goal the subject pursues.'
        : `Found ${goalCount} competing goals — collapse into 1 primary Desire Line so focus doesn't split.`,
  };
}

// 5. Build an Opponent who wants the same goal and clashes on core values
export function auditOpponentValueClash(input: {
  competesForSameGoal: boolean;
  hasOpposingWorldview: boolean;
  exploitsProtagonistWeakness: boolean;
}): OpponentValueClashReport {
  const clashScore =
    (input.competesForSameGoal ? 40 : 0) +
    (input.hasOpposingWorldview ? 35 : 0) +
    (input.exploitsProtagonistWeakness ? 25 : 0);
  const strongClash = input.competesForSameGoal && input.hasOpposingWorldview;

  return {
    sameGoalCompetition: input.competesForSameGoal,
    opposingValues: input.hasOpposingWorldview,
    clashScore,
    strongClash,
    recommendation: strongClash
      ? 'Opponent creates a true value clash over the exact same prize.'
      : 'Ensure the opponent competes for the same goal from a directly opposing philosophy.',
  };
}
