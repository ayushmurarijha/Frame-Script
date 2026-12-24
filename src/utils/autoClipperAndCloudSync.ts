/**
 * Upgrade #10 (v41): Auto-Clipper for 5 Viral Shorts & Multi-Device Google Drive Project Sync
 * 1) Scores a long-form script/storyboard for the top 5 non-overlapping 20–60s
 *    high-retention Shorts/Reels clips based on hook strength, stat density, and pacing.
 * 2) Provides a deterministic multi-device Google Drive sync manifest & diff engine
 *    (upload / download / conflict / noop) to keep IndexedDB projects in sync across Macs.
 */
import type { SceneItem } from '../types/video';

export interface ViralShortCandidate {
  id: string;
  rank: number;
  label: string;
  sceneIds: string[];
  startSceneIndex: number;
  endSceneIndex: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  score: number; // 0..100
  hookLine: string;
  reasons: string[];
}

export interface AutoClipperOptions {
  maxClips?: number; // default 5
  minDurationSec?: number; // default 20
  maxDurationSec?: number; // default 60
}

const HOOK_POWER_WORDS = [
  'secret',
  'mistake',
  'billion',
  'crore',
  'crash',
  'ban',
  'free',
  'scam',
  'truth',
  'why',
  'how',
  'never',
  'shocking',
  'strategy',
  'profit',
  'loss',
];

function roundSec(v: number): number {
  return Number(Math.max(0, v).toFixed(2));
}

/**
 * Scores a single scene's hook potential (0..100) for opening a Short/Reel.
 */
export function scoreSceneHookPotential(
  scene: Pick<SceneItem, 'narration' | 'calloutStat' | 'duration' | 'colorTag' | 'visualType'>,
): { score: number; reasons: string[] } {
  const text = (scene.narration || '').trim();
  const lower = text.toLowerCase();
  let score = 30;
  const reasons: string[] = [];

  if (scene.colorTag === 'hook') {
    score += 22;
    reasons.push('Tagged as Hook');
  }
  if (scene.calloutStat && scene.calloutStat.trim()) {
    score += 18;
    reasons.push(`Has callout stat (${scene.calloutStat.trim()})`);
  }
  if (/[₹$€£]\s?\d|\d+%|\d+\s?(?:crore|lakh|million|billion|cr|m|b)\b/i.test(text)) {
    score += 15;
    reasons.push('Contains concrete numbers');
  }
  if (text.includes('?')) {
    score += 12;
    reasons.push('Opens with a curiosity question');
  }
  const matchedWords = HOOK_POWER_WORDS.filter((w) => lower.includes(w));
  if (matchedWords.length > 0) {
    score += Math.min(18, matchedWords.length * 6);
    reasons.push(`High-retention cue (${matchedWords.slice(0, 2).join(', ')})`);
  }
  if (scene.visualType === 'motion-story' || scene.visualType === 'stickman') {
    score += 6;
    reasons.push('Dynamic visual style');
  }

  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    reasons,
  };
}

/**
 * Extracts up to `maxClips` (default 5) non-overlapping viral Short candidates
 * from a long-form SceneItem[] timeline.
 */
export function extractViralShortsCandidates(
  scenes: SceneItem[],
  options: AutoClipperOptions = {},
): ViralShortCandidate[] {
  if (!scenes || scenes.length === 0) return [];
  const maxClips = Math.max(1, Math.min(10, Math.floor(options.maxClips ?? 5)));
  const minDur = Math.max(5, options.minDurationSec ?? 20);
  const maxDur = Math.max(minDur + 5, options.maxDurationSec ?? 60);

  // Precompute scene start/end times
  const starts: number[] = [];
  const durs: number[] = [];
  let cursor = 0;
  for (const sc of scenes) {
    const d = Math.max(0.5, Number(sc.duration || 4));
    starts.push(cursor);
    durs.push(d);
    cursor += d;
  }

  // Generate candidate windows starting at each scene
  const rawCandidates: Array<Omit<ViralShortCandidate, 'rank'>> = [];

  for (let i = 0; i < scenes.length; i++) {
    let winDur = 0;
    let endIdx = i;
    const ids: string[] = [];

    for (let j = i; j < scenes.length; j++) {
      if (winDur > 0 && winDur + durs[j] > maxDur) break;
      winDur += durs[j];
      endIdx = j;
      ids.push(scenes[j].id);
      if (winDur >= minDur && winDur >= 32) break; // ideal 32–55s Short sweet spot
    }

    if (winDur < minDur) continue;

    const hookEval = scoreSceneHookPotential(scenes[i]);
    const statCount = scenes
      .slice(i, endIdx + 1)
      .filter((s) => Boolean(s.calloutStat && s.calloutStat.trim())).length;
    const pacingBonus = winDur >= 28 && winDur <= 52 ? 10 : 4;
    const densityBonus = Math.min(12, statCount * 4);
    const totalScore = Math.max(0, Math.min(100, Math.round(hookEval.score * 0.8 + pacingBonus + densityBonus)));

    const firstNarration = (scenes[i].narration || scenes[i].photoCaption || `Clip ${i + 1}`).trim();
    rawCandidates.push({
      id: `short_${i}_${endIdx}`,
      label: `Short #${i + 1} (${Math.round(winDur)}s)`,
      sceneIds: ids,
      startSceneIndex: i,
      endSceneIndex: endIdx,
      startSec: roundSec(starts[i]),
      endSec: roundSec(starts[i] + winDur),
      durationSec: roundSec(winDur),
      score: totalScore,
      hookLine: firstNarration.slice(0, 90),
      reasons: hookEval.reasons.length > 0 ? hookEval.reasons : ['Solid pacing window'],
    });
  }

  // Sort by score descending, then pick non-overlapping windows greedily
  rawCandidates.sort((a, b) => b.score - a.score || a.startSceneIndex - b.startSceneIndex);

  const selected: ViralShortCandidate[] = [];
  for (const cand of rawCandidates) {
    if (selected.length >= maxClips) break;
    const overlaps = selected.some(
      (s) => cand.startSceneIndex <= s.endSceneIndex && cand.endSceneIndex >= s.startSceneIndex,
    );
    if (!overlaps) {
      selected.push({ ...cand, rank: selected.length + 1 });
    }
  }

  return selected;
}

