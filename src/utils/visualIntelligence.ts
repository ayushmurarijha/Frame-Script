/**
 * Client-side visual intelligence utilities:
 * - Smart Face-Aware Cropping (focal-point Y/X estimation so Ken Burns never slices heads)
 * - Auto-Background Removal for Logos (strips white matte boxes before dark-template compositing)
 * - Color-Palette Matching (extracts dominant accent hex from a scene's photo)
 * - Perceptual dHash & Visual Similarity Deduplication
 */

export interface FocalPoint {
  x: number; // 0..1
  y: number; // 0..1
  hasFace: boolean;
}

const focalCache = new WeakMap<HTMLImageElement, FocalPoint>();
const paletteCache = new WeakMap<HTMLImageElement, string>();
const transparentLogoCache = new WeakMap<HTMLImageElement, HTMLCanvasElement | null>();

/**
 * Computes a 64-bit difference hash (dHash) from an 9x8 grayscale pixel array (length 72).
 * Pure function — works in both browser and Node unit tests.
 */
export function computeDHashFromGrayscale(gray9x8: ArrayLike<number>): string {
  if (gray9x8.length < 72) return '0000000000000000';
  let hex = '';
  for (let row = 0; row < 8; row++) {
    let byteVal = 0;
    for (let col = 0; col < 8; col++) {
      const left = gray9x8[row * 9 + col] ?? 0;
      const right = gray9x8[row * 9 + col + 1] ?? 0;
      byteVal = (byteVal << 1) | (left > right ? 1 : 0);
    }
    hex += byteVal.toString(16).padStart(2, '0');
  }
  return hex;
}

/** Hamming distance between two 16-char hex dHashes (0 = identical, <= 8 = near-duplicate). */
export function hammingDistanceHex(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  let dist = Math.abs(a.length - b.length) * 4;
  for (let i = 0; i < len; i++) {
    let x = (parseInt(a[i], 16) || 0) ^ (parseInt(b[i], 16) || 0);
    while (x) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

/**
 * Deduplicates candidate items by perceptual hash (or normalized URL/title signature fallback).
 */
export function deduplicateSimilarItems<T extends { url: string; title?: string; phash?: string }>(
  items: T[],
  maxHammingDistance = 8,
): T[] {
  const kept: T[] = [];
  const seenUrls = new Set<string>();
  const seenSignatures = new Set<string>();

  for (const item of items) {
    const normUrl = (item.url || '').split('?')[0].toLowerCase();
    if (!normUrl || seenUrls.has(normUrl)) continue;

    if (item.phash) {
      const isDup = kept.some(
        (k) => k.phash && hammingDistanceHex(k.phash, item.phash!) <= maxHammingDistance,
      );
      if (isDup) continue;
    } else if (item.title) {
      const sig = item.title
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)
        .sort()
        .slice(0, 5)
        .join('-');
      if (sig.length >= 10 && seenSignatures.has(sig)) continue;
      if (sig.length >= 10) seenSignatures.add(sig);
    }

    seenUrls.add(normUrl);
    kept.push(item);
  }
  return kept;
}

/**
 * Smart Face-Aware Cropping:
 * Estimates a safe vertical focal point (0..1) so Ken Burns pans never slice off a person's head.
 * Uses a fast 48x36 skin-tone cluster centroid heuristic (with upper-third bias) and caches per image.
 */
export function getSmartFaceFocalPoint(img: HTMLImageElement, mode: 'celebrity' | 'cinematic'): FocalPoint {
  const cached = focalCache.get(img);
  if (cached) return cached;

  const fallback: FocalPoint = { x: 0.5, y: mode === 'celebrity' ? 0.22 : 0.44, hasFace: mode === 'celebrity' };
  if (typeof document === 'undefined' || !img.complete || img.naturalWidth === 0) return fallback;

  try {
    const w = 48;
    const h = 36;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return fallback;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    let sumX = 0;
    let sumY = 0;
    let count = 0;
    // Focus scan on upper 65% where faces/heads appear
    const maxRow = Math.floor(h * 0.65);
    for (let y = 0; y < maxRow; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        // Broad skin-tone RGB rule (covers wide range of skin tones)
        if (r > 75 && g > 40 && b > 20 && r > g && r > b && r - Math.min(g, b) > 15 && Math.abs(r - g) > 10) {
          sumX += x / w;
          sumY += y / h;
          count++;
        }
      }
    }

    const totalScanned = w * maxRow;
    if (count >= totalScanned * 0.035) {
      const avgY = sumY / count;
      const avgX = sumX / count;
      const result: FocalPoint = {
        x: Math.max(0.25, Math.min(0.75, avgX)),
        // Bias slightly above centroid to protect forehead/hairline
        y: Math.max(0.12, Math.min(0.42, avgY - 0.06)),
        hasFace: true,
      };
      focalCache.set(img, result);
      return result;
    }
  } catch {
    // Tainted canvas or unsupported context — fall back cleanly
  }

  focalCache.set(img, fallback);
  return fallback;
}

