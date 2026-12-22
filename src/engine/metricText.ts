import type { StoryMotionConfig } from '../types/video.ts';

/**
 * Splits a callout such as "1996 · JAMNAGAR" into its primary value and kicker.
 * Separators: "·", "|", "—", "–" and a hyphen with spaces on both sides. Separators inside
 * parentheses are ignored, so "$680 MILLION (-8%)" stays one primary value.
 */
export function splitCalloutParts(label: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  const chars = Array.from(label);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    const spacedHyphen = ch === '-' && /\s/.test(chars[i - 1] ?? '') && /\s/.test(chars[i + 1] ?? '');
    const isSeparator = depth === 0 && (ch === '·' || ch === '|' || ch === '—' || ch === '–' || spacedHyphen);
    if (isSeparator) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts.length > 0 ? parts : [label.trim()];
}

/**
 * Decides whether a growth-curve scene shows a rise or a fall, so the drawn line always agrees
 * with the number on screen (a "-18.8%" counter must never ride a rising line).
 */
export function resolveMetricTrend(
  cfg: Pick<StoryMotionConfig, 'headline' | 'metricStart' | 'metricEnd'>,
): 'up' | 'down' {
  const end = (cfg.metricEnd || '').trim();
  const start = (cfg.metricStart || '').trim();
  if (/(^|[^0-9A-Za-z])[-−–]\s*\d/.test(end)) return 'down';
  if (
    /\b(fall(?:s|en|ing)?|fell|drop(?:s|ped|ping)?|declin\w*|slump\w*|plunge\w*|crash\w*|shrink\w*|gir(?:a|e|ti|ta|ne)?|ghat\w*)\b/i.test(
      `${cfg.headline || ''} ${end}`,
    )
  ) {
    return 'down';
  }
  const num = (s: string) => {
    const m = s.match(/^[^0-9.-]*(-?\d[\d,]*(?:\.\d+)?)\s*([^0-9\s]*)$/);
    return m ? { value: Number(m[1].replace(/,/g, '')), unit: m[2] } : null;
  };
  const a = num(start);
  const b = num(end);
  if (a && b && a.unit === b.unit && a.value > b.value && !/^(?:19|20)\d\d$/.test(String(a.value))) return 'down';
  return 'up';
}
