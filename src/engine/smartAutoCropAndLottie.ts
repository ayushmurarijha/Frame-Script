/**
 * Upgrade #9 (v40): Smart Auto-Crop for 9:16 Shorts & Interactive SVG/Lottie Overlay Engine
 * 1) Subject-aware 9:16 vertical crop calculator with temporal pan smoothing and
 *    FFmpeg `crop=` filter generation for converting 16:9 scenes into Shorts/Reels.
 * 2) Lottie JSON metadata parser, frame-clock evaluator, and safe SVG overlay
 *    descriptor builder for vector animations on the preview/export canvas.
 */

export interface SubjectFocusBox {
  /** Normalized 0..1 center X of the primary subject (e.g. speaker face) */
  centerX: number;
  /** Normalized 0..1 center Y of the primary subject */
  centerY: number;
  /** Optional normalized width/height of the subject */
  width?: number;
  height?: number;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Computes a target-aspect (default 9:16) crop rectangle inside a source frame
 * centered on `subject`, clamped strictly within source bounds.
 */
export function computeSmartAutoCropRect(
  sourceWidth: number,
  sourceHeight: number,
  subject: SubjectFocusBox = { centerX: 0.5, centerY: 0.45 },
  targetAspect = 9 / 16,
): CropRect {
  const srcW = Math.max(2, Math.round(sourceWidth));
  const srcH = Math.max(2, Math.round(sourceHeight));
  const srcAspect = srcW / srcH;

  let cropW: number;
  let cropH: number;

  if (srcAspect > targetAspect) {
    // Source is wider than 9:16 (e.g. 16:9 -> 9:16): keep full height, crop width
    cropH = srcH;
    cropW = Math.min(srcW, Math.round(srcH * targetAspect));
  } else {
    // Source is taller than target: keep full width, crop height
    cropW = srcW;
    cropH = Math.min(srcH, Math.round(srcW / targetAspect));
  }

  // Ensure even dimensions for H.264 / yuv420p compatibility
  cropW = Math.max(2, cropW - (cropW % 2));
  cropH = Math.max(2, cropH - (cropH % 2));

  const targetCx = clamp(subject.centerX, 0, 1) * srcW;
  const targetCy = clamp(subject.centerY, 0, 1) * srcH;

  const x = Math.round(clamp(targetCx - cropW / 2, 0, srcW - cropW));
  const y = Math.round(clamp(targetCy - cropH / 2, 0, srcH - cropH));

  return { x, y, width: cropW, height: cropH };
}

/**
 * Smooths a sequence of per-frame CropRects using exponential moving average (EMA)
 * so subject tracking pans cinematically instead of jittering.
 */
export function smoothAutoCropTrack(rects: CropRect[], alpha = 0.18): CropRect[] {
  if (rects.length <= 1) return rects.map((r) => ({ ...r }));
  const a = clamp(alpha, 0.02, 1);
  const out: CropRect[] = [{ ...rects[0] }];
  let prevX = rects[0].x;
  let prevY = rects[0].y;

  for (let i = 1; i < rects.length; i++) {
    const r = rects[i];
    prevX = prevX + (r.x - prevX) * a;
    prevY = prevY + (r.y - prevY) * a;
    out.push({
      x: Math.round(prevX),
      y: Math.round(prevY),
      width: r.width,
      height: r.height,
    });
  }
  return out;
}

/**
 * Builds an FFmpeg video filter string for cropping and scaling to 9:16 Shorts output.
 */
export function buildAutoCropFfmpegFilter(rect: CropRect, outWidth = 1080, outHeight = 1920): string {
  return `crop=${rect.width}:${rect.height}:${rect.x}:${rect.y},scale=${outWidth}:${outHeight}:flags=lanczos`;
}

// ==============================================================================
// Interactive SVG / Lottie Overlay Engine
// ==============================================================================

export interface LottieMetadata {
  version: string;
  frameRate: number;
  inPoint: number;
  outPoint: number;
  totalFrames: number;
  durationSec: number;
  width: number;
  height: number;
  layerCount: number;
}

/**
 * Parses and validates a raw Lottie JSON object or string into structured metadata.
 */
export function parseLottieMetadata(input: string | Record<string, unknown>): LottieMetadata | null {
  let obj: Record<string, unknown>;
  if (typeof input === 'string') {
    try {
      obj = JSON.parse(input) as Record<string, unknown>;
    } catch {
      return null;
    }
  } else if (input && typeof input === 'object') {
    obj = input;
  } else {
    return null;
  }

  const fr = Number(obj.fr);
  const ip = Number(obj.ip ?? 0);
  const op = Number(obj.op);
  const w = Number(obj.w);
  const h = Number(obj.h);
  const layers = Array.isArray(obj.layers) ? obj.layers : null;

  if (!Number.isFinite(fr) || fr <= 0 || !Number.isFinite(op) || op <= ip || !Number.isFinite(w) || !Number.isFinite(h) || !layers) {
    return null;
  }

  const totalFrames = Math.max(1, op - ip);
  return {
    version: typeof obj.v === 'string' ? obj.v : 'unknown',
    frameRate: fr,
    inPoint: ip,
    outPoint: op,
    totalFrames,
    durationSec: Number((totalFrames / fr).toFixed(3)),
    width: Math.round(w),
    height: Math.round(h),
    layerCount: layers.length,
  };
}

/**
 * Evaluates the exact Lottie frame number for a given scene timestamp.
 */
export function evaluateLottieFrameAtTime(
  meta: LottieMetadata,
  sceneTimeSec: number,
  options: { startOffsetSec?: number; speed?: number; loop?: boolean } = {},
): number {
  const offset = options.startOffsetSec ?? 0;
  const speed = clamp(options.speed ?? 1, 0.1, 4);
  const loop = options.loop ?? true;
  const localSec = Math.max(0, (sceneTimeSec - offset) * speed);
  const rawFrames = localSec * meta.frameRate;

  if (loop) {
    return Number((meta.inPoint + (rawFrames % meta.totalFrames)).toFixed(2));
  }
  return Number(Math.min(meta.outPoint, meta.inPoint + rawFrames).toFixed(2));
}

/**
 * Strips `<script>` tags and inline `on*=` event handlers from user-supplied SVG markup
 * so it can be safely converted into a data URI / Image for canvas compositing.
 */
export function sanitizeSvgOverlayMarkup(rawSvg: string): string {
  const trimmed = (rawSvg || '').trim();
  if (!trimmed.toLowerCase().includes('<svg')) return '';
  return trimmed
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}
