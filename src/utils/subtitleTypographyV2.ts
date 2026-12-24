import type { SceneItem, SubtitleSettings } from '../types/video';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * 31. Dynamic Karaoke Pill Tracking
 * Smoothly interpolates a rounded pill rect from the previous active word to the current word.
 */
export interface PillRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function interpolateKaraokePill(
  prevRect: PillRect | null,
  currRect: PillRect,
  hopProgress: number,
): PillRect {
  if (!prevRect) return currRect;
  const t = 1 - Math.pow(1 - clamp(hopProgress, 0, 1), 3);
  return {
    x: prevRect.x + (currRect.x - prevRect.x) * t,
    y: prevRect.y + (currRect.y - prevRect.y) * t,
    w: prevRect.w + (currRect.w - prevRect.w) * t,
    h: prevRect.h + (currRect.h - prevRect.h) * t,
  };
}

/**
 * 32. Subtitle Safe-Margin Grid Overlay
 * Draws broadcast/social safe-margin guides on the preview canvas.
 */
export function renderSubtitleSafeMarginGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  enabled?: boolean,
): void {
  if (!enabled) return;
  const padX = Math.round(width * 0.08);
  const padY = Math.round(height * 0.10);
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(padX, padY, width - padX * 2, height - padY * 2);

  // Center crosshair
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
  ctx.beginPath();
  ctx.moveTo(width / 2, padY);
  ctx.lineTo(width / 2, height - padY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * 33. Custom Stroke / Outline & Shadow Controls
 */
export function resolveSubtitleStrokeAndShadow(subtitles: SubtitleSettings): {
  outlineWidth: number;
  shadowBlur: number;
  shadowOffsetY: number;
} {
  return {
    outlineWidth: clamp(subtitles.outlineWidth ?? 3, 0, 8),
    shadowBlur: clamp(subtitles.shadowBlur ?? 8, 0, 24),
    shadowOffsetY: clamp(subtitles.shadowOffsetY ?? 2, 0, 10),
  };
}

/**
 * 34. Right-to-Left (RTL) Script Support (Urdu / Arabic detection)
 */
const RTL_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function detectRtlDirection(text: string, preference: 'ltr' | 'rtl' | 'auto' = 'auto'): 'ltr' | 'rtl' {
  if (preference === 'rtl') return 'rtl';
  if (preference === 'ltr') return 'ltr';
  return RTL_CHAR_RE.test(text || '') ? 'rtl' : 'ltr';
}

/**
 * 35. Automatic Number Formatting Rules (Indian vs International)
 */
export function formatCalloutNumbers(
  text: string,
  style: 'indian' | 'international' = 'indian',
): string {
  if (!text) return '';
  if (style === 'indian') {
    return text
      .replace(/\$(\d+(?:\.\d+)?)\s*M\b/gi, (_, n: string) => `₹${Math.round(Number(n) * 8.4)} Cr`)
      .replace(/\b(\d+(?:\.\d+)?)\s*million\b/gi, (_, n: string) => `${Number(n) * 10} Lakh`);
  }
  return text
    .replace(/₹\s*(\d+(?:\.\d+)?)\s*(?:Cr|Crore)\b/gi, (_, n: string) => `$${(Number(n) / 8.4).toFixed(1)}M`)
    .replace(/\b(\d+(?:\.\d+)?)\s*Lakh\b/gi, (_, n: string) => `${(Number(n) / 10).toFixed(1)}M`);
}

/**
 * 36. Keyword Auto-Bold Dictionary
 */
export const DEFAULT_AUTO_BOLD_KEYWORDS = [
  'crash',
  'profit',
  'secret',
  'ban',
  'billion',
  'crore',
  'scam',
  'monopoly',
  'record',
  'free',
];

export function isAutoBoldKeyword(word: string, customList?: string[]): boolean {
  const clean = (word || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return false;
  const list = customList && customList.length > 0 ? customList : DEFAULT_AUTO_BOLD_KEYWORDS;
  return list.some((k) => k.toLowerCase().trim() === clean);
}

/**
 * 37. Line-Width Character Cap Slider (18..45 chars per line)
 */
export function wrapCaptionByCharCap(text: string, maxCharsPerLine = 32): string[] {
  const cap = clamp(Math.round(maxCharsPerLine || 32), 18, 45);
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= cap) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * 38. Subtitle Fade / Pop-In Animation Picker
 */
export interface CueEntranceState {
  alpha: number;
  offsetY: number;
  scale: number;
  visibleCharRatio: number;
}

export function computeCueEntranceTransform(
  animation: SubtitleSettings['cueAnimation'],
  elapsedInCueSec: number,
): CueEntranceState {
  const t = clamp(elapsedInCueSec / 0.22, 0, 1);
  if (!animation || animation === 'instant') {
    return { alpha: 1, offsetY: 0, scale: 1, visibleCharRatio: 1 };
  }
  if (animation === 'slide-up') {
    const ease = 1 - Math.pow(1 - t, 3);
    return { alpha: ease, offsetY: Math.round((1 - ease) * 18), scale: 1, visibleCharRatio: 1 };
  }
  if (animation === 'pop-bounce') {
    const overshoot = t < 0.7 ? (t / 0.7) * 1.12 : 1.12 - ((t - 0.7) / 0.3) * 0.12;
    return { alpha: Math.min(1, t * 2), offsetY: 0, scale: Number(overshoot.toFixed(3)), visibleCharRatio: 1 };
  }
  // typewriter
  return { alpha: 1, offsetY: 0, scale: 1, visibleCharRatio: clamp(elapsedInCueSec / 0.45, 0.1, 1) };
}

/**
 * 39. Burned-In vs. Soft-Track Export Toggle
 */
export function shouldBurnSubtitlesInExport(subtitles: SubtitleSettings): boolean {
  return subtitles.exportMode !== 'soft-track';
}

/**
 * 40. Click-to-Seek from Caption Transcript
 */
export interface ClickableTranscriptWord {
  sceneId: string;
  sceneIndex: number;
  word: string;
  globalTimeSec: number;
}

export function buildClickableTranscriptWords(scenes: SceneItem[]): ClickableTranscriptWord[] {
  const out: ClickableTranscriptWord[] = [];
  let cursor = 0;
  scenes.forEach((scene, sceneIndex) => {
    const dur = Math.max(0.5, scene.duration || 3);
    if (scene.wordTimings && scene.wordTimings.length > 0) {
      for (const wt of scene.wordTimings) {
        out.push({
          sceneId: scene.id,
          sceneIndex,
          word: wt.word,
          globalTimeSec: Number((cursor + Math.max(0, wt.startSec)).toFixed(3)),
        });
      }
    } else {
      const words = (scene.subtitleText || scene.narration || '').trim().split(/\s+/).filter(Boolean);
      const step = words.length > 0 ? dur / words.length : dur;
      words.forEach((word, wIdx) => {
        out.push({
          sceneId: scene.id,
          sceneIndex,
          word,
          globalTimeSec: Number((cursor + wIdx * step).toFixed(3)),
        });
      });
    }
    cursor += dur;
  });
  return out;
}
