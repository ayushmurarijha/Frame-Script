import type { CameraMotion, SceneItem, SceneTransition, VisualType } from '../types/video';
import { splitSentences } from './sentences.ts';
import { slimScenes } from './projectStorage.ts';

export interface SavedProjectSummary {
  id: string;
  title: string;
  script: string;
  sceneCount: number;
  updatedAt: string;
  scenes: SceneItem[];
}

export const RECENT_PROJECTS_STORAGE_KEY = 'framescript_recent_projects_v1';

/**
 * 1. Manual "Split Scene": splits a scene at an explicit cursor index (if valid)
 * or at the midpoint sentence/word boundary.
 */
export function splitSceneManually(
  scenes: SceneItem[],
  sceneId: string,
  makeId: () => string,
  cursorIndex?: number,
): { scenes: SceneItem[]; newSceneId: string | null } {
  const idx = scenes.findIndex((s) => s.id === sceneId);
  if (idx === -1) return { scenes, newSceneId: null };
  const target = scenes[idx];
  const text = (target.narration || '').trim();
  if (text.length < 6) return { scenes, newSceneId: null };

  let partA = '';
  let partB = '';

  if (typeof cursorIndex === 'number' && cursorIndex > 2 && cursorIndex < text.length - 2) {
    partA = text.slice(0, cursorIndex).trim();
    partB = text.slice(cursorIndex).trim();
  }

  if (!partA || !partB) {
    const sentences = splitSentences(text);
    if (sentences.length >= 2) {
      const mid = Math.ceil(sentences.length / 2);
      partA = sentences.slice(0, mid).join(' ').trim();
      partB = sentences.slice(mid).join(' ').trim();
    } else {
      const words = text.split(/\s+/).filter(Boolean);
      if (words.length < 2) return { scenes, newSceneId: null };
      const mid = Math.ceil(words.length / 2);
      partA = words.slice(0, mid).join(' ').trim();
      partB = words.slice(mid).join(' ').trim();
    }
  }

  if (!partA || !partB) return { scenes, newSceneId: null };

  const totalChars = Math.max(1, partA.length + partB.length);
  const dur = Math.max(2.0, target.duration || 4);
  const durA = Number(Math.max(1.2, (dur * partA.length) / totalChars).toFixed(1));
  const durB = Number(Math.max(1.2, dur - durA).toFixed(1));
  const newId = makeId();

  const firstScene: SceneItem = {
    ...target,
    narration: partA,
    subtitleText: partA,
    duration: durA,
    audioBase64: undefined,
    audioStatus: 'idle',
    wordTimings: undefined,
  };

  const secondScene: SceneItem = {
    ...target,
    id: newId,
    narration: partB,
    subtitleText: partB,
    duration: durB,
    calloutStat: '',
    audioBase64: undefined,
    audioStatus: 'idle',
    wordTimings: undefined,
  };

  const next = [...scenes.slice(0, idx), firstScene, secondScene, ...scenes.slice(idx + 1)];
  return { scenes: next, newSceneId: newId };
}

/**
 * 2. Manual "Merge with Next": combines a scene with the immediately following scene.
 */
export function mergeSceneWithNext(scenes: SceneItem[], sceneId: string): SceneItem[] {
  const idx = scenes.findIndex((s) => s.id === sceneId);
  if (idx === -1 || idx >= scenes.length - 1) return scenes;
  const a = scenes[idx];
  const b = scenes[idx + 1];
  const mergedText = `${(a.narration || '').trim()} ${(b.narration || '').trim()}`.trim();
  const merged: SceneItem = {
    ...a,
    narration: mergedText,
    subtitleText: mergedText,
    duration: Number(((a.duration || 3) + (b.duration || 3)).toFixed(1)),
    audioBase64: undefined,
    audioStatus: 'idle',
    wordTimings: undefined,
  };
  return [...scenes.slice(0, idx), merged, ...scenes.slice(idx + 2)];
}

/**
 * 4. Drag-and-Drop Scene Reordering: moves a scene from `fromId` to `toId`'s position.
 */
