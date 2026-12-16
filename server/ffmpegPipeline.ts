import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const RENDER_ROOT = path.resolve(os.tmpdir(), 'framescript-renders');
const FFMPEG_BIN = '/usr/bin/ffmpeg';
const JOB_TTL_MS = 25 * 60 * 1000;

interface RenderJobMeta {
  jobId: string;
  jobDir: string;
  width: number;
  height: number;
  fps: number;
  createdAt: number;
  expiresAt: number;
  audioPath: string | null;
  encodedScenes: Set<number>;
  outputMp4Path: string | null;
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
    const bin = fs.existsSync(FFMPEG_BIN) ? FFMPEG_BIN : 'ffmpeg';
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
}): RenderJobMeta {
  sweepExpiredRenderJobs();
  ensureRenderRoot();

  const safeW = Math.max(360, Math.min(2160, Math.round(params.width / 2) * 2));
  const safeH = Math.max(360, Math.min(2160, Math.round(params.height / 2) * 2));
  const safeFps = Math.max(12, Math.min(30, Math.round(params.fps ?? 24)));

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
    createdAt: now,
    expiresAt: now + JOB_TTL_MS,
    audioPath: null,
    encodedScenes: new Set<number>(),
    outputMp4Path: null,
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
  if (!Number.isInteger(sceneIndex) || sceneIndex < 0 || sceneIndex > 2000) {
    throw new Error('Invalid scene index.');
  }
  if (!Array.isArray(framesDataUrls) || framesDataUrls.length === 0) {
    throw new Error('No video frames provided.');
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
  if (!Number.isInteger(sceneIndex) || sceneIndex < 0 || sceneIndex > 2000) {
    throw new Error('Invalid scene index.');
  }

  const sceneDir = resolveInsideJob(meta.jobDir, `frames_${String(sceneIndex).padStart(4, '0')}`);
  const segmentPath = resolveInsideJob(meta.jobDir, `scene_${String(sceneIndex).padStart(4, '0')}.mp4`);
  const framePattern = resolveInsideJob(sceneDir, 'frame_%05d.jpg');

  const bin = fs.existsSync(FFMPEG_BIN) ? FFMPEG_BIN : 'ffmpeg';
  try {
    await execFileAsync(
      bin,
      [
        '-y',
        '-framerate',
        String(meta.fps),
        '-i',
        framePattern,
        '-vf',
        `scale=${meta.width}:${meta.height}:flags=lanczos`,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '19',
        '-pix_fmt',
        'yuv420p',
        '-r',
        String(meta.fps),
        segmentPath,
      ],
      { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 },
    );
  } finally {
    // Always purge raw JPEG frames immediately to keep disk & RAM usage minimal across 40+ scenes
    try {
      fs.rmSync(sceneDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }

  meta.encodedScenes.add(sceneIndex);
  meta.expiresAt = Date.now() + JOB_TTL_MS;
  const stat = fs.statSync(segmentPath);
  return { sceneIndex, segmentBytes: stat.size };
}

export function saveJobMasterAudio(jobId: string, wavBuffer: Buffer): { sizeBytes: number } {
  if (!isValidJobId(jobId)) throw new Error('Invalid render job ID.');
  const meta = activeJobs.get(jobId);
  if (!meta) throw new Error('Render job not found or expired.');
  if (!wavBuffer || wavBuffer.length < 44) {
    throw new Error('Invalid audio track.');
  }

  const audioPath = resolveInsideJob(meta.jobDir, 'master.wav');
  fs.writeFileSync(audioPath, wavBuffer);
  meta.audioPath = audioPath;
  meta.expiresAt = Date.now() + JOB_TTL_MS;
  return { sizeBytes: wavBuffer.length };
}

export async function finalizeRenderJob(params: {
  jobId: string;
  sceneCount: number;
}): Promise<{ jobId: string; downloadUrl: string; sizeBytes: number }> {
  const { jobId, sceneCount } = params;
  if (!isValidJobId(jobId)) throw new Error('Invalid render job ID.');
  const meta = activeJobs.get(jobId);
  if (!meta) throw new Error('Render job not found or expired.');
  if (!Number.isInteger(sceneCount) || sceneCount < 1) {
    throw new Error('At least one rendered scene is required.');
  }

  const concatLines: string[] = [];
  const segmentPaths: string[] = [];
  for (let i = 0; i < sceneCount; i++) {
    const segPath = resolveInsideJob(meta.jobDir, `scene_${String(i).padStart(4, '0')}.mp4`);
    if (!fs.existsSync(segPath)) {
      throw new Error(`Missing rendered segment for scene ${i + 1}.`);
    }
    segmentPaths.push(segPath);
    // Relative path inside concat.txt since concat.txt sits in meta.jobDir
    concatLines.push(`file 'scene_${String(i).padStart(4, '0')}.mp4'`);
  }

  const concatPath = resolveInsideJob(meta.jobDir, 'concat.txt');
  fs.writeFileSync(concatPath, concatLines.join('\n'), 'utf-8');

  const outputPath = resolveInsideJob(meta.jobDir, 'final.mp4');
  const bin = fs.existsSync(FFMPEG_BIN) ? FFMPEG_BIN : 'ffmpeg';

  const args = ['-y', '-f', 'concat', '-safe', '0', '-i', concatPath];
  if (meta.audioPath && fs.existsSync(meta.audioPath)) {
    args.push(
      '-i',
      meta.audioPath,
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-shortest',
      '-movflags',
      '+faststart',
      outputPath,
    );
  } else {
    args.push('-c:v', 'copy', '-movflags', '+faststart', outputPath);
  }

  await execFileAsync(bin, args, {
    timeout: 240_000,
    maxBuffer: 12 * 1024 * 1024,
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
