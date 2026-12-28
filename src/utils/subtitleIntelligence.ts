import type { SceneItem, SubtitleFontFamily, SubtitleSettings } from '../types/video';

export interface SavedBrandPreset {
  id: string;
  name: string;
  settings: Partial<SubtitleSettings>;
}

export const BRAND_PRESETS_STORAGE_KEY = 'framescript_brand_presets_v1';

export const DEFAULT_BRAND_PRESETS: SavedBrandPreset[] = [
  {
    id: 'yt-longform',
    name: 'YouTube Long-Form',
    settings: {
      preset: 'cinema-classic',
      position: 'bottom',
      size: 'medium',
      wordsPerCue: 8,
      accentColor: '#F59E0B',
      fontFamily: 'Inter',
      uppercase: false,
      frostedGlass: false,
      emojiPopups: false,
    },
  },
  {
    id: 'ig-reels',
    name: 'Instagram Reels / Shorts',
    settings: {
      preset: 'creator-pop',
      position: 'middle',
      size: 'large',
      wordsPerCue: 3,
      accentColor: '#FDE047',
      fontFamily: 'Montserrat',
      uppercase: true,
      frostedGlass: true,
      emojiPopups: true,
    },
  },
];

export const CURATED_SUBTITLE_FONTS: Array<{
  id: SubtitleFontFamily;
  label: string;
  cssFamily: string;
}> = [
  { id: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans (Default)', cssFamily: '"Plus Jakarta Sans", sans-serif' },
  { id: 'Montserrat', label: 'Montserrat (Bold Creator)', cssFamily: '"Montserrat", sans-serif' },
  { id: 'Poppins', label: 'Poppins (Clean Geometric)', cssFamily: '"Poppins", sans-serif' },
  { id: 'Inter', label: 'Inter (Documentary UI)', cssFamily: '"Inter", sans-serif' },
  { id: 'Bebas Neue', label: 'Bebas Neue (Tall Impact)', cssFamily: '"Bebas Neue", sans-serif' },
  { id: 'Noto Sans Devanagari', label: 'Noto Sans Devanagari (Hindi/Marathi)', cssFamily: '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif' },
];

export function loadSavedBrandPresets(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): SavedBrandPreset[] {
  if (!storage) return DEFAULT_BRAND_PRESETS;
  try {
    const raw = storage.getItem(BRAND_PRESETS_STORAGE_KEY);
    if (!raw) return DEFAULT_BRAND_PRESETS;
    const parsed = JSON.parse(raw) as SavedBrandPreset[];
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_BRAND_PRESETS;
    return parsed;
  } catch {
    return DEFAULT_BRAND_PRESETS;
  }
}

export function saveBrandPreset(
  name: string,
  settings: SubtitleSettings,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
): SavedBrandPreset[] {
  const existing = loadSavedBrandPresets(storage);
  const cleanName = name.trim() || `Preset ${existing.length + 1}`;
  const id = `preset_${Date.now().toString(36)}`;
  const next = [
    ...existing.filter((p) => p.name.toLowerCase() !== cleanName.toLowerCase()),
    { id, name: cleanName, settings: { ...settings } },
  ];
  try {
    storage?.setItem(BRAND_PRESETS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

// 3. Devanagari / Hindi Script Shaping Check
const DEVANAGARI_RE = /[\u0900-\u097F]/;

export function hasDevanagariScript(text: string): boolean {
  return DEVANAGARI_RE.test(text || '');
}

/**
 * Resolves the safest canvas font stack: automatically prepends Noto Sans Devanagari
 * when Hindi/Marathi characters are present so matras never render as broken boxes.
 */
/** Fonts the user loaded from their own files this session (family names as registered with FontFace). */
const customSubtitleFonts = new Set<string>();

export function registerCustomSubtitleFont(family: string): void {
  const clean = family.replace(/["\\]/g, '').trim();
  if (clean) customSubtitleFonts.add(clean);
}

export function listCustomSubtitleFonts(): string[] {
  return [...customSubtitleFonts];
}

export function resolveSubtitleFontStack(
  fontFamily: SubtitleFontFamily | undefined,
  sampleText: string,
): string {
  const found = CURATED_SUBTITLE_FONTS.find((f) => f.id === fontFamily);
  const custom = !found && fontFamily && customSubtitleFonts.has(String(fontFamily)) ? String(fontFamily) : null;
  const base = found ? found.cssFamily : custom ? `"${custom}", sans-serif` : '"Plus Jakarta Sans", sans-serif';
  if (hasDevanagariScript(sampleText) && !base.includes('Noto Sans Devanagari')) {
    return `"Noto Sans Devanagari", ${base}`;
  }
  return base;
}

// 4. Per-Word Manual Color Override: {red:loss}, {green:profit}, {#38BDF8:growth}
const NAMED_COLORS: Record<string, string> = {
  red: '#F87171',
  green: '#34D399',
  yellow: '#FDE047',
  amber: '#F59E0B',
  blue: '#38BDF8',
  cyan: '#22D3EE',
  purple: '#C084FC',
  pink: '#F472B6',
  white: '#FFFFFF',
  orange: '#FB923C',
};

const COLOR_TAG_RE = /^\{([a-zA-Z]+|#[0-9a-fA-F]{3,6}):(.+)\}$/;

export function parseWordColorOverride(rawWord: string): { text: string; color?: string } {
  const m = COLOR_TAG_RE.exec((rawWord || '').trim());
  if (!m) return { text: rawWord };
  const rawColor = m[1].toLowerCase();
  const color = rawColor.startsWith('#') ? rawColor : NAMED_COLORS[rawColor];
  return { text: m[2], color };
}

export function stripColorOverrideTags(text: string): string {
  return (text || '').replace(/\{(?:[a-zA-Z]+|#[0-9a-fA-F]{3,6}):([^}]+)\}/g, '$1');
}

// 5. Emoji Pop-Up Support for 9:16 Shorts
const EMOJI_KEYWORDS: Array<{ re: RegExp; emoji: string }> = [
  { re: /\b(?:money|paisa|billion|million|crore|profit|revenue|cash|rich|dollar)\b/i, emoji: '💰' },
  { re: /\b(?:loss|crash|drop|fell|fall|bankrupt|debt|down|ghata|nuksan)\b/i, emoji: '📉' },
  { re: /\b(?:growth|surge|record|skyrocket|scale|boom|up|high)\b/i, emoji: '📈' },
  { re: /\b(?:fire|viral|explode|hot|crazy|insane)\b/i, emoji: '🔥' },
  { re: /\b(?:cricket|ipl|stadium|trophy|win|winner|champion)\b/i, emoji: '🏆' },
  { re: /\b(?:ban|stop|law|court|fine|illegal|warning|danger)\b/i, emoji: '🚨' },
  { re: /\b(?:secret|twist|shock|shocking|mystery|raaz)\b/i, emoji: '🤯' },
  { re: /\b(?:india|indian|bharat|mumbai|delhi)\b/i, emoji: '🇮🇳' },
  { re: /\b(?:time|years?|clock|wait|fast|quick)\b/i, emoji: '⏱️' },
  { re: /\b(?:idea|strategy|plan|smart|genius)\b/i, emoji: '💡' },
];

export function matchPopupEmojiForWord(word: string): string | null {
  const clean = (word || '').replace(/[^\p{L}\p{N}]/gu, '');
  if (!clean) return null;
  for (const rule of EMOJI_KEYWORDS) {
    if (rule.re.test(clean)) return rule.emoji;
  }
  return null;
}

// 8. Smart Line-Break Balancing (prevents orphan single words on line 2)
export function balanceSubtitleLines<T>(lines: T[][]): T[][] {
  if (lines.length !== 2) return lines;
  const [line1, line2] = lines;
  if (line2.length === 1 && line1.length >= 3) {
    const moved = line1[line1.length - 1];
    return [line1.slice(0, -1), [moved, ...line2]];
  }
  return lines;
}

// 6 & 7. Multi-Format Subtitle Exporters (.SRT, Dual-Language English .SRT, .VTT, .ASS)
function pad(n: number, len = 2): string {
  return String(Math.floor(Math.max(0, n))).padStart(len, '0');
}

function fmtSrt(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = Math.floor(s % 60);
  const ms = Math.round((s - Math.floor(s)) * 1000);
  return `${pad(h)}:${pad(m)}:${pad(rem)},${pad(Math.min(999, ms), 3)}`;
}

function fmtVtt(sec: number): string {
  return fmtSrt(sec).replace(',', '.');
}

function fmtAss(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = Math.floor(s % 60);
  const cs = Math.min(99, Math.round((s - Math.floor(s)) * 100));
  return `${h}:${pad(m)}:${pad(rem)}.${pad(cs)}`;
}

const HINGLISH_TO_EN_GLOSSARY: Array<[RegExp, string]> = [
  [/\bkyunki\b/gi, 'because'],
  [/\blekin\b/gi, 'but'],
  [/\baur\b/gi, 'and'],
  [/\bbahut\b/gi, 'very'],
  [/\bnahi\b/gi, 'not'],
  [/\bsirf\b/gi, 'only'],
  [/\bmatlab\b/gi, 'meaning'],
  [/\bzyada\b/gi, 'more'],
  [/\bphir\b/gi, 'then'],
  [/\baaj\b/gi, 'today'],
  [/\bpaisa\b/gi, 'money'],
  [/\bduniya\b/gi, 'world'],
  [/\bkaise\b/gi, 'how'],
  [/\bkyun\b/gi, 'why'],
  [/\bkya\b/gi, 'what'],
  [/\bsabse\b/gi, 'most'],
  [/\bbada\b/gi, 'big'],
  [/\bchhota\b/gi, 'small'],
];

/** Lightweight offline Hinglish -> English gloss for Dual-Language .SRT export. */
export function quickHinglishToEnglish(text: string): string {
  let out = stripColorOverrideTags(text || '');
  for (const [re, rep] of HINGLISH_TO_EN_GLOSSARY) {
    out = out.replace(re, rep);
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function buildVttContent(scenes: SceneItem[]): string {
  const blocks: string[] = ['WEBVTT', ''];
  let cursor = 0;
  for (const scene of scenes) {
    const dur = Math.max(0.5, scene.duration || 3);
    const text = stripColorOverrideTags((scene.subtitleText || scene.narration || '').trim());
    if (text) {
      blocks.push(`${fmtVtt(cursor)} --> ${fmtVtt(cursor + dur)}\n${text}\n`);
    }
    cursor += dur;
  }
  return blocks.join('\n');
}

export function buildAssContent(scenes: SceneItem[], settings: SubtitleSettings): string {
  const fontName = settings.fontFamily || 'Plus Jakarta Sans';
  const fontSize = settings.size === 'large' ? 58 : settings.size === 'small' ? 38 : 48;
  const alignment = settings.position === 'top' ? 8 : settings.position === 'middle' ? 5 : 2;
  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1920',
    'PlayResY: 1080',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${fontName},${fontSize},&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,${alignment},40,40,60,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  let cursor = 0;
  for (const scene of scenes) {
    const dur = Math.max(0.5, scene.duration || 3);
    const raw = stripColorOverrideTags((scene.subtitleText || scene.narration || '').trim());
    if (raw) {
      const text = (settings.uppercase ? raw.toUpperCase() : raw).replace(/\n/g, '\\N');
      header.push(`Dialogue: 0,${fmtAss(cursor)},${fmtAss(cursor + dur)},Default,,0,0,0,,${text}`);
    }
    cursor += dur;
  }
  return header.join('\n') + '\n';
}

export function buildEnglishSrtContent(scenes: SceneItem[]): string {
  const blocks: string[] = [];
  let cursor = 0;
  let idx = 1;
  for (const scene of scenes) {
    const dur = Math.max(0.5, scene.duration || 3);
    const text = quickHinglishToEnglish((scene.subtitleText || scene.narration || '').trim());
    if (text) {
      blocks.push(`${idx}\n${fmtSrt(cursor)} --> ${fmtSrt(cursor + dur)}\n${text}`);
      idx++;
    }
    cursor += dur;
  }
  return blocks.join('\n\n') + '\n';
}
