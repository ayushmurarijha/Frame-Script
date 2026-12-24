/**
 * Upgrade #8 (v39): Word-Level Drag-to-Retiming & Custom Local Font Loader
 * 1) Allows dragging individual word start/end boundaries on the waveform or
 *    shifting subsequent words while enforcing monotonic non-overlapping timings.
 * 2) Parses and registers local .ttf / .otf / .woff2 / .woff fonts dropped into
 *    public/assets/fonts/ for immediate use on canvas subtitles and thumbnails.
 */

export interface WordTimingEntry {
  word: string;
  startSec: number;
  endSec: number;
}

const MIN_WORD_DUR_SEC = 0.06;

function roundMs(sec: number): number {
  return Number(Math.max(0, sec).toFixed(3));
}

/**
 * Drags a single word's start or end boundary by `deltaSec`, clamping against
 * neighboring words, minimum word duration (60ms), and sceneDurationSec.
 */
export function nudgeWordBoundary(
  timings: WordTimingEntry[],
  wordIndex: number,
  edge: 'start' | 'end',
  deltaSec: number,
  sceneDurationSec: number,
): WordTimingEntry[] {
  if (wordIndex < 0 || wordIndex >= timings.length || !Number.isFinite(deltaSec)) {
    return timings.map((t) => ({ ...t }));
  }

  const maxDur = Math.max(MIN_WORD_DUR_SEC, sceneDurationSec || 10);
  const next = timings.map((t) => ({ ...t }));
  const curr = next[wordIndex];
  const prev = wordIndex > 0 ? next[wordIndex - 1] : null;
  const after = wordIndex < next.length - 1 ? next[wordIndex + 1] : null;

  if (edge === 'start') {
    const minStart = prev ? prev.endSec : 0;
    const maxStart = Math.max(minStart, curr.endSec - MIN_WORD_DUR_SEC);
    curr.startSec = roundMs(Math.max(minStart, Math.min(maxStart, curr.startSec + deltaSec)));
  } else {
    const maxEnd = after ? after.startSec : maxDur;
    const minEnd = Math.min(maxEnd, curr.startSec + MIN_WORD_DUR_SEC);
    curr.endSec = roundMs(Math.max(minEnd, Math.min(maxEnd, curr.endSec + deltaSec)));
  }

  return next;
}

/**
 * Shifts a word and all following words by `deltaSec`, clamping to [prevEnd, sceneDurationSec].
 */
export function shiftWordTimingsFromIndex(
  timings: WordTimingEntry[],
  fromIndex: number,
  deltaSec: number,
  sceneDurationSec: number,
): WordTimingEntry[] {
  if (fromIndex < 0 || fromIndex >= timings.length || !Number.isFinite(deltaSec)) {
    return timings.map((t) => ({ ...t }));
  }

  const maxDur = Math.max(MIN_WORD_DUR_SEC, sceneDurationSec || 10);
  const prevEnd = fromIndex > 0 ? timings[fromIndex - 1].endSec : 0;
  const firstStart = timings[fromIndex].startSec;
  const lastEnd = timings[timings.length - 1].endSec;

  const minAllowedDelta = prevEnd - firstStart;
  const maxAllowedDelta = maxDur - lastEnd;
  const appliedDelta = Math.max(minAllowedDelta, Math.min(maxAllowedDelta, deltaSec));

  return timings.map((t, idx) => {
    if (idx < fromIndex) return { ...t };
    return {
      ...t,
      startSec: roundMs(t.startSec + appliedDelta),
      endSec: roundMs(t.endSec + appliedDelta),
    };
  });
}

/**
 * Validates that word timings are strictly non-overlapping and non-negative.
 */
export function validateWordTimingsMonotonic(timings: WordTimingEntry[]): {
  valid: boolean;
  issues: string[];
} {
  const issues: string[] = [];
  for (let i = 0; i < timings.length; i++) {
    const curr = timings[i];
    if (curr.startSec < 0 || curr.endSec <= curr.startSec) {
      issues.push(`Word #${i} ("${curr.word}") has invalid bounds [${curr.startSec}, ${curr.endSec}].`);
    }
    if (i > 0 && curr.startSec < timings[i - 1].endSec) {
      issues.push(`Word #${i} ("${curr.word}") overlaps previous word.`);
    }
  }
  return { valid: issues.length === 0, issues };
}

export type LocalFontFormat = 'truetype' | 'opentype' | 'woff2' | 'woff';

export interface CustomLocalFontEntry {
  family: string;
  fileName: string;
  url: string;
  format: LocalFontFormat;
}

const FONT_EXT_MAP: Record<string, LocalFontFormat> = {
  '.ttf': 'truetype',
  '.otf': 'opentype',
  '.woff2': 'woff2',
  '.woff': 'woff',
};

/**
 * Parses a local font filename (e.g. "BebasNeue-Bold.ttf") into a safe CustomLocalFontEntry.
 */
export function parseCustomFontFileName(fileName: string): CustomLocalFontEntry | null {
  const trimmed = (fileName || '').trim();
  if (!trimmed || /[\\/\0]/.test(trimmed) || trimmed.includes('..')) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  const ext = Object.keys(FONT_EXT_MAP).find((e) => lower.endsWith(e));
  if (!ext) return null;

  const base = trimmed.slice(0, -ext.length);
  const family = base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!family) return null;

  return {
    family,
    fileName: trimmed,
    url: `/assets/fonts/${encodeURIComponent(trimmed)}`,
    format: FONT_EXT_MAP[ext],
  };
}

/**
 * Builds a CSS @font-face declaration for a local custom font entry.
 */
export function buildCustomFontFaceCss(entry: CustomLocalFontEntry): string {
  const safeFamily = entry.family.replace(/["\\]/g, '');
  return `@font-face {\n  font-family: "${safeFamily}";\n  src: url("${entry.url}") format("${entry.format}");\n  font-display: swap;\n}`;
}

/**
 * Loads and registers a custom local font into `document.fonts` in browser environments.
 */
export async function registerCustomFontInDocument(entry: CustomLocalFontEntry): Promise<boolean> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
    return false;
  }
  try {
    const face = new FontFace(entry.family, `url(${entry.url}) format("${entry.format}")`);
    const loaded = await face.load();
    document.fonts.add(loaded);
    return true;
  } catch {
    return false;
  }
}
