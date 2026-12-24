/**
 * Upgrade #7 (v38): Smart Proxy Media & Auto-Resume Interrupted Renders
 * 1) Generates lightweight 480p editing proxies for smooth preview scrubbing and
 *    automatically swaps back to full-resolution originals during final export.
 * 2) Persists per-scene render checkpoints so interrupted exports (sleep, crash,
 *    or cancel) resume from the last completed segment instead of restarting at 0%.
 */
import fs from 'node:fs';
import path from 'node:path';

export type MediaPlaybackMode = 'preview' | 'export';

export function buildProxyMediaFfmpegArgs(params: {
  inputPath: string;
  outputPath: string;
  maxHeight?: number;
  crf?: number;
  stripAudio?: boolean;
}): string[] {
  const maxH = Math.max(240, Math.min(720, Math.round(params.maxHeight ?? 480)));
  const crf = Math.max(20, Math.min(35, Math.round(params.crf ?? 28)));
  const args: string[] = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    params.inputPath,
    '-vf',
    `scale=-2:${maxH}`,
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-crf',
    String(crf),
    '-pix_fmt',
    'yuv420p',
  ];
  if (params.stripAudio) {
    args.push('-an');
  } else {
    args.push('-c:a', 'aac', '-b:a', '96k');
  }
  args.push('-movflags', '+faststart', params.outputPath);
  return args;
}

export function resolveMediaSourceForMode(
  originalUrl: string,
  proxyUrl: string | null | undefined,
  mode: MediaPlaybackMode,
): string {
  if (mode === 'preview' && proxyUrl && proxyUrl.trim()) {
    return proxyUrl.trim();
  }
  return originalUrl;
}

export interface CompletedSceneSegment {
  sceneIndex: number;
  sceneHash: string;
  segmentPath: string;
  completedAt: string;
}

export interface RenderCheckpoint {
  version: 1;
  jobId: string;
  projectTitle: string;
  totalScenes: number;
  completedScenes: Record<string, CompletedSceneSegment>;
  updatedAt: string;
}

export function createRenderCheckpoint(
  jobId: string,
  projectTitle: string,
  totalScenes: number,
): RenderCheckpoint {
  return {
    version: 1,
    jobId,
    projectTitle: projectTitle || 'Untitled',
    totalScenes: Math.max(0, Math.floor(totalScenes)),
    completedScenes: {},
    updatedAt: new Date().toISOString(),
  };
}

export function recordCompletedSceneSegment(
  checkpoint: RenderCheckpoint,
  sceneIndex: number,
  sceneHash: string,
  segmentPath: string,
): RenderCheckpoint {
  const key = String(sceneIndex);
  return {
    ...checkpoint,
    completedScenes: {
      ...checkpoint.completedScenes,
      [key]: {
        sceneIndex,
        sceneHash,
        segmentPath,
        completedAt: new Date().toISOString(),
      },
    },
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Returns the scene indices that still need to be encoded.
 * A scene is skipped only if its hash matches the checkpoint AND its segment file exists on disk.
 */
export function getPendingSceneIndices(
  checkpoint: RenderCheckpoint,
  currentSceneHashes: string[],
  existsFn: (p: string) => boolean = fs.existsSync,
): number[] {
  const pending: number[] = [];
  for (let i = 0; i < currentSceneHashes.length; i++) {
    const entry = checkpoint.completedScenes[String(i)];
    const valid =
      Boolean(entry) &&
      entry.sceneHash === currentSceneHashes[i] &&
      Boolean(entry.segmentPath) &&
      existsFn(entry.segmentPath);
    if (!valid) {
      pending.push(i);
    }
  }
  return pending;
}

export function computeResumeProgressPct(
  checkpoint: RenderCheckpoint,
  currentSceneHashes: string[],
  existsFn: (p: string) => boolean = fs.existsSync,
): number {
  if (currentSceneHashes.length === 0) return 100;
  const pending = getPendingSceneIndices(checkpoint, currentSceneHashes, existsFn);
  const done = currentSceneHashes.length - pending.length;
  return Math.round((done / currentSceneHashes.length) * 100);
}

export function saveCheckpointToDisk(checkpointPath: string, checkpoint: RenderCheckpoint): void {
  const dir = path.dirname(checkpointPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${checkpointPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(checkpoint, null, 2), 'utf8');
  fs.renameSync(tmpPath, checkpointPath);
}

export function loadCheckpointFromDisk(checkpointPath: string): RenderCheckpoint | null {
  if (!fs.existsSync(checkpointPath)) return null;
  try {
    const raw = fs.readFileSync(checkpointPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<RenderCheckpoint>;
    if (parsed.version !== 1 || !parsed.jobId || !parsed.completedScenes) return null;
    return parsed as RenderCheckpoint;
  } catch {
    return null;
  }
}
