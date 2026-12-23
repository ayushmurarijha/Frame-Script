import type { SceneItem } from '../types/video';

/** Speaking rate used for estimates when no real voice duration exists (matches the server). */
export const WORDS_PER_SECOND = 2.6;
export const MIN_SPLIT_SECONDS = 2.8;

const countWords = (t: string): number => t.split(/\s+/).filter(Boolean).length;

export function maxSecondsForScene(scene: Pick<SceneItem, 'visualType'>): number {
  switch (scene.visualType) {
    case 'stat-card':
      return 6.5;
    case 'motion-story':
      return 12;
    case 'cinematic':
    case 'celebrity':
    case 'split':
    case 'ai-art':
    case 'stickman':
      return 9;
    default:
      return 10;
  }
}

export interface PacingIssue {
  sceneId: string;
  index: number;
  seconds: number;
  limit: number;
}

export function checkPacing(scenes: SceneItem[]): PacingIssue[] {
  const issues: PacingIssue[] = [];
  scenes.forEach((s, index) => {
    const words = countWords(s.narration);
    // Only scenes that can actually be split are reported.
    if (words < 8) return;
    const seconds = s.duration > 0 ? s.duration : words / WORDS_PER_SECOND;
    const limit = maxSecondsForScene(s);
    if (seconds > limit) issues.push({ sceneId: s.id, index, seconds, limit });
  });
  return issues;
}

/** Splits narration into sentence-sized pieces of at most `maxWords` words each. */
export function splitNarrationAtSentences(text: string, maxWords = 26): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?।]+[.!?।]+["')\]”’]*|[^.!?।]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [clean];

  // Break any sentence that is itself too long at clause punctuation, then by word count.
  const units: string[] = [];
  for (const sentence of sentences) {
    if (countWords(sentence) <= maxWords) {
      units.push(sentence);
      continue;
    }
    const clauses = sentence.match(/[^,;:—–]+[,;:—–]?/g)?.map((c) => c.trim()).filter(Boolean) ?? [sentence];
    for (const clause of clauses) {
      const w = clause.split(/\s+/);
      if (w.length <= maxWords) units.push(clause);
      else for (let i = 0; i < w.length; i += maxWords) units.push(w.slice(i, i + maxWords).join(' '));
    }
  }

  // Greedy pack, but target roughly equal halves so no piece is a one-word orphan.
  const total = units.reduce((a, u) => a + countWords(u), 0);
  const pieces = Math.max(1, Math.ceil(total / maxWords));
  const target = total / pieces;
  const out: string[] = [];
  let cur: string[] = [];
  let curWords = 0;
  for (const u of units) {
    const w = countWords(u);
    if (cur.length > 0 && curWords + w > maxWords) {
      out.push(cur.join(' '));
      cur = [];
      curWords = 0;
    } else if (cur.length > 0 && curWords >= target && out.length < pieces - 1) {
      out.push(cur.join(' '));
      cur = [];
      curWords = 0;
    }
    cur.push(u);
    curWords += w;
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
}

const CAMERA_ROTATION: SceneItem['cameraMotion'][] = ['zoom-in', 'pan-right', 'zoom-out', 'pan-left'];

/**
 * Returns the replacement scenes for a long scene, or null when it cannot be split.
 * The first part keeps the stat callout and sound effects; later parts get a different
 * camera move so the cut feels intentional. Audio is cleared: the new parts need voices.
 */
export function splitSceneForPacing(
  scene: SceneItem,
  makeId: () => string,
  maxWords = 26,
): SceneItem[] | null {
  const parts = splitNarrationAtSentences(scene.narration, maxWords);
  if (parts.length < 2) return null;
  return parts.map((narration, i) => {
    const base: SceneItem = {
      ...scene,
      id: i === 0 ? scene.id : makeId(),
      narration,
      subtitleText: narration,
      duration: Math.max(MIN_SPLIT_SECONDS, countWords(narration) / WORDS_PER_SECOND),
      audioBase64: undefined,
      audioStatus: 'idle',
      wordTimings: undefined,
    };
    if (i > 0) {
      base.calloutStat = undefined;
      base.sfxCues = undefined;
      const cur = Math.max(0, CAMERA_ROTATION.indexOf(scene.cameraMotion));
      base.cameraMotion = CAMERA_ROTATION[(cur + i) % CAMERA_ROTATION.length] ?? scene.cameraMotion;
    }
    return base;
  });
}

export function applyPacingSplits(
  scenes: SceneItem[],
  makeId: () => string,
): { scenes: SceneItem[]; splitCount: number; changedIds: string[] } {
  const issueIds = new Set(checkPacing(scenes).map((i) => i.sceneId));
  const next: SceneItem[] = [];
  const changedIds: string[] = [];
  let splitCount = 0;
  for (const s of scenes) {
    const replaced = issueIds.has(s.id) ? splitSceneForPacing(s, makeId) : null;
    if (replaced) {
      splitCount++;
      replaced.forEach((r) => changedIds.push(r.id));
      next.push(...replaced);
    } else next.push(s);
  }
  return { scenes: next, splitCount, changedIds };
}
