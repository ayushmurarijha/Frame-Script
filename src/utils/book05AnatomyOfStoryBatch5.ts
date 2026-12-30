export interface SelfRevelationReport {
  hasPsychologicalInsight: boolean;
  hasMoralRealization: boolean;
  doubleRevelation: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface MoralDecisionReport {
  provenByAction: boolean;
  carriesSacrifice: boolean;
  valid: boolean;
  score: number; // 0..100
  recommendation: string;
}

export interface NewEquilibriumReport {
  shiftedFromOpening: boolean;
  direction: 'higher' | 'lower' | 'unchanged';
  irreversible: boolean;
  valid: boolean;
  recommendation: string;
}

export interface SceneWeaveReport {
  distinctThreads: number;
  maxConsecutiveSameThread: number;
  wellWoven: boolean;
  recommendation: string;
}

export interface SymphonicDialogueReport {
  layersPresent: number;
  score: number; // 0..100
  symphonic: boolean;
  recommendation: string;
}

// 21. Pair Psychological Self-Revelation (truth about self) with Moral Self-Revelation (impact on others)
export function auditSelfRevelationDepth(input: {
  psychologicalInsight: string;
  moralRealization: string;
}): SelfRevelationReport {
  const psych = (input.psychologicalInsight || '').trim();
  const moral = (input.moralRealization || '').trim();
  const hasPsychologicalInsight = psych.length >= 6;
  const hasMoralRealization = moral.length >= 6 && moral.toLowerCase() !== psych.toLowerCase();
  const doubleRevelation = hasPsychologicalInsight && hasMoralRealization;
  const score = (hasPsychologicalInsight ? 50 : 0) + (hasMoralRealization ? 50 : 0);

  return {
    hasPsychologicalInsight,
    hasMoralRealization,
    doubleRevelation,
    score,
    recommendation: doubleRevelation
      ? 'Climax lands a full double revelation — both internal truth and external moral weight.'
      : 'Pair the internal realization with how it changes the subject’s duty or impact on stakeholders.',
  };
}

// 22. Prove the Moral Decision through concrete, costly action — never just a closing speech
export function validateMoralDecisionAction(input: {
  concreteActionTaken: string;
  carriesSacrificeOrCost: boolean;
  followsSelfRevelation: boolean;
}): MoralDecisionReport {
  const provenByAction = (input.concreteActionTaken || '').trim().length >= 6;
  const carriesSacrifice = Boolean(input.carriesSacrificeOrCost);
  const score =
    (provenByAction ? 45 : 0) +
    (carriesSacrifice ? 30 : 0) +
    (input.followsSelfRevelation ? 25 : 0);
  const valid = provenByAction && carriesSacrifice && input.followsSelfRevelation;

  return {
    provenByAction,
    carriesSacrifice,
    valid,
    score,
    recommendation: valid
      ? 'Moral decision is proven cleanly through concrete, costly action.'
      : 'Show the decision through an irreversible move with real cost right after the revelation.',
  };
}

// 23. Establish a New Equilibrium that contrasts irreversibly with the opening world
export function auditNewEquilibriumContrast(input: {
  openingState: string;
  closingState: string;
  direction: 'higher' | 'lower' | 'unchanged';
  isIrreversible: boolean;
}): NewEquilibriumReport {
  const open = (input.openingState || '').trim().toLowerCase();
  const close = (input.closingState || '').trim().toLowerCase();
  const shiftedFromOpening = open.length >= 4 && close.length >= 4 && open !== close && input.direction !== 'unchanged';
  const valid = shiftedFromOpening && input.isIrreversible;

  return {
    shiftedFromOpening,
    direction: input.direction,
    irreversible: input.isIrreversible,
    valid,
    recommendation: valid
      ? `New Equilibrium locks in a permanent shift (${input.direction} level) from the opening.`
      : 'Show clearly how the world has permanently changed compared to the opening frame.',
  };
}

// 24. Interleave plotlines in the Scene Weave so no single thread stalls uninterrupted
export function auditSceneWeaveCrossCut(
  threadSequence: string[],
  maxAllowedRun = 3,
): SceneWeaveReport {
  const list = (threadSequence || []).map((t) => (t || '').trim().toLowerCase()).filter(Boolean);
  if (list.length === 0) {
    return {
      distinctThreads: 0,
      maxConsecutiveSameThread: 0,
      wellWoven: false,
      recommendation: 'Tag each scene with its active plotline/thread to audit the scene weave.',
    };
  }

  const distinctThreads = new Set(list).size;
  let run = 1;
  let maxConsecutiveSameThread = 1;
  for (let i = 1; i < list.length; i++) {
    if (list[i] === list[i - 1]) {
      run++;
      if (run > maxConsecutiveSameThread) maxConsecutiveSameThread = run;
    } else {
      run = 1;
    }
  }

  const wellWoven = distinctThreads >= 2 && maxConsecutiveSameThread <= maxAllowedRun;
  return {
    distinctThreads,
    maxConsecutiveSameThread,
    wellWoven,
    recommendation: wellWoven
      ? `Scene weave interleaves ${distinctThreads} threads cleanly (max run ${maxConsecutiveSameThread}).`
      : `Break up long uninterrupted runs (max ${maxConsecutiveSameThread}) by cross-cutting between competing threads.`,
  };
}

// 25. Layer Symphonic Dialogue across 3 tracks: Story advance, Moral resonance, and Unique voice
export function scoreSymphonicDialogueLayering(input: {
  advancesStoryConflict: boolean;
  carriesMoralOrThematicSubtext: boolean;
  usesDistinctVoiceOrIdiom: boolean;
}): SymphonicDialogueReport {
  const layersPresent = [
    input.advancesStoryConflict,
    input.carriesMoralOrThematicSubtext,
    input.usesDistinctVoiceOrIdiom,
  ].filter(Boolean).length;
  const score = Math.round((layersPresent / 3) * 100);
  const symphonic = layersPresent === 3;

  return {
    layersPresent,
    score,
    symphonic,
    recommendation: symphonic
      ? 'Dialogue operates on all 3 symphonic tracks (plot, theme, and distinct voice).'
      : `Strengthen missing dialogue track(s) — currently hitting ${layersPresent}/3 layers.`,
  };
}
