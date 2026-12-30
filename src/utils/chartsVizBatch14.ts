export interface MarketTickerInput {
  symbol: string;
  price: string;
  changePct: number;
}

export interface MarketTickerEntry {
  symbol: string;
  price: string;
  changePct: number;
  direction: 'up' | 'down' | 'flat';
  colorHex: string;
  displayText: string;
}

export interface MarketTickerSpec {
  items: MarketTickerEntry[];
  barBgRgba: string;
  heightPx: number;
  scrollSpeedPxPerSec: number;
}

export type MapScope = 'india' | 'world';

export interface RegionHighlightPin {
  regionCode: string;
  label: string;
  value: number;
  formattedValue: string;
  xPct: number;
  yPct: number;
  intensity: number; // 0..1
}

export type FinanceThemeId = 'warm-finance' | 'dark-documentary' | 'emerald-growth' | 'crimson-alert';

export interface FinanceThemePalette {
  id: FinanceThemeId;
  name: string;
  bgHex: string;
  surfaceHex: string;
  accentHex: string;
  positiveHex: string;
  negativeHex: string;
  textHex: string;
  mutedHex: string;
}

export type FinancialIconId = 'rupee' | 'dollar' | 'gavel' | 'stadium' | 'chart';

export interface FinancialIconSpec {
  id: FinancialIconId;
  label: string;
  lottiePreset: 'pulse' | 'draw' | 'bounce-subtle';
  svgMarkup: string;
}

export interface ChartReadabilityReport {
  passed: boolean;
  warnings: string[];
  suggestedMaxBars: number;
}

const INDIA_COORDS: Record<string, { xPct: number; yPct: number }> = {
  MH: { xPct: 36, yPct: 62 },
  DL: { xPct: 43, yPct: 31 },
  KA: { xPct: 38, yPct: 76 },
  GJ: { xPct: 26, yPct: 52 },
  TN: { xPct: 47, yPct: 84 },
  WB: { xPct: 68, yPct: 50 },
};

const WORLD_COORDS: Record<string, { xPct: number; yPct: number }> = {
  IN: { xPct: 68, yPct: 52 },
  US: { xPct: 22, yPct: 38 },
  CN: { xPct: 77, yPct: 42 },
  GB: { xPct: 47, yPct: 28 },
  JP: { xPct: 87, yPct: 40 },
  AE: { xPct: 61, yPct: 49 },
};

// 66. Stock / Market Ticker Lower-Third
export function buildMarketTickerLowerThird(
  inputs: MarketTickerInput[],
  scrollSpeedPxPerSec = 70,
): MarketTickerSpec {
  const items: MarketTickerEntry[] = (inputs || []).map((item) => {
    const dir: MarketTickerEntry['direction'] =
      item.changePct > 0 ? 'up' : item.changePct < 0 ? 'down' : 'flat';
    const colorHex = dir === 'down' ? '#EF4444' : dir === 'up' ? '#10B981' : '#94A3B8';
    const arrow = dir === 'up' ? '▲' : dir === 'down' ? '▼' : '•';
    const sign = item.changePct > 0 ? '+' : '';
    return {
      symbol: item.symbol.trim().toUpperCase(),
      price: item.price.trim(),
      changePct: Number(item.changePct.toFixed(2)),
      direction: dir,
      colorHex,
      displayText: `${item.symbol.trim().toUpperCase()} ${item.price.trim()} ${arrow} ${sign}${item.changePct.toFixed(1)}%`,
    };
  });
  return {
    items,
    barBgRgba: 'rgba(15, 23, 42, 0.92)',
    heightPx: 42,
    scrollSpeedPxPerSec: Math.min(180, Math.max(30, Math.round(scrollSpeedPxPerSec))),
  };
}

// 67. Animated India & World Map Highlights
export function buildRegionMapHighlight(
  scope: MapScope,
  regions: Array<{ regionCode: string; label: string; value: number; formattedValue?: string }>,
): { scope: MapScope; pins: RegionHighlightPin[]; unmappedCodes: string[] } {
  const table = scope === 'india' ? INDIA_COORDS : WORLD_COORDS;
  const maxVal = Math.max(1, ...regions.map((r) => Math.abs(r.value || 0)));
  const pins: RegionHighlightPin[] = [];
  const unmappedCodes: string[] = [];

  for (const r of regions) {
    const code = r.regionCode.trim().toUpperCase();
    const coord = table[code];
    if (!coord) {
      unmappedCodes.push(code);
      continue;
    }
    pins.push({
      regionCode: code,
      label: r.label.trim(),
      value: r.value,
      formattedValue: (r.formattedValue || String(r.value)).trim(),
      xPct: coord.xPct,
      yPct: coord.yPct,
      intensity: Number(Math.min(1, Math.max(0.15, Math.abs(r.value) / maxVal)).toFixed(2)),
    });
  }
  return { scope, pins, unmappedCodes };
}

