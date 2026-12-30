export interface AutoSaveSnapshot<T = Record<string, unknown>> {
  id: string;
  savedAtMs: number;
  savedAtIso: string;
  label: string;
  payload: T;
}

export interface ChannelBrandKit {
  id: string;
  channelName: string;
  watermarkHandle: string;
  logoPath: string;
  accentHex: string;
  fontFamily: string;
  defaultDisclaimer: string;
}

export interface FsprojArchive<T = Record<string, unknown>> {
  magic: 'FSPROJ';
  schemaVersion: 1;
  projectName: string;
  exportedAtIso: string;
  checksum: string;
  payload: T;
}

export interface CrashRecoveryPrompt {
  shouldPrompt: boolean;
  recoveryAgeSec: number;
  bannerTitle: string;
  bannerDetail: string;
}

export interface PublishFolderManifest {
  folderName: string;
  files: Array<{ fileName: string; kind: 'video' | 'thumbnail' | 'subtitles' | 'description' | 'comment'; required: boolean }>;
}

export interface YouTubeDraftUploadPayload {
  snippet: {
    title: string;
    description: string;
    tags: string[];
    categoryId: string;
    defaultLanguage: string;
  };
  status: {
    privacyStatus: 'private' | 'unlisted';
    selfDeclaredMadeForKids: false;
  };
}

function fnv1aHex(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// 96. 5-Minute Auto-Save Snapshots
export function pushAutoSaveSnapshot<T>(
  snapshots: AutoSaveSnapshot<T>[],
  payload: T,
  options?: { nowMs?: number; minIntervalMs?: number; maxSnapshots?: number; force?: boolean; label?: string },
): { snapshots: AutoSaveSnapshot<T>[]; saved: boolean } {
  const nowMs = options?.nowMs ?? Date.now();
  const minIntervalMs = options?.minIntervalMs ?? 5 * 60_000;
  const maxSnapshots = Math.max(1, options?.maxSnapshots ?? 10);
  const latest = snapshots[0];

  if (!options?.force && latest && nowMs - latest.savedAtMs < minIntervalMs) {
    return { snapshots, saved: false };
  }

  const next: AutoSaveSnapshot<T> = {
    id: `snap_${nowMs}`,
    savedAtMs: nowMs,
    savedAtIso: new Date(nowMs).toISOString(),
    label: options?.label || 'Auto-Save Snapshot',
    payload,
  };
  return {
    snapshots: [next, ...snapshots].slice(0, maxSnapshots),
    saved: true,
  };
}

export function restoreAutoSaveSnapshot<T>(
  snapshots: AutoSaveSnapshot<T>[],
  snapshotId: string,
): T | null {
  const found = snapshots.find((s) => s.id === snapshotId);
  return found ? found.payload : null;
}

// 97. Channel Brand Kit Manager
export function createChannelBrandKit(input: Partial<ChannelBrandKit> & { channelName: string }): ChannelBrandKit {
  const name = input.channelName.trim() || 'My Documentary Channel';
  return {
    id: input.id || `brand_${fnv1aHex(name)}`,
    channelName: name,
    watermarkHandle: (input.watermarkHandle || `@${name.toLowerCase().replace(/[^a-z0-9]+/g, '')}`).trim(),
    logoPath: (input.logoPath || '/assets/entities/channel_logo.png').trim(),
    accentHex: (input.accentHex || '#F59E0B').trim(),
    fontFamily: (input.fontFamily || 'Inter').trim(),
    defaultDisclaimer: (
      input.defaultDisclaimer ||
      'Disclaimer: Educational and informational purposes only; not financial advice.'
    ).trim(),
  };
}

export function applyBrandKitToProject<T extends Record<string, unknown>>(
  project: T,
  kit: ChannelBrandKit,
): T & { brandKitId: string; watermarkHandle: string; accentHex: string; fontFamily: string } {
  return {
    ...project,
    brandKitId: kit.id,
    watermarkHandle: kit.watermarkHandle,
    accentHex: kit.accentHex,
    fontFamily: kit.fontFamily,
  };
}

// 98. Portable .fsproj Export / Import
export function serializeFsprojArchive<T>(projectName: string, payload: T): string {
  const payloadJson = JSON.stringify(payload);
  const archive: FsprojArchive<T> = {
    magic: 'FSPROJ',
    schemaVersion: 1,
    projectName: (projectName || 'Untitled Project').trim(),
    exportedAtIso: new Date().toISOString(),
    checksum: fnv1aHex(payloadJson),
    payload,
  };
  return JSON.stringify(archive, null, 2);
}

export function parseFsprojArchive<T>(rawJson: string): { ok: true; archive: FsprojArchive<T> } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson) as Partial<FsprojArchive<T>>;
    if (parsed.magic !== 'FSPROJ' || parsed.schemaVersion !== 1 || !parsed.checksum || parsed.payload === undefined) {
      return { ok: false, error: 'Invalid .fsproj archive header or schema version.' };
    }
    const expected = fnv1aHex(JSON.stringify(parsed.payload));
    if (expected !== parsed.checksum) {
      return { ok: false, error: 'Archive checksum mismatch — file may be corrupted.' };
    }
    return { ok: true, archive: parsed as FsprojArchive<T> };
  } catch {
    return { ok: false, error: 'Malformed JSON in .fsproj file.' };
  }
}