// ==============================================================================
// Multi-Device Google Drive Project Sync Engine
// ==============================================================================

export interface DriveSyncProjectEntry {
  projectId: string;
  title: string;
  updatedAt: string; // ISO-8601
  contentHash: string;
  sceneCount: number;
  driveFileId?: string;
}

export interface DriveSyncManifest {
  version: 1;
  deviceId: string;
  generatedAt: string;
  projects: Record<string, DriveSyncProjectEntry>;
}

export type SyncActionType = 'upload' | 'download' | 'conflict' | 'noop';

export interface SyncDiffItem {
  projectId: string;
  title: string;
  action: SyncActionType;
  reason: string;
  local?: DriveSyncProjectEntry;
  remote?: DriveSyncProjectEntry;
}

export function computeSyncContentHash(input: { title: string; script: string; sceneCount: number }): string {
  const payload = `${input.title || ''}|${input.sceneCount}|${input.script || ''}`;
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `sync_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export function buildDriveSyncManifest(
  entries: DriveSyncProjectEntry[],
  deviceId: string,
): DriveSyncManifest {
  const projects: Record<string, DriveSyncProjectEntry> = {};
  for (const e of entries) {
    if (!e.projectId) continue;
    projects[e.projectId] = { ...e };
  }
  return {
    version: 1,
    deviceId: deviceId || 'mac-studio-local',
    generatedAt: new Date().toISOString(),
    projects,
  };
}

/**
 * Compares local and remote Google Drive manifests to plan uploads, downloads, or conflicts.
 * If both sides changed with different hashes within `conflictWindowMs` (default 60s),
 * flags a `conflict` instead of silently overwriting.
 */
export function computeDriveSyncDiff(
  local: DriveSyncManifest,
  remote: DriveSyncManifest | null,
  conflictWindowMs = 60_000,
): SyncDiffItem[] {
  const remoteMap = remote?.projects || {};
  const allIds = Array.from(new Set([...Object.keys(local.projects), ...Object.keys(remoteMap)])).sort();
  const diffs: SyncDiffItem[] = [];

  for (const id of allIds) {
    const loc = local.projects[id];
    const rem = remoteMap[id];

    if (loc && !rem) {
      diffs.push({ projectId: id, title: loc.title, action: 'upload', reason: 'New local project', local: loc });
      continue;
    }
    if (!loc && rem) {
      diffs.push({ projectId: id, title: rem.title, action: 'download', reason: 'New remote project', remote: rem });
      continue;
    }
    if (loc && rem) {
      if (loc.contentHash === rem.contentHash) {
        diffs.push({ projectId: id, title: loc.title, action: 'noop', reason: 'In sync', local: loc, remote: rem });
        continue;
      }
      const locTs = Date.parse(loc.updatedAt) || 0;
      const remTs = Date.parse(rem.updatedAt) || 0;
      if (Math.abs(locTs - remTs) <= conflictWindowMs) {
        diffs.push({
          projectId: id,
          title: loc.title,
          action: 'conflict',
          reason: 'Modified on both devices within conflict window',
          local: loc,
          remote: rem,
        });
      } else if (locTs > remTs) {
        diffs.push({ projectId: id, title: loc.title, action: 'upload', reason: 'Local is newer', local: loc, remote: rem });
      } else {
        diffs.push({ projectId: id, title: rem.title, action: 'download', reason: 'Remote is newer', local: loc, remote: rem });
      }
    }
  }

  return diffs;
}
