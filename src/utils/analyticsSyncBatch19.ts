export interface AbTestLogEntry {
  id: string;
  variantLabel: string;
  title: string;
  impressions: number;
  ctrPct: number;
  avdSec: number;
  notes?: string;
  loggedAtIso: string;
}

export interface AbTestLiftResult {
  ctrDeltaPct: number;
  avdDeltaSec: number;
  verdict: 'winner' | 'loser' | 'inconclusive';
}

export interface DropOffSceneLike {
  id: string;
  duration?: number;
}

export interface MappedDropOffMarker {
  rawTimestamp: string;
  timestampSec: number;
  sceneIndex: number;
  sceneId: string;
  offsetInSceneSec: number;
}

export interface HinglishBusinessDocPreset {
  id: 'hinglish-business-documentary';
  label: string;
  aspectRatio: '16:9';
  resolution: '1080p';
  fps: 24;
  scene1RealPhotoLock: boolean;
  zeroGreetingStripper: boolean;
  maxTitleChars: number;
  voicePresetId: string;
  preExportQaGate: boolean;
}

export interface DesktopDriveStatusInput {
  isElectron: boolean;
  hasPreloadBridge: boolean;
  hasClientId: boolean;
  lastTestUploadOk?: boolean | null;
}

export interface DesktopDriveStatusBadge {
  connected: boolean;
  status: 'ready' | 'missing-preload' | 'missing-client-id' | 'test-failed';
  badgeText: string;
  canTestUpload: boolean;
}

export interface SyncProjectRecord {
  projectId: string;
  contentHash: string;
  updatedAtMs: number;
  deviceName: string;
}

export interface DeviceSyncAction {
  projectId: string;
  action: 'upload' | 'download' | 'in-sync' | 'conflict';
  reason: string;
}

// 91. 48-72h A/B Test Tracker Inside Project
export function recordAbTestEntry(
  history: AbTestLogEntry[],
  entry: Omit<AbTestLogEntry, 'loggedAtIso'>,
): AbTestLogEntry[] {
  const next: AbTestLogEntry = { ...entry, loggedAtIso: new Date().toISOString() };
  return [...history.filter((h) => h.id !== entry.id), next];
}

export function evaluateAbTestLift(
  baseline: Pick<AbTestLogEntry, 'ctrPct' | 'avdSec'>,
  challenger: Pick<AbTestLogEntry, 'ctrPct' | 'avdSec'>,
): AbTestLiftResult {
  const ctrDeltaPct = Number((challenger.ctrPct - baseline.ctrPct).toFixed(2));
  const avdDeltaSec = Number((challenger.avdSec - baseline.avdSec).toFixed(1));
  let verdict: AbTestLiftResult['verdict'] = 'inconclusive';
  if (ctrDeltaPct >= 0.4 && avdDeltaSec >= -5) {
    verdict = 'winner';
  } else if (ctrDeltaPct <= -0.4 || avdDeltaSec <= -15) {
    verdict = 'loser';
  }
  return { ctrDeltaPct, avdDeltaSec, verdict };
}

// 92. Retention Drop-Off Marker Import
export function parseDropOffTimestampSec(raw: string): number | null {
  const cleaned = (raw || '').trim();
  if (!cleaned) return null;
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    return Math.max(0, Number(cleaned));
  }
  const parts = cleaned.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

export function mapDropOffMarkersToScenes(
  timestamps: string[],
  scenes: DropOffSceneLike[],
): MappedDropOffMarker[] {
  if (!scenes.length) return [];
  const ranges: Array<{ id: string; start: number; end: number; idx: number }> = [];
  let cursor = 0;
  scenes.forEach((sc, idx) => {
    const dur = Math.max(0.5, Number(sc.duration || 4));
    ranges.push({ id: sc.id, start: cursor, end: cursor + dur, idx });
    cursor += dur;
  });

  const mapped: MappedDropOffMarker[] = [];
  for (const raw of timestamps || []) {
    const sec = parseDropOffTimestampSec(raw);
    if (sec === null) continue;
    const match = ranges.find((r) => sec >= r.start && sec < r.end) || ranges[ranges.length - 1];
    mapped.push({
      rawTimestamp: raw.trim(),
      timestampSec: sec,
      sceneIndex: match.idx,
      sceneId: match.id,
      offsetInSceneSec: Number(Math.max(0, sec - match.start).toFixed(1)),
    });
  }
  return mapped;
}

