/**
 * Fingerprints and bookkeeping that let an interrupted MP4 export continue where it stopped
 * (Mac sleep, dropped connection, closed laptop) instead of re-rendering every scene.
 *
 * A scene segment is reused only when its fingerprint is identical, and the fingerprint covers
 * the scene itself, its neighbours (cross-fades draw both) and every global setting that changes
 * pixels or audio (resolution, fps, quality, subtitles, narrator, audio settings, voice lengths).
 */

/** Two independent 32-bit FNV-1a hashes joined, 16 hex characters. */
export function fnv1a(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0xdeadbeef;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

const IGNORED_SCENE_KEYS = new Set(['id', 'photoCandidates', 'audioStatus', 'audioError', 'transcriptChunks']);

function stableScene(scene: object): string {
  return JSON.stringify(scene, (key, value) => (IGNORED_SCENE_KEYS.has(key) ? undefined : value));
}

export interface RenderGlobals {
  width: number;
  height: number;
  fps: number;
  quality: string;
  subtitles: unknown;
  narrator: unknown;
  audioSettings: unknown;
  /** Voiceover length per scene id, so regenerated voices invalidate the audio-dependent scenes. */
  voiceDurations: number[];
  musicSeconds: number;
}

export function fingerprintGlobals(g: RenderGlobals): string {
  return fnv1a(
    JSON.stringify([
      g.width,
      g.height,
      g.fps,
      g.quality,
      g.subtitles,
      g.narrator,
      g.audioSettings,
      g.voiceDurations.map((d) => Math.round(d * 1000)),
      Math.round(g.musicSeconds * 1000),
    ]),
  );
}

export function computeSceneHashes(scenes: object[], globalsFingerprint: string): string[] {
  const serialized = scenes.map(stableScene);
  return serialized.map((cur, i) =>
    fnv1a(`${globalsFingerprint}|${i}|${serialized[i - 1] ?? ''}|${cur}|${serialized[i + 1] ?? ''}`),
  );
}

export interface ResumeRecord {
  jobId: string;
  /** Fingerprint of all scene hashes; a quick check that this is the same project state. */
  projectFingerprint: string;
  savedAt: number;
}

const STORAGE_KEY = 'framescript_render_resume_v1';
/** The server keeps an idle job for 90 minutes; stay safely inside that. */
export const RESUME_MAX_AGE_MS = 75 * 60 * 1000;

export function saveResumeRecord(record: ResumeRecord, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // storage may be unavailable; resume simply will not be offered
  }
}

export function loadResumeRecord(
  now = Date.now(),
  storage: Pick<Storage, 'getItem'> | undefined = safeStorage(),
): ResumeRecord | null {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ResumeRecord>;
    if (!parsed.jobId || !parsed.projectFingerprint || typeof parsed.savedAt !== 'number') return null;
    if (now - parsed.savedAt > RESUME_MAX_AGE_MS) return null;
    return parsed as ResumeRecord;
  } catch {
    return null;
  }
}

export function clearResumeRecord(storage: Pick<Storage, 'removeItem'> | undefined = safeStorage()): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
