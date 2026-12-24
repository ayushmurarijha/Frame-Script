import type { SceneItem } from '../types/video';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * 41. Timeline Zoom Slider (50%..300%)
 */
export function computeZoomedCardWidthPx(zoomPercent: number, baseWidthPx = 196): number {
  const z = clamp(zoomPercent || 100, 50, 300);
  return Math.round((baseWidthPx * z) / 100);
}

/**
 * 42. Scene Color Labels / Tags
 */
export type SceneColorTag = 'hook' | 'data' | 'story' | 'quote' | 'cta' | 'none';

export const SCENE_COLOR_TAG_META: Record<
  SceneColorTag,
  { label: string; borderClass: string; badgeClass: string }
> = {
  none: { label: 'No Tag', borderClass: 'border-white/[0.08]', badgeClass: 'bg-white/[0.06] text-[#9CA3AF]' },
  hook: { label: 'Hook', borderClass: 'border-rose-500/60', badgeClass: 'bg-rose-500/20 text-rose-200' },
  data: { label: 'Data', borderClass: 'border-sky-500/60', badgeClass: 'bg-sky-500/20 text-sky-200' },
  story: { label: 'Story', borderClass: 'border-amber-500/60', badgeClass: 'bg-amber-500/20 text-amber-200' },
  quote: { label: 'Quote', borderClass: 'border-violet-500/60', badgeClass: 'bg-violet-500/20 text-violet-200' },
  cta: { label: 'CTA', borderClass: 'border-emerald-500/60', badgeClass: 'bg-emerald-500/20 text-emerald-200' },
};

/**
 * 43. Ripple Delete Mode Toggle
 * If ripple=true, removes the scene cleanly; if ripple=false, replaces it with an intentional blank music beat.
 */
export function deleteSceneWithRippleMode(
  scenes: SceneItem[],
  sceneId: string,
  rippleDelete: boolean,
  makeId: () => string,
): SceneItem[] {
  const target = scenes.find((s) => s.id === sceneId);
  if (!target || target.locked) return scenes;
  if (rippleDelete) {
    return scenes.filter((s) => s.id !== sceneId);
  }
  const gapScene: SceneItem = {
    ...target,
    id: makeId(),
    narration: '',
    subtitleText: '',
    photoCaption: 'Music Beat / Pause',
    calloutStat: undefined,
    audioBase64: undefined,
    audioStatus: 'idle',
    wordTimings: [],
    duration: Math.max(1.5, Math.min(4, target.duration || 2)),
  };
  return scenes.map((s) => (s.id === sceneId ? gapScene : s));
}

/**
 * 44. Keyboard Shortcut Cheat-Sheet Modal (?)
 */
export const KEYBOARD_SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: 'Space', action: 'Play / Pause preview' },
  { keys: 'J / K / L', action: 'Rewind / Pause / Forward' },
  { keys: '[ / ]', action: 'Previous / Next scene' },
  { keys: 'W', action: 'Jump to next warned scene' },
  { keys: 'Cmd/Ctrl + Z', action: 'Undo last edit' },
  { keys: 'Cmd/Ctrl + Shift + Z', action: 'Redo edit' },
  { keys: '?', action: 'Toggle Keyboard Shortcut Cheat-Sheet' },
];

/**
 * 45. Locked Scene Protection
 */
export function filterUnlockedSceneIds(scenes: SceneItem[], candidateIds: Set<string>): Set<string> {
  const lockedIds = new Set(scenes.filter((s) => s.locked).map((s) => s.id));
  const out = new Set<string>();
  candidateIds.forEach((id) => {
    if (!lockedIds.has(id)) out.add(id);
  });
  return out;
}

/**
 * 46. Duplicate Scene Helper (preserves styling, clears lock)
 */
export function cloneStyledScene(scene: SceneItem, newId: string): SceneItem {
  return {
    ...scene,
    id: newId,
    locked: false,
    stickman: { ...scene.stickman },
    storyMotion: scene.storyMotion ? { ...scene.storyMotion, beats: [...(scene.storyMotion.beats || [])] } : undefined,
    photoCandidates: [...(scene.photoCandidates || [])],
  };
}

/**
 * 48. Autosave History Snapshots (last 10 checkpoints in localStorage)
 */
export const AUTOSAVE_HISTORY_KEY = 'framescript_autosave_history_v1';

export interface AutosaveSnapshot {
  id: string;
  savedAt: string;
  title: string;
  sceneCount: number;
  script: string;
  scenes: SceneItem[];
}

export function loadAutosaveSnapshots(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): AutosaveSnapshot[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(AUTOSAVE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AutosaveSnapshot[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function pushAutosaveSnapshot(
  snapshot: Omit<AutosaveSnapshot, 'id' | 'savedAt'>,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): AutosaveSnapshot[] {
  const existing = loadAutosaveSnapshots(storage);
  const entry: AutosaveSnapshot = {
    ...snapshot,
    id: `snap_${Date.now()}`,
    savedAt: new Date().toISOString(),
  };
  const next = [entry, ...existing].slice(0, 10);
  try {
    storage?.setItem(AUTOSAVE_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // quota full — trim to 3
    try {
      storage?.setItem(AUTOSAVE_HISTORY_KEY, JSON.stringify(next.slice(0, 3)));
    } catch {
      // ignore
    }
  }
  return next;
}

/**
 * 49. Drag-and-Drop Audio File detector
 */
export function isDroppedAudioFile(file: Pick<File, 'type' | 'name'>): boolean {
  if ((file.type || '').startsWith('audio/')) return true;
  return /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(file.name || '');
}

/**
 * 50. Custom Workspace Theme Accent Picker
 */
export type WorkspaceAccentId = 'orange' | 'blue' | 'emerald' | 'violet';

export const WORKSPACE_ACCENT_THEMES: Record<
  WorkspaceAccentId,
  { label: string; hex: string; ringClass: string }
> = {
  orange: { label: 'Studio Orange', hex: '#E85D2A', ringClass: 'ring-[#E85D2A]' },
  blue: { label: 'Electric Blue', hex: '#3B82F6', ringClass: 'ring-blue-500' },
  emerald: { label: 'Emerald', hex: '#10B981', ringClass: 'ring-emerald-500' },
  violet: { label: 'Violet', hex: '#8B5CF6', ringClass: 'ring-violet-500' },
};

export const WORKSPACE_ACCENT_STORAGE_KEY = 'framescript_accent_theme_v1';