// 93. "Hinglish Business Documentary" Default Preset
export const HINGLISH_BUSINESS_DOC_PRESET: HinglishBusinessDocPreset = {
  id: 'hinglish-business-documentary',
  label: 'Hinglish Business Documentary',
  aspectRatio: '16:9',
  resolution: '1080p',
  fps: 24,
  scene1RealPhotoLock: true,
  zeroGreetingStripper: true,
  maxTitleChars: 50,
  voicePresetId: 'calm-indian-documentary',
  preExportQaGate: true,
};

export function applyHinglishBusinessDocPreset<T extends Record<string, unknown>>(
  currentSettings: T,
): T & HinglishBusinessDocPreset {
  return { ...currentSettings, ...HINGLISH_BUSINESS_DOC_PRESET };
}

// 94. Desktop Google Drive Live Status & Test-Upload Helper
export function evaluateDesktopDriveStatus(input: DesktopDriveStatusInput): DesktopDriveStatusBadge {
  if (input.isElectron && !input.hasPreloadBridge) {
    return {
      connected: false,
      status: 'missing-preload',
      badgeText: 'Drive Bridge Missing (Attach preload.cjs)',
      canTestUpload: false,
    };
  }
  if (!input.hasClientId) {
    return {
      connected: false,
      status: 'missing-client-id',
      badgeText: 'Drive Not Configured',
      canTestUpload: false,
    };
  }
  if (input.lastTestUploadOk === false) {
    return {
      connected: false,
      status: 'test-failed',
      badgeText: 'Drive Configured · Test Upload Failed',
      canTestUpload: true,
    };
  }
  return {
    connected: true,
    status: 'ready',
    badgeText: input.lastTestUploadOk ? 'Drive Connected · Verified' : 'Drive Ready (Live)',
    canTestUpload: true,
  };
}

// 95. Multi-Device Google Drive Project Sync
export function computeMultiDeviceSyncPlan(
  localProjects: SyncProjectRecord[],
  remoteProjects: SyncProjectRecord[],
  conflictWindowMs = 60_000,
): DeviceSyncAction[] {
  const localMap = new Map(localProjects.map((p) => [p.projectId, p]));
  const remoteMap = new Map(remoteProjects.map((p) => [p.projectId, p]));
  const allIds = Array.from(new Set([...localMap.keys(), ...remoteMap.keys()])).sort();

  return allIds.map((projectId) => {
    const local = localMap.get(projectId);
    const remote = remoteMap.get(projectId);

    if (local && !remote) {
      return { projectId, action: 'upload', reason: `New local project from ${local.deviceName}.` };
    }
    if (!local && remote) {
      return { projectId, action: 'download', reason: `New remote project from ${remote.deviceName}.` };
    }
    if (!local || !remote) {
      return { projectId, action: 'in-sync', reason: 'No changes.' };
    }
    if (local.contentHash === remote.contentHash) {
      return { projectId, action: 'in-sync', reason: 'Hashes match across devices.' };
    }
    if (Math.abs(local.updatedAtMs - remote.updatedAtMs) <= conflictWindowMs) {
      return {
        projectId,
        action: 'conflict',
        reason: `Concurrent edits on ${local.deviceName} and ${remote.deviceName} within ${Math.round(conflictWindowMs / 1000)}s.`,
      };
    }
    if (local.updatedAtMs > remote.updatedAtMs) {
      return { projectId, action: 'upload', reason: `Local copy on ${local.deviceName} is newer.` };
    }
    return { projectId, action: 'download', reason: `Remote copy from ${remote.deviceName} is newer.` };
  });
}
