export interface FaceBoxNorm {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export interface FocalCropResult {
  objectPositionX: number; // 0..100%
  objectPositionY: number; // 0..100%
  cssObjectPosition: string;
}

export type KenBurnsPresetId = 'slow-zoom-in' | 'slow-pan-left' | 'slow-pan-right' | 'gentle-drift';

export interface KenBurnsPreset {
  id: KenBurnsPresetId;
  label: string;
  startScale: number;
  endScale: number;
  startX: number; // % offset
  endX: number;
  startY: number;
  endY: number;
}

export interface HeadlineHighlightState {
  progress: number; // 0..1
  widthPct: number;
  colorRgba: string;
  headlineText: string;
}

export interface SourceChipSpec {
  visible: boolean;
  text: string;
  corner: 'bottom-left' | 'bottom-right' | 'top-left';
  bgRgba: string;
  textHex: string;
}

export interface MediaBundleEntry {
  kind: 'image' | 'audio' | 'font';
  sourceRef: string;
  bundlePath: string;
}

export interface ProjectMediaBundleManifest {
  projectName: string;
  totalAssets: number;
  entries: MediaBundleEntry[];
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

// 56. Smart Focal-Point Framing
export function computeSmartFocalCrop(faceBox?: FaceBoxNorm | null): FocalCropResult {
  if (!faceBox) {
    return { objectPositionX: 50, objectPositionY: 28, cssObjectPosition: '50% 28%' };
  }
  const cx = clamp((faceBox.x + faceBox.w * 0.5) * 100, 15, 85);
  const cy = clamp((faceBox.y + faceBox.h * 0.35) * 100, 12, 80);
  const x = Math.round(cx);
  const y = Math.round(cy);
  return { objectPositionX: x, objectPositionY: y, cssObjectPosition: `${x}% ${y}%` };
}

// 57. Subtle Documentary Ken Burns Presets
export const DOCUMENTARY_KEN_BURNS_PRESETS: Record<KenBurnsPresetId, KenBurnsPreset> = {
  'slow-zoom-in': { id: 'slow-zoom-in', label: 'Slow Zoom In', startScale: 1.0, endScale: 1.08, startX: 0, endX: 0, startY: 0, endY: -1.5 },
  'slow-pan-left': { id: 'slow-pan-left', label: 'Slow Pan Left', startScale: 1.06, endScale: 1.06, startX: 2.5, endX: -2.5, startY: 0, endY: 0 },
  'slow-pan-right': { id: 'slow-pan-right', label: 'Slow Pan Right', startScale: 1.06, endScale: 1.06, startX: -2.5, endX: 2.5, startY: 0, endY: 0 },
  'gentle-drift': { id: 'gentle-drift', label: 'Gentle Drift', startScale: 1.02, endScale: 1.06, startX: -1.2, endX: 1.2, startY: 0.8, endY: -0.8 },
};

export function sampleKenBurnsFrame(presetId: KenBurnsPresetId, t: number): { scale: number; xPct: number; yPct: number } {
  const p = DOCUMENTARY_KEN_BURNS_PRESETS[presetId] || DOCUMENTARY_KEN_BURNS_PRESETS['slow-zoom-in'];
  const u = clamp(t, 0, 1);
  return {
    scale: Number((p.startScale + (p.endScale - p.startScale) * u).toFixed(4)),
    xPct: Number((p.startX + (p.endX - p.startX) * u).toFixed(2)),
    yPct: Number((p.startY + (p.endY - p.startY) * u).toFixed(2)),
  };
}

// 58. Newspaper & Filing Headline Highlighter
export function computeHeadlineMarkerSweep(
  headlineText: string,
  elapsedSec: number,
  sweepDurationSec = 0.9,
  colorRgba = 'rgba(250, 204, 21, 0.45)',
): HeadlineHighlightState {
  const progress = clamp(elapsedSec / Math.max(0.1, sweepDurationSec), 0, 1);
  return {
    progress: Number(progress.toFixed(3)),
    widthPct: Math.round(progress * 100),
    colorRgba,
    headlineText: (headlineText || '').trim(),
  };
}

// 59. Auto On-Screen Source Chip
export function buildOnScreenSourceChip(input: {
  sourceLabel?: string;
  sourceUrl?: string;
  corner?: SourceChipSpec['corner'];
}): SourceChipSpec {
  let label = (input.sourceLabel || '').trim();
  if (!label && input.sourceUrl) {
    try {
      label = new URL(input.sourceUrl).hostname.replace(/^www\./, '');
    } catch {
      label = '';
    }
  }
  const visible = label.length > 0;
  return {
    visible,
    text: visible ? (label.toLowerCase().startsWith('source:') ? label : `Source: ${label}`) : '',
    corner: input.corner || 'bottom-left',
    bgRgba: 'rgba(15, 23, 42, 0.78)',
    textHex: '#E2E8F0',
  };
}

// 60. Project Media Bundler
export function buildProjectMediaBundleManifest(input: {
  projectName: string;
  imageUrls: string[];
  audioRefs: string[];
  fontFiles: string[];
}): ProjectMediaBundleManifest {
  const entries: MediaBundleEntry[] = [];
  const addUnique = (kind: MediaBundleEntry['kind'], folder: string, list: string[], fallbackExt: string) => {
    const seen = new Set<string>();
    let idx = 1;
    for (const raw of list) {
      const ref = (raw || '').trim();
      if (!ref || seen.has(ref)) continue;
      seen.add(ref);
      const extMatch = ref.match(/\.([a-z0-9]{2,5})(?:[?#]|$)/i);
      const ext = extMatch ? extMatch[1].toLowerCase() : fallbackExt;
      entries.push({
        kind,
        sourceRef: ref,
        bundlePath: `${folder}/${kind}_${String(idx).padStart(3, '0')}.${ext}`,
      });
      idx++;
    }
  };

  addUnique('image', 'images', input.imageUrls || [], 'jpg');
  addUnique('audio', 'audio', input.audioRefs || [], 'wav');
  addUnique('font', 'fonts', input.fontFiles || [], 'ttf');

  return {
    projectName: (input.projectName || 'frame-script-project').trim(),
    totalAssets: entries.length,
    entries,
  };
}
