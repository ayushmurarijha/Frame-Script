import type { SceneItem } from '../types/video';

export interface ChartDataPoint {
  label: string;
  value: number;
}

export interface PieSlice {
  label: string;
  value: number;
  color: string;
}

export interface LowerThirdInfo {
  name: string;
  role: string;
}

const PIE_PALETTE = ['#F59E0B', '#38BDF8', '#34D399', '#FB7185', '#A78BFA', '#FBBF24'];

/**
 * Parses multi-point chart data from JSON string or "Label: Value" / "2020=120, 2021=180" format.
 */
export function parseChartDataPoints(
  rawData?: string | ChartDataPoint[],
  fallbackBeats: string[] = [],
): ChartDataPoint[] {
  if (Array.isArray(rawData) && rawData.length >= 2) {
    return rawData
      .filter((d) => d && typeof d.label === 'string' && Number.isFinite(Number(d.value)))
      .map((d) => ({ label: d.label.trim(), value: Number(d.value) }));
  }

  if (typeof rawData === 'string' && rawData.trim()) {
    const trimmed = rawData.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as Array<{ label?: string; value?: number }>;
        const valid = parsed
          .filter((d) => d && typeof d.label === 'string' && Number.isFinite(Number(d.value)))
          .map((d) => ({ label: d.label!.trim(), value: Number(d.value) }));
        if (valid.length >= 2) return valid;
      } catch {
        // fall through to key:value parser
      }
    }

    const pairs = trimmed
      .split(/[,;\n|]+/)
      .map((part) => part.trim())
      .filter(Boolean);
    const out: ChartDataPoint[] = [];
    for (const pair of pairs) {
      const m = pair.match(/^([^:=]+?)\s*[:=]\s*[$₹€£]?\s*(-?\d[\d,]*(?:\.\d+)?)/);
      if (m) {
        out.push({ label: m[1].trim(), value: Number(m[2].replace(/,/g, '')) });
      }
    }
    if (out.length >= 2) return out;
  }

  // Fallback: synthesize progressive points from beats or default 5-year curve
  if (fallbackBeats.length >= 2) {
    return fallbackBeats.slice(0, 5).map((b, i) => {
      const m = b.match(/(\d[\d,]*(?:\.\d+)?)/);
      const val = m ? Number(m[1].replace(/,/g, '')) : (i + 1) * 25;
      return { label: b.split(/\s+/).slice(0, 2).join(' '), value: val };
    });
  }

  return [
    { label: '2021', value: 24 },
    { label: '2022', value: 38 },
    { label: '2023', value: 56 },
    { label: '2024', value: 78 },
    { label: '2025', value: 100 },
  ];
}

/**
 * Parses Pie / Donut breakdown slices (e.g. "TV: 55, Digital: 45").
 */
export function parsePieSlices(
  rawData?: string | ChartDataPoint[],
  fallbackBeats: string[] = [],
): PieSlice[] {
  const pts = parseChartDataPoints(rawData, fallbackBeats).filter((p) => p.value > 0);
  if (pts.length >= 2) {
    return pts.slice(0, 6).map((p, idx) => ({
      label: p.label,
      value: p.value,
      color: PIE_PALETTE[idx % PIE_PALETTE.length],
    }));
  }
  return [
    { label: 'Digital', value: 58, color: PIE_PALETTE[0] },
    { label: 'TV Broadcast', value: 42, color: PIE_PALETTE[1] },
  ];
}

/**
 * Parses a lower-third nameplate ("Lalit Modi · Former IPL Commissioner") and determines
 * whether this scene is the FIRST appearance of that person in the timeline.
 */
export function resolveFirstAppearanceLowerThird(
  scenes: SceneItem[],
  activeIdx: number,
): LowerThirdInfo | null {
  const scene = scenes[activeIdx];
  if (!scene) return null;

  const rawName = (scene.celebrityName || '').trim();
  const rawCaption = (scene.photoCaption || '').trim();
  const combined = rawCaption.includes('·')
    ? rawCaption
    : rawName && rawCaption && rawCaption.toLowerCase() !== rawName.toLowerCase()
      ? `${rawName} · ${rawCaption}`
      : rawName;

  if (!combined || combined.length < 3) return null;

  const parts = combined.split(/[·|—–-]/).map((s) => s.trim()).filter(Boolean);
  const name = parts[0] || '';
  const role = parts.slice(1).join(' · ') || (scene.visualType === 'celebrity' ? 'Key Figure' : '');
  if (!name || !role) return null;

  const normName = name.toLowerCase();
  for (let i = 0; i < activeIdx; i++) {
    const prev = scenes[i];
    const prevName = (prev.celebrityName || prev.photoCaption || '').split(/[·|—–-]/)[0]?.trim().toLowerCase();
    if (prevName && prevName === normName) {
      return null; // Already introduced earlier
    }
  }

  return { name, role };
}
