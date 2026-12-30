export interface SubtitleBatch16Scene {
  id: string;
  duration?: number;
  narration?: string;
  subtitleText?: string;
  englishSubtitle?: string;
  hindiSubtitle?: string;
}

export interface CpsAlertFinding {
  sceneIndex: number;
  sceneId: string;
  cps: number;
  maxCps: number;
  message: string;
}

export interface BatchReplaceResult<T extends SubtitleBatch16Scene> {
  scenes: T[];
  totalReplacements: number;
  affectedSceneCount: number;
}

export interface MultiLanguageSrtPack {
  hinglishSrt: string;
  englishSrt: string;
  hindiSrt: string;
}

export type SubtitleExportMode = 'burn-in' | 'soft-srt' | 'both';

export interface SubtitleExportModeConfig {
  mode: SubtitleExportMode;
  burnInOnCanvas: boolean;
  emitSidecarSrt: boolean;
  label: string;
}

export interface SubtitleBackdropPillStyle {
  opacity: number;
  backgroundRgba: string;
  readabilityTier: 'transparent' | 'subtle' | 'high-contrast';
}

// 76. Reading Speed (CPS) Alert (> 20 chars/sec)
export function checkSubtitleReadingSpeedCps(
  scenes: SubtitleBatch16Scene[],
  maxCps = 20,
): CpsAlertFinding[] {
  const findings: CpsAlertFinding[] = [];
  scenes.forEach((sc, idx) => {
    const text = (sc.subtitleText || sc.narration || '').trim();
    if (!text) return;
    const dur = Math.max(0.2, Number(sc.duration || 3));
    const cps = Number((text.length / dur).toFixed(1));
    if (cps > maxCps) {
      findings.push({
        sceneIndex: idx,
        sceneId: sc.id,
        cps,
        maxCps,
        message: `Scene ${idx + 1} subtitle runs at ${cps} CPS (above ${maxCps} CPS limit). Split into shorter cues.`,
      });
    }
  });
  return findings;
}

// 77. Batch Find & Replace Across Subtitles
export function batchFindReplaceSubtitles<T extends SubtitleBatch16Scene>(
  scenes: T[],
  findText: string,
  replaceText: string,
  caseSensitive = false,
): BatchReplaceResult<T> {
  const needle = (findText || '').trim();
  if (!needle) return { scenes, totalReplacements: 0, affectedSceneCount: 0 };
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped, caseSensitive ? 'g' : 'gi');

  let totalReplacements = 0;
  let affectedSceneCount = 0;

  const updated = scenes.map((sc) => {
    const sub = sc.subtitleText || '';
    const narr = sc.narration || '';
    const subCount = (sub.match(re) || []).length;
    const narrCount = (narr.match(re) || []).length;
    if (subCount === 0 && narrCount === 0) return sc;
    totalReplacements += subCount + narrCount;
    affectedSceneCount++;
    return {
      ...sc,
      subtitleText: sub ? sub.replace(re, replaceText) : sc.subtitleText,
      narration: narr ? narr.replace(re, replaceText) : sc.narration,
    };
  });

  return { scenes: updated, totalReplacements, affectedSceneCount };
}

// 78. Multi-Language SRT Export
function fmtSrtTime(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function buildSingleSrt(scenes: SubtitleBatch16Scene[], pickText: (sc: SubtitleBatch16Scene) => string): string {
  const blocks: string[] = [];
  let cursor = 0;
  let cueIndex = 1;
  for (const sc of scenes) {
    const dur = Math.max(0.5, Number(sc.duration || 3));
    const text = pickText(sc).trim();
    if (text) {
      blocks.push(`${cueIndex}\n${fmtSrtTime(cursor)} --> ${fmtSrtTime(cursor + dur)}\n${text}`);
      cueIndex++;
    }
    cursor += dur;
  }
  return blocks.join('\n\n');
}

export function buildMultiLanguageSrtPack(scenes: SubtitleBatch16Scene[]): MultiLanguageSrtPack {
  return {
    hinglishSrt: buildSingleSrt(scenes, (sc) => sc.subtitleText || sc.narration || ''),
    englishSrt: buildSingleSrt(scenes, (sc) => sc.englishSubtitle || sc.subtitleText || sc.narration || ''),
    hindiSrt: buildSingleSrt(scenes, (sc) => sc.hindiSubtitle || ''),
  };
}

// 79. Burn-In vs Soft-SRT Toggle
export function resolveSubtitleExportMode(mode: SubtitleExportMode): SubtitleExportModeConfig {
  if (mode === 'soft-srt') {
    return { mode, burnInOnCanvas: false, emitSidecarSrt: true, label: 'Clean MP4 + Soft .SRT' };
  }
  if (mode === 'both') {
    return { mode, burnInOnCanvas: true, emitSidecarSrt: true, label: 'Burn-In MP4 + Sidecar .SRT' };
  }
  return { mode: 'burn-in', burnInOnCanvas: true, emitSidecarSrt: false, label: 'Burn-In Subtitles Only' };
}

// 80. Subtitle Background Pill Opacity Slider
export function buildSubtitleBackdropPillStyle(
  opacity01: number,
  baseRgb = '15, 23, 42',
): SubtitleBackdropPillStyle {
  const opacity = Number(Math.min(1, Math.max(0, opacity01)).toFixed(2));
  const readabilityTier: SubtitleBackdropPillStyle['readabilityTier'] =
    opacity === 0 ? 'transparent' : opacity < 0.6 ? 'subtle' : 'high-contrast';
  return {
    opacity,
    backgroundRgba: `rgba(${baseRgb}, ${opacity})`,
    readabilityTier,
  };
}
