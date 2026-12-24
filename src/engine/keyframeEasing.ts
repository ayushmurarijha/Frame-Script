/**
 * Upgrade #2 (v33): Keyframe Animation Curves (Cubic Bezier Easing Engine)
 * Evaluates smooth cubic-bezier easing curves and multi-point keyframe tracks
 * for scale, position (offsetX/offsetY), opacity, and rotation on any scene.
 */

export type EasingPresetId =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'snappy'
  | 'cinematic'
  | 'overshoot';

export type CubicBezierTuple = [number, number, number, number];

export const EASING_PRESETS: Record<EasingPresetId, CubicBezierTuple> = {
  linear: [0, 0, 1, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
  snappy: [0.2, 0.9, 0.25, 1],
  cinematic: [0.22, 1, 0.36, 1],
  overshoot: [0.34, 1.56, 0.64, 1],
};

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function sampleBezier(a: number, b: number, t: number): number {
  return ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
}

function sampleBezierDerivative(a: number, b: number, t: number): number {
  return (3 * (1 - 3 * b + 3 * a) * t + 2 * (3 * b - 6 * a)) * t + 3 * a;
}

/**
 * Evaluates a CSS-compatible cubic-bezier(x1, y1, x2, y2) curve at progress x in [0, 1].
 */
export function evaluateCubicBezier(x: number, bezier: CubicBezierTuple): number {
  const [x1, y1, x2, y2] = bezier;
  const clampedX = clamp01(x);
  if (clampedX <= 0) return 0;
  if (clampedX >= 1) return 1;
  if (x1 === y1 && x2 === y2) return clampedX; // linear fast-path

  // Newton-Raphson with binary-search fallback for t(x)
  let t = clampedX;
  for (let i = 0; i < 6; i++) {
    const err = sampleBezier(x1, x2, t) - clampedX;
    if (Math.abs(err) < 1e-6) break;
    const slope = sampleBezierDerivative(x1, x2, t);
    if (Math.abs(slope) < 1e-6) break;
    t = clamp01(t - err / slope);
  }

  // Refine with binary search if needed
  let lo = 0;
  let hi = 1;
  if (Math.abs(sampleBezier(x1, x2, t) - clampedX) > 1e-4) {
    t = clampedX;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) * 0.5;
      const val = sampleBezier(x1, x2, mid);
      if (val < clampedX) lo = mid;
      else hi = mid;
      t = mid;
    }
  }

  return sampleBezier(y1, y2, t);
}

export function applyEasingPreset(progress01: number, preset: EasingPresetId = 'cinematic'): number {
  const tuple = EASING_PRESETS[preset] || EASING_PRESETS.cinematic;
  return evaluateCubicBezier(progress01, tuple);
}

export interface SceneKeyframePoint {
  timeSec: number;
  scale?: number;
  offsetX?: number;
  offsetY?: number;
  opacity?: number;
  rotationDeg?: number;
  easing?: EasingPresetId;
  bezier?: CubicBezierTuple;
}

export interface EvaluatedTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  opacity: number;
  rotationDeg: number;
}

const DEFAULT_TRANSFORM: EvaluatedTransform = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  opacity: 1,
  rotationDeg: 0,
};

function interpolateProp(
  sorted: SceneKeyframePoint[],
  prop: keyof EvaluatedTransform,
  timeSec: number,
  defaultVal: number,
  fallbackPreset: EasingPresetId,
): number {
  const defined = sorted.filter((k) => typeof k[prop] === 'number');
  if (defined.length === 0) return defaultVal;
  if (timeSec <= defined[0].timeSec) return defined[0][prop] as number;
  const last = defined[defined.length - 1];
  if (timeSec >= last.timeSec) return last[prop] as number;

  for (let i = 0; i < defined.length - 1; i++) {
    const a = defined[i];
    const b = defined[i + 1];
    if (timeSec >= a.timeSec && timeSec <= b.timeSec) {
      const span = Math.max(1e-5, b.timeSec - a.timeSec);
      const rawT = (timeSec - a.timeSec) / span;
      const curve = b.bezier || EASING_PRESETS[b.easing || a.easing || fallbackPreset] || EASING_PRESETS.cinematic;
      const easedT = evaluateCubicBezier(rawT, curve);
      const vA = a[prop] as number;
      const vB = b[prop] as number;
      return vA + (vB - vA) * easedT;
    }
  }
  return defaultVal;
}

/**
 * Evaluates a scene's keyframe list at localTimeSec, returning smooth interpolated transform values.
 */
export function evaluateSceneKeyframes(
  keyframes: SceneKeyframePoint[] | undefined,
  localTimeSec: number,
  fallbackPreset: EasingPresetId = 'cinematic',
): EvaluatedTransform {
  if (!keyframes || keyframes.length === 0) {
    return { ...DEFAULT_TRANSFORM };
  }
  const sorted = [...keyframes].sort((a, b) => a.timeSec - b.timeSec);
  return {
    scale: Number(interpolateProp(sorted, 'scale', localTimeSec, 1, fallbackPreset).toFixed(4)),
    offsetX: Number(interpolateProp(sorted, 'offsetX', localTimeSec, 0, fallbackPreset).toFixed(2)),
    offsetY: Number(interpolateProp(sorted, 'offsetY', localTimeSec, 0, fallbackPreset).toFixed(2)),
    opacity: Number(clamp01(interpolateProp(sorted, 'opacity', localTimeSec, 1, fallbackPreset)).toFixed(4)),
    rotationDeg: Number(interpolateProp(sorted, 'rotationDeg', localTimeSec, 0, fallbackPreset).toFixed(2)),
  };
}
