export interface ExpositionBeat {
  id: string;
  fact: string;
  usedAsLeverageInConflict: boolean;
}

export interface ExpositionAmmunitionReport {
  weaponizedIds: string[];
  dryDumpIds: string[];
  ammunitionPct: number;
  recommendation: string;
}

export interface PressureChoiceInput {
  hasRealCost: boolean;
  isIrreversible: boolean;
  pitsCompetingValues: boolean;
}

export interface PressureChoiceReport {
  depthScore: number; // 0..100
  revealsTrueCharacter: boolean;
  recommendation: string;
}

export interface MotifEchoReport {
  resolvedMotifs: string[];
  orphanMotifs: string[];
  echoRatePct: number;
}

export interface PreachingGuardReport {
  preachyMatches: string[];
  isPreachy: boolean;
  recommendation: string;
}

export interface StoryCompletenessInput {
  hasControllingIdea: boolean;
  hasIncitingIncident: boolean;
  hasMidpointShift: boolean;
  hasClimaxPayoff: boolean;
  hasCleanResolution: boolean;
}

export interface StoryCompletenessGateReport {
  score: number; // 0..100
  missingPillars: string[];
  readyToProduce: boolean;
  recommendation: string;
}

const PREACHY_RE =
  /\b(the moral of the story|this teaches us|the lesson here is|we must all remember|let this be a lesson|always remember that)\b/gi;

// 46. Convert exposition into ammunition — reveal facts only when they heighten conflict
export function auditExpositionAsAmmunition(beats: ExpositionBeat[]): ExpositionAmmunitionReport {
  const list = beats || [];
  const weaponizedIds: string[] = [];
  const dryDumpIds: string[] = [];

  for (const b of list) {
    if (b.usedAsLeverageInConflict) weaponizedIds.push(b.id);
    else dryDumpIds.push(b.id);
  }

  const ammunitionPct = list.length === 0 ? 100 : Math.round((weaponizedIds.length / list.length) * 100);
  return {
    weaponizedIds,
    dryDumpIds,
    ammunitionPct,
    recommendation:
      dryDumpIds.length === 0
        ? 'Exposition is cleanly dramatized as leverage.'
        : `Reframe ${dryDumpIds.length} dry background beat(s) so each fact raises stakes or shifts power.`,
  };
}

// 47. Measure the depth of choices under pressure — real cost, irreversibility, and competing values
export function scoreChoiceUnderPressureDepth(input: PressureChoiceInput): PressureChoiceReport {
  const depthScore =
    (input.hasRealCost ? 35 : 0) +
    (input.isIrreversible ? 30 : 0) +
    (input.pitsCompetingValues ? 35 : 0);
  const revealsTrueCharacter = depthScore >= 70;

  return {
    depthScore,
    revealsTrueCharacter,
    recommendation: revealsTrueCharacter
      ? 'High-pressure choice reveals true character.'
      : 'Raise the cost or irreversibility so the decision carries real dramatic weight.',
  };
}

// 48. Track recurring motifs so planted imagery or phrases echo with transformed meaning
export function trackMotifEchoPayoffs(
  motifs: string[],
  scenes: string[],
): MotifEchoReport {
  const cleanMotifs = (motifs || []).map((m) => m.trim()).filter(Boolean);
  const lowerScenes = (scenes || []).map((s) => (s || '').toLowerCase());
  const resolvedMotifs: string[] = [];
  const orphanMotifs: string[] = [];

  for (const motif of cleanMotifs) {
    const needle = motif.toLowerCase();
    const hits = lowerScenes.filter((s) => s.includes(needle)).length;
    if (hits >= 2) resolvedMotifs.push(motif);
    else orphanMotifs.push(motif);
  }

  const echoRatePct =
    cleanMotifs.length === 0 ? 100 : Math.round((resolvedMotifs.length / cleanMotifs.length) * 100);
  return { resolvedMotifs, orphanMotifs, echoRatePct };
}

// 49. Express theme through action and consequence — never preach or lecture the audience
export function auditThemeWithoutPreaching(lines: string[]): PreachingGuardReport {
  const joined = (lines || []).join(' ');
  const matches = joined.match(PREACHY_RE) || [];
  const preachyMatches = Array.from(new Set(matches.map((m) => m.toLowerCase())));
  const isPreachy = preachyMatches.length > 0;

  return {
    preachyMatches,
    isPreachy,
    recommendation: isPreachy
      ? 'Cut didactic lecturing — let the outcome and contrast carry the theme.'
      : 'Theme emerges organically without preaching.',
  };
}

// 50. Final Story-Completeness Gate across the 5 core pillars before production
export function evaluateStoryCompletenessGate(
  input: StoryCompletenessInput,
): StoryCompletenessGateReport {
  const checks: Array<{ key: string; ok: boolean }> = [
    { key: 'Controlling Idea', ok: input.hasControllingIdea },
    { key: 'Inciting Incident', ok: input.hasIncitingIncident },
    { key: 'Midpoint Shift', ok: input.hasMidpointShift },
    { key: 'Climax Payoff', ok: input.hasClimaxPayoff },
    { key: 'Clean Resolution', ok: input.hasCleanResolution },
  ];

  const missingPillars = checks.filter((c) => !c.ok).map((c) => c.key);
  const score = Math.round(((checks.length - missingPillars.length) / checks.length) * 100);
  const readyToProduce = missingPillars.length === 0;

  return {
    score,
    missingPillars,
    readyToProduce,
    recommendation: readyToProduce
      ? 'All 5 story pillars locked — ready for storyboard and voiceover production.'
      : `Lock missing pillar(s) before production: ${missingPillars.join(', ')}.`,
  };
}