// 68. Warm Finance & Dark Documentary Theme Pack
export const FINANCE_DOCUMENTARY_THEMES: Record<FinanceThemeId, FinanceThemePalette> = {
  'warm-finance': {
    id: 'warm-finance',
    name: 'Warm Finance',
    bgHex: '#0F172A',
    surfaceHex: '#1E293B',
    accentHex: '#F59E0B',
    positiveHex: '#10B981',
    negativeHex: '#EF4444',
    textHex: '#F8FAFC',
    mutedHex: '#94A3B8',
  },
  'dark-documentary': {
    id: 'dark-documentary',
    name: 'Dark Documentary',
    bgHex: '#0B0F19',
    surfaceHex: '#141B2D',
    accentHex: '#FBBF24',
    positiveHex: '#10B981',
    negativeHex: '#DC2626',
    textHex: '#F1F5F9',
    mutedHex: '#94A3B8',
  },
  'emerald-growth': {
    id: 'emerald-growth',
    name: 'Emerald Growth',
    bgHex: '#071A17',
    surfaceHex: '#0F2E28',
    accentHex: '#10B981',
    positiveHex: '#34D399',
    negativeHex: '#EF4444',
    textHex: '#ECFDF5',
    mutedHex: '#A7F3D0',
  },
  'crimson-alert': {
    id: 'crimson-alert',
    name: 'Crimson Alert',
    bgHex: '#1A0B0E',
    surfaceHex: '#2D1318',
    accentHex: '#EF4444',
    positiveHex: '#10B981',
    negativeHex: '#F87171',
    textHex: '#FEF2F2',
    mutedHex: '#FCA5A5',
  },
};

export function getFinanceDocumentaryTheme(id: FinanceThemeId = 'warm-finance'): FinanceThemePalette {
  return FINANCE_DOCUMENTARY_THEMES[id] || FINANCE_DOCUMENTARY_THEMES['warm-finance'];
}

// 69. Lottie & Clean SVG Financial Icons
export const FINANCIAL_SVG_ICONS: Record<FinancialIconId, FinancialIconSpec> = {
  rupee: {
    id: 'rupee',
    label: 'Indian Rupee',
    lottiePreset: 'pulse',
    svgMarkup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 4h12M6 9h12M14 4c0 5-3 8-8 8l8 8"/></svg>',
  },
  dollar: {
    id: 'dollar',
    label: 'US Dollar',
    lottiePreset: 'pulse',
    svgMarkup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
  },
  gavel: {
    id: 'gavel',
    label: 'Regulatory Gavel',
    lottiePreset: 'bounce-subtle',
    svgMarkup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m14 4 6 6-3 3-6-6 3-3ZM3 21l8-8M11 19h10"/></svg>',
  },
  stadium: {
    id: 'stadium',
    label: 'Stadium Arena',
    lottiePreset: 'draw',
    svgMarkup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="10" rx="9" ry="4"/><path d="M3 10v6c0 2.2 4 4 9 4s9-1.8 9-4v-6"/></svg>',
  },
  chart: {
    id: 'chart',
    label: 'Trend Chart',
    lottiePreset: 'draw',
    svgMarkup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18M7 15l4-4 3 3 6-7"/></svg>',
  },
};

export function getFinancialSvgIcon(id: FinancialIconId): FinancialIconSpec {
  return FINANCIAL_SVG_ICONS[id] || FINANCIAL_SVG_ICONS.chart;
}

// 70. Chart Readability Guard (> 6 bars or tiny labels)
export function checkChartReadability(input: {
  barsCount: number;
  labels: string[];
  minLabelFontPx?: number;
}): ChartReadabilityReport {
  const warnings: string[] = [];
  if (input.barsCount > 6) {
    warnings.push(`Chart has ${input.barsCount} bars (max 6 recommended). Group smaller items into "Others".`);
  }
  const longLabels = (input.labels || []).filter((l) => l.trim().length > 18);
  if (longLabels.length > 0) {
    warnings.push(`${longLabels.length} chart label(s) exceed 18 characters and may wrap awkwardly on mobile.`);
  }
  if (typeof input.minLabelFontPx === 'number' && input.minLabelFontPx < 14) {
    warnings.push(`Label font size (${input.minLabelFontPx}px) is below 14px mobile readability floor.`);
  }
  return {
    passed: warnings.length === 0,
    warnings,
    suggestedMaxBars: 6,
  };
}
