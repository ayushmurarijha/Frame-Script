import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import type { ExportQuality, VoiceEqPreset } from '../src/types/video.ts';
import { getVoiceEqFilter } from '../src/utils/audioMastering.ts';
import {
  buildVideoEncoderArgs,
  checkTempDiskSpace,
  detectHardwareVideoEncoder,
  isValidSegmentDuration,
  purgeOrphanedRenderJobs,
} from './renderPerformance.ts';
import {
  DEFAULT_EXPORT_QUALITY,
  EXPORT_QUALITY_PROFILES,
  getSceneEncodeTimeoutMs,
  isExportQuality,
} from '../src/utils/exportQuality.ts';

const execFileAsync = promisify(execFile);

const RENDER_ROOT = path.resolve(os.tmpdir(), 'framescript-renders');
const SYSTEM_FFMPEG_BIN = '/usr/bin/ffmpeg';

/** FFMPEG_PATH lets the desktop app use the FFmpeg binary bundled with it. */
function resolveFfmpegBin(): string {
  const custom = process.env.FFMPEG_PATH;
  if (custom && fs.existsSync(custom)) return custom;
  return fs.existsSync(SYSTEM_FFMPEG_BIN) ? SYSTEM_FFMPEG_BIN : 'ffmpeg';
}
const SYSTEM_FFPROBE_BIN = '/usr/bin/ffprobe';

function resolveFfprobeBin(): string {
  const custom = process.env.FFPROBE_PATH;
  if (custom && fs.existsSync(custom)) return custom;
  return fs.existsSync(SYSTEM_FFPROBE_BIN) ? SYSTEM_FFPROBE_BIN : 'ffprobe';
}
const JOB_TTL_MS = 90 * 60 * 1000;

// Resource limits: every value below is enforced server-side because the
// render endpoints accept untrusted input from the browser.
export const RENDER_LIMITS = {
  maxActiveJobs: 4,
  maxScenes: 5000,
  maxFramesPerRequest: 240,
  maxFramesPerScene: 43200, // 30 minutes at 24 fps; long single scenes are valid
  maxFrameBytes: 4 * 1024 * 1024,
  maxJobFrameBytes: 8 * 1024 * 1024 * 1024,
  maxAudioBytes: 700 * 1024 * 1024,
} as const;

interface RenderJobMeta {
  jobId: string;
  jobDir: string;
  width: number;
  height: number;
  fps: number;
  quality: ExportQuality;
  createdAt: number;
  expiresAt: number;
  audioPath: string | null;
  encodedScenes: Set<number>;
  segmentDurations: Map<number, number>;
  outputMp4Path: string | null;
  frameBytesWritten: number;
}

const activeJobs = new Map<string, RenderJobMeta>();

function ensureRenderRoot() {
  if (!fs.existsSync(RENDER_ROOT)) {
    fs.mkdirSync(RENDER_ROOT, { recursive: true });
  }
}

export function isValidJobId(jobId: string): boolean {
  return /^[a-z0-9_-]{8,48}$/.test(jobId);
}

function resolveInsideJob(jobDir: string, ...segments: string[]): string {
  const resolved = path.resolve(jobDir, ...segments);
  const rootPrefix = RENDER_ROOT + path.sep;
  if (!resolved.startsWith(rootPrefix)) {
    throw new Error('Invalid render path.');
  }
  return resolved;
}

