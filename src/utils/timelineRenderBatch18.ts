export type NleShortcutAction =
  | 'toggle-play'
  | 'shuttle-reverse'
  | 'shuttle-pause'
  | 'shuttle-forward'
  | 'razor-split'
  | 'undo'
  | 'redo'
  | 'scrub-prev-frame'
  | 'scrub-next-frame';

export interface KeyEventLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  targetIsInput?: boolean;
}

export interface RippleClipItem {
  id: string;
  startSec: number;
  durationSec: number;
  locked?: boolean;
}

export interface RippleDeleteResult {
  clips: RippleClipItem[];
  deleted: boolean;
  shiftedCount: number;
  protectedTrackIds: string[];
}

export interface RenderTelemetryBar {
  fps: number;
  elapsedSec: number;
  etaSec: number;
  progressPct: number;
  hardwareStatus: 'VideoToolbox (HW)' | 'Software (CPU)';
  summaryText: string;
}

export interface ShortSpinoffSceneLike {
  id: string;
  narration?: string;
  duration?: number;
  focalX?: number; // 0..1
}

export interface ViralShortSpinoffProject {
  rank: number;
  id: string;
  aspectRatio: '9:16';
  outputWidth: 1080;
  outputHeight: 1920;
  cropRect: { x: number; y: number; width: number; height: number };
  sceneIds: string[];
  durationSec: number;
  hookScore: number;
}

export type BatchJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface BatchExportJob {
  id: string;
  label: string;
  kind: 'long-form' | 'short-9x16';
  status: BatchJobStatus;
  error?: string;
}

export interface BatchExportQueueState {
  jobs: BatchExportJob[];
  activeJobId: string | null;
  completedCount: number;
  totalCount: number;
}

// 86. NLE Keyboard Shortcuts
export function resolveNleKeyboardShortcut(ev: KeyEventLike): NleShortcutAction | null {
  if (ev.targetIsInput) return null;
  const k = ev.key;
  const mod = Boolean(ev.metaKey || ev.ctrlKey);

  if (mod && k.toLowerCase() === 'z') {
    return ev.shiftKey ? 'redo' : 'undo';
  }
  if (k === ' ' || k === 'Space') return 'toggle-play';
  if (k.toLowerCase() === 'j') return 'shuttle-reverse';
  if (k.toLowerCase() === 'k') return 'shuttle-pause';
  if (k.toLowerCase() === 'l') return 'shuttle-forward';
  if (k.toLowerCase() === 'b') return 'razor-split';
  if (k === 'ArrowLeft') return 'scrub-prev-frame';
  if (k === 'ArrowRight') return 'scrub-next-frame';
  return null;
}

// 87. Ripple Delete & Locked Track Protection
export function rippleDeleteWithTrackProtection(
  clips: RippleClipItem[],
  deleteId: string,
  options: { ripple: boolean; lockedTrackIds?: string[] },
): RippleDeleteResult {
  const protectedTrackIds = [...(options.lockedTrackIds || [])];
  const idx = clips.findIndex((c) => c.id === deleteId);
  if (idx === -1 || clips[idx].locked) {
    return { clips: clips.map((c) => ({ ...c })), deleted: false, shiftedCount: 0, protectedTrackIds };
  }

  const removed = clips[idx];
  const remaining = clips.filter((c) => c.id !== deleteId).map((c) => ({ ...c }));
  let shiftedCount = 0;

  if (options.ripple) {
    for (const c of remaining) {
      if (c.startSec >= removed.startSec + removed.durationSec - 0.001 && !c.locked) {
        c.startSec = Number(Math.max(0, c.startSec - removed.durationSec).toFixed(2));
        shiftedCount++;
      }
    }
  }

  return { clips: remaining, deleted: true, shiftedCount, protectedTrackIds };
}

