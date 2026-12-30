export interface TimedWordLike {
  word: string;
  startSec: number;
  endSec: number;
}

export interface SubtitleHighlightToken {
  text: string;
  highlight: 'none' | 'number' | 'entity';
}

export interface LocalFontOption {
  family: string;
  fileName: string;
  url: string;
  format: 'truetype' | 'opentype' | 'woff2' | 'woff';
}

export interface DocumentarySubtitlePreset {
  id: 'documentary-clean';
  label: string;
  fontFamily: string;
  fontSizePx: number;
  fontWeight: number;
  textColorHex: string;
  accentColorHex: string;
  backdropRgba: string;
  animation: 'none' | 'fade-subtle';
  position: 'bottom';
  bottomSafeMarginPct: number;
}

const HINGLISH_NON_BREAK_END = new Set([
  'kyun', 'kyon', 'kaise', 'ka', 'ki', 'ke', 'ko', 'se', 'mein', 'par', 'aur', 'ya', 'ek', 'toh', 'the', 'of', 'in', 'to',
]);

const DEFAULT_ENTITIES = new Set([
  'bcci', 'sebi', 'rbi', 'ipl', 'jiostar', 'reliance', 'berkshire', 'buffett', 'ambani', 'nifty', 'sensex', 'tata',
]);

const NUMBER_TOKEN_RE = /^(?:[$₹€£]\d[\d,.]*[TBMK]?|\d[\d,.]*(?:%|Cr|B|M|K)?)$/i;

// 71. Hinglish-Smart Line Wrapping
export function wrapHinglishSubtitleLines(text: string, maxCharsPerLine = 34): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const full = words.join(' ');
  if (full.length <= maxCharsPerLine || words.length <= 2) return [full];

  let bestSplit = Math.ceil(words.length / 2);
  let bestPenalty = Infinity;

  for (let i = 1; i < words.length; i++) {
    const line1 = words.slice(0, i).join(' ');
    const line2 = words.slice(i).join(' ');
    const lenDiff = Math.abs(line1.length - line2.length);
    const overflow = Math.max(0, line1.length - maxCharsPerLine) * 4 + Math.max(0, line2.length - maxCharsPerLine) * 4;
    const orphanPenalty = words.length - i === 1 ? 25 : 0;
    const badEndWord = words[i - 1].toLowerCase().replace(/[^a-z]/g, '');
    const connectorPenalty = HINGLISH_NON_BREAK_END.has(badEndWord) ? 18 : 0;
    const penalty = lenDiff + overflow + orphanPenalty + connectorPenalty;
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestSplit = i;
    }
  }

  return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
}

// 72. Word-Level Drag-to-Retiming UI Helper
export function dragRetimeWordBoundary(
  words: TimedWordLike[],
  index: number,
  edge: 'start' | 'end',
  newSec: number,
  sceneDurationSec: number,
  minWordSec = 0.06,
): TimedWordLike[] {
  if (index < 0 || index >= words.length) return words;
  const copy = words.map((w) => ({ ...w }));
  const target = copy[index];
  const prevEnd = index > 0 ? copy[index - 1].endSec : 0;
  const nextStart = index < copy.length - 1 ? copy[index + 1].startSec : Math.max(sceneDurationSec, target.endSec);

  if (edge === 'start') {
    const clamped = Math.min(target.endSec - minWordSec, Math.max(prevEnd, newSec));
    target.startSec = Number(clamped.toFixed(3));
  } else {
    const clamped = Math.max(target.startSec + minWordSec, Math.min(nextStart, newSec));
    target.endSec = Number(clamped.toFixed(3));
  }
  return copy;
}

// 73. Key-Number & Entity Auto-Highlight
export function tokenizeSubtitleHighlights(
  text: string,
  extraEntities: string[] = [],
): SubtitleHighlightToken[] {
  const entitySet = new Set([...DEFAULT_ENTITIES, ...extraEntities.map((e) => e.trim().toLowerCase()).filter(Boolean)]);
  const tokens = (text || '').trim().split(/\s+/).filter(Boolean);
  return tokens.map((raw) => {
    const stripped = raw.replace(/^[("'“‘]+|[.,!?;:)"'”’]+$/g, '');
    if (NUMBER_TOKEN_RE.test(stripped)) {
      return { text: raw, highlight: 'number' };
    }
    if (entitySet.has(stripped.toLowerCase())) {
      return { text: raw, highlight: 'entity' };
    }
    return { text: raw, highlight: 'none' };
  });
}

// 74. Custom Local Font Picker
export function buildLocalFontOptions(fileNames: string[]): LocalFontOption[] {
  const extToFmt: Record<string, LocalFontOption['format']> = {
    ttf: 'truetype',
    otf: 'opentype',
    woff2: 'woff2',
    woff: 'woff',
  };
  const out: LocalFontOption[] = [];
  for (const raw of fileNames || []) {
    const name = raw.trim();
    if (!name || name.includes('..') || name.includes('/') || name.includes('\\')) continue;
    const match = /^([A-Za-z0-9._-]+)\.(ttf|otf|woff2|woff)$/i.exec(name);
    if (!match) continue;
    const base = match[1].replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    const ext = match[2].toLowerCase();
    out.push({
      family: base,
      fileName: name,
      url: `/assets/fonts/${encodeURIComponent(name)}`,
      format: extToFmt[ext],
    });
  }
  return out;
}

// 75. Documentary Clean Subtitle Preset
export const DOCUMENTARY_CLEAN_SUBTITLE_PRESET: DocumentarySubtitlePreset = {
  id: 'documentary-clean',
  label: 'Documentary Clean (Editorial)',
  fontFamily: '"Inter", "Noto Sans Devanagari", system-ui, sans-serif',
  fontSizePx: 42,
  fontWeight: 600,
  textColorHex: '#F8FAFC',
  accentColorHex: '#FBBF24',
  backdropRgba: 'rgba(15, 23, 42, 0.76)',
  animation: 'fade-subtle',
  position: 'bottom',
  bottomSafeMarginPct: 12,
};