export function reorderScenesById(
  scenes: SceneItem[],
  fromId: string,
  toId: string,
): SceneItem[] {
  if (fromId === toId) return scenes;
  const fromIdx = scenes.findIndex((s) => s.id === fromId);
  const toIdx = scenes.findIndex((s) => s.id === toId);
  if (fromIdx === -1 || toIdx === -1) return scenes;
  const next = [...scenes];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

/**
 * 5. Chapter Dividers: groups scenes into logical chapters (~6-8 scenes per chapter).
 */
export function computeTimelineChapters(
  scenes: SceneItem[],
  scenesPerChapter = 6,
): Array<{ chapterIndex: number; label: string; startIdx: number; endIdx: number }> {
  if (scenes.length === 0) return [];
  const step = Math.max(3, scenesPerChapter);
  const chapters: Array<{ chapterIndex: number; label: string; startIdx: number; endIdx: number }> = [];
  for (let start = 0; start < scenes.length; start += step) {
    const end = Math.min(scenes.length - 1, start + step - 1);
    const chIdx = chapters.length;
    const firstCaption = (scenes[start].photoCaption || scenes[start].storyMotion?.headline || '').trim();
    const label =
      chIdx === 0
        ? 'Act 1 · Hook'
        : firstCaption
          ? `Act ${chIdx + 1} · ${firstCaption.slice(0, 18)}`
          : `Act ${chIdx + 1}`;
    chapters.push({ chapterIndex: chIdx, label, startIdx: start, endIdx: end });
  }
  return chapters;
}

/**
 * 6. Multi-Select Bulk Actions: applies visualType, cameraMotion, or transition to all selected IDs.
 */
export function applyBulkSceneUpdate(
  scenes: SceneItem[],
  selectedIds: Set<string>,
  patch: {
    visualType?: VisualType;
    cameraMotion?: CameraMotion;
    transition?: SceneTransition;
  },
): SceneItem[] {
  if (selectedIds.size === 0) return scenes;
  return scenes.map((sc) => (selectedIds.has(sc.id) ? { ...sc, ...patch } : sc));
}

/**
 * 7. Search & Replace Across Scenes: replaces matching text across all narrations and subtitles.
 */
export function searchAndReplaceScenes(
  scenes: SceneItem[],
  findText: string,
  replaceText: string,
  caseSensitive = false,
): { scenes: SceneItem[]; matchCount: number; updatedSceneCount: number } {
  const query = findText.trim();
  if (!query) return { scenes, matchCount: 0, updatedSceneCount: 0 };
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped, caseSensitive ? 'g' : 'gi');

  let matchCount = 0;
  let updatedSceneCount = 0;

  const next = scenes.map((sc) => {
    const origNarr = sc.narration || '';
    const origSub = sc.subtitleText || origNarr;
    const narrMatches = origNarr.match(re)?.length || 0;
    const subMatches = origSub !== origNarr ? origSub.match(re)?.length || 0 : 0;
    if (narrMatches === 0 && subMatches === 0) return sc;

    matchCount += narrMatches + subMatches;
    updatedSceneCount++;
    const nextNarr = origNarr.replace(re, replaceText);
    const nextSub = origSub.replace(re, replaceText);
    return {
      ...sc,
      narration: nextNarr,
      subtitleText: nextSub,
      audioBase64: undefined,
      audioStatus: 'idle' as const,
    };
  });

  return { scenes: next, matchCount, updatedSceneCount };
}

/**
 * 10. Project Dashboard / Recent Projects List (localStorage CRUD)
 */
export function loadRecentProjects(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): SavedProjectSummary[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedProjectSummary[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProjectToDashboard(
  project: { id?: string; title: string; script: string; scenes: SceneItem[] },
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): SavedProjectSummary[] {
  const existing = loadRecentProjects(storage);
  const id = project.id || `proj_${Date.now().toString(36)}`;
  const entry: SavedProjectSummary = {
    id,
    title: project.title.trim() || 'Untitled Video',
    script: project.script,
    sceneCount: project.scenes.length,
    updatedAt: new Date().toISOString(),
    scenes: slimScenes(project.scenes),
  };
  const next = [entry, ...existing.filter((p) => p.id !== id && p.title !== entry.title)].slice(0, 12);
  try {
    storage?.setItem(RECENT_PROJECTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function deleteProjectFromDashboard(
  projectId: string,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): SavedProjectSummary[] {
  const next = loadRecentProjects(storage).filter((p) => p.id !== projectId);
  try {
    storage?.setItem(RECENT_PROJECTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