// 99. Crash-Recovery Restore Prompt
export function evaluateCrashRecoveryPrompt(input: {
  uncleanShutdown: boolean;
  lastCleanSaveAtMs: number;
  recoverySavedAtMs: number | null;
  nowMs?: number;
}): CrashRecoveryPrompt {
  const nowMs = input.nowMs ?? Date.now();
  if (!input.uncleanShutdown || !input.recoverySavedAtMs || input.recoverySavedAtMs <= input.lastCleanSaveAtMs) {
    return {
      shouldPrompt: false,
      recoveryAgeSec: 0,
      bannerTitle: '',
      bannerDetail: '',
    };
  }
  const recoveryAgeSec = Math.max(0, Math.round((nowMs - input.recoverySavedAtMs) / 1000));
  return {
    shouldPrompt: true,
    recoveryAgeSec,
    bannerTitle: 'Unsaved Session Recovered',
    bannerDetail: `Found an auto-saved recovery snapshot from ${recoveryAgeSec}s ago. Restore or discard?`,
  };
}

// 100. All-in-One YouTube Publish Folder + Direct Draft Upload Payload
export function buildYouTubePublishFolderManifest(projectSlug: string): PublishFolderManifest {
  const cleanSlug =
    (projectSlug || 'youtube-episode')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'youtube-episode';

  return {
    folderName: `${cleanSlug}_publish_pack`,
    files: [
      { fileName: `${cleanSlug}.mp4`, kind: 'video', required: true },
      { fileName: `${cleanSlug}_thumbnail_1280x720.jpg`, kind: 'thumbnail', required: true },
      { fileName: `${cleanSlug}.srt`, kind: 'subtitles', required: true },
      { fileName: 'description_and_chapters.txt', kind: 'description', required: true },
      { fileName: 'pinned_comment.txt', kind: 'comment', required: false },
    ],
  };
}

export function buildYouTubeDraftUploadPayload(input: {
  title: string;
  description: string;
  tags?: string[];
  privacyStatus?: 'private' | 'unlisted';
  defaultLanguage?: string;
}): YouTubeDraftUploadPayload {
  const cleanTitle = (input.title || 'Untitled Episode').trim().slice(0, 100);
  const cleanDesc = (input.description || '').trim().slice(0, 5000);
  const tags: string[] = [];
  let tagChars = 0;
  for (const raw of input.tags || []) {
    const t = raw.trim();
    if (!t || tagChars + t.length > 480) continue;
    tags.push(t);
    tagChars += t.length + 1;
  }

  return {
    snippet: {
      title: cleanTitle,
      description: cleanDesc,
      tags,
      categoryId: '27', // Education
      defaultLanguage: input.defaultLanguage || 'hi',
    },
    status: {
      privacyStatus: input.privacyStatus === 'unlisted' ? 'unlisted' : 'private',
      selfDeclaredMadeForKids: false,
    },
  };
}
