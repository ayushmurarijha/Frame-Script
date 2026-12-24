import type { AspectRatio, ExportFps, ExportQuality, ExportResolution, SceneItem } from '../types/video';

/**
 * 51. Binary Blob Frame Upload (ArrayBuffer)
 * Packs an array of JPEG Uint8Array frames into a single length-prefixed ArrayBuffer
 * (4-byte uint32 count + [4-byte uint32 length + bytes]...) to avoid base64 JSON overhead.
 */
export function packFramesToBinaryBuffer(frames: Uint8Array[]): ArrayBuffer {
  let totalBytes = 4;
  for (const f of frames) {
    totalBytes += 4 + f.byteLength;
  }
  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);
  view.setUint32(0, frames.length, true);
  let offset = 4;
  for (const f of frames) {
    view.setUint32(offset, f.byteLength, true);
    offset += 4;
    out.set(f, offset);
    offset += f.byteLength;
  }
  return buf;
}

export function unpackBinaryFrameBuffer(buf: ArrayBuffer): Uint8Array[] {
  const view = new DataView(buf);
  const count = view.getUint32(0, true);
  const frames: Uint8Array[] = [];
  let offset = 4;
  for (let i = 0; i < count; i++) {
    const len = view.getUint32(offset, true);
    offset += 4;
    frames.push(new Uint8Array(buf, offset, len));
    offset += len;
  }
  return frames;
}

/**
 * 52. Incremental Scene Re-Export Cache
 * Deterministic FNV-1a content hash of a scene's visual/timing properties so unchanged scenes skip re-encoding.
 */
