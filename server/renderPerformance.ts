import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

let cachedHwEncoder: { checked: boolean; useVideoToolbox: boolean } = {
  checked: false,
  useVideoToolbox: false,
};

/**
 * 1. Hardware Acceleration Auto-Detect:
 * Detects whether h264_videotoolbox is available on macOS (Apple Silicon / Intel)
 * so FFmpeg can encode 3x-5x faster with automatic fallback to libx264.
 */
export async function detectHardwareVideoEncoder(ffmpegBin: string): Promise<'h264_videotoolbox' | 'libx264'> {
  if (process.platform !== 'darwin' || process.env.DISABLE_HW_ACCEL === '1') {
    return 'libx264';
  }
  if (cachedHwEncoder.checked) {
    return cachedHwEncoder.useVideoToolbox ? 'h264_videotoolbox' : 'libx264';
  }
  try {
    const { stdout } = await execFileAsync(ffmpegBin, ['-hide_banner', '-encoders'], { timeout: 4000 });
    const hasVt = /\bh264_videotoolbox\b/.test(stdout || '');
    cachedHwEncoder = { checked: true, useVideoToolbox: hasVt };
    return hasVt ? 'h264_videotoolbox' : 'libx264';
  } catch {
    cachedHwEncoder = { checked: true, useVideoToolbox: false };
    return 'libx264';
  }
}

/**
 * Builds the video encoder args for either h264_videotoolbox or libx264.
 */
export function buildVideoEncoderArgs(
  encoder: 'h264_videotoolbox' | 'libx264',
  preset: string,
  crf: number,
  width: number,
  height: number,
): string[] {
  if (encoder === 'h264_videotoolbox') {
    // Map CRF to VideoToolbox quality (q:v 1..100, higher is better)
    const vtQuality = Math.max(45, Math.min(82, Math.round(96 - crf * 1.6)));
    const maxBitrateK = width * height >= 3840 * 2160 ? '28000k' : width * height >= 1920 * 1080 ? '12000k' : '5000k';
    return ['-c:v', 'h264_videotoolbox', '-q:v', String(vtQuality), '-maxrate', maxBitrateK, '-allow_sw', '1'];
  }
  return ['-c:v', 'libx264', '-preset', preset, '-crf', String(crf)];
}

/**
 * 5. Disk Space Pre-Check:
 * Verifies free disk space in the render root (/tmp) before starting an export.
 */
export function checkTempDiskSpace(
  renderRoot: string,
  minFreeBytes = 1024 * 1024 * 1024, // 1 GB default
): { ok: boolean; freeBytes: number; requiredBytes: number } {
  try {
    const statfs = (fs as unknown as { statfsSync?: (p: string) => { bavail: number; bsize: number } }).statfsSync;
    if (typeof statfs === 'function') {
      const target = fs.existsSync(renderRoot) ? renderRoot : os.tmpdir();
      const st = statfs(target);
      const freeBytes = Number(st.bavail) * Number(st.bsize);
      if (Number.isFinite(freeBytes)) {
        return { ok: freeBytes >= minFreeBytes, freeBytes, requiredBytes: minFreeBytes };
      }
    }
  } catch {
    // ignore platform statfs errors
  }
  return { ok: true, freeBytes: minFreeBytes * 2, requiredBytes: minFreeBytes };
}

/**
 * 6. Auto-Cleanup of Orphaned Render Jobs:
 * Purges abandoned /tmp/framescript-renders/job_* folders older than maxAgeMs (default 24h) on startup.
 */
export function purgeOrphanedRenderJobs(
  renderRoot: string,
  maxAgeMs = 24 * 60 * 60 * 1000,
  nowMs = Date.now(),
): number {
  if (!fs.existsSync(renderRoot)) return 0;
  let purged = 0;
  try {
    const entries = fs.readdirSync(renderRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.startsWith('job_')) continue;
      const fullPath = path.join(renderRoot, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        if (nowMs - stat.mtimeMs > maxAgeMs) {
          fs.rmSync(fullPath, { recursive: true, force: true });
          purged++;
        }
      } catch {
        // ignore individual folder errors
      }
    }
  } catch {
    // ignore root read errors
  }
  return purged;
}

/**
 * 9. Frame-Skip Glitch Detector:
 * Validates that an encoded scene segment has a non-zero valid duration.
 */
export function isValidSegmentDuration(durationSec: number | undefined, minExpectedSec = 0.25): boolean {
  return typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec >= minExpectedSec;
}
