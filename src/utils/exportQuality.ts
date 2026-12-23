import type { AspectRatio, ExportFps, ExportQuality, ExportResolution } from '../types/video.ts';

/** Shared by the browser exporter and the render server so both agree on every export setting. */

export interface ExportResolutionOption {
  id: ExportResolution;
  label: string;
  /** Length of the shorter canvas side in pixels (720 for 1280x720, 2160 for 3840x2160). */
  shortSide: number;
}

export const EXPORT_RESOLUTIONS: ExportResolutionOption[] = [
  { id: '360p', label: '360p Low', shortSide: 360 },
  { id: '480p', label: '480p SD', shortSide: 480 },
  { id: '720p', label: '720p HD', shortSide: 720 },
  { id: '1080p', label: '1080p Full HD', shortSide: 1080 },
  { id: '1440p', label: '1440p 2K', shortSide: 1440 },
  { id: '2160p', label: '2160p 4K', shortSide: 2160 },
];

export const EXPORT_FPS_OPTIONS: ExportFps[] = [15, 24, 30, 60];
export const DEFAULT_EXPORT_FPS: ExportFps = 24;
export const DEFAULT_EXPORT_QUALITY: ExportQuality = 'high';

export interface ExportQualityProfile {
  id: ExportQuality;
  label: string;
  description: string;
  /** x264 constant rate factor: lower means higher quality and a bigger file. */
  crf: number;
  /** x264 speed preset: slower presets compress better. */
  preset: 'veryfast' | 'faster' | 'medium';
  /** JPEG quality of each rendered frame before x264 sees it. */
  jpegQuality: number;
  audioKbps: number;
  /** Multiplier for the browser MediaRecorder fallback bitrate. */
  browserBitrateScale: number;
  /** Relative x264 encode cost, used for time estimates and timeouts. */
  encodeCost: number;
}

export const EXPORT_QUALITY_PROFILES: Record<ExportQuality, ExportQualityProfile> = {
  draft: {
    id: 'draft',
    label: 'Draft',
    description: 'Tiny file, quick preview or WhatsApp share',
    crf: 30,
    preset: 'veryfast',
    jpegQuality: 0.7,
    audioKbps: 96,
    browserBitrateScale: 0.35,
    encodeCost: 0.6,
  },
  low: {
    id: 'low',
    label: 'Low',
    description: 'Small file, slightly softer picture',
    crf: 25,
    preset: 'veryfast',
    jpegQuality: 0.82,
    audioKbps: 128,
    browserBitrateScale: 0.6,
    encodeCost: 0.8,
  },
  standard: {
    id: 'standard',
    label: 'Standard',
    description: 'Fastest render, smaller file',
    crf: 19,
    preset: 'veryfast',
    jpegQuality: 0.92,
    audioKbps: 192,
    browserBitrateScale: 1,
    encodeCost: 1,
  },
  high: {
    id: 'high',
    label: 'High',
    description: 'Recommended for YouTube',
    crf: 17,
    preset: 'faster',
    jpegQuality: 0.96,
    audioKbps: 256,
    browserBitrateScale: 1.5,
    encodeCost: 1.5,
  },
  max: {
    id: 'max',
    label: 'Max',
    description: 'Near-lossless, slowest render',
    crf: 14,
    preset: 'medium',
    jpegQuality: 0.98,
    audioKbps: 320,
    browserBitrateScale: 2.2,
    encodeCost: 3,
  },
};

export function isExportQuality(value: unknown): value is ExportQuality {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(EXPORT_QUALITY_PROFILES, value);
}

export function isExportResolution(value: unknown): value is ExportResolution {
  return EXPORT_RESOLUTIONS.some((r) => r.id === value);
}

export function normalizeExportFps(value: unknown): ExportFps {
  const n = Number(value);
  return n === 15 || n === 30 || n === 60 ? n : DEFAULT_EXPORT_FPS;
}

/** Canvas size for an aspect ratio and resolution. A 1:1 canvas follows the chosen resolution too. */
export function getExportDimensions(
  aspectRatio: AspectRatio,
  resolution: ExportResolution = '720p',
): { width: number; height: number } {
  const short = EXPORT_RESOLUTIONS.find((r) => r.id === resolution)?.shortSide ?? 720;
  const long = Math.round((short * 16) / 9 / 2) * 2;
  switch (aspectRatio) {
    case '9:16':
      return { width: short, height: long };
    case '1:1':
      return { width: short, height: short };
    case '16:9':
    default:
      return { width: long, height: short };
  }
}

/**
 * JPEG quality for a frame. Large frames are capped so one 4K frame stays below the server's
 * per-frame upload limit (4 MB).
 */
export function getFrameJpegQuality(quality: ExportQuality, resolution: ExportResolution): number {
  const base = EXPORT_QUALITY_PROFILES[quality].jpegQuality;
  const short = EXPORT_RESOLUTIONS.find((r) => r.id === resolution)?.shortSide ?? 720;
  return short >= 1440 ? Math.min(base, 0.95) : base;
}

/** Wall-clock timeout for encoding one scene, scaled by frames, pixels and preset speed. */
export function getSceneEncodeTimeoutMs(
  frameCount: number,
  width: number,
  height: number,
  quality: ExportQuality,
): number {
  const pixelFactor = Math.max(1, (width * height) / (1920 * 1080));
  const cost = EXPORT_QUALITY_PROFILES[quality].encodeCost;
  const perFrameMs = 500 * pixelFactor * cost;
  return Math.min(60 * 60_000, Math.max(180_000, Math.round(frameCount * perFrameMs)));
}

export type ExportEffort = 'normal' | 'slow' | 'very-slow';

/** Rough render-time class shown next to the export settings. */
export function getExportEffort(
  resolution: ExportResolution,
  fps: ExportFps,
  quality: ExportQuality,
): ExportEffort {
  const short = EXPORT_RESOLUTIONS.find((r) => r.id === resolution)?.shortSide ?? 720;
  const score =
    ((short * short) / (1080 * 1080)) * (fps / 24) * EXPORT_QUALITY_PROFILES[quality].encodeCost;
  if (score <= 2.2) return 'normal';
  if (score <= 6) return 'slow';
  return 'very-slow';
}
