export const SAVE_THE_CAT_15_BEATS = [
  'Opening Image',
  'Theme Stated',
  'Set-Up',
  'Catalyst',
  'Debate',
  'Break into Two',
  'B Story',
  'Fun and Games',
  'Midpoint',
  'Bad Guys Close In',
  'All Is Lost',
  'Dark Night of the Soul',
  'Break into Three',
  'Finale',
  'Final Image',
] as const;

export type SaveTheCatBeatName = (typeof SAVE_THE_CAT_15_BEATS)[number];

export interface BeatSheetCoverageReport {
  presentCount: number;
  totalBeats: number;
  missingBeats: SaveTheCatBeatName[];
  coveragePct: number;
  complete: boolean;
  recommendation: string;
}

export interface SceneEmotionalChangeInput {
  id: string;
  startEmotion: string;
  endEmotion: string;
}

export interface EmotionalChangeReport {
  shiftedIds: string[];
  staticIds: string[];
  shiftRatePct: number;
  recommendation: string;
}

export interface PosterHookInput {
  hasSingleFocalSubject: boolean;
  instantEmotionalRead: boolean;
  signalsGenreOrStakes: boolean;
  minimalTextOverlay: boolean;
}

export interface PosterHookReport {
  score: number; // 0..100
  posterReady: boolean;
  recommendation: string;
}

export interface RewritePassInput {
  characterVoicePassDone: boolean;
  expositionTrimPassDone: boolean;
  boardPacingPassDone: boolean;
  dialogueTightenPassDone: boolean;
}

export interface RewritePassReport {
  completedPasses: number;
  missingPasses: string[];
  score: number; // 0..100
  ready: boolean;
  recommendation: string;
}

export interface SaveTheCatShipGateInput {
  hasStrongLogline: boolean;
  deliversGenrePromise: boolean;
  beatSheetComplete: boolean;
  honorsCovenantOfArc: boolean;
  hasPrimalStakes: boolean;
}

export interface SaveTheCatShipGateReport {
  score: number; // 0..100
  missingPillars: string[];
  readyToShip: boolean;
  recommendation: string;
}

// 46. Verify coverage across Blake Snyder's 15-Beat Sheet milestones
export function auditBeatSheetFifteenBeats(
  presentBeats: string[],
): BeatSheetCoverageReport {
  const presentSet = new Set(
    (presentBeats || []).map((b) => (b || '').trim().toLowerCase()).filter(Boolean),
  );
  const missingBeats = SAVE_THE_CAT_15_BEATS.filter(
    (beat) => !presentSet.has(beat.toLowerCase()),
  );
  const totalBeats = SAVE_THE_CAT_15_BEATS.length;
  const presentCount = totalBeats - missingBeats.length;
  const coveragePct = Math.round((presentCount / totalBeats) * 100);
  const complete = missingBeats.length === 0;

  return {
    presentCount,
    totalBeats,
    missingBeats,
    coveragePct,
    complete,
    recommendation: complete
      ? 'All 15 Beat Sheet milestones are locked in place.'
      : `Fill missing beat(s): ${missingBeats.slice(0, 4).join(', ')}${missingBeats.length > 4 ? '...' : ''}.`,
  };
}

// 47. Track emotional change inside every scene so no beat stays static
export function trackEmotionalChangePerScene(
  scenes: SceneEmotionalChangeInput[],
): EmotionalChangeReport {
  const list = scenes || [];
  const shiftedIds: string[] = [];
  const staticIds: string[] = [];

  for (const sc of list) {
    const start = (sc.startEmotion || '').trim().toLowerCase();
    const end = (sc.endEmotion || '').trim().toLowerCase();
    if (start.length >= 2 && end.length >= 2 && start !== end) {
      shiftedIds.push(sc.id);
    } else {
      staticIds.push(sc.id);
    }
  }

  const shiftRatePct =
    list.length === 0 ? 100 : Math.round((shiftedIds.length / list.length) * 100);

  return {
    shiftedIds,
    staticIds,
    shiftRatePct,
    recommendation:
      staticIds.length === 0
        ? 'Every scene delivers a distinct emotional turn.'
        : `Give ${staticIds.length} static scene(s) a clear emotional shift from opening beat to exit.`,
  };
}

// 48. Test the core visual/thumbnail as a "Movie Poster" — instant focal read + stakes
export function validatePosterImageVisualHook(input: PosterHookInput): PosterHookReport {
  const score =
    (input.hasSingleFocalSubject ? 30 : 0) +
    (input.instantEmotionalRead ? 30 : 0) +
    (input.signalsGenreOrStakes ? 25 : 0) +
    (input.minimalTextOverlay ? 15 : 0);
  const posterReady = score >= 80;

  return {
    score,
    posterReady,
    recommendation: posterReady
      ? 'Visual concept passes the instant movie-poster test.'
      : 'Simplify to one focal subject with unmistakable emotion and minimal text.',
  };
}

// 49. Run dedicated single-focus Rewrite Passes instead of fixing everything at once
export function auditRewritePassChecklist(input: RewritePassInput): RewritePassReport {
  const passes: Array<{ label: string; done: boolean }> = [
    { label: 'Character Voice Pass', done: input.characterVoicePassDone },
    { label: 'Exposition Trim Pass', done: input.expositionTrimPassDone },
    { label: 'Board Pacing Pass', done: input.boardPacingPassDone },
    { label: 'Dialogue Tighten Pass', done: input.dialogueTightenPassDone },
  ];

  const missingPasses = passes.filter((p) => !p.done).map((p) => p.label);
  const completedPasses = passes.length - missingPasses.length;
  const score = Math.round((completedPasses / passes.length) * 100);
  const ready = missingPasses.length === 0;

  return {
    completedPasses,
    missingPasses,
    score,
    ready,
    recommendation: ready
      ? 'All 4 targeted rewrite passes complete — script is polished.'
      : `Complete remaining rewrite pass(es): ${missingPasses.join(', ')}.`,
  };
}

// 50. Final Save-the-Cat Ship-Readiness Gate across the 5 core pillars
export function evaluateSaveTheCatShipGate(
  input: SaveTheCatShipGateInput,
): SaveTheCatShipGateReport {
  const pillars: Array<{ label: string; ok: boolean }> = [
    { label: 'Logline Irony', ok: input.hasStrongLogline },
    { label: 'Genre Promise', ok: input.deliversGenrePromise },
    { label: '15-Beat Structure', ok: input.beatSheetComplete },
    { label: 'Covenant of the Arc', ok: input.honorsCovenantOfArc },
    { label: 'Primal Stakes', ok: input.hasPrimalStakes },
  ];

  const missingPillars = pillars.filter((p) => !p.ok).map((p) => p.label);
  const score = Math.round(((pillars.length - missingPillars.length) / pillars.length) * 100);
  const readyToShip = missingPillars.length === 0;

  return {
    score,
    missingPillars,
    readyToShip,
    recommendation: readyToShip
      ? 'All 5 Save-the-Cat pillars locked — ready to lock storyboard and produce.'
      : `Lock missing pillar(s) before shipping: ${missingPillars.join(', ')}.`,
  };
}
