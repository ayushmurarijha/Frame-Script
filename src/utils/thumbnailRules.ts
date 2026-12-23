/** YouTube thumbnail rules used by the thumbnail tools: size, safe zones, text and honesty checks. */
export const THUMB_W = 1280;
export const THUMB_H = 720;
export const THUMB_MAX_BYTES = 2 * 1024 * 1024;

export interface Zone {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Areas YouTube covers with UI (as fractions of the frame): duration badge and progress bar. */
export const SAFE_ZONES_FRACTION: Record<'durationBadge' | 'progressBar', Zone> = {
  durationBadge: { x: 0.8, y: 0.84, w: 0.2, h: 0.16 },
  progressBar: { x: 0, y: 0.965, w: 1, h: 0.035 },
};

export const zoneToPixels = (z: Zone, w = THUMB_W, h = THUMB_H): Zone => ({
  x: z.x * w,
  y: z.y * h,
  w: z.w * w,
  h: z.h * h,
});

export const intersects = (a: Zone, b: Zone): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export function dataUrlBytes(dataUrl: string): number {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - padding;
}

/** Highest JPEG quality (descending steps) whose output stays under `maxBytes`. */
export function encodeJpegUnder(
  encode: (quality: number) => string,
  maxBytes = THUMB_MAX_BYTES,
): { dataUrl: string; quality: number; bytes: number } {
  let last = { dataUrl: '', quality: 0.5, bytes: Infinity };
  for (const quality of [0.95, 0.9, 0.85, 0.8, 0.74, 0.68, 0.6, 0.5]) {
    const dataUrl = encode(quality);
    const bytes = dataUrlBytes(dataUrl);
    last = { dataUrl, quality, bytes };
    if (bytes <= maxBytes) return last;
  }
  return last;
}

export interface HeadlineLayout {
  lines: string[];
  fontPx: number;
  box: Zone;
}

/**
 * Splits a short headline over at most 3 lines and sizes it to fit the top-left area, clear of
 * the bottom-right badge zone. Widths are estimated; the renderer re-measures with the real font.
 */
export function layoutHeadline(text: string, w = THUMB_W, h = THUMB_H): HeadlineLayout {
  const words = text.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const maxWidth = w * 0.56;
  const margin = w * 0.045;
  const perLine = Math.max(1, Math.ceil(words.length / Math.min(3, Math.max(1, Math.ceil(words.length / 2)))));
  const lines: string[] = [];
  for (let i = 0; i < words.length; i += perLine) lines.push(words.slice(i, i + perLine).join(' '));
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const CHAR_W = 0.6;
  const byWidth = maxWidth / (longest * CHAR_W);
  const byHeight = (h * 0.62) / (Math.max(1, lines.length) * 1.08);
  const fontPx = Math.floor(Math.max(36, Math.min(170, byWidth, byHeight)));
  const box = {
    x: margin,
    y: h * 0.07,
    w: Math.min(maxWidth, longest * CHAR_W * fontPx),
    h: lines.length * fontPx * 1.08,
  };
  return { lines, fontPx, box };
}

export interface TextCheck {
  severity: 'bad' | 'warn' | 'good';
  message: string;
}

const POLICY_WORDS = /\b(play button|click here|free money|100% guaranteed|nude|gore)\b/i;
const tokens = (t: string) => t.toLowerCase().split(/[^a-z0-9\u0900-\u097f]+/).filter((x) => x.length >= 4);

/**
 * Honesty and readability checks for the thumbnail headline. `script` is the spoken script:
 * the headline should not promise something the video never says.
 */
export function checkThumbnailText(text: string, script: string): TextCheck[] {
  const clean = text.trim();
  if (!clean) return [{ severity: 'warn', message: 'Headline khali hai. 1-4 words ka headline likhein.' }];
  const out: TextCheck[] = [];
  const words = clean.split(/\s+/).filter(Boolean);

  if (words.length > 4) {
    out.push({
      severity: 'warn',
      message: `${words.length} words hain. 4 se kam rakhein, tabhi chhote size par padh paayenge.`,
    });
  }
  if (POLICY_WORDS.test(clean)) {
    out.push({ severity: 'bad', message: 'Is text mein YouTube policy ke hisaab se risky phrase hai.' });
  }
  const scriptLower = script.toLowerCase();
  const missing = tokens(clean).filter((t) => !/^\d+$/.test(t) && !scriptLower.includes(t));
  const numbers = (clean.match(/\d[\d,.]*/g) || []).map((n) => n.replace(/[,]/g, ''));
  const missingNumbers = numbers.filter((n) => !scriptLower.replace(/,/g, '').includes(n));
  if (missing.length > 0 || missingNumbers.length > 0) {
    const list = [...missing, ...missingNumbers].slice(0, 4).join(', ');
    out.push({
      severity: 'bad',
      message: `Script mein ye nahi bola gaya: ${list}. Thumbnail ka vaada video mein poora hona chahiye, warna retention girta hai.`,
    });
  }
  if (!/\d|\?/.test(clean)) {
    out.push({ severity: 'warn', message: 'Number ya sawaal se curiosity badhti hai. Ek number ya "?" soch kar dekhein.' });
  }
  if (out.length === 0) out.push({ severity: 'good', message: 'Headline chhota, script se match karta hai aur policy-safe hai.' });
  return out;
}

/** Largest number-like token in a text, used for the "big number" concept. */
export function pickBigNumber(...texts: Array<string | undefined>): string {
  for (const t of texts) {
    const m = (t || '').match(/[$₹€]?\s?\d[\d,.]*\s?(?:%|billion|million|crore|lakh|trillion|bn|cr|k|m)?/i);
    if (m) return m[0].trim().toUpperCase();
  }
  return '';
}

/** Checks sampled frame luminance (0-255) and contrast std-dev for mobile thumbnail legibility. */
export function checkThumbnailFrameContrast(avgLuma: number, contrastStdDev: number): ThumbnailNote[] {
  const notes: ThumbnailNote[] = [];
  if (avgLuma < 40) {
    notes.push({
      severity: 'warn',
      message: 'Frame kaafi dark hai — mobile feed par subject clearly nahi dikhega. Brighter frame chunein.',
    });
  } else if (avgLuma > 220) {
    notes.push({
      severity: 'warn',
      message: 'Frame bahut bright/washed-out hai — white/yellow overlay text padhna mushkil hoga.',
    });
  }
  if (contrastStdDev < 28) {
    notes.push({
      severity: 'warn',
      message: 'Frame ka contrast kam hai (flat lag raha hai). High-contrast ya clear subject wala frame pick karein.',
    });
  }
  if (notes.length === 0) {
    notes.push({
      severity: 'good',
      message: 'Frame ki brightness aur contrast mobile thumbnail ke liye readable hai.',
    });
  }
  return notes;
}