export function computeSceneContentHash(scene: Pick<SceneItem, 'id' | 'narration' | 'subtitleText' | 'visualType' | 'selectedPhotoUrl' | 'videoUrl' | 'duration' | 'cameraMotion' | 'transition' | 'calloutStat' | 'storyMotion'>): string {
  const payload = JSON.stringify({
    n: scene.narration || '',
    s: scene.subtitleText || '',
    v: scene.visualType,
    p: scene.selectedPhotoUrl || '',
    vid: scene.videoUrl || '',
    d: Number((scene.duration || 0).toFixed(2)),
    c: scene.cameraMotion || '',
    t: scene.transition || '',
    cs: scene.calloutStat || '',
    sm: scene.storyMotion || null,
  });
  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `sc_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * 53. Export Queue Manager (e.g. 16:9 Master + 9:16 Short back-to-back)
 */
export interface ExportQueueJob {
  id: string;
  label: string;
  aspectRatio: AspectRatio;
  resolution: ExportResolution;
  fps: ExportFps;
  quality: ExportQuality;
  status: 'queued' | 'running' | 'paused' | 'done' | 'failed';
  progressPct: number;
}

export function createExportQueueJob(
  label: string,
  aspectRatio: AspectRatio,
  resolution: ExportResolution,
  fps: ExportFps,
  quality: ExportQuality,
): ExportQueueJob {
  return {
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label,
    aspectRatio,
    resolution,
    fps,
    quality,
    status: 'queued',
    progressPct: 0,
  };
}

/**
 * 54. WebCodecs (VideoEncoder) Fast-Path Capability Check
 */
export function isWebCodecsFastPathAvailable(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    typeof (globalThis as unknown as { VideoEncoder?: unknown }).VideoEncoder === 'function'
  );
}

/**
 * 55. Low-Memory Streaming Audio Mixer Plan
 * Splits long timelines into bounded chunk windows (e.g. 30s) so browser RAM stays flat on 15+ min videos.
 */
export interface AudioStreamChunk {
  chunkIndex: number;
  startSec: number;
  endSec: number;
}

export function buildStreamingAudioMixPlan(totalDurationSec: number, windowSec = 30): AudioStreamChunk[] {
  const safeDur = Math.max(0.5, totalDurationSec || 1);
  const step = Math.max(5, Math.min(120, windowSec));
  const chunks: AudioStreamChunk[] = [];
  let idx = 0;
  for (let t = 0; t < safeDur; t += step) {
    chunks.push({
      chunkIndex: idx++,
      startSec: Number(t.toFixed(2)),
      endSec: Number(Math.min(safeDur, t + step).toFixed(2)),
    });
  }
  return chunks;
}

/**
 * 56. Hardware Decoder Toggle for Video B-Roll
 */
export function resolveBrollDecodeHints(hardwareDecodeEnabled: boolean): {
  preload: 'auto' | 'metadata';
  disablePictureInPicture: boolean;
  playsInline: boolean;
  ffmpegHwaccelArgs: string[];
} {
  return {
    preload: hardwareDecodeEnabled ? 'auto' : 'metadata',
    disablePictureInPicture: true,
    playsInline: true,
    ffmpegHwaccelArgs: hardwareDecodeEnabled ? ['-hwaccel', 'auto'] : [],
  };
}

/**
 * 57. Render Log Summary Card
 */
export interface RenderSummaryCard {
  elapsedSec: number;
  totalFrames: number;
  avgFps: number;
  encoder: string;
  peakRamMb: number;
  summaryLine: string;
}

export function buildRenderSummaryCard(params: {
  elapsedMs: number;
  totalFrames: number;
  encoder: string;
  peakRamMb?: number;
}): RenderSummaryCard {
  const elapsedSec = Number(Math.max(0.1, params.elapsedMs / 1000).toFixed(1));
  const avgFps = Number((params.totalFrames / elapsedSec).toFixed(1));
  const peakRamMb = Math.round(params.peakRamMb ?? 0);
  const summaryLine = `Rendered ${params.totalFrames} frames in ${elapsedSec}s (${avgFps} fps) via ${params.encoder}${peakRamMb > 0 ? ` · Peak ${peakRamMb} MB` : ''}`;
  return { elapsedSec, totalFrames: params.totalFrames, avgFps, encoder: params.encoder, peakRamMb, summaryLine };
}

/**
 * 58. Background Export Pause / Resume Controller
 */
export interface ExportPauseController {
  isPaused: () => boolean;
  pause: () => void;
  resume: () => void;
  waitIfPaused: () => Promise<void>;
}

export function createExportPauseController(): ExportPauseController {
  let paused = false;
  let resumeResolvers: Array<() => void> = [];
  return {
    isPaused: () => paused,
    pause: () => {
      paused = true;
    },
    resume: () => {
      paused = false;
      const list = resumeResolvers;
      resumeResolvers = [];
      list.forEach((fn) => fn());
    },
    waitIfPaused: () => {
      if (!paused) return Promise.resolve();
      return new Promise<void>((resolve) => {
        resumeResolvers.push(resolve);
      });
    },
  };
}

/**
 * 59. Animated GIF Clip Exporter (FFmpeg palettegen/paletteuse args for 3-6s promo clips)
 */
export function buildGifExportFfmpegArgs(inputPath: string, outputGifPath: string, fps = 12, width = 640): string[] {
  const safeFps = Math.max(8, Math.min(24, Math.round(fps)));
  const safeW = Math.max(320, Math.min(960, Math.round(width)));
  return [
    '-y',
    '-i',
    inputPath,
    '-vf',
    `fps=${safeFps},scale=${safeW}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`,
    '-loop',
    '0',
    outputGifPath,
  ];
}

/**
 * 60. Transparent WebM Overlay Exporter (VP9 + yuva420p alpha channel)
 */
export function buildTransparentWebmFfmpegArgs(inputPattern: string, outputWebmPath: string, fps = 30): string[] {
  return [
    '-y',
    '-framerate',
    String(Math.max(24, Math.min(60, fps))),
    '-i',
    inputPattern,
    '-c:v',
    'libvpx-vp9',
    '-pix_fmt',
    'yuva420p',
    '-auto-alt-ref',
    '0',
    '-b:v',
    '0',
    '-crf',
    '24',
    outputWebmPath,
  ];
}
