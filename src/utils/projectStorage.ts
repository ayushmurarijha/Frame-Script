import type { SceneItem } from '../types/video';

/**
 * Storyboard persistence. Before this, only form preferences survived a page
 * refresh: the generated storyboard (and all manual scene edits) was lost.
 *
 * Voiceover audio (base64 WAV) is deliberately not stored: it is large and can
 * be re-generated. Scenes that had audio come back as "idle" so the UI offers
 * to generate it again, while their durations are kept.
 */

export const SCENES_STORAGE_KEY = 'framescript_studio_scenes_v1';
export const PROJECT_FILE_VERSION = 2;
const MAX_STORED_CHARS = 3_500_000;
/** Data-URL images above this size are dropped from autosave to protect the quota. */
const MAX_INLINE_IMAGE_CHARS = 250_000;

export interface ProjectFile {
  app: 'framescript-studio';
  version: number;
  savedAt: string;
  title: string;
  script: string;
  scenes: SceneItem[];
}

/** Strips heavy, re-creatable data from scenes so they fit in browser storage. */
export function slimScenes(scenes: SceneItem[]): SceneItem[] {
  return scenes.map((scene) => {
    const hadAudio = Boolean(scene.audioBase64);
    const selected = scene.selectedPhotoUrl || '';
    return {
      ...scene,
      audioBase64: undefined,
      audioStatus: hadAudio || scene.audioStatus === 'generating' ? 'idle' : scene.audioStatus,
      audioError: undefined,
      selectedPhotoUrl:
        selected.startsWith('data:') && selected.length > MAX_INLINE_IMAGE_CHARS ? '' : selected,
      photoCandidates: (scene.photoCandidates ?? []).filter(
        (c) => !(c.url || '').startsWith('data:') || c.url.length <= MAX_INLINE_IMAGE_CHARS,
      ),
    };
  });
}

function isSceneLike(value: unknown): value is SceneItem {
  if (!value || typeof value !== 'object') return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    typeof s.narration === 'string' &&
    typeof s.visualType === 'string' &&
    typeof s.duration === 'number' &&
    Number.isFinite(s.duration) &&
    typeof s.stickman === 'object' &&
    s.stickman !== null
  );
}

/** Keeps valid scenes only and makes sure transient state never comes back "stuck". */
export function sanitizeScenes(value: unknown): SceneItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isSceneLike).map((scene) => ({
    ...scene,
    photoCandidates: Array.isArray(scene.photoCandidates) ? scene.photoCandidates : [],
    selectedPhotoUrl: typeof scene.selectedPhotoUrl === 'string' ? scene.selectedPhotoUrl : '',
    photoCaption: typeof scene.photoCaption === 'string' ? scene.photoCaption : '',
    celebrityName: typeof scene.celebrityName === 'string' ? scene.celebrityName : '',
    audioStatus: scene.audioBase64 && scene.audioStatus === 'ready' ? 'ready' : 'idle',
    audioError: undefined,
  }));
}

export function loadStoredScenes(storage: Pick<Storage, 'getItem'> = localStorage): SceneItem[] {
  try {
    const raw = storage.getItem(SCENES_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeScenes(JSON.parse(raw));
  } catch {
    return [];
  }
}

/** Returns false when nothing was written (too large or storage unavailable). */
export function saveStoredScenes(
  scenes: SceneItem[],
  storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage,
): boolean {
  try {
    if (scenes.length === 0) {
      storage.removeItem(SCENES_STORAGE_KEY);
      return true;
    }
    const json = JSON.stringify(slimScenes(scenes));
    if (json.length > MAX_STORED_CHARS) return false;
    storage.setItem(SCENES_STORAGE_KEY, json);
    return true;
  } catch {
    return false;
  }
}

export function buildProjectFile(params: {
  title: string;
  script: string;
  scenes: SceneItem[];
}): ProjectFile {
  return {
    app: 'framescript-studio',
    version: PROJECT_FILE_VERSION,
    savedAt: new Date().toISOString(),
    title: params.title,
    script: params.script,
    scenes: slimScenes(params.scenes),
  };
}

/** Parses and validates a project file; throws a user-readable Error when invalid. */
export function parseProjectFile(text: string): ProjectFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  const obj = data as Partial<ProjectFile> | null;
  if (!obj || obj.app !== 'framescript-studio') {
    throw new Error('This is not a FrameScript Studio project file.');
  }
  if (typeof obj.version !== 'number' || obj.version > PROJECT_FILE_VERSION) {
    throw new Error('This project was saved by a newer version of FrameScript Studio.');
  }
  // Versioned Project Schema Migration (v1 -> v2): backfill speechRate & warnings defaults
  const migratedScenes = sanitizeScenes(obj.scenes).map((sc) => ({
    ...sc,
    speechRate: typeof sc.speechRate === 'number' ? sc.speechRate : 1.0,
    warnings: Array.isArray(sc.warnings) ? sc.warnings : undefined,
  }));

  return {
    app: 'framescript-studio',
    version: PROJECT_FILE_VERSION,
    savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : '',
    title: typeof obj.title === 'string' ? obj.title : 'Untitled project',
    script: typeof obj.script === 'string' ? obj.script : '',
    scenes: migratedScenes,
  };
}

export function projectFileName(title: string): string {
  const base = title
    .replace(/[^\p{L}\p{N} ._-]+/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return `${base || 'framescript-project'}.framescript.json`;
}
