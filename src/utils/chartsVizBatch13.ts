export type AnimatedChartType = 'bar' | 'line' | 'racing-bar';

export interface AnimatedChartDataset {
  chartType: AnimatedChartType;
  headers: string[];
  rows: Array<{ label: string; value: number; formatted: string }>;
  maxValue: number;
}

export interface BigNumberCalloutFrame {
  displayText: string;
  currentValue: number;
  targetValue: number;
  progress: number;
  bgHex: string;
  accentHex: string;
}

export interface SplitComparisonSide {
  label: string;
  value: number;
  formattedValue: string;
}

export interface SplitComparisonCardSpec {
  left: SplitComparisonSide;
  right: SplitComparisonSide;
  deltaPct: number | null;
  multiplierText: string;
  winner: 'left' | 'right' | 'tie';
}

export interface DonutSliceSpec {
  label: string;
  value: number;
  pct: number;
  startAngleDeg: number;
  endAngleDeg: number;
  colorHex: string;
}

export interface MilestoneEvent {
  year: string;
  title: string;
  detail?: string;
}

export interface MilestoneStripNode extends MilestoneEvent {
  xPct: number;
  active: boolean;
}

const DONUT_PALETTE = ['#F59E0B', '#10B981', '#3B82F6', '#EF4444', '#8B5CF6', '#14B8A6'];

// 61. CSV-to-Animated Chart Builder
export function parseCsvToAnimatedChart(
  csvText: string,
  chartType: AnimatedChartType = 'bar',
): AnimatedChartDataset {
  const lines = (csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { chartType, headers: [], rows: [], maxValue: 0 };

  const splitRow = (line: string) => line.split(/[,\t]/).map((c) => c.trim());
  const firstCols = splitRow(lines[0]);
  const cleanedCol1 = (firstCols[1] || '').replace(/[^0-9.-]/g, '');
  const hasHeader = cleanedCol1.length === 0 || Number.isNaN(Number(cleanedCol1));
  const headers = hasHeader ? firstCols : ['Label', 'Value'];
  const dataLines = hasHeader ? lines.slice(1) : lines;

  const rows = dataLines
    .map((line) => {
      const cols = splitRow(line);
      const label = cols[0] || '';
      const rawVal = cols[1] || '0';
      const value = Number(rawVal.replace(/[^0-9.-]/g, ''));
      return { label, value: Number.isFinite(value) ? value : 0, formatted: rawVal };
    })
    .filter((r) => r.label.length > 0);

  const maxValue = rows.reduce((m, r) => Math.max(m, Math.abs(r.value)), 0);
  return { chartType, headers, rows, maxValue };
}

// 62. Single-Stat Big-Number Callout Card
export function sampleBigNumberCallout(input: {
  targetValue: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  progress: number; // 0..1
}): BigNumberCalloutFrame {
  const p = Math.min(1, Math.max(0, input.progress));
  const eased = 1 - Math.pow(1 - p, 3);
  const currentValue = input.targetValue * eased;
  const dec = input.decimals ?? (Number.isInteger(input.targetValue) ? 0 : 1);
  const numStr = currentValue.toFixed(dec);
  const accentHex = input.targetValue < 0 ? '#EF4444' : '#F59E0B';
  return {
    displayText: `${input.prefix || ''}${numStr}${input.suffix || ''}`,
    currentValue: Number(numStr),
    targetValue: input.targetValue,
    progress: Number(p.toFixed(3)),
    bgHex: '#0B0F19',
    accentHex,
  };
}

// 63. Company vs Company Split Comparison
export function buildSplitComparisonCard(
  left: SplitComparisonSide,
  right: SplitComparisonSide,
): SplitComparisonCardSpec {
  const winner: SplitComparisonCardSpec['winner'] =
    left.value === right.value ? 'tie' : right.value > left.value ? 'right' : 'left';
  const deltaPct =
    left.value !== 0 ? Number((((right.value - left.value) / Math.abs(left.value)) * 100).toFixed(1)) : null;
  const ratio = left.value > 0 && right.value > 0 ? right.value / left.value : null;
  const multiplierText = ratio !== null ? `${ratio.toFixed(1)}x` : 'N/A';
  return { left, right, deltaPct, multiplierText, winner };
}

// 64. Revenue & Valuation Breakdown Donut
export function buildBreakdownDonutSlices(
  segments: Array<{ label: string; value: number }>,
): DonutSliceSpec[] {
  const positive = segments.filter((s) => Number.isFinite(s.value) && s.value > 0);
  const total = positive.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) return [];

  let cursorDeg = 0;
  return positive.map((seg, idx) => {
    const pct = Number(((seg.value / total) * 100).toFixed(1));
    const sweepDeg = (seg.value / total) * 360;
    const startAngleDeg = Number(cursorDeg.toFixed(1));
    cursorDeg += sweepDeg;
    const endAngleDeg = Number(Math.min(360, cursorDeg).toFixed(1));
    return {
      label: seg.label,
      value: seg.value,
      pct,
      startAngleDeg,
      endAngleDeg,
      colorHex: DONUT_PALETTE[idx % DONUT_PALETTE.length],
    };
  });
}

// 65. Historical Timeline / Milestone Strip
export function buildMilestoneTimelineStrip(
  events: MilestoneEvent[],
  progress01 = 1,
): MilestoneStripNode[] {
  if (events.length === 0) return [];
  const p = Math.min(1, Math.max(0, progress01));
  const denom = Math.max(1, events.length - 1);
  return events.map((ev, idx) => {
    const xPct = events.length === 1 ? 50 : Math.round((idx / denom) * 100);
    return {
      ...ev,
      xPct,
      active: idx / denom <= p + 1e-6,
    };
  });
}