/** Removes finished/abandoned jobs on a timer, not only when a new job starts. */
export function startRenderJobSweeper(intervalMs = 5 * 60 * 1000): () => void {
  // Auto-cleanup abandoned /tmp render folders older than 24h on server startup
  const purged = purgeOrphanedRenderJobs(RENDER_ROOT, 24 * 60 * 60 * 1000);
  if (purged > 0) {
    console.log(`Purged ${purged} orphaned render folder(s) older than 24h.`);
  }
  const timer = setInterval(sweepExpiredRenderJobs, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

export function isJpeg(buf: Buffer): boolean {
  return buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

export function sweepExpiredRenderJobs() {
  const now = Date.now();
  for (const [jobId, meta] of activeJobs.entries()) {
    if (meta.expiresAt <= now) {
      activeJobs.delete(jobId);
      try {
        fs.rmSync(meta.jobDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  }
}

export async function checkFfmpegStatus(): Promise<{ available: boolean; version: string }> {
  try {
    const bin = resolveFfmpegBin();
    const { stdout } = await execFileAsync(bin, ['-version'], {
      timeout: 4000,
    });
    const firstLine = (stdout || '').split('\n')[0]?.trim() || 'ffmpeg ready';
    return { available: true, version: firstLine };
  } catch {
    return { available: false, version: '' };
  }
}

export function initRenderJob(params: {
  width: number;
  height: number;
  fps?: number;
  quality?: unknown;
}): RenderJobMeta {
  sweepExpiredRenderJobs();
  if (activeJobs.size >= RENDER_LIMITS.maxActiveJobs) {
    throw new Error('The server is already rendering the maximum number of videos. Please retry in a few minutes.');
  }
  ensureRenderRoot();
  const minRequiredDisk = params.width * params.height >= 2560 * 1440 ? 2 * 1024 * 1024 * 1024 : 512 * 1024 * 1024;
  const disk = checkTempDiskSpace(RENDER_ROOT, minRequiredDisk);
  if (!disk.ok) {
    throw new Error(
      `Insufficient free disk space in /tmp (${Math.round(disk.freeBytes / (1024 * 1024))} MB free; need at least ${Math.round(minRequiredDisk / (1024 * 1024))} MB).`,
    );
  }

  // Up to 4K (3840 on the long side). Dimensions stay even for yuv420p.
  const safeW = Math.max(360, Math.min(3840, Math.round(params.width / 2) * 2));
  const safeH = Math.max(360, Math.min(3840, Math.round(params.height / 2) * 2));
  const safeFps = Math.max(12, Math.min(60, Math.round(params.fps ?? 24)));
  const safeQuality: ExportQuality = isExportQuality(params.quality) ? params.quality : DEFAULT_EXPORT_QUALITY;

  const jobId = `job_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
  const jobDir = resolveInsideJob(RENDER_ROOT, jobId);
  fs.mkdirSync(jobDir, { recursive: true });

  const now = Date.now();
  const meta: RenderJobMeta = {
    jobId,
    jobDir,
    width: safeW,
    height: safeH,
    fps: safeFps,
    quality: safeQuality,
    createdAt: now,
    expiresAt: now + JOB_TTL_MS,
    audioPath: null,
    encodedScenes: new Set<number>(),
    segmentDurations: new Map<number, number>(),
    outputMp4Path: null,
    frameBytesWritten: 0,
  };
  activeJobs.set(jobId, meta);
  return meta;
}

export function appendSceneFrames(params: {
  jobId: string;
  sceneIndex: number;
  startFrameIndex: number;
  framesDataUrls: string[];
}): { written: number } {
  const { jobId, sceneIndex, startFrameIndex, framesDataUrls } = params;
  if (!isValidJobId(jobId)) throw new Error('Invalid render job ID.');
  const meta = activeJobs.get(jobId);
  if (!meta) throw new Error('Render job not found or expired.');
  if (!Number.isInteger(sceneIndex) || sceneIndex < 0 || sceneIndex > RENDER_LIMITS.maxScenes) {
    throw new Error('Invalid scene index.');
  }
  if (!Array.isArray(framesDataUrls) || framesDataUrls.length === 0) {
    throw new Error('No video frames provided.');
  }
  if (framesDataUrls.length > RENDER_LIMITS.maxFramesPerRequest) {
    throw new Error(`Too many frames in one request (max ${RENDER_LIMITS.maxFramesPerRequest}).`);
  }
  if (
    !Number.isInteger(startFrameIndex) ||
    startFrameIndex < 0 ||
    startFrameIndex + framesDataUrls.length > RENDER_LIMITS.maxFramesPerScene
  ) {
    throw new Error('Invalid frame index range.');
  }

  meta.expiresAt = Date.now() + JOB_TTL_MS;
  const sceneDir = resolveInsideJob(meta.jobDir, `frames_${String(sceneIndex).padStart(4, '0')}`);
  if (!fs.existsSync(sceneDir)) {
    fs.mkdirSync(sceneDir, { recursive: true });
  }

  let written = 0;
  for (let i = 0; i < framesDataUrls.length; i++) {
    const raw = framesDataUrls[i];
    if (typeof raw !== 'string') continue;
    const commaIdx = raw.indexOf(',');
    const base64 = commaIdx >= 0 ? raw.slice(commaIdx + 1) : raw;
    const buf = Buffer.from(base64, 'base64');
    if (!isJpeg(buf)) throw new Error('Frame is not a valid JPEG image.');
    if (buf.length > RENDER_LIMITS.maxFrameBytes) throw new Error('Frame image is too large.');
    if (meta.frameBytesWritten + buf.length > RENDER_LIMITS.maxJobFrameBytes) {
      throw new Error('Render job exceeded its temporary storage limit.');
    }
    meta.frameBytesWritten += buf.length;
    const frameNum = startFrameIndex + i;
    const frameFile = resolveInsideJob(sceneDir, `frame_${String(frameNum).padStart(5, '0')}.jpg`);
    fs.writeFileSync(frameFile, buf);
    written++;
  }

  return { written };
}

export async function encodeSceneSegment(params: {
  jobId: string;
  sceneIndex: number;
}): Promise<{ sceneIndex: number; segmentBytes: number }> {
  const { jobId, sceneIndex } = params;
  if (!isValidJobId(jobId)) throw new Error('Invalid render job ID.');
  const meta = activeJobs.get(jobId);
  if (!meta) throw new Error('Render job not found or expired.');
  if (!Number.isInteger(sceneIndex) || sceneIndex < 0 || sceneIndex > RENDER_LIMITS.maxScenes) {
    throw new Error('Invalid scene index.');
  }

  const sceneDir = resolveInsideJob(meta.jobDir, `frames_${String(sceneIndex).padStart(4, '0')}`);
  const segmentPath = resolveInsideJob(meta.jobDir, `scene_${String(sceneIndex).padStart(4, '0')}.mp4`);
  const framePattern = resolveInsideJob(sceneDir, 'frame_%05d.jpg');

  // Resumable encoding: skip if this scene segment was already encoded cleanly
  if (fs.existsSync(segmentPath)) {
    const existingStat = fs.statSync(segmentPath);
    if (existingStat.size > 1024) {
      return { sceneIndex, segmentBytes: existingStat.size };
    }
  }

  const bin = resolveFfmpegBin();
  // Encoding time grows with scene length, so scale the timeout instead of using a fixed 3 minutes.
  let sceneFrameCount = 0;
  try {
    sceneFrameCount = fs.readdirSync(sceneDir).length;
  } catch {
    // directory missing; ffmpeg will report the real error
  }
  const profile = EXPORT_QUALITY_PROFILES[meta.quality];
  const encodeTimeoutMs = getSceneEncodeTimeoutMs(sceneFrameCount, meta.width, meta.height, meta.quality);
  const hwEncoder = await detectHardwareVideoEncoder(bin);
  const runEncodeWith = async (encoder: 'h264_videotoolbox' | 'libx264') => {
    await execFileAsync(
      bin,
      [
        '-y',
        '-framerate',
        String(meta.fps),
        '-i',
        framePattern,
        '-vf',
        `scale=${meta.width}:${meta.height}:in_range=full:out_range=tv:out_color_matrix=bt709:flags=lanczos`,
        ...buildVideoEncoderArgs(encoder, profile.preset, profile.crf, meta.width, meta.height),
        '-pix_fmt',
        'yuv420p',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-colorspace',
        'bt709',
        '-color_range',
        'tv',
        '-video_track_timescale',
        String(meta.fps * 1000),
        '-vsync',
        'cfr',
        '-r',
        String(meta.fps),
        segmentPath,
      ],
      { timeout: encodeTimeoutMs, maxBuffer: 16 * 1024 * 1024 },
    );
  };

  try {
    try {
      await runEncodeWith(hwEncoder);
    } catch (hwErr) {
      if (hwEncoder === 'h264_videotoolbox') {
        console.warn('h264_videotoolbox failed, falling back to libx264:', hwErr);
        await runEncodeWith('libx264');
      } else {
        throw hwErr;
      }
    }
  } finally {
    // Always purge raw JPEG frames immediately to keep disk & RAM usage minimal across 40+ scenes
    meta.frameBytesWritten = 0;
    try {
      fs.rmSync(sceneDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }

  meta.encodedScenes.add(sceneIndex);
  try {
    const probeBin = resolveFfprobeBin();
    const { stdout } = await execFileAsync(
      probeBin,
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        segmentPath,
      ],
      { timeout: 10_000 },
    );
    const parsedDur = parseFloat(stdout.trim());
    if (Number.isFinite(parsedDur) && parsedDur > 0) {
      meta.segmentDurations.set(sceneIndex, parsedDur);
    }
  } catch {
    // fallback to -shortest during finalize if ffprobe is unavailable
  }
  meta.expiresAt = Date.now() + JOB_TTL_MS;
  const stat = fs.statSync(segmentPath);
  return { sceneIndex, segmentBytes: stat.size };
}

export function saveJobMasterAudio(
  jobId: string,
  wavBuffer: Buffer,
  append = false,
  offsetByte?: number,
): { sizeBytes: number } {
  if (!isValidJobId(jobId)) throw new Error('Invalid render job ID.');
  const meta = activeJobs.get(jobId);
  if (!meta) throw new Error('Render job not found or expired.');
  if (!wavBuffer || (!append && wavBuffer.length < 44) || wavBuffer.length === 0) {
    throw new Error('Invalid audio track.');
  }

  const audioPath = resolveInsideJob(meta.jobDir, 'master.wav');
  const writeEnd = (typeof offsetByte === 'number' && Number.isInteger(offsetByte) && offsetByte >= 0
    ? offsetByte
    : append && fs.existsSync(audioPath)
      ? fs.statSync(audioPath).size
      : 0) + wavBuffer.length;
  if (writeEnd > RENDER_LIMITS.maxAudioBytes) {
    throw new Error('Master audio track exceeds the maximum supported size.');
  }
  if (typeof offsetByte === 'number' && Number.isInteger(offsetByte) && offsetByte >= 0 && fs.existsSync(audioPath)) {
    const fd = fs.openSync(audioPath, 'r+');
    try {
      fs.writeSync(fd, wavBuffer, 0, wavBuffer.length, offsetByte);
    } finally {
      fs.closeSync(fd);
    }
  } else if (append && fs.existsSync(audioPath)) {
    fs.appendFileSync(audioPath, wavBuffer);
  } else {
    fs.writeFileSync(audioPath, wavBuffer);
  }
  meta.audioPath = audioPath;
  meta.expiresAt = Date.now() + JOB_TTL_MS;
  const stat = fs.statSync(audioPath);
  return { sizeBytes: stat.size };
}

export async function finalizeRenderJob(params: {
  jobId: string;
  sceneCount: number;
  voiceEqPreset?: VoiceEqPreset;
}): Promise<{ jobId: string; downloadUrl: string; sizeBytes: number }> {
  const { jobId, sceneCount, voiceEqPreset } = params;
  if (!isValidJobId(jobId)) throw new Error('Invalid render job ID.');
  const meta = activeJobs.get(jobId);
  if (!meta) throw new Error('Render job not found or expired.');
  if (!Number.isInteger(sceneCount) || sceneCount < 1 || sceneCount > RENDER_LIMITS.maxScenes + 1) {
    throw new Error('At least one rendered scene is required.');
  }

  const concatLines: string[] = [];
  const segmentPaths: string[] = [];
  for (let i = 0; i < sceneCount; i++) {
    const segPath = resolveInsideJob(meta.jobDir, `scene_${String(i).padStart(4, '0')}.mp4`);
    if (!fs.existsSync(segPath)) {
      throw new Error(`Missing rendered segment for scene ${i + 1}.`);
    }
    const probedDur = meta.segmentDurations.get(i);
    if (probedDur !== undefined && !isValidSegmentDuration(probedDur, 0.2)) {
      throw new Error(`Frame-skip glitch detected: scene ${i + 1} encoded with invalid duration (${probedDur}s).`);
    }
    segmentPaths.push(segPath);
    // Relative path inside concat.txt since concat.txt sits in meta.jobDir
    concatLines.push(`file 'scene_${String(i).padStart(4, '0')}.mp4'`);
  }

  const concatPath = resolveInsideJob(meta.jobDir, 'concat.txt');
  fs.writeFileSync(concatPath, concatLines.join('\n'), 'utf-8');

  const outputPath = resolveInsideJob(meta.jobDir, 'final.mp4');
  const bin = resolveFfmpegBin();

  const args = ['-y', '-fflags', '+genpts', '-f', 'concat', '-safe', '0', '-i', concatPath];
  if (meta.audioPath && fs.existsSync(meta.audioPath)) {
    let totalDuration = 0;
    let hasAllDurations = true;
    for (let i = 0; i < sceneCount; i++) {
      const segDur = meta.segmentDurations.get(i);
      if (typeof segDur !== 'number' || !Number.isFinite(segDur) || segDur <= 0) {
        hasAllDurations = false;
        break;
      }
      totalDuration += segDur;
    }

    args.push(
      '-i',
      meta.audioPath,
      '-c:v',
      'copy',
      '-af',
      [
        'highpass=f=80',
        getVoiceEqFilter(voiceEqPreset),
        'acompressor=threshold=-20dB:ratio=2.5:attack=10:release=120',
        'loudnorm=I=-14:TP=-1.5:LRA=11',
      ].filter(Boolean).join(','),
      '-c:a',
      'aac',
      '-b:a',
      `${EXPORT_QUALITY_PROFILES[meta.quality].audioKbps}k`,
      ...(hasAllDurations && totalDuration > 0
        ? ['-t', totalDuration.toFixed(6)]
        : ['-shortest']),
      '-movflags',
      '+faststart',
      outputPath,
    );
  } else {
    args.push('-c:v', 'copy', '-movflags', '+faststart', outputPath);
  }

  await execFileAsync(bin, args, {
    timeout: 30 * 60_000,
    maxBuffer: 24 * 1024 * 1024,
  });

  // Clean up per-scene segments & intermediate audio immediately after final stitch
  for (const segPath of segmentPaths) {
    try {
      fs.rmSync(segPath, { force: true });
    } catch {
      // ignore
    }
  }
  if (meta.audioPath) {
    try {
      fs.rmSync(meta.audioPath, { force: true });
    } catch {
      // ignore
    }
  }
  try {
    fs.rmSync(concatPath, { force: true });
  } catch {
    // ignore
  }

  meta.outputMp4Path = outputPath;
  meta.expiresAt = Date.now() + JOB_TTL_MS;
  const stat = fs.statSync(outputPath);

  return {
    jobId,
    downloadUrl: `/api/render/file/${jobId}`,
    sizeBytes: stat.size,
  };
}

export function getRenderedMp4Path(jobId: string): string | null {
  if (!isValidJobId(jobId)) return null;
  const meta = activeJobs.get(jobId);
  if (!meta || !meta.outputMp4Path) return null;
  const safePath = resolveInsideJob(meta.jobDir, 'final.mp4');
  if (!fs.existsSync(safePath)) return null;
  meta.expiresAt = Date.now() + JOB_TTL_MS;
  return safePath;
}

export function cleanupRenderJob(jobId: string) {
  if (!isValidJobId(jobId)) return;
  const meta = activeJobs.get(jobId);
  activeJobs.delete(jobId);
  if (meta) {
    try {
      fs.rmSync(meta.jobDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}