/**
 * Extracts a vibrant, readable dominant accent hex color from an image for lower-third/border tinting.
 */
export function extractDominantAccentColor(img: HTMLImageElement | null): string | null {
  if (!img || typeof document === 'undefined' || !img.complete || img.naturalWidth === 0) return null;
  const cached = paletteCache.get(img);
  if (cached) return cached;

  try {
    const w = 32;
    const h = 18;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    let bestR = 245;
    let bestG = 158;
    let bestB = 11;
    let bestScore = -1;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = max === 0 ? 0 : (max - min) / max;
      // Prefer mid-bright saturated pixels so the accent pops on dark lower-thirds
      if (luma < 65 || luma > 235 || sat < 0.28) continue;
      const score = sat * 100 - Math.abs(luma - 150) * 0.25;
      if (score > bestScore) {
        bestScore = score;
        bestR = r;
        bestG = g;
        bestB = b;
      }
    }

    if (bestScore > 0) {
      const hex = `#${bestR.toString(16).padStart(2, '0')}${bestG.toString(16).padStart(2, '0')}${bestB.toString(16).padStart(2, '0')}`;
      paletteCache.set(img, hex);
      return hex;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Auto-Background Removal for Logos:
 * If an image has near-white corners (typical of downloaded company logos on white boxes),
 * returns an offscreen canvas with the white background keyed out to transparency.
 */
export function getLogoWithoutWhiteBox(img: HTMLImageElement): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || !img.complete || img.naturalWidth === 0) return null;
  if (transparentLogoCache.has(img)) return transparentLogoCache.get(img) ?? null;

  try {
    const w = Math.min(640, img.naturalWidth);
    const h = Math.min(640, Math.round((img.naturalHeight / img.naturalWidth) * w));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) {
      transparentLogoCache.set(img, null);
      return null;
    }
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    // Check all 4 corners: only key out if at least 3 corners are bright near-white
    const corners = [
      0,
      (w - 1) * 4,
      (h - 1) * w * 4,
      ((h - 1) * w + (w - 1)) * 4,
    ];
    let whiteCorners = 0;
    for (const ci of corners) {
      if (d[ci] > 236 && d[ci + 1] > 236 && d[ci + 2] > 236 && d[ci + 3] > 240) {
        whiteCorners++;
      }
    }
    if (whiteCorners < 3) {
      transparentLogoCache.set(img, null);
      return null;
    }

    // Key out near-white pixels with soft edge feathering
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const minC = Math.min(r, g, b);
      if (minC > 242) {
        d[i + 3] = 0;
      } else if (minC > 224) {
        const factor = (242 - minC) / 18;
        d[i + 3] = Math.round(d[i + 3] * factor);
      }
    }
    ctx.putImageData(imgData, 0, 0);
    transparentLogoCache.set(img, c);
    return c;
  } catch {
    transparentLogoCache.set(img, null);
    return null;
  }
}
