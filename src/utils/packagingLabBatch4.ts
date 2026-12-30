export type FeedSurface = 'mobile-browse' | 'desktop-home';
export type FeedTheme = 'dark' | 'light';
export interface FeedSimulatorSpec {
  surface: FeedSurface; theme: FeedTheme; cardWidthPx: number; thumbHeightPx: number;
  backgroundHex: string; titleColorHex: string; metaColorHex: string;
  truncatedTitle: string; durationBadge: string;
}
export interface FinanceStampDef {
  id: 'arrow-up-glow' | 'arrow-down-glow' | 'badge-usd-b' | 'badge-inr-cr' | 'logo-frame';
  label: string; category: 'arrow' | 'currency' | 'logo'; accentHex: string; defaultText: string;
}
export interface StampPlacement {
  stampId: FinanceStampDef['id']; text: string; xPct: number; yPct: number; scale: number;
}
export interface RectPct { xPct: number; yPct: number; wPct: number; hPct: number; }
export interface PackagingVariant {
  id: string; label: string; title: string; thumbnailText: string;
  thumbnailDataUrl?: string; savedAtIso: string;
}
export interface ThumbnailExportPlan {
  width: 1280; height: 720; format: 'image/jpeg'; quality: number;
  estimatedBytes: number; underLimit: boolean;
}

export const YOUTUBE_THUMB_WIDTH = 1280 as const;
export const YOUTUBE_THUMB_HEIGHT = 720 as const;
export const YOUTUBE_THUMB_MAX_BYTES = 2 * 1024 * 1024;

export function buildFeedSimulatorSpec(input: {
  title: string; durationBadge?: string; surface: FeedSurface; theme: FeedTheme;
}): FeedSimulatorSpec {
  const isMobile = input.surface === 'mobile-browse';
  const maxChars = isMobile ? 50 : 62;
  const cleanTitle = (input.title || 'Untitled Documentary').trim();
  const truncatedTitle = cleanTitle.length > maxChars ? `${cleanTitle.slice(0, maxChars - 1)}…` : cleanTitle;
  const cardWidthPx = isMobile ? 320 : 360;
  const isDark = input.theme === 'dark';
  return {
    surface: input.surface, theme: input.theme, cardWidthPx,
    thumbHeightPx: Math.round((cardWidthPx * 9) / 16),
    backgroundHex: isDark ? '#0F0F0F' : '#FFFFFF',
    titleColorHex: isDark ? '#F1F1F1' : '#0F0F0F',
    metaColorHex: isDark ? '#AAAAAA' : '#606060',
    truncatedTitle, durationBadge: (input.durationBadge || '8:36').trim(),
  };
}

export const FINANCE_VISUAL_STAMPS: FinanceStampDef[] = [
  { id: 'arrow-up-glow', label: 'Glowing Up Arrow', category: 'arrow', accentHex: '#10B981', defaultText: '↗' },
  { id: 'arrow-down-glow', label: 'Glowing Down Arrow', category: 'arrow', accentHex: '#EF4444', defaultText: '↘' },
  { id: 'badge-usd-b', label: 'USD Billion Badge', category: 'currency', accentHex: '#F59E0B', defaultText: '$B' },
  { id: 'badge-inr-cr', label: 'INR Crore Badge', category: 'currency', accentHex: '#FBBF24', defaultText: '₹ Cr' },
  { id: 'logo-frame', label: 'Company Logo Pill', category: 'logo', accentHex: '#E2E8F0', defaultText: 'LOGO' },
];

export function createStampPlacement(
  stampId: FinanceStampDef['id'], xPct: number, yPct: number, textOverride?: string, scale = 1,
): StampPlacement {
  const def = FINANCE_VISUAL_STAMPS.find((s) => s.id === stampId) || FINANCE_VISUAL_STAMPS[0];
  return {
    stampId: def.id, text: (textOverride || def.defaultText).trim(),
    xPct: Math.min(95, Math.max(5, xPct)), yPct: Math.min(95, Math.max(5, yPct)),
    scale: Math.min(2.5, Math.max(0.5, scale)),
  };
}

export function getThumbnailSafeZones(): { timestampBadge: RectPct; bottomProgressBar: RectPct } {
  return {
    timestampBadge: { xPct: 80, yPct: 82, wPct: 19, hPct: 14 },
    bottomProgressBar: { xPct: 0, yPct: 95, wPct: 100, hPct: 5 },
  };
}

function rectsOverlap(a: RectPct, b: RectPct): boolean {
  return a.xPct < b.xPct + b.wPct && a.xPct + a.wPct > b.xPct && a.yPct < b.yPct + b.hPct && a.yPct + a.hPct > b.yPct;
}

export function isBoxInTimestampSafeZone(box: RectPct): boolean {
  const { timestampBadge, bottomProgressBar } = getThumbnailSafeZones();
  return rectsOverlap(box, timestampBadge) || rectsOverlap(box, bottomProgressBar);
}

export function upsertPackagingVariant(
  existing: PackagingVariant[], variant: Omit<PackagingVariant, 'savedAtIso'>, maxVariants = 4,
): PackagingVariant[] {
  const nextItem: PackagingVariant = { ...variant, savedAtIso: new Date().toISOString() };
  return [nextItem, ...existing.filter((v) => v.id !== variant.id)].slice(0, Math.max(1, maxVariants));
}

export function selectUnder2MbExportQuality(
  measureBytesAtQuality: (quality: number) => number, maxBytes = YOUTUBE_THUMB_MAX_BYTES,
): ThumbnailExportPlan {
  const qualities = [0.92, 0.86, 0.8, 0.74, 0.68, 0.6, 0.52];
  let chosenQuality = qualities[qualities.length - 1];
  let estimatedBytes = measureBytesAtQuality(chosenQuality);
  for (const q of qualities) {
    const bytes = measureBytesAtQuality(q);
    chosenQuality = q;
    estimatedBytes = bytes;
    if (bytes <= maxBytes) break;
  }
  return {
    width: YOUTUBE_THUMB_WIDTH, height: YOUTUBE_THUMB_HEIGHT, format: 'image/jpeg',
    quality: chosenQuality, estimatedBytes, underLimit: estimatedBytes <= maxBytes,
  };
}
