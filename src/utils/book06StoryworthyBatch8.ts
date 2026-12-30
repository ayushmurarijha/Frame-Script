export interface VerbActionInput {
  id: string;
  actionLine: string;
}

export interface SpecificVerbActionReport {
  crispIds: string[];
  vagueIds: string[];
  clarityPct: number;
  recommendation: string;
}

export interface SceneWeightInput {
  id: string;
  stakesLevel: number; // 1..5
  seconds: number;
}

export interface StakesMirroringReport {
  aligned: boolean;
  mismatchedIds: string[];
  recommendation: string;
}

export interface TwistSetupParityReport {
  premisesPlanted: boolean;
  fairPlay: boolean;
  valid: boolean;
  recommendation: string;
}

export interface ViewerQuestionAnticipationReport {
  score: number; // 0..100
  anticipated: boolean;
  recommendation: string;
}

export interface SecondDraftCutRatioReport {
  draftOneWords: number;
  draftTwoWords: number;
  cutRatioPct: number;
  withinTarget: boolean;
  recommendation: string;
}

const GENERIC_VERB_RE = /\b(is|are|was|were|did things|had stuff|basically|kind of)\b/i;

// 36. Audit action beats for concrete, observable verbs
export function auditSpecificVerbActions(
  items: VerbActionInput[],
): SpecificVerbActionReport {
  const list = items || [];
  const crispIds: string[] = [];
  const vagueIds: string[] = [];

  for (const item of list) {
    const text = (item.actionLine || '').trim();
    if (text.length >= 6 && !GENERIC_VERB_RE.test(text)) crispIds.push(item.id);
    else vagueIds.push(item.id);
  }

  const clarityPct =
    list.length === 0 ? 100 : Math.round((crispIds.length / list.length) * 100);

  return {
    crispIds,
    vagueIds,
    clarityPct,
    recommendation:
      vagueIds.length === 0
        ? 'Action lines rely on crisp, observable verbs.'
        : `Swap vague phrasing for concrete verbs in scene(s): ${vagueIds.join(', ')}.`,
  };
}

// 37. Check that high-stakes scenes receive proportional runtime weight
export function auditStakesMirroringSceneLength(
  scenes: SceneWeightInput[],
): StakesMirroringReport {
  const list = scenes || [];
  const mismatchedIds: string[] = [];

  for (const sc of list) {
    const expectedMinSec = sc.stakesLevel * 6;
    if (sc.stakesLevel >= 4 && sc.seconds < expectedMinSec) {
      mismatchedIds.push(sc.id);
    }
  }

  const aligned = mismatchedIds.length === 0;
  return {
    aligned,
    mismatchedIds,
    recommendation: aligned
      ? 'High-stakes beats hold enough runtime to land.'
      : `Give more breathing room to high-stakes scene(s): ${mismatchedIds.join(', ')}.`,
  };
}

// 38. Validate fair-play setup parity before a twist reveal
export function validateTwistSetupParity(input: {
  plantedCluesCount: number;
  twistDependsOnHiddenFact: boolean;
  resolvedWithoutRetcon: boolean;
}): TwistSetupParityReport {
  const premisesPlanted = input.plantedCluesCount >= 2;
  const fairPlay = !input.twistDependsOnHiddenFact && Boolean(input.resolvedWithoutRetcon);
  const valid = premisesPlanted && fairPlay;

  return {
    premisesPlanted,
    fairPlay,
    valid,
    recommendation: valid
      ? 'Twist is fairly foreshadowed with zero retcon friction.'
      : 'Plant at least two earlier clues and avoid introducing unhinted facts at the reveal.',
  };
}

// 39. Score how well the script anticipates and answers skeptical viewer questions
export function scoreViewerQuestionAnticipation(input: {
  surfacesObjectionsEarly: boolean;
  answersCounterfactuals: boolean;
  avoidsStrawman: boolean;
}): ViewerQuestionAnticipationReport {
  const score =
    (input.surfacesObjectionsEarly ? 35 : 0) +
    (input.answersCounterfactuals ? 40 : 0) +
    (input.avoidsStrawman ? 25 : 0);
  const anticipated = score >= 75;

  return {
    score,
    anticipated,
    recommendation: anticipated
      ? 'Skeptical viewer questions are surfaced and answered cleanly.'
      : 'Address the strongest counterargument directly instead of hand-waving.',
  };
}

// 40. Gate second-draft cut ratio between 10% and 45% without gutting core beats
export function auditSecondDraftCutRatio(input: {
  draftOneWords: number;
  draftTwoWords: number;
}): SecondDraftCutRatioReport {
  const draftOneWords = Math.max(0, input.draftOneWords);
  const draftTwoWords = Math.max(0, input.draftTwoWords);
  const cutRatioPct =
    draftOneWords === 0
      ? 0
      : Math.round(((draftOneWords - draftTwoWords) / draftOneWords) * 100);
  const withinTarget = cutRatioPct >= 10 && cutRatioPct <= 45;

  return {
    draftOneWords,
    draftTwoWords,
    cutRatioPct,
    withinTarget,
    recommendation: withinTarget
      ? `Second-draft trim of ${cutRatioPct}% hits the disciplined rewrite window.`
      : 'Aim for a 10%–45% trim in pass two—tighten bloat without erasing the spine.',
  };
}