// 88. Real-Time Render Telemetry Bar
export function computeRenderTelemetryBar(input: {
  renderedFrames: number;
  totalFrames: number;
  elapsedMs: number;
  hardwareVideoToolbox: boolean;
}): RenderTelemetryBar {
  const total = Math.max(1, Math.floor(input.totalFrames));
  const done = Math.min(total, Math.max(0, Math.floor(input.renderedFrames)));
  const elapsedSec = Number(Math.max(0.1, input.elapsedMs / 1000).toFixed(1));
  const fps = Number((done / elapsedSec).toFixed(1));
  const remainingFrames = Math.max(0, total - done);
  const etaSec = fps > 0 ? Math.ceil(remainingFrames / fps) : 0;
  const progressPct = Math.round((done / total) * 100);
  const hardwareStatus = input.hardwareVideoToolbox ? 'VideoToolbox (HW)' : 'Software (CPU)';
  const summaryText = `${progressPct}% · ${fps} fps · Elapsed ${elapsedSec}s · ETA ${etaSec}s · ${hardwareStatus}`;
  return { fps, elapsedSec, etaSec, progressPct, hardwareStatus, summaryText };
}

// 89. One-Click 9:16 Viral Shorts Spin-Off (top 5 segments + smart auto-crop)
const HOOK_SIGNAL_RE = /(?:[$₹€£]\s*\d|\b\d+(?:\.\d+)?\s*(?:%|crore|billion|million|cr|b)\b|\?|crash|secret|loss|mistake|paradox|kyun|kaise)/gi;

export function buildViralShortsSpinoffPlan(
  scenes: ShortSpinoffSceneLike[],
  maxShorts = 5,
  sourceWidth = 1920,
  sourceHeight = 1080,
): ViralShortSpinoffProject[] {
  if (!scenes.length) return [];
  const cropH = sourceHeight - (sourceHeight % 2);
  const cropW = Math.min(sourceWidth, Math.round((cropH * 9) / 16) - (Math.round((cropH * 9) / 16) % 2));

  const scored = scenes.map((sc, idx) => {
    const matches = (sc.narration || '').match(HOOK_SIGNAL_RE) || [];
    const hookScore = Math.min(100, 35 + matches.length * 18);
    const fx = Math.min(1, Math.max(0, sc.focalX ?? 0.5));
    const x = Math.round(Math.min(sourceWidth - cropW, Math.max(0, fx * sourceWidth - cropW / 2)));
    return {
      idx,
      sc,
      hookScore,
      cropRect: { x, y: 0, width: cropW, height: cropH },
    };
  });

  return scored
    .sort((a, b) => b.hookScore - a.hookScore || a.idx - b.idx)
    .slice(0, Math.max(1, maxShorts))
    .map((item, rankIdx) => ({
      rank: rankIdx + 1,
      id: `short_spinoff_${item.sc.id}`,
      aspectRatio: '9:16',
      outputWidth: 1080,
      outputHeight: 1920,
      cropRect: item.cropRect,
      sceneIds: [item.sc.id],
      durationSec: Number(Math.max(1, item.sc.duration || 4).toFixed(1)),
      hookScore: item.hookScore,
    }));
}

// 90. Background Batch Export Queue
export function createBatchExportQueue(initialJobs: Array<Omit<BatchExportJob, 'status'>> = []): BatchExportQueueState {
  const jobs: BatchExportJob[] = initialJobs.map((j) => ({ ...j, status: 'queued' }));
  return { jobs, activeJobId: null, completedCount: 0, totalCount: jobs.length };
}

export function enqueueBatchExportJob(
  queue: BatchExportQueueState,
  job: Omit<BatchExportJob, 'status'>,
): BatchExportQueueState {
  const jobs: BatchExportJob[] = [...queue.jobs, { ...job, status: 'queued' }];
  return { ...queue, jobs, totalCount: jobs.length };
}

export function markBatchJobStatus(
  queue: BatchExportQueueState,
  jobId: string,
  status: BatchJobStatus,
  error?: string,
): BatchExportQueueState {
  const jobs = queue.jobs.map((j) => (j.id === jobId ? { ...j, status, error } : j));
  const completedCount = jobs.filter((j) => j.status === 'completed').length;
  const activeJobId = jobs.find((j) => j.status === 'running')?.id || null;
  return { jobs, activeJobId, completedCount, totalCount: jobs.length };
}
