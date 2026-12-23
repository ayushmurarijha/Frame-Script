import type { SceneItem } from '../types/video';
import { splitSentences } from './sentences.ts';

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
  const sentences = splitSentences(clean);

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

/**
 * Splits text into `pieces` roughly equal parts, preferring clause punctuation near each
 * ideal cut and never leaving a part shorter than 4 words. Used when a scene is too long
 * only because of its voice duration, even though it is a single short sentence.
 */
export function splitNarrationBalanced(text: string, pieces: number): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  const n = Math.min(pieces, Math.floor(words.length / 4));
  if (n < 2) return [words.join(' ')].filter(Boolean);
  const size = words.length / n;
  const cuts: number[] = [];
  for (let k = 1; k < n; k++) {
    const ideal = Math.round(size * k);
    let best = ideal;
    let bestDist = Infinity;
    const lo = Math.max((cuts[cuts.length - 1] ?? 0) + 4, Math.round(ideal - size * 0.35));
    const hi = Math.min(words.length - 4 * (n - k), Math.round(ideal + size * 0.35));
    for (let i = lo; i <= hi; i++) {
      const clausEnd = /[,;:—–.!?।]$/.test(words[i - 1] ?? '');
      const dist = Math.abs(i - ideal) + (clausEnd ? -2 : 0);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    cuts.push(Math.min(Math.max(best, (cuts[cuts.length - 1] ?? 0) + 4), words.length - 4 * (n - k)));
  }
  const out: string[] = [];
  let prev = 0;
  for (const c of [...cuts, words.length]) {
    out.push(words.slice(prev, c).join(' '));
    prev = c;
  }
  return out.filter(Boolean);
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
  /** When sentence splitting finds nothing, cut into this many balanced pieces. */
  forcePieces = 2,
): SceneItem[] | null {
  let parts = splitNarrationAtSentences(scene.narration, maxWords);
  if (parts.length < 2) parts = splitNarrationBalanced(scene.narration, forcePieces);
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
  const issues = new Map(checkPacing(scenes).map((i) => [i.sceneId, i]));
  const next: SceneItem[] = [];
  const changedIds: string[] = [];
  let splitCount = 0;
  for (const s of scenes) {
    const issue = issues.get(s.id);
    const replaced = issue
      ? splitSceneForPacing(s, makeId, 26, Math.max(2, Math.ceil(issue.seconds / issue.limit)))
      : null;
    if (replaced) {
      splitCount++;
      replaced.forEach((r) => changedIds.push(r.id));
      next.push(...replaced);
    } else next.push(s);
  }
  return { scenes: next, splitCount, changedIds };
}
